#include "toast_notify.hpp"
#include "resource.h"
#include <objbase.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <propsys.h>
#include <initguid.h>
#include <propkey.h>
#include <propvarutil.h>
#include <NotificationActivationCallback.h>
#include <objidl.h>
#include <gdiplus.h>
#include <wrl/client.h>

#include <winrt/base.h>
#include <winrt/Windows.Data.Xml.Dom.h>
#include <winrt/Windows.UI.Notifications.h>

#include <algorithm>
#include <atomic>
#include <filesystem>
#include <memory>
#include <vector>

namespace classpane {

using Microsoft::WRL::ComPtr;
using winrt::Windows::Data::Xml::Dom::XmlDocument;
using winrt::Windows::UI::Notifications::ToastNotification;
using winrt::Windows::UI::Notifications::ToastNotificationManager;

namespace {

constexpr GUID kToastActivatorClsid = {
    0xb4c9e218, 0x7f3a, 0x4e6d, { 0x9b, 0x52, 0x1c, 0x8d, 0x4a, 0x6e, 0x3f, 0x90 }
};

std::atomic<HWND> g_toastTargetHwnd{ nullptr };

std::wstring XmlEscape(const std::wstring& s) {
    std::wstring out;
    out.reserve(s.size() + 16);
    for (wchar_t ch : s) {
        switch (ch) {
            case L'&': out += L"&amp;"; break;
            case L'<': out += L"&lt;"; break;
            case L'>': out += L"&gt;"; break;
            case L'"': out += L"&quot;"; break;
            case L'\'': out += L"&apos;"; break;
            default: out.push_back(ch); break;
        }
    }
    return out;
}

std::wstring QueryEncode(const std::wstring& s) {
    if (s.empty()) return {};
    int utf8Len = WideCharToMultiByte(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0, nullptr, nullptr);
    if (utf8Len <= 0) return {};
    std::string utf8(utf8Len, '\0');
    WideCharToMultiByte(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), utf8.data(), utf8Len, nullptr, nullptr);

    static constexpr wchar_t kHex[] = L"0123456789ABCDEF";
    std::wstring out;
    out.reserve(utf8.size() * 2);
    for (unsigned char c : utf8) {
        if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ||
            c == '-' || c == '_' || c == '.' || c == '~') {
            out.push_back(static_cast<wchar_t>(c));
        } else {
            out.push_back(L'%');
            out.push_back(kHex[(c >> 4) & 0x0F]);
            out.push_back(kHex[c & 0x0F]);
        }
    }
    return out;
}

std::wstring SanitizeToastKey(const std::wstring& raw, size_t maxLen = 64) {
    std::wstring out;
    out.reserve(std::min(raw.size(), maxLen));
    for (wchar_t c : raw) {
        if (out.size() >= maxLen) break;
        if ((c >= L'A' && c <= L'Z') || (c >= L'a' && c <= L'z') || (c >= L'0' && c <= L'9') ||
            c == L'_' || c == L'-' || c == L'.') {
            out.push_back(c);
        } else {
            out.push_back(L'_');
        }
    }
    return out;
}

std::wstring GetCurrentExePath() {
    wchar_t buf[MAX_PATH]{};
    DWORD n = GetModuleFileNameW(nullptr, buf, MAX_PATH);
    return (n > 0) ? std::wstring(buf, n) : std::wstring();
}

void WriteHkcuString(const std::wstring& subKey, const wchar_t* valueName, const std::wstring& value) {
    HKEY key = nullptr;
    if (RegCreateKeyExW(HKEY_CURRENT_USER, subKey.c_str(), 0, nullptr, 0, KEY_SET_VALUE, nullptr, &key, nullptr) == ERROR_SUCCESS) {
        RegSetValueExW(
            key,
            valueName,
            0,
            REG_SZ,
            reinterpret_cast<const BYTE*>(value.c_str()),
            static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t)));
        RegCloseKey(key);
    }
}

