#include "file_dialog.hpp"
#include "db_store.hpp"
#include "secret_store.hpp"

#include <shobjidl.h>
#include <wrl/client.h>
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <vector>

namespace classpane {

using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValue;

namespace {

constexpr uintmax_t kMaxImageBytes = 20ULL * 1024 * 1024;
constexpr uintmax_t kMaxTextOrTableBytes = 10ULL * 1024 * 1024;

std::wstring ReadSmartTextWide(const std::vector<uint8_t>& bytes) {
    if (bytes.empty()) return {};
    size_t offset = 0;
    if (bytes.size() >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF) offset = 3;

    const char* raw = reinterpret_cast<const char*>(bytes.data() + offset);
    int len = static_cast<int>(bytes.size() - offset);

    int wideLen = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, raw, len, nullptr, 0);
    if (wideLen > 0) {
        std::wstring w(wideLen, L'\0');
        MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, raw, len, w.data(), wideLen);
        return w;
    }

    UINT cp = 54936; // GB18030
    wideLen = MultiByteToWideChar(cp, 0, raw, len, nullptr, 0);
    if (wideLen <= 0) {
        cp = 936; // GBK
        wideLen = MultiByteToWideChar(cp, 0, raw, len, nullptr, 0);
    }
    if (wideLen <= 0) return {};

    std::wstring wide(wideLen, L'\0');
    MultiByteToWideChar(cp, 0, raw, len, wide.data(), wideLen);
    return wide;
}

JsonObject MakeCancelled() {
    JsonObject obj;
    obj.Insert(L"cancelled", JsonValue::CreateBooleanValue(true));
    return obj;
}

JsonObject MakeFileError(const std::wstring& errMsg) {
    JsonObject obj;
    obj.Insert(L"cancelled", JsonValue::CreateBooleanValue(false));
    obj.Insert(L"error", JsonValue::CreateStringValue(errMsg));
    return obj;
}

bool ReadFileBytesBounded(const std::filesystem::path& p, uintmax_t maxBytes, std::vector<uint8_t>& out, std::wstring& errMsg) {
    std::error_code ec;
    uintmax_t sz = std::filesystem::file_size(p, ec);
    if (ec) {
        errMsg = L"无法读取所选文件信息，请检查文件是否存在。";
        return false;
    }
    if (sz > maxBytes) {
        errMsg = (maxBytes == kMaxImageBytes)
            ? L"图片文件超过 20MB 大小限制，请裁剪或压缩后再试。"
            : L"文件超过 10MB 大小限制，请选择有效课表或备份文件。";
        return false;
    }

    std::ifstream ifs(p, std::ios::binary);
    if (!ifs.is_open()) {
        errMsg = L"无法打开所选文件，请检查文件权限或是否被其他程序占用。";
        return false;
    }

    out.resize(static_cast<size_t>(sz));
    if (sz > 0) {
        ifs.read(reinterpret_cast<char*>(out.data()), static_cast<std::streamsize>(sz));
        if (!ifs) {
            errMsg = L"读取文件内容失败。";
            return false;
        }
    }
    return true;
}

} // namespace

JsonObject OpenTimetableFileDialog(HWND owner) {
    Microsoft::WRL::ComPtr<IFileOpenDialog> dlg;
    if (FAILED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dlg)))) {
        return MakeCancelled();
    }

    COMDLG_FILTERSPEC filters[] = {
        {L"支持的课表文件与截图", L"*.png;*.jpg;*.jpeg;*.bmp;*.webp;*.xlsx;*.csv;*.tsv;*.ics;*.html;*.htm;*.json;*.wakeup_schedule;*.txt"},
        {L"课表图片截图 (离线 OCR)", L"*.png;*.jpg;*.jpeg;*.bmp;*.webp"},
        {L"Excel / CSV / 日历", L"*.xlsx;*.csv;*.tsv;*.ics"},
        {L"教务网页 / WakeUp / 文本", L"*.html;*.htm;*.json;*.wakeup_schedule;*.txt"},
        {L"所有文件", L"*.*"}
    };
    dlg->SetFileTypes(ARRAYSIZE(filters), filters);
    dlg->SetTitle(L"选择大学课程表文件或截图");

    if (FAILED(dlg->Show(owner))) return MakeCancelled();

    Microsoft::WRL::ComPtr<IShellItem> item;
    if (FAILED(dlg->GetResult(&item))) return MakeCancelled();

    PWSTR rawPath = nullptr;
    if (FAILED(item->GetDisplayName(SIGDN_FILESYSPATH, &rawPath)) || !rawPath) return MakeCancelled();

    std::wstring wpath(rawPath);
    CoTaskMemFree(rawPath);

    std::filesystem::path p(wpath);
    std::wstring wext = p.extension().wstring();
    std::transform(wext.begin(), wext.end(), wext.begin(), ::towlower);

    bool isImage = (wext == L".png" || wext == L".jpg" || wext == L".jpeg" || wext == L".bmp" || wext == L".webp" || wext == L".tif" || wext == L".tiff");
    bool isBinary = isImage || wext == L".xlsx";

    std::vector<uint8_t> bytes;
    std::wstring errMsg;
    if (!ReadFileBytesBounded(p, isImage ? kMaxImageBytes : kMaxTextOrTableBytes, bytes, errMsg)) {
        return MakeFileError(errMsg);
    }

    JsonObject res;
    res.Insert(L"cancelled", JsonValue::CreateBooleanValue(false));
    res.Insert(L"path", JsonValue::CreateStringValue(wpath));
    res.Insert(L"name", JsonValue::CreateStringValue(p.filename().wstring()));
    res.Insert(L"ext", JsonValue::CreateStringValue(wext));
    res.Insert(L"isImage", JsonValue::CreateBooleanValue(isImage));
    res.Insert(L"base64Content", JsonValue::CreateStringValue(isBinary ? Utf8ToWide(Base64EncodeBytes(bytes.data(), bytes.size())) : L""));
    res.Insert(L"textContent", JsonValue::CreateStringValue(isBinary ? L"" : ReadSmartTextWide(bytes)));
    return res;
}

