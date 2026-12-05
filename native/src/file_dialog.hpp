#pragma once
#include <windows.h>
#include <string>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Data.Json.h>

namespace classpane {

winrt::Windows::Data::Json::JsonObject OpenTimetableFileDialog(HWND owner);
winrt::Windows::Data::Json::JsonObject OpenJsonFileDialog(HWND owner);
winrt::Windows::Data::Json::JsonObject SaveTextFileDialog(
    HWND owner,
    const std::wstring& title,
    const std::wstring& defaultName,
    const std::wstring& filterLabel,
    const std::wstring& filterSpec,
    const std::string& utf8Content);

} // namespace classpane