bool WriteRcDataToFile(HMODULE hMod, UINT resId, const std::filesystem::path& outPath) {
    HRSRC res = FindResourceW(hMod, MAKEINTRESOURCEW(resId), RT_RCDATA);
    if (!res) return false;
    HGLOBAL loaded = LoadResource(hMod, res);
    if (!loaded) return false;
    const DWORD size = SizeofResource(hMod, res);
    const void* data = LockResource(loaded);
    if (!data || size == 0) return false;

    std::error_code ec;
    if (std::filesystem::exists(outPath, ec) && std::filesystem::file_size(outPath, ec) == size) {
        return true;
    }

    HANDLE hf = CreateFileW(outPath.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (hf == INVALID_HANDLE_VALUE) return false;
    DWORD written = 0;
    BOOL ok = WriteFile(hf, data, size, &written, nullptr);
    CloseHandle(hf);
    return ok && written == size;
}

std::wstring ToFileUri(const std::wstring& path) {
    std::wstring uri = L"file:///";
    uri.reserve(path.size() + 16);
    for (wchar_t c : path) {
        if (c == L'\\') {
            uri.push_back(L'/');
        } else if (c == L' ') {
            uri += L"%20";
        } else {
            uri.push_back(c);
        }
    }
    return uri;
}

class NotificationActivator final : public INotificationActivationCallback {
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == __uuidof(INotificationActivationCallback)) {
            *ppv = static_cast<INotificationActivationCallback*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    ULONG STDMETHODCALLTYPE AddRef() override {
        return ++refCount_;
    }

    ULONG STDMETHODCALLTYPE Release() override {
        ULONG c = --refCount_;
        if (c == 0) delete this;
        return c;
    }

    HRESULT STDMETHODCALLTYPE Activate(
        LPCWSTR /*appUserModelId*/,
        LPCWSTR invokedArgs,
        const NOTIFICATION_USER_INPUT_DATA* /*data*/,
        ULONG /*count*/) override {
        HWND target = g_toastTargetHwnd.load();
        if (target && IsWindow(target)) {
            auto* args = new std::wstring(invokedArgs ? invokedArgs : L"action=open");
            if (!PostMessageW(target, WM_APP_TOAST_ACTION, 0, reinterpret_cast<LPARAM>(args))) {
                delete args;
            }
        }
        return S_OK;
    }

private:
    std::atomic<ULONG> refCount_{ 1 };
};

class NotificationActivatorFactory final : public IClassFactory {
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IClassFactory) {
            *ppv = static_cast<IClassFactory*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    ULONG STDMETHODCALLTYPE AddRef() override {
        return ++refCount_;
    }

    ULONG STDMETHODCALLTYPE Release() override {
        ULONG c = --refCount_;
        if (c == 0) delete this;
        return c;
    }

    HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown* pUnkOuter, REFIID riid, void** ppv) override {
        if (pUnkOuter) return CLASS_E_NOAGGREGATION;
        auto* obj = new (std::nothrow) NotificationActivator();
        if (!obj) return E_OUTOFMEMORY;
        HRESULT hr = obj->QueryInterface(riid, ppv);
        obj->Release();
        return hr;
    }

    HRESULT STDMETHODCALLTYPE LockServer(BOOL /*fLock*/) override {
        return S_OK;
    }

private:
    std::atomic<ULONG> refCount_{ 1 };
};

} // namespace

ToastNotify::~ToastNotify() {
    Shutdown();
}

void ToastNotify::InitializeProcessAumid() {
    SetCurrentProcessExplicitAppUserModelID(kAppUserModelId);
}

