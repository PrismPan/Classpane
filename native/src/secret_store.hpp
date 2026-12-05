#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace classpane {

std::string Base64EncodeBytes(const uint8_t* data, size_t len);
std::vector<uint8_t> Base64DecodeString(const std::string& input);

// Protects sensitive UTF-8 strings using Windows DPAPI (CurrentUser scope).
// Prefixes encrypted payloads with "dpapi:". Empty strings remain empty.
std::string ProtectSecretUtf8(const std::string& plainUtf8);

// Unprotects "dpapi:" payloads. If the stored value is legacy plaintext,
// returns it unchanged and sets *wasPlaintext = true so callers can upgrade it in place.
std::string UnprotectSecretUtf8(const std::string& stored, bool* wasPlaintext = nullptr);

} // namespace classpane
