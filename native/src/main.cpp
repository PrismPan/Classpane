#include <windows.h>
#include <windowsx.h>
#include <dwmapi.h>
#include <shlobj.h>
#include <shellapi.h>
#include <objidl.h>
#include <gdiplus.h>
#include <wrl.h>
#include <WebView2.h>

#include <winrt/base.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Data.Json.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <filesystem>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

#include "db_store.hpp"
#include "win_ocr.hpp"
#include "tray_notify.hpp"
#include "toast_notify.hpp"
#include "file_dialog.hpp"
#include "reminder_daemon.hpp"
#include "resource.h"

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;
using winrt::Windows::Data::Json::IJsonValue;
using winrt::Windows::Data::Json::JsonArray;
using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValue;

namespace {

constexpr DWORD kDwmwaUseImmersiveDarkMode = 20;
constexpr DWORD kDwmwaWindowCornerPreference = 33;
constexpr DWORD kDwmwaBorderColor = 34;
constexpr DWORD kDwmwaSystemBackdropType = 38;
constexpr COLORREF kDwmwaColorNone = 0xFFFFFFFE;

constexpr UINT WM_POST_JSON_TO_UI = WM_APP + 202;
constexpr UINT WM_APP_BEGIN_DRAG = WM_APP + 203;
constexpr UINT_PTR kTimerReminderTick = 902;

UINT g_wmTaskbarCreated = 0;
UINT g_wmRestoreInstance = 0;

double ComputeRelativeLuminance(BYTE r, BYTE g, BYTE b) {
    return (0.2126 * static_cast<double>(r) + 0.7152 * static_cast<double>(g) + 0.0722 * static_cast<double>(b)) / 255.0;
}

std::wstring GetStr(const JsonObject& o, const wchar_t* key, const std::wstring& def = L"") {
    if (!o || !o.HasKey(key)) return def;
    try { return std::wstring(o.GetNamedString(key)); } catch (...) { return def; }
}

bool GetBool(const JsonObject& o, const wchar_t* key, bool def = false) {
    if (!o || !o.HasKey(key)) return def;
    try { return o.GetNamedBoolean(key); } catch (...) { return def; }
}

int GetInt(const JsonObject& o, const wchar_t* key, int def = 0) {
    if (!o || !o.HasKey(key)) return def;
    try { return static_cast<int>(o.GetNamedNumber(key)); } catch (...) { return def; }
}

std::wstring QueryDecode(const std::wstring& s) {
    std::string utf8;
    utf8.reserve(s.size());
    for (size_t i = 0; i < s.size(); ++i) {
        if (s[i] == L'+' ) {
            utf8.push_back(' ');
        } else if (s[i] == L'%' && i + 2 < s.size()) {
            auto hexVal = [](wchar_t ch) -> int {
                if (ch >= L'0' && ch <= L'9') return ch - L'0';
                if (ch >= L'A' && ch <= L'F') return 10 + (ch - L'A');
                if (ch >= L'a' && ch <= L'f') return 10 + (ch - L'a');
                return -1;
            };
            int hi = hexVal(s[i + 1]);
            int lo = hexVal(s[i + 2]);
            if (hi >= 0 && lo >= 0) {
                utf8.push_back(static_cast<char>((hi << 4) | lo));
                i += 2;
                continue;
            }
            utf8.push_back(static_cast<char>(s[i] & 0xFF));
        } else if (s[i] < 0x80) {
            utf8.push_back(static_cast<char>(s[i]));
        } else {
            utf8 += classpane::WideToUtf8(std::wstring(1, s[i]));
        }
    }
    return classpane::Utf8ToWide(utf8);
}

std::unordered_map<std::wstring, std::wstring> ParseQueryParams(const std::wstring& query) {
    std::unordered_map<std::wstring, std::wstring> out;
    size_t start = 0;
    while (start < query.size()) {
        size_t amp = query.find(L'&', start);
        if (amp == std::wstring::npos) amp = query.size();
        size_t eq = query.find(L'=', start);
        if (eq != std::wstring::npos && eq < amp) {
            std::wstring key = QueryDecode(query.substr(start, eq - start));
            std::wstring val = QueryDecode(query.substr(eq + 1, amp - eq - 1));
            if (!key.empty()) out[key] = val;
        }
        start = amp + 1;
    }
    return out;
}

void ShowWebView2FatalError(HWND hwnd, HRESULT hr) {
    wchar_t msg[512]{};
    swprintf_s(
        msg,
        L"未检测到可用的 Microsoft Edge WebView2 Runtime 或组件初始化失败 (0x%08X)。\n\n"
        L"请确认系统已安装 Microsoft Edge WebView2 Runtime 后重新启动 Classpane。",
        static_cast<unsigned int>(hr));
    MessageBoxW(hwnd, msg, L"Classpane 启动失败", MB_ICONERROR | MB_OK);
    PostQuitMessage(1);
}

bool OpenExternalHttpsUrl(const std::wstring& uri) {
    if (uri.size() <= 8 || _wcsnicmp(uri.c_str(), L"https://", 8) != 0) {
        return false;
    }
    auto res = reinterpret_cast<INT_PTR>(ShellExecuteW(nullptr, L"open", uri.c_str(), nullptr, nullptr, SW_SHOWNORMAL));
    return res > 32;
}

// Samples a 4-strip perimeter ring outside the window using at most 4 StretchBlt calls
// into a 16x4 32-bpp DIBSection (zero GetPixel() GPU sync stalls).
bool SampleScreenPerimeterLuminance(const RECT& winRc, const RECT& monRc, double& outLum) {
    HDC screenDc = GetDC(nullptr);
    if (!screenDc) return false;

    HDC memDc = CreateCompatibleDC(screenDc);
    if (!memDc) {
        ReleaseDC(nullptr, screenDc);
        return false;
    }

    constexpr int kStripCols = 16;
    constexpr int kStripRows = 4;
    BITMAPINFO bmi{};
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = kStripCols;
    bmi.bmiHeader.biHeight = -kStripRows; // top-down
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    void* bits = nullptr;
    HBITMAP dib = CreateDIBSection(screenDc, &bmi, DIB_RGB_COLORS, &bits, nullptr, 0);
    if (!dib || !bits) {
        if (dib) DeleteObject(dib);
        DeleteDC(memDc);
        ReleaseDC(nullptr, screenDc);
        return false;
    }

    HGDIOBJ oldBmp = SelectObject(memDc, dib);
    SetStretchBltMode(memDc, COLORONCOLOR);

    const int w = std::max(1, static_cast<int>(winRc.right - winRc.left));
    const int h = std::max(1, static_cast<int>(winRc.bottom - winRc.top));
    const int xStart = std::clamp<int>(winRc.left + w / 8, monRc.left + 2, std::max<int>(monRc.left + 2, monRc.right - 3));
    const int xEnd = std::clamp<int>(winRc.right - w / 8, xStart + 1, monRc.right - 2);
    const int yStart = std::clamp<int>(winRc.top + h / 8, monRc.top + 2, std::max<int>(monRc.top + 2, monRc.bottom - 3));
    const int yEnd = std::clamp<int>(winRc.bottom - h / 8, yStart + 1, monRc.bottom - 2);

    bool rowValid[4]{ false, false, false, false };

    const int topY = winRc.top - 10;
    if (topY >= monRc.top + 2 && topY < monRc.bottom - 2 && xEnd > xStart) {
        rowValid[0] = StretchBlt(memDc, 0, 0, kStripCols, 1, screenDc, xStart, topY, xEnd - xStart, 1, SRCCOPY) != FALSE;
    }
    const int botY = winRc.bottom + 10;
    if (botY >= monRc.top + 2 && botY < monRc.bottom - 2 && xEnd > xStart) {
        rowValid[1] = StretchBlt(memDc, 0, 1, kStripCols, 1, screenDc, xStart, botY, xEnd - xStart, 1, SRCCOPY) != FALSE;
    }
    const int leftX = winRc.left - 10;
    if (leftX >= monRc.left + 2 && leftX < monRc.right - 2 && yEnd > yStart) {
        rowValid[2] = StretchBlt(memDc, 0, 2, kStripCols, 1, screenDc, leftX, yStart, 1, yEnd - yStart, SRCCOPY) != FALSE;
    }
    const int rightX = winRc.right + 10;
    if (rightX >= monRc.left + 2 && rightX < monRc.right - 2 && yEnd > yStart) {
        rowValid[3] = StretchBlt(memDc, 0, 3, kStripCols, 1, screenDc, rightX, yStart, 1, yEnd - yStart, SRCCOPY) != FALSE;
    }

    GdiFlush();

    double sum = 0.0;
    int count = 0;
    const auto* px = static_cast<const BYTE*>(bits);
    for (int r = 0; r < kStripRows; ++r) {
        if (!rowValid[r]) continue;
        for (int c = 0; c < kStripCols; ++c) {
            const BYTE* p = px + (r * kStripCols + c) * 4;
            sum += ComputeRelativeLuminance(p[2], p[1], p[0]);
            count++;
        }
    }

    SelectObject(memDc, oldBmp);
    DeleteObject(dib);
    DeleteDC(memDc);
    ReleaseDC(nullptr, screenDc);

    if (count < 8) return false;
    outLum = sum / count;
    return true;
}

struct OcrWorkerEntry {
    std::thread thread;
    std::shared_ptr<std::atomic<bool>> done;
};

struct AppHost {
    HWND hwnd = nullptr;
    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2> webview;
    std::unique_ptr<classpane::DbStore> db;
    classpane::TrayNotify tray;
    classpane::ToastNotify toastNotify;
    classpane::ReminderDaemon reminderDaemon;