bool ToastNotify::ExtractEmbeddedIcons() {
    PWSTR localAppData = nullptr;
    std::filesystem::path dir = L".";
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &localAppData)) && localAppData) {
        dir = std::filesystem::path(localAppData) / L"Classpane";
        CoTaskMemFree(localAppData);
    }

    // Versioned subfolder busts Windows notification icon caches across releases cleanly
    const std::filesystem::path iconDir = dir / L"icons" / L"alpha_1_0_0";
    std::error_code ec;
    std::filesystem::create_directories(iconDir, ec);

    HMODULE hMod = GetModuleHandleW(nullptr);
    struct IconSpec {
        const wchar_t* kind;
        const wchar_t* filename;
        UINT resId;
    };
    static constexpr IconSpec kSpecs[] = {
        { L"app", L"toast_app.png", IDR_TOAST_ICON_APP },
        { L"course", L"toast_course.png", IDR_TOAST_ICON_COURSE },
        { L"tempSchedule", L"toast_temp.png", IDR_TOAST_ICON_TEMP },
        { L"exam", L"toast_exam.png", IDR_TOAST_ICON_EXAM },
        { L"todo", L"toast_todo.png", IDR_TOAST_ICON_TODO },
        { L"overdue", L"toast_overdue.png", IDR_TOAST_ICON_OVERDUE },
        { L"system", L"toast_system.png", IDR_TOAST_ICON_SYSTEM },
    };

    iconUris_.clear();
    bool anyExtracted = false;
    for (auto const& spec : kSpecs) {
        const std::filesystem::path p = iconDir / spec.filename;
        if (WriteRcDataToFile(hMod, spec.resId, p)) {
            const std::wstring uri = ToFileUri(p.wstring());
            iconUris_[spec.kind] = uri;
            if (wcscmp(spec.kind, L"app") == 0) {
                iconPath_ = p.wstring();
                iconUri_ = uri;
            }
            anyExtracted = true;
        }
    }
    return anyExtracted;
}

std::wstring ToastNotify::ResolveIconUri(const ToastPayload& payload) const {
    std::wstring kind = payload.iconKind;
    if (kind.empty()) {
        if (payload.isOverdueFollowUp) {
            kind = L"overdue";
        } else if (payload.targetType == L"todo") {
            kind = L"todo";
        } else if (payload.targetType == L"tempSchedule") {
            if (payload.title.find(L"考试") != std::wstring::npos ||
                payload.title.find(L"测验") != std::wstring::npos) {
                kind = L"exam";
            } else {
                kind = L"tempSchedule";
            }
        } else if (payload.targetType == L"course") {
            kind = L"course";
        } else {
            kind = L"system";
        }
    }

    auto it = iconUris_.find(kind);
    if (it != iconUris_.end() && !it->second.empty()) {
        return it->second;
    }
    auto appIt = iconUris_.find(L"app");
    return appIt != iconUris_.end() ? appIt->second : iconUri_;
}

void ToastNotify::RegisterAumidRegistry() {
    const std::wstring exePath = GetCurrentExePath();
    const std::wstring aumidKey = std::wstring(L"Software\\Classes\\AppUserModelId\\") + kAppUserModelId;
    WriteHkcuString(aumidKey, L"DisplayName", L"Classpane");
    WriteHkcuString(aumidKey, L"IconBackgroundColor", L"FF0F172A");
    WriteHkcuString(aumidKey, L"CustomActivator", kToastActivatorClsidStr);
    if (!iconPath_.empty()) {
        WriteHkcuString(aumidKey, L"IconUri", iconPath_);
    }

    if (!exePath.empty()) {
        const std::wstring clsidKey = std::wstring(L"Software\\Classes\\CLSID\\") + kToastActivatorClsidStr + L"\\LocalServer32";
        WriteHkcuString(clsidKey, nullptr, std::wstring(L"\"") + exePath + L"\" --toast-activated");
    }
}