JsonObject OpenJsonFileDialog(HWND owner) {
    Microsoft::WRL::ComPtr<IFileOpenDialog> dlg;
    if (FAILED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dlg)))) {
        return MakeCancelled();
    }

    COMDLG_FILTERSPEC filters[] = {
        {L"Classpane 备份文件 (*.json)", L"*.json"},
        {L"所有文件", L"*.*"}
    };
    dlg->SetFileTypes(ARRAYSIZE(filters), filters);
    dlg->SetTitle(L"选择 Classpane 数据备份文件");

    if (FAILED(dlg->Show(owner))) return MakeCancelled();

    Microsoft::WRL::ComPtr<IShellItem> item;
    if (FAILED(dlg->GetResult(&item))) return MakeCancelled();

    PWSTR rawPath = nullptr;
    if (FAILED(item->GetDisplayName(SIGDN_FILESYSPATH, &rawPath)) || !rawPath) return MakeCancelled();

    std::wstring wpath(rawPath);
    CoTaskMemFree(rawPath);

    std::vector<uint8_t> bytes;
    std::wstring errMsg;
    if (!ReadFileBytesBounded(std::filesystem::path(wpath), kMaxTextOrTableBytes, bytes, errMsg)) {
        return MakeFileError(errMsg);
    }

    JsonObject res;
    res.Insert(L"cancelled", JsonValue::CreateBooleanValue(false));
    res.Insert(L"path", JsonValue::CreateStringValue(wpath));
    res.Insert(L"textContent", JsonValue::CreateStringValue(ReadSmartTextWide(bytes)));
    return res;
}

JsonObject SaveTextFileDialog(
    HWND owner,
    const std::wstring& title,
    const std::wstring& defaultName,
    const std::wstring& filterLabel,
    const std::wstring& filterSpec,
    const std::string& utf8Content) {
    Microsoft::WRL::ComPtr<IFileSaveDialog> dlg;
    if (FAILED(CoCreateInstance(CLSID_FileSaveDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&dlg)))) {
        return MakeCancelled();
    }

    COMDLG_FILTERSPEC filters[] = {
        {filterLabel.c_str(), filterSpec.c_str()},
        {L"所有文件", L"*.*"}
    };
    dlg->SetFileTypes(ARRAYSIZE(filters), filters);
    dlg->SetTitle(title.c_str());
    dlg->SetFileName(defaultName.c_str());

    std::wstring ext = std::filesystem::path(defaultName).extension().wstring();
    if (!ext.empty() && ext[0] == L'.') {
        dlg->SetDefaultExtension(ext.substr(1).c_str());
    }

    if (FAILED(dlg->Show(owner))) return MakeCancelled();

    Microsoft::WRL::ComPtr<IShellItem> item;
    if (FAILED(dlg->GetResult(&item))) return MakeCancelled();

    PWSTR rawPath = nullptr;
    if (FAILED(item->GetDisplayName(SIGDN_FILESYSPATH, &rawPath)) || !rawPath) return MakeCancelled();

    std::wstring wpath(rawPath);
    CoTaskMemFree(rawPath);

    std::ofstream ofs(std::filesystem::path(wpath), std::ios::binary | std::ios::trunc);
    if (!ofs.is_open()) {
        JsonObject err = MakeFileError(L"无法写入目标文件，请检查路径权限。");
        err.Insert(L"saved", JsonValue::CreateBooleanValue(false));
        return err;
    }
    ofs.write(utf8Content.data(), static_cast<std::streamsize>(utf8Content.size()));
    ofs.flush();
    if (ofs.fail()) {
        JsonObject err = MakeFileError(L"写入文件失败。");
        err.Insert(L"saved", JsonValue::CreateBooleanValue(false));
        return err;
    }

    JsonObject res;
    res.Insert(L"cancelled", JsonValue::CreateBooleanValue(false));
    res.Insert(L"saved", JsonValue::CreateBooleanValue(true));
    res.Insert(L"path", JsonValue::CreateStringValue(wpath));
    return res;
}

} // namespace classpane