    bool minimizeToTray = true;
    bool startMinimized = false;
    bool isHydrated = false;
    bool pendingTodoSync = false;
    std::wstring pendingTodoSyncMessage;
    bool forceClosing = false;
    bool shownTrayHint = false;
    bool isSuspended = false;
    bool activeSystemGlass = false;
    int activeVisualTier = 1;
    int lastMaximized = -1;
    double lastPostedLuminance = -1.0;

    void SendNotificationUnified(const classpane::ToastPayload& payload) {
        if (!toastNotify.ShowToast(payload)) {
            tray.ShowNotification(payload.title, payload.body, payload.playSound);
        }
    }

    void PushTodoSync(const std::wstring& message = L"") {
        if (!db) return;
        if (!webview || !isHydrated || isSuspended) {
            pendingTodoSync = true;
            if (!message.empty()) {
                pendingTodoSyncMessage = message;
            }
            return;
        }
        pendingTodoSync = false;
        const std::wstring finalMsg = message.empty() ? pendingTodoSyncMessage : message;
        pendingTodoSyncMessage.clear();

        JsonObject ev;
        ev.Insert(L"event", JsonValue::CreateStringValue(L"todos.syncFromNative"));
        ev.Insert(L"todos", db->LoadTodosArray());
        if (!finalMsg.empty()) {
            ev.Insert(L"message", JsonValue::CreateStringValue(finalMsg));
        }
        PostJsonObject(ev);
    }

    std::atomic<bool> shuttingDown{ false };
    std::mutex workersMutex;
    std::vector<OcrWorkerEntry> workers;

    std::wstring cachedWallpaperPath;
    std::filesystem::file_time_type cachedWallpaperMtime{};
    bool hasCachedWallpaperMtime = false;
    std::vector<float> wallpaperLumGrid;
    static constexpr int kGridW = 32;
    static constexpr int kGridH = 18;

    void PruneFinishedWorkersLocked() {
        auto it = workers.begin();
        while (it != workers.end()) {
            if (it->done && it->done->load()) {
                if (it->thread.joinable()) it->thread.join();
                it = workers.erase(it);
            } else {
                ++it;
            }
        }
    }

    template <typename Fn>
    void SpawnOcrTask(Fn&& fn) {
        std::lock_guard lock(workersMutex);
        PruneFinishedWorkersLocked();
        if (shuttingDown.load()) return;

        auto done = std::make_shared<std::atomic<bool>>(false);
        std::thread th([this, done, fn = std::forward<Fn>(fn)]() mutable {
            winrt::init_apartment(winrt::apartment_type::multi_threaded);
            try {
                fn();
            } catch (...) {
                // Swallow unexpected worker errors cleanly
            }
            winrt::uninit_apartment();
            done->store(true);
        });
        workers.push_back(OcrWorkerEntry{ std::move(th), std::move(done) });
    }

    void ShutdownWorkers() {
        shuttingDown.store(true);
        std::vector<OcrWorkerEntry> pending;
        {
            std::lock_guard lock(workersMutex);
            pending.swap(workers);
        }
        for (auto& w : pending) {
            if (w.thread.joinable()) {
                w.thread.join();
            }
        }
    }

    void RefreshWallpaperLuminanceCache(bool forceReload = false) {
        wchar_t pathBuf[MAX_PATH]{};
        std::wstring wallPath;
        if (SystemParametersInfoW(SPI_GETDESKWALLPAPER, MAX_PATH, pathBuf, 0)) {
            wallPath = pathBuf;
        }
        std::error_code ec;
        bool exists = !wallPath.empty() && std::filesystem::exists(wallPath, ec);
        std::filesystem::file_time_type mtime{};
        if (exists) {
            mtime = std::filesystem::last_write_time(wallPath, ec);
        }
        if (!forceReload && !wallpaperLumGrid.empty() && wallPath == cachedWallpaperPath &&
            (!exists || (hasCachedWallpaperMtime && mtime == cachedWallpaperMtime))) {
            return;
        }
        cachedWallpaperPath = wallPath;
        cachedWallpaperMtime = mtime;
        hasCachedWallpaperMtime = exists && !ec;
        wallpaperLumGrid.assign(kGridW * kGridH, 0.2f);

        bool loadedBitmap = false;
        if (exists) {
            Gdiplus::Bitmap src(wallPath.c_str());
            if (src.GetLastStatus() == Gdiplus::Ok && src.GetWidth() > 0 && src.GetHeight() > 0) {
                Gdiplus::Bitmap thumb(kGridW, kGridH, PixelFormat24bppRGB);
                Gdiplus::Graphics g(&thumb);
                g.SetInterpolationMode(Gdiplus::InterpolationModeLowQuality);
                g.DrawImage(&src, 0, 0, kGridW, kGridH);
                for (int y = 0; y < kGridH; ++y) {
                    for (int x = 0; x < kGridW; ++x) {
                        Gdiplus::Color c;
                        if (thumb.GetPixel(x, y, &c) == Gdiplus::Ok) {
                            wallpaperLumGrid[y * kGridW + x] = static_cast<float>(
                                ComputeRelativeLuminance(c.GetR(), c.GetG(), c.GetB()));
                        }
                    }
                }
                loadedBitmap = true;
            }
        }
        if (!loadedBitmap) {
            COLORREF desk = GetSysColor(COLOR_DESKTOP);
            float fallbackLum = static_cast<float>(
                ComputeRelativeLuminance(GetRValue(desk), GetGValue(desk), GetBValue(desk)));
            std::fill(wallpaperLumGrid.begin(), wallpaperLumGrid.end(), fallbackLum);
        }
    }