bool ToastNotify::EnsureStartMenuShortcut() {
    const std::wstring exePath = GetCurrentExePath();
    if (exePath.empty()) return false;

    PWSTR programsDir = nullptr;
    if (FAILED(SHGetKnownFolderPath(FOLDERID_Programs, 0, nullptr, &programsDir)) || !programsDir) {
        return false;
    }
    std::filesystem::path lnkPath = std::filesystem::path(programsDir) / L"Classpane.lnk";
    CoTaskMemFree(programsDir);

    std::error_code ec;
    if (std::filesystem::exists(lnkPath, ec)) {
        ComPtr<IShellLinkW> existingLink;
        ComPtr<IPersistFile> existingFile;
        if (SUCCEEDED(CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&existingLink))) &&
            SUCCEEDED(existingLink.As(&existingFile)) &&
            SUCCEEDED(existingFile->Load(lnkPath.c_str(), STGM_READ))) {
            wchar_t existingTarget[MAX_PATH]{};
            if (SUCCEEDED(existingLink->GetPath(existingTarget, MAX_PATH, nullptr, SLGP_RAWPATH)) &&
                _wcsicmp(existingTarget, exePath.c_str()) == 0) {
                ComPtr<IPropertyStore> existingProps;
                if (SUCCEEDED(existingLink.As(&existingProps))) {
                    PROPVARIANT pvId{};
                    PROPVARIANT pvClsid{};
                    bool idMatch = false;
                    bool clsidMatch = false;
                    if (SUCCEEDED(existingProps->GetValue(PKEY_AppUserModel_ID, &pvId))) {
                        if (pvId.vt == VT_LPWSTR && pvId.pwszVal && wcscmp(pvId.pwszVal, kAppUserModelId) == 0) {
                            idMatch = true;
                        }
                        PropVariantClear(&pvId);
                    }
                    if (SUCCEEDED(existingProps->GetValue(PKEY_AppUserModel_ToastActivatorCLSID, &pvClsid))) {
                        if (pvClsid.vt == VT_CLSID && pvClsid.puuid && IsEqualGUID(*pvClsid.puuid, kToastActivatorClsid)) {
                            clsidMatch = true;
                        }
                        PropVariantClear(&pvClsid);
                    }
                    if (idMatch && clsidMatch) {
                        return true;
                    }
                }
            }
        }
    }

    ComPtr<IShellLinkW> shellLink;
    if (FAILED(CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&shellLink)))) {
        return false;
    }
    shellLink->SetPath(exePath.c_str());
    shellLink->SetWorkingDirectory(std::filesystem::path(exePath).parent_path().c_str());
    shellLink->SetArguments(L"");
    shellLink->SetDescription(L"Classpane · 大学课程表与智能工作台");
    shellLink->SetIconLocation(exePath.c_str(), 0);

    ComPtr<IPropertyStore> props;
    if (SUCCEEDED(shellLink.As(&props))) {
        PROPVARIANT pvAumid{};
        if (SUCCEEDED(InitPropVariantFromString(kAppUserModelId, &pvAumid))) {
            props->SetValue(PKEY_AppUserModel_ID, pvAumid);
            PropVariantClear(&pvAumid);
        }
        PROPVARIANT pvClsid{};
        if (SUCCEEDED(InitPropVariantFromCLSID(kToastActivatorClsid, &pvClsid))) {
            props->SetValue(PKEY_AppUserModel_ToastActivatorCLSID, pvClsid);
            PropVariantClear(&pvClsid);
        }
        props->Commit();
    }

    ComPtr<IPersistFile> persistFile;
    if (FAILED(shellLink.As(&persistFile))) {
        return false;
    }
    return SUCCEEDED(persistFile->Save(lnkPath.c_str(), TRUE));
}

bool ToastNotify::RegisterComActivator() {
    if (comCookie_ != 0) return true;
    auto* factory = new (std::nothrow) NotificationActivatorFactory();
    if (!factory) return false;
    HRESULT hr = CoRegisterClassObject(
        kToastActivatorClsid,
        factory,
        CLSCTX_LOCAL_SERVER,
        REGCLS_MULTIPLEUSE,
        &comCookie_);
    factory->Release();
    return SUCCEEDED(hr);
}

bool ToastNotify::Initialize(HWND hwnd, HICON /*appIcon*/) {
    std::lock_guard lock(mutex_);
    hwnd_ = hwnd;
    g_toastTargetHwnd.store(hwnd);

    ExtractEmbeddedIcons();
    RegisterAumidRegistry();
    EnsureStartMenuShortcut();
    RegisterComActivator();

    ready_ = true;
    return true;
}

