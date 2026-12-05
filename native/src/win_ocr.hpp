#pragma once
#include <string>
#include <winrt/Windows.Data.Json.h>

namespace classpane {

bool IsWindowsOcrAvailable();
winrt::Windows::Data::Json::JsonObject RecognizeImageWithWindowsOcr(const std::wstring& imagePath);
winrt::Windows::Data::Json::JsonObject RecognizeBase64ImageWithWindowsOcr(const std::string& base64Data, const std::string& ext);

} // namespace classpane