    double SampleWindowBackdropLuminance() {
        if (!hwnd) return 0.2;
        RefreshWallpaperLuminanceCache(false);

        RECT winRc{};
        GetWindowRect(hwnd, &winRc);
        HMONITOR mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        MONITORINFO mi{};
        mi.cbSize = sizeof(mi);
        RECT monRc{ 0, 0, GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN) };
        if (GetMonitorInfoW(mon, &mi)) {
            monRc = mi.rcMonitor;
        }

        int monW = std::max(1, static_cast<int>(monRc.right - monRc.left));
        int monH = std::max(1, static_cast<int>(monRc.bottom - monRc.top));
        int gx0 = std::clamp<int>(static_cast<int>((winRc.left - monRc.left) * kGridW / monW), 0, kGridW - 1);
        int gx1 = std::clamp<int>(static_cast<int>((winRc.right - monRc.left) * kGridW / monW), gx0, kGridW - 1);
        int gy0 = std::clamp<int>(static_cast<int>((winRc.top - monRc.top) * kGridH / monH), 0, kGridH - 1);
        int gy1 = std::clamp<int>(static_cast<int>((winRc.bottom - monRc.top) * kGridH / monH), gy0, kGridH - 1);

        double wallSum = 0.0;
        int wallCount = 0;
        for (int y = gy0; y <= gy1; ++y) {
            for (int x = gx0; x <= gx1; ++x) {
                wallSum += wallpaperLumGrid[y * kGridW + x];
                wallCount++;
            }
        }
        double wallLum = (wallCount > 0) ? (wallSum / wallCount) : 0.2;

        if (IsWindowVisible(hwnd) && !IsIconic(hwnd) && !IsZoomed(hwnd)) {
            double perimLum = 0.0;
            if (SampleScreenPerimeterLuminance(winRc, monRc, perimLum)) {
                double weightPerim = (activeVisualTier == 0) ? 0.85 : 0.55;
                return std::clamp(weightPerim * perimLum + (1.0 - weightPerim) * wallLum, 0.0, 1.0);
            }
        }

        return std::clamp(wallLum, 0.0, 1.0);
    }

    void NotifyBackdropLuminance(bool force = false) {
        if (!hwnd || !webview || !activeSystemGlass || isSuspended) return;
        double lum = SampleWindowBackdropLuminance();
        if (!force && lastPostedLuminance >= 0.0 && std::fabs(lum - lastPostedLuminance) < 0.03) {
            return;
        }
        lastPostedLuminance = lum;
        std::wstring tone = (lum < 0.36) ? L"dark" : (lum > 0.64) ? L"light" : L"mid";
        JsonObject ev;
        ev.Insert(L"event", JsonValue::CreateStringValue(L"backdrop.luminanceChanged"));
        ev.Insert(L"luminance", JsonValue::CreateNumberValue(lum));
        ev.Insert(L"tone", JsonValue::CreateStringValue(tone));
        PostJsonObject(ev);
    }

    void PostJsonObject(const JsonObject& obj) {
        if (shuttingDown.load() || !hwnd) return;
        auto* str = new std::wstring(obj.Stringify());
        if (!PostMessageW(hwnd, WM_POST_JSON_TO_UI, 0, reinterpret_cast<LPARAM>(str))) {
            delete str;
        }
    }

    void ApplyDwmBackdrop(bool isDark, int visualTier, bool useMicaCanvas) {
        if (!hwnd) return;
        BOOL darkVal = isDark ? TRUE : FALSE;
        DwmSetWindowAttribute(hwnd, kDwmwaUseImmersiveDarkMode, &darkVal, sizeof(darkVal));

        DWORD corner = 2; // DWMWCP_ROUND
        DwmSetWindowAttribute(hwnd, kDwmwaWindowCornerPreference, &corner, sizeof(corner));

        COLORREF borderColor = kDwmwaColorNone;
        DwmSetWindowAttribute(hwnd, kDwmwaBorderColor, &borderColor, sizeof(borderColor));

        bool enableSystemGlass = useMicaCanvas && (visualTier <= 1);
        activeSystemGlass = enableSystemGlass;
        activeVisualTier = visualTier;
        DWORD backdrop = enableSystemGlass
            ? ((visualTier == 0) ? 3u : 4u)
            : 1u;
        DwmSetWindowAttribute(hwnd, kDwmwaSystemBackdropType, &backdrop, sizeof(backdrop));

        MARGINS margins = enableSystemGlass
            ? MARGINS{ -1, -1, -1, -1 }
            : MARGINS{ 0, 0, 0, 0 };
        DwmExtendFrameIntoClientArea(hwnd, &margins);

        if (controller) {
            ComPtr<ICoreWebView2Controller2> c2;
            if (SUCCEEDED(controller.As(&c2))) {
                COREWEBVIEW2_COLOR bg = enableSystemGlass
                    ? COREWEBVIEW2_COLOR{0, 0, 0, 0}
                    : (isDark ? COREWEBVIEW2_COLOR{255, 7, 11, 20} : COREWEBVIEW2_COLOR{255, 237, 242, 250});
                c2->put_DefaultBackgroundColor(bg);
            }
        }
        if (enableSystemGlass) {
            NotifyBackdropLuminance(true);
        } else {
            lastPostedLuminance = -1.0;
        }
        InvalidateRect(hwnd, nullptr, TRUE);
    }

    void SuspendWebViewIfHidden(bool hide) {
        if (!webview || !controller) return;
        ComPtr<ICoreWebView2_3> wv3;
        if (FAILED(webview.As(&wv3))) return;

        if (hide) {
            controller->put_IsVisible(FALSE);
            if (!isSuspended) {
                isSuspended = true;
                wv3->TrySuspend(Callback<ICoreWebView2TrySuspendCompletedHandler>(
                    [](HRESULT, BOOL) -> HRESULT { return S_OK; }).Get());
            }
        } else {
            if (isSuspended) {
                wv3->Resume();
                isSuspended = false;
            }
            controller->put_IsVisible(TRUE);
            if (pendingTodoSync) {
                PushTodoSync();
            }
        }
    }