void ToastNotify::Shutdown() {
    std::lock_guard lock(mutex_);
    g_toastTargetHwnd.store(nullptr);
    hwnd_ = nullptr;
    if (comCookie_ != 0) {
        CoRevokeClassObject(comCookie_);
        comCookie_ = 0;
    }
    ready_ = false;
}

bool ToastNotify::ShowToast(const ToastPayload& payload) {
    std::lock_guard lock(mutex_);
    if (!ready_) return false;

    try {
        const std::wstring safeTitle = XmlEscape(payload.title.empty() ? L"Classpane 提醒" : payload.title);
        const std::wstring safeBody = XmlEscape(payload.body);
        const std::wstring encType = QueryEncode(payload.targetType.empty() ? L"system" : payload.targetType);
        const std::wstring encId = QueryEncode(payload.targetId);
        const std::wstring launchArgs = XmlEscape(
            L"action=open&targetType=" + encType + (encId.empty() ? L"" : (L"&targetId=" + encId)));

        const bool isTodoInteractive = payload.includeTodoActions && !payload.targetId.empty();

        std::wstring xml = L"<toast";
        if (isTodoInteractive) {
            xml += L" scenario=\"reminder\"";
        }
        xml += L" launch=\"" + launchArgs + L"\">";
        xml += L"<visual><binding template=\"ToastGeneric\">";
        xml += L"<text>" + safeTitle + L"</text>";
        if (!safeBody.empty()) {
            xml += L"<text>" + safeBody + L"</text>";
        }
        const std::wstring heroIconUri = ResolveIconUri(payload);
        if (!heroIconUri.empty()) {
            xml += L"<image placement=\"appLogoOverride\" src=\"" + XmlEscape(heroIconUri) + L"\"/>";
        }
        xml += L"</binding></visual>";

        if (isTodoInteractive) {
            const std::wstring completeArgs = XmlEscape(L"action=complete&todoId=" + encId);
            const std::wstring snoozeArgs = XmlEscape(L"action=snooze&todoId=" + encId + L"&mins=10");
            xml += L"<actions>";
            xml += L"<action content=\"完成\" arguments=\"" + completeArgs + L"\" activationType=\"background\"/>";
            xml += L"<action content=\"稍后 10 分钟\" arguments=\"" + snoozeArgs + L"\" activationType=\"background\"/>";
            xml += L"</actions>";
        }

        if (payload.playSound) {
            if (isTodoInteractive || payload.isOverdueFollowUp) {
                xml += L"<audio src=\"ms-winsoundevent:Notification.Reminder\"/>";
            } else {
                xml += L"<audio src=\"ms-winsoundevent:Notification.Default\"/>";
            }
        } else {
            xml += L"<audio silent=\"true\"/>";
        }
        xml += L"</toast>";

        XmlDocument doc;
        doc.LoadXml(xml);

        ToastNotification toast(doc);
        const std::wstring safeTag = SanitizeToastKey(payload.tag);
        if (!safeTag.empty()) {
            toast.Tag(safeTag);
        }
        const std::wstring safeGroup = SanitizeToastKey(
            payload.group.empty() ? (isTodoInteractive ? L"classpane_todo" : L"classpane_general") : payload.group);
        if (!safeGroup.empty()) {
            toast.Group(safeGroup);
        }

        auto notifier = ToastNotificationManager::CreateToastNotifier(kAppUserModelId);
        notifier.Show(toast);
        return true;
    } catch (...) {
        return false;
    }
}

void ToastNotify::DismissToast(const std::wstring& tag, const std::wstring& group) {
    const std::wstring safeTag = SanitizeToastKey(tag);
    if (safeTag.empty()) return;
    const std::wstring safeGroup = SanitizeToastKey(group.empty() ? L"classpane_todo" : group);
    try {
        auto history = ToastNotificationManager::History();
        history.Remove(safeTag, safeGroup, kAppUserModelId);
    } catch (...) {
        // Ignore if notification was already dismissed by user
    }
}

} // namespace classpane