    void ShowAndRestore(const std::wstring& eventName = L"") {
        ShowWindow(hwnd, IsIconic(hwnd) ? SW_RESTORE : SW_SHOW);
        SetForegroundWindow(hwnd);
        SuspendWebViewIfHidden(false);
        if (activeSystemGlass) {
            NotifyBackdropLuminance(false);
        }
        if (!eventName.empty()) {
            JsonObject ev;
            ev.Insert(L"event", JsonValue::CreateStringValue(eventName));
            PostJsonObject(ev);
        }
    }

    void HandleWebMessage(const std::wstring& rawJson) {
        JsonObject req{ nullptr };
        if (!JsonObject::TryParse(rawJson, req) || !req) return;

        std::wstring id = GetStr(req, L"id");
        std::wstring method = GetStr(req, L"method");
        JsonObject params{ nullptr };
        if (req.HasKey(L"params")) {
            try { params = req.GetNamedObject(L"params"); } catch (...) {}
        }

        auto reply = [&](const IJsonValue& data) {
            if (!id.empty()) {
                JsonObject resp;
                resp.Insert(L"id", JsonValue::CreateStringValue(id));
                resp.Insert(L"ok", JsonValue::CreateBooleanValue(true));
                resp.Insert(L"data", data);
                PostJsonObject(resp);
            }
        };

        if (method == L"window.drag") {
            PostMessageW(hwnd, WM_APP_BEGIN_DRAG, 0, 0);
            reply(JsonValue::CreateBooleanValue(true));
            return;
        }
        if (method == L"window.minimize") {
            ShowWindow(hwnd, SW_MINIMIZE);
            reply(JsonValue::CreateBooleanValue(true));
            return;
        }
        if (method == L"window.maximize") {
            ShowWindow(hwnd, IsZoomed(hwnd) ? SW_RESTORE : SW_MAXIMIZE);
            JsonObject out;
            out.Insert(L"maximized", JsonValue::CreateBooleanValue(IsZoomed(hwnd) != FALSE));
            reply(out);
            return;
        }
        if (method == L"window.close") {
            PostMessageW(hwnd, WM_CLOSE, 0, 0);
            reply(JsonValue::CreateBooleanValue(true));
            return;
        }
        if (method == L"window.setBackdrop") {
            bool isDark = GetBool(params, L"isDark", true);
            int tier = GetInt(params, L"visualTier", 1);
            bool useMicaCanvas = GetBool(params, L"useMicaCanvas", false);
            minimizeToTray = GetBool(params, L"minimizeToTray", minimizeToTray);
            ApplyDwmBackdrop(isDark, tier, useMicaCanvas);
            reply(JsonValue::CreateBooleanValue(true));
            return;
        }
        if (method == L"backdrop.getLuminance") {
            double lum = SampleWindowBackdropLuminance();
            std::wstring tone = (lum < 0.36) ? L"dark" : (lum > 0.64) ? L"light" : L"mid";
            JsonObject out;
            out.Insert(L"luminance", JsonValue::CreateNumberValue(lum));
            out.Insert(L"tone", JsonValue::CreateStringValue(tone));
            reply(out);
            return;
        }
        if (method == L"system.getEnv") {
            JsonObject env;
            env.Insert(L"native", JsonValue::CreateBooleanValue(true));
            env.Insert(L"platform", JsonValue::CreateStringValue(L"Windows 11 C++20 + WebView2"));
            env.Insert(L"isWindowsDark", JsonValue::CreateBooleanValue(classpane::TrayNotify::IsWindowsDarkTheme()));
            env.Insert(L"ocrAvailable", JsonValue::CreateBooleanValue(classpane::IsWindowsOcrAvailable()));
            env.Insert(L"maximized", JsonValue::CreateBooleanValue(IsZoomed(hwnd) != FALSE));
            env.Insert(L"dbOpen", JsonValue::CreateBooleanValue(db && db->IsOpen()));
            reply(env);
            return;
        }
        if (method == L"system.setAutoStart") {
            classpane::TrayNotify::SetLaunchAtStartup(GetBool(params, L"enabled", false));
            reply(JsonValue::CreateBooleanValue(true));
            return;
        }
        if (method == L"app.hydrated") {
            isHydrated = true;
            if (pendingTodoSync && (!startMinimized || IsWindowVisible(hwnd))) {
                PushTodoSync();
            } else if (startMinimized && !IsWindowVisible(hwnd)) {
                SuspendWebViewIfHidden(true);
            }
            reply(JsonValue::CreateBooleanValue(true));
            return;
        }
        if (method == L"db.loadAll") {
            reply(db ? db->LoadAll() : JsonObject());
            return;
        }
        if (method == L"db.saveKey") {
            std::string key = classpane::WideToUtf8(GetStr(params, L"key"));
            bool ok = false;
            if (db && !key.empty() && params && params.HasKey(L"value")) {
                auto val = params.Lookup(L"value");
                std::string serialized = classpane::WideToUtf8(std::wstring(val.Stringify()));
                ok = db->SaveKey(key, serialized);
                if (key == "settings" && val.ValueType() == winrt::Windows::Data::Json::JsonValueType::Object) {
                    minimizeToTray = GetBool(val.GetObject(), L"minimizeToTrayOnClose", true);
                }
            }
            JsonObject out;
            out.Insert(L"saved", JsonValue::CreateBooleanValue(ok));
            reply(out);
            return;
        }
        if (method == L"reminders.syncSchedule") {
            int count = 0;
            if (db && params && params.HasKey(L"items")) {
                try {
                    auto arr = params.GetNamedArray(L"items");
                    reminderDaemon.SyncSchedule(*db, arr);
                    count = static_cast<int>(arr.Size());
                } catch (...) {}
            }
            JsonObject out;
            out.Insert(L"count", JsonValue::CreateNumberValue(count));
            reply(out);
            return;
        }
        if (method == L"notify.send") {
            classpane::ToastPayload p;
            p.title = GetStr(params, L"title", L"Classpane 提醒");
            p.body = GetStr(params, L"body", L"");
            p.playSound = GetBool(params, L"playSound", true);
            p.targetType = GetStr(params, L"targetType", L"system");
            p.targetId = GetStr(params, L"targetId");
            p.iconKind = GetStr(params, L"iconKind");
            p.tag = GetStr(params, L"tag");
            p.includeTodoActions = GetBool(params, L"includeTodoActions", false);
            p.isOverdueFollowUp = GetBool(params, L"isOverdueFollowUp", false);
            SendNotificationUnified(p);
            reply(JsonValue::CreateBooleanValue(true));
            return;
        }
        if (method == L"file.pickTimetable") {
            reply(classpane::OpenTimetableFileDialog(hwnd));
            return;
        }
        if (method == L"file.saveText") {
            std::wstring title = GetStr(params, L"title", L"导出文件");
            std::wstring defaultName = GetStr(params, L"defaultName", L"export.txt");
            std::wstring filterLabel = GetStr(params, L"filterLabel", L"文本文件");
            std::wstring filterSpec = GetStr(params, L"filterSpec", L"*.txt");
            std::string utf8 = classpane::WideToUtf8(GetStr(params, L"content"));
            reply(classpane::SaveTextFileDialog(hwnd, title, defaultName, filterLabel, filterSpec, utf8));
            return;
        }
        if (method == L"backup.exportJson") {
            if (!db || !db->IsOpen()) {
                JsonObject err;
                err.Insert(L"cancelled", JsonValue::CreateBooleanValue(false));
                err.Insert(L"saved", JsonValue::CreateBooleanValue(false));
                err.Insert(L"error", JsonValue::CreateStringValue(L"本地数据库未打开，无法导出备份。"));
                reply(err);
                return;
            }
            JsonObject backup = db->ExportBackupObject();
            std::string jsonUtf8 = classpane::WideToUtf8(std::wstring(backup.Stringify()));
            reply(classpane::SaveTextFileDialog(
                hwnd,
                L"导出 Classpane 完整数据备份",
                L"Classpane_Backup.json",
                L"Classpane 备份文件 (*.json)",
                L"*.json",
                jsonUtf8));
            return;
        }
        if (method == L"backup.importJson") {
            JsonObject picked = classpane::OpenJsonFileDialog(hwnd);
            if (GetBool(picked, L"cancelled", true) || picked.HasKey(L"error")) {
                reply(picked);
                return;
            }
            std::wstring content = GetStr(picked, L"textContent");
            JsonObject snapshot{ nullptr };
            if (!JsonObject::TryParse(content, snapshot) || !snapshot) {
                JsonObject err;
                err.Insert(L"cancelled", JsonValue::CreateBooleanValue(false));
                err.Insert(L"imported", JsonValue::CreateBooleanValue(false));
                err.Insert(L"error", JsonValue::CreateStringValue(L"备份文件不是有效的 JSON 格式。"));
                reply(err);
                return;
            }
            bool ok = db && db->ImportSnapshot(snapshot);
            JsonObject out;
            out.Insert(L"cancelled", JsonValue::CreateBooleanValue(false));
            out.Insert(L"imported", JsonValue::CreateBooleanValue(ok));
            if (ok) {
                reminderDaemon.LoadFromDb(*db);
                JsonObject all = db->LoadAll();
                if (all.HasKey(L"settings")) {
                    try {
                        minimizeToTray = GetBool(all.GetNamedObject(L"settings"), L"minimizeToTrayOnClose", minimizeToTray);
                    } catch (...) {}
                }
                out.Insert(L"data", all);
            } else {
                out.Insert(L"error", JsonValue::CreateStringValue(L"备份文件缺少有效的 Classpane 数据或数据库写入失败。"));
            }
            reply(out);
            return;
        }
        if (method == L"ocr.recognizeFile") {
            std::wstring path = GetStr(params, L"path");
            SpawnOcrTask([this, id, path]() {
                auto ocrRes = classpane::RecognizeImageWithWindowsOcr(path);
                if (shuttingDown.load()) return;
                JsonObject resp;
                resp.Insert(L"id", JsonValue::CreateStringValue(id));
                resp.Insert(L"ok", JsonValue::CreateBooleanValue(true));
                resp.Insert(L"data", ocrRes);
                PostJsonObject(resp);
            });
            return;
        }
        if (method == L"ocr.recognizeBase64") {
            std::string b64 = classpane::WideToUtf8(GetStr(params, L"base64"));
            std::string ext = classpane::WideToUtf8(GetStr(params, L"ext", L".png"));
            SpawnOcrTask([this, id, b64 = std::move(b64), ext = std::move(ext)]() {
                auto ocrRes = classpane::RecognizeBase64ImageWithWindowsOcr(b64, ext);
                if (shuttingDown.load()) return;
                JsonObject resp;
                resp.Insert(L"id", JsonValue::CreateStringValue(id));
                resp.Insert(L"ok", JsonValue::CreateBooleanValue(true));
                resp.Insert(L"data", ocrRes);
                PostJsonObject(resp);
            });
            return;
        }
        if (method == L"app.openExternal") {
            std::wstring url = GetStr(params, L"url");
            bool opened = OpenExternalHttpsUrl(url);
            reply(JsonValue::CreateBooleanValue(opened));
            return;
        }
    }
};

AppHost* g_host = nullptr;

std::wstring GetExecutableDir() {
    wchar_t buf[MAX_PATH]{};
    GetModuleFileNameW(nullptr, buf, MAX_PATH);
    return std::filesystem::path(buf).parent_path().wstring();
}

std::wstring ResolveUiDistDir() {
    namespace fs = std::filesystem;
    fs::path exeDir(GetExecutableDir());

    std::vector<fs::path> candidates = {
        exeDir / L"ui",
        exeDir / L"dist",
        exeDir.parent_path().parent_path() / L"ui" / L"dist",
        exeDir.parent_path().parent_path().parent_path() / L"ui" / L"dist"
    };

    for (auto const& c : candidates) {
        if (fs::exists(c / L"index.html"))
            return fs::canonical(c).wstring();
    }
    return (exeDir / L"ui").wstring();
}

std::wstring ResolveDatabasePath() {
    wchar_t envBuf[MAX_PATH]{};
    if (GetEnvironmentVariableW(L"CLASSPANE_DB_PATH", envBuf, MAX_PATH) > 0) {
        return std::wstring(envBuf);
    }
    if (GetEnvironmentVariableW(L"UNITIME_DB_PATH", envBuf, MAX_PATH) > 0) {
        return std::wstring(envBuf);
    }
    PWSTR localAppData = nullptr;
    std::wstring base = L".";
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &localAppData)) && localAppData) {
        base = localAppData;
        CoTaskMemFree(localAppData);
    }
    namespace fs = std::filesystem;
    const fs::path newDir = fs::path(base) / L"Classpane";
    const fs::path newDb = newDir / L"classpane.db";
    const fs::path legacyDir = fs::path(base) / L"UniTime";
    const fs::path legacyDb = legacyDir / L"unitime_v2.db";

    // Seamlessly migrate legacy UniTime database on first launch of Classpane
    std::error_code ec;
    if (!fs::exists(newDb, ec) && fs::exists(legacyDb, ec)) {
        fs::create_directories(newDir, ec);
        if (fs::copy_file(legacyDb, newDb, fs::copy_options::skip_existing, ec)) {
            const fs::path legacyWal = legacyDir / L"unitime_v2.db-wal";
            const fs::path legacyShm = legacyDir / L"unitime_v2.db-shm";
            if (fs::exists(legacyWal, ec)) {
                fs::copy_file(legacyWal, newDir / L"classpane.db-wal", fs::copy_options::skip_existing, ec);
            }
            if (fs::exists(legacyShm, ec)) {
                fs::copy_file(legacyShm, newDir / L"classpane.db-shm", fs::copy_options::skip_existing, ec);
            }
        }
    }
    return newDb.wstring();
}

LRESULT CALLBACK MainWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    if (g_wmRestoreInstance != 0 && msg == g_wmRestoreInstance) {
        if (g_host) g_host->ShowAndRestore();
        return 0;
    }
    if (g_wmTaskbarCreated != 0 && msg == g_wmTaskbarCreated) {
        if (g_host) g_host->tray.Recreate(hwnd);
        return 0;
    }

    switch (msg) {
        case WM_NCCALCSIZE: {
            if (wParam == FALSE) {
                return 0;
            }
            auto* params = reinterpret_cast<NCCALCSIZE_PARAMS*>(lParam);
            UINT dpi = GetDpiForWindow(hwnd);
            if (dpi == 0) dpi = 96;
            int frameX = GetSystemMetricsForDpi(SM_CXSIZEFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
            int frameY = GetSystemMetricsForDpi(SM_CYSIZEFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
            if (IsZoomed(hwnd)) {
                params->rgrc[0].left += frameX;
                params->rgrc[0].top += frameY;
                params->rgrc[0].right -= frameX;
                params->rgrc[0].bottom -= frameY;
            } else {
                params->rgrc[0].left += frameX;
                params->rgrc[0].right -= frameX;
                params->rgrc[0].bottom -= frameY;
            }
            return 0;
        }
        case WM_NCACTIVATE: {
            return DefWindowProcW(hwnd, msg, wParam, -1);
        }
        case WM_ERASEBKGND: {
            RECT rc{};
            GetClientRect(hwnd, &rc);
            FillRect(reinterpret_cast<HDC>(wParam), &rc, static_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));
            return 1;
        }
        case WM_PAINT: {
            PAINTSTRUCT ps{};
            HDC hdc = BeginPaint(hwnd, &ps);
            FillRect(hdc, &ps.rcPaint, static_cast<HBRUSH>(GetStockObject(BLACK_BRUSH)));
            EndPaint(hwnd, &ps);
            return 0;
        }
        case WM_NCHITTEST: {
            POINT pt{ GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam) };
            RECT rc{};
            GetWindowRect(hwnd, &rc);
            UINT dpi = GetDpiForWindow(hwnd);
            if (dpi == 0) dpi = 96;
            int frameX = GetSystemMetricsForDpi(SM_CXSIZEFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
            int frameY = GetSystemMetricsForDpi(SM_CYSIZEFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
            bool left = pt.x < rc.left + frameX;
            bool right = pt.x >= rc.right - frameX;
            bool top = pt.y < rc.top + frameY;
            bool bottom = pt.y >= rc.bottom - frameY;
            if (top && left) return HTTOPLEFT;
            if (top && right) return HTTOPRIGHT;
            if (bottom && left) return HTBOTTOMLEFT;
            if (bottom && right) return HTBOTTOMRIGHT;
            if (left) return HTLEFT;
            if (right) return HTRIGHT;
            if (top) return HTTOP;
            if (bottom) return HTBOTTOM;
            return HTCLIENT;
        }
        case WM_GETMINMAXINFO: {
            auto* mmi = reinterpret_cast<MINMAXINFO*>(lParam);
            UINT dpi = GetDpiForWindow(hwnd);
            if (dpi == 0) dpi = GetDpiForSystem();
            if (dpi == 0) dpi = 96;

            HMONITOR mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            MONITORINFO mi{};
            mi.cbSize = sizeof(mi);
            RECT work{};
            if (GetMonitorInfoW(mon, &mi)) {
                work = mi.rcWork;
            } else {
                SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
            }
            int workW = work.right - work.left;
            int workH = work.bottom - work.top;
            mmi->ptMinTrackSize.x = std::min(MulDiv(1040, static_cast<int>(dpi), 96), std::max(720, workW - 32));
            mmi->ptMinTrackSize.y = std::min(MulDiv(660, static_cast<int>(dpi), 96), std::max(520, workH - 32));
            return 0;
        }
        case WM_SIZE: {
            if (g_host && g_host->controller) {
                RECT bounds{};
                GetClientRect(hwnd, &bounds);
                g_host->controller->put_Bounds(bounds);
                int curMax = IsZoomed(hwnd) ? 1 : 0;
                if (curMax != g_host->lastMaximized) {
                    g_host->lastMaximized = curMax;
                    JsonObject ev;
                    ev.Insert(L"event", JsonValue::CreateStringValue(L"window.maximizedChanged"));
                    ev.Insert(L"maximized", JsonValue::CreateBooleanValue(curMax == 1));
                    g_host->PostJsonObject(ev);
                }
            }
            return 0;
        }
        case WM_APP_BEGIN_DRAG: {
            ReleaseCapture();
            SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION, 0);
            return 0;
        }
        case WM_POST_JSON_TO_UI: {
            std::unique_ptr<std::wstring> payload(reinterpret_cast<std::wstring*>(lParam));
            if (g_host && g_host->webview && payload && !g_host->shuttingDown.load()) {
                g_host->webview->PostWebMessageAsJson(payload->c_str());
            }
            return 0;
        }
        case WM_EXITSIZEMOVE: {
            if (g_host && g_host->activeSystemGlass) {
                g_host->NotifyBackdropLuminance(false);
            }
            return 0;
        }
        case WM_ACTIVATE: {
            if (LOWORD(wParam) != WA_INACTIVE && g_host && g_host->activeSystemGlass) {
                g_host->NotifyBackdropLuminance(false);
            }
            break;
        }
        case WM_SETTINGCHANGE: {
            if (lParam && _wcsicmp(reinterpret_cast<LPCWSTR>(lParam), L"ImmersiveColorSet") == 0) {
                if (g_host && g_host->webview) {
                    JsonObject ev;
                    ev.Insert(L"event", JsonValue::CreateStringValue(L"system.themeChanged"));
                    ev.Insert(L"isWindowsDark", JsonValue::CreateBooleanValue(classpane::TrayNotify::IsWindowsDarkTheme()));
                    g_host->PostJsonObject(ev);
                }
            } else if (wParam == SPI_SETDESKWALLPAPER) {
                if (g_host && g_host->activeSystemGlass) {
                    g_host->RefreshWallpaperLuminanceCache(true);
                    g_host->NotifyBackdropLuminance(true);
                }
            }
            break;
        }
        case WM_TIMER: {
            if (wParam == kTimerReminderTick && g_host && g_host->db) {
                bool todosMutated = false;
                auto fired = g_host->reminderDaemon.Tick(*g_host->db, g_host->toastNotify, g_host->tray, &todosMutated);
                if (!fired.empty() && !g_host->isSuspended && g_host->webview) {
                    JsonArray arr;
                    for (auto const& item : fired) {
                        JsonObject o;
                        o.Insert(L"key", JsonValue::CreateStringValue(item.key));
                        o.Insert(L"title", JsonValue::CreateStringValue(item.title));
                        o.Insert(L"body", JsonValue::CreateStringValue(item.body));
                        if (!item.targetType.empty()) o.Insert(L"targetType", JsonValue::CreateStringValue(item.targetType));
                        if (!item.targetId.empty()) o.Insert(L"targetId", JsonValue::CreateStringValue(item.targetId));
                        o.Insert(L"isOverdueFollowUp", JsonValue::CreateBooleanValue(item.isOverdueFollowUp));
                        o.Insert(L"followUpIndex", JsonValue::CreateNumberValue(item.followUpIndex));
                        arr.Append(o);
                    }
                    JsonObject ev;
                    ev.Insert(L"event", JsonValue::CreateStringValue(L"reminders.fired"));
                    ev.Insert(L"items", arr);
                    g_host->PostJsonObject(ev);
                }
                if (todosMutated) {
                    g_host->PushTodoSync();
                }
                return 0;
            }
            return 0;
        }
        case classpane::WM_APP_TOAST_ACTION: {
            std::unique_ptr<std::wstring> rawArgs(reinterpret_cast<std::wstring*>(lParam));
            if (!g_host) return 0;
            auto params = ParseQueryParams(rawArgs ? *rawArgs : L"");
            auto getParam = [&](const std::wstring& k, const std::wstring& def = L"") -> std::wstring {
                auto it = params.find(k);
                return it != params.end() ? it->second : def;
            };
            const std::wstring action = getParam(L"action", L"open");
            if (action == L"complete") {
                const std::wstring todoId = getParam(L"todoId");
                if (todoId == L"__test__") {
                    g_host->toastNotify.DismissToast(L"todo___test__", L"classpane_todo");
                    if (!g_host->isSuspended && g_host->webview && g_host->isHydrated) {
                        JsonObject ev;
                        ev.Insert(L"event", JsonValue::CreateStringValue(L"toast.testAction"));
                        ev.Insert(L"action", JsonValue::CreateStringValue(L"complete"));
                        g_host->PostJsonObject(ev);
                    }
                } else if (!todoId.empty() && g_host->db) {
                    std::wstring completedTitle;
                    if (g_host->db->CompleteTodoById(todoId, &completedTitle)) {
                        g_host->reminderDaemon.CancelTarget(*g_host->db, todoId);
                        g_host->toastNotify.DismissToast(L"todo_" + todoId, L"classpane_todo");
                        g_host->PushTodoSync(completedTitle.empty() ? L"已在系统通知中完成待办" : (L"已完成待办：" + completedTitle));
                    }
                }
            } else if (action == L"snooze") {
                const std::wstring todoId = getParam(L"todoId");
                int mins = 10;
                try {
                    auto mStr = getParam(L"mins", L"10");
                    if (!mStr.empty()) mins = std::clamp(std::stoi(mStr), 1, 1440);
                } catch (...) {}
                if (todoId == L"__test__") {
                    g_host->toastNotify.DismissToast(L"todo___test__", L"classpane_todo");
                    if (!g_host->isSuspended && g_host->webview && g_host->isHydrated) {
                        JsonObject ev;
                        ev.Insert(L"event", JsonValue::CreateStringValue(L"toast.testAction"));
                        ev.Insert(L"action", JsonValue::CreateStringValue(L"snooze"));
                        ev.Insert(L"minutes", JsonValue::CreateNumberValue(mins));
                        g_host->PostJsonObject(ev);
                    }
                } else if (!todoId.empty() && g_host->db) {
                    std::wstring title, body;
                    int remRepeats = 0, intervalMins = 10, startIdx = 1;
                    bool playSound = true;
                    if (g_host->db->SnoozeTodoById(todoId, mins, &title, &body, &remRepeats, &intervalMins, &playSound, &startIdx)) {
                        g_host->reminderDaemon.RescheduleSnoozedTodo(
                            *g_host->db, todoId, title, body, mins, playSound, remRepeats, intervalMins, startIdx);
                        g_host->toastNotify.DismissToast(L"todo_" + todoId, L"classpane_todo");
                        g_host->PushTodoSync(L"已推迟 " + std::to_wstring(mins) + L" 分钟：" + title);
                    }
                }
            } else {
                const std::wstring targetType = getParam(L"targetType");
                const std::wstring targetId = getParam(L"targetId");
                g_host->ShowAndRestore();
                if (targetType == L"todo" && !targetId.empty() && targetId != L"__test__" && g_host->webview) {
                    JsonObject ev;
                    ev.Insert(L"event", JsonValue::CreateStringValue(L"toast.focusTodo"));
                    ev.Insert(L"todoId", JsonValue::CreateStringValue(targetId));
                    g_host->PostJsonObject(ev);
                }
            }
            return 0;
        }
        case classpane::WM_TRAY_ICON: {
            if (lParam == WM_LBUTTONDBLCLK || lParam == WM_LBUTTONUP) {
                if (g_host) g_host->ShowAndRestore();
            } else if (lParam == WM_RBUTTONUP || lParam == WM_CONTEXTMENU) {
                if (g_host) g_host->tray.ShowContextMenu(hwnd);
            }
            return 0;
        }
        case WM_COMMAND: {
            if (!g_host) break;
            switch (LOWORD(wParam)) {
                case classpane::ID_TRAY_OPEN: g_host->ShowAndRestore(); return 0;
                case classpane::ID_TRAY_NEW_NOTE: g_host->ShowAndRestore(L"tray.newNote"); return 0;
                case classpane::ID_TRAY_IMPORT: g_host->ShowAndRestore(L"tray.openImport"); return 0;
                case classpane::ID_TRAY_EXIT:
                    g_host->forceClosing = true;
                    DestroyWindow(hwnd);
                    return 0;
            }
            break;
        }
        case WM_CLOSE: {
            if (g_host && !g_host->forceClosing && g_host->minimizeToTray) {
                ShowWindow(hwnd, SW_HIDE);
                g_host->SuspendWebViewIfHidden(true);
                if (!g_host->shownTrayHint) {
                    g_host->shownTrayHint = true;
                    classpane::ToastPayload hint;
                    hint.title = L"Classpane 已最小化到托盘";
                    hint.body = L"渲染视图已进入低功耗挂起模式，原生后台提醒将继续运行。";
                    hint.playSound = false;
                    hint.targetType = L"system";
                    hint.iconKind = L"system";
                    hint.tag = L"tray_minimized_hint";
                    g_host->SendNotificationUnified(hint);
                }
                return 0;
            }
            DestroyWindow(hwnd);
            return 0;
        }
        case WM_DESTROY: {
            KillTimer(hwnd, kTimerReminderTick);
            MSG pendingMsg{};
            while (PeekMessageW(&pendingMsg, hwnd, WM_POST_JSON_TO_UI, WM_POST_JSON_TO_UI, PM_REMOVE)) {
                delete reinterpret_cast<std::wstring*>(pendingMsg.lParam);
            }
            while (PeekMessageW(&pendingMsg, hwnd, classpane::WM_APP_TOAST_ACTION, classpane::WM_APP_TOAST_ACTION, PM_REMOVE)) {
                delete reinterpret_cast<std::wstring*>(pendingMsg.lParam);
            }
            if (g_host) {
                g_host->shuttingDown.store(true);
                g_host->toastNotify.Shutdown();
                g_host->tray.Shutdown();
            }
            PostQuitMessage(0);
            return 0;
        }
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

void InitializeWebView2(AppHost* host) {
    PWSTR localAppData = nullptr;
    std::wstring userDataDir = L"ClasspaneWebView2";
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &localAppData)) && localAppData) {
        userDataDir = (std::filesystem::path(localAppData) / L"Classpane" / L"WebView2Data").wstring();
        CoTaskMemFree(localAppData);
    }

    SetEnvironmentVariableW(L"WEBVIEW2_DEFAULT_BACKGROUND_COLOR", L"00000000");

    HRESULT envHr = CreateCoreWebView2EnvironmentWithOptions(
        nullptr,
        userDataDir.c_str(),
        nullptr,
        Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [host](HRESULT result, ICoreWebView2Environment* env) -> HRESULT {
                if (FAILED(result) || !env) {
                    ShowWebView2FatalError(host->hwnd, result);
                    return result;
                }

                env->CreateCoreWebView2Controller(
                    host->hwnd,
                    Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                        [host](HRESULT ctrlResult, ICoreWebView2Controller* ctrl) -> HRESULT {
                            if (FAILED(ctrlResult) || !ctrl) {
                                ShowWebView2FatalError(host->hwnd, ctrlResult);
                                return ctrlResult;
                            }
                            host->controller = ctrl;
                            host->controller->get_CoreWebView2(&host->webview);

                            ComPtr<ICoreWebView2Settings> settings;
                            if (SUCCEEDED(host->webview->get_Settings(&settings))) {
                                settings->put_IsScriptEnabled(TRUE);
                                settings->put_IsWebMessageEnabled(TRUE);
                                settings->put_AreDefaultContextMenusEnabled(FALSE);
                                settings->put_AreDevToolsEnabled(FALSE);
                                settings->put_IsStatusBarEnabled(FALSE);
                                settings->put_IsZoomControlEnabled(FALSE);
                            }

                            RECT bounds{};
                            GetClientRect(host->hwnd, &bounds);
                            host->controller->put_Bounds(bounds);
                            host->ApplyDwmBackdrop(classpane::TrayNotify::IsWindowsDarkTheme(), 0, false);

                            host->webview->add_WebMessageReceived(
                                Callback<ICoreWebView2WebMessageReceivedEventHandler>(
                                    [host](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
                                        LPWSTR raw = nullptr;
                                        if (SUCCEEDED(args->get_WebMessageAsJson(&raw)) && raw) {
                                            host->HandleWebMessage(raw);
                                            CoTaskMemFree(raw);
                                        }
                                        return S_OK;
                                    }).Get(),
                                nullptr);

                            host->webview->add_NewWindowRequested(
                                Callback<ICoreWebView2NewWindowRequestedEventHandler>(
                                    [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
                                        if (args) {
                                            args->put_Handled(TRUE);
                                            LPWSTR rawUri = nullptr;
                                            if (SUCCEEDED(args->get_Uri(&rawUri)) && rawUri) {
                                                OpenExternalHttpsUrl(rawUri);
                                                CoTaskMemFree(rawUri);
                                            }
                                        }
                                        return S_OK;
                                    }).Get(),
                                nullptr);

                            ComPtr<ICoreWebView2_3> wv3;
                            if (SUCCEEDED(host->webview.As(&wv3))) {
                                std::wstring distDir = ResolveUiDistDir();
                                wv3->SetVirtualHostNameToFolderMapping(
                                    L"classpane.local",
                                    distDir.c_str(),
                                    COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW);
                                host->webview->Navigate(L"https://classpane.local/index.html");
                            }
                            return S_OK;
                        }).Get());
                return S_OK;
            }).Get());

    if (FAILED(envHr)) {
        ShowWebView2FatalError(host->hwnd, envHr);
    }
}

} // namespace

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE, PWSTR lpCmdLine, int nCmdShow) {
    HANDLE instanceMutex = CreateMutexW(nullptr, TRUE, L"Local\\Classpane_SingleInstance_v1");
    if (instanceMutex && GetLastError() == ERROR_ALREADY_EXISTS) {
        UINT restoreMsg = RegisterWindowMessageW(L"Classpane_RestoreInstance_v1");
        if (HWND existing = FindWindowW(L"ClasspaneGlassMainWindow", nullptr)) {
            PostMessageW(existing, restoreMsg, 0, 0);
        }
        CloseHandle(instanceMutex);
        return 0;
    }

    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    winrt::init_apartment(winrt::apartment_type::single_threaded);
    classpane::ToastNotify::InitializeProcessAumid();

    Gdiplus::GdiplusStartupInput gdipInput;
    ULONG_PTR gdipToken = 0;
    Gdiplus::GdiplusStartup(&gdipToken, &gdipInput, nullptr);

    g_wmTaskbarCreated = RegisterWindowMessageW(L"TaskbarCreated");
    g_wmRestoreInstance = RegisterWindowMessageW(L"Classpane_RestoreInstance_v1");

    AppHost host;
    g_host = &host;
    host.db = std::make_unique<classpane::DbStore>(ResolveDatabasePath());
    if (host.db && host.db->IsOpen()) {
        host.reminderDaemon.LoadFromDb(*host.db);
    }

    HICON appIcon = static_cast<HICON>(LoadImageW(
        hInstance, MAKEINTRESOURCEW(IDI_APP_ICON), IMAGE_ICON, 0, 0, LR_DEFAULTSIZE | LR_SHARED));

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = MainWndProc;
    wc.hInstance = hInstance;
    wc.hIcon = appIcon;
    wc.hIconSm = appIcon;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = static_cast<HBRUSH>(GetStockObject(BLACK_BRUSH));
    wc.lpszClassName = L"ClasspaneGlassMainWindow";
    RegisterClassExW(&wc);

    RECT work{};
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
    int workW = work.right - work.left;
    int workH = work.bottom - work.top;
    UINT sysDpi = GetDpiForSystem();
    if (sysDpi == 0) sysDpi = 96;
    int winW = std::min(MulDiv(1340, static_cast<int>(sysDpi), 96), workW - 48);
    int winH = std::min(MulDiv(840, static_cast<int>(sysDpi), 96), workH - 48);
    int posX = work.left + (workW - winW) / 2;
    int posY = work.top + (workH - winH) / 2;

    host.hwnd = CreateWindowExW(
        WS_EX_APPWINDOW,
        wc.lpszClassName,
        L"Classpane",
        WS_OVERLAPPED | WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_CLIPCHILDREN,
        posX, posY, winW, winH,
        nullptr, nullptr, hInstance, nullptr);

    host.tray.Initialize(host.hwnd);
    if (auto icon = host.tray.GetAppIcon()) {
        SendMessageW(host.hwnd, WM_SETICON, ICON_BIG, reinterpret_cast<LPARAM>(icon));
        SendMessageW(host.hwnd, WM_SETICON, ICON_SMALL, reinterpret_cast<LPARAM>(icon));
    }
    host.toastNotify.Initialize(host.hwnd, host.tray.GetAppIcon());

    SetWindowPos(
        host.hwnd, nullptr, 0, 0, 0, 0,
        SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);

    host.ApplyDwmBackdrop(classpane::TrayNotify::IsWindowsDarkTheme(), 0, false);

    std::wstring cmdLine = lpCmdLine ? lpCmdLine : L"";
    host.startMinimized =
        cmdLine.find(L"--minimized") != std::wstring::npos ||
        cmdLine.find(L"--toast-activated") != std::wstring::npos;
    if (!host.startMinimized) {
        ShowWindow(host.hwnd, nCmdShow);
        UpdateWindow(host.hwnd);
    }

    SetTimer(host.hwnd, kTimerReminderTick, 15000, nullptr);
    InitializeWebView2(&host);

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    host.ShutdownWorkers();
    g_host = nullptr;
    Gdiplus::GdiplusShutdown(gdipToken);
    winrt::uninit_apartment();
    if (instanceMutex) CloseHandle(instanceMutex);
    return static_cast<int>(msg.wParam);
}
