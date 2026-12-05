#include "secret_store.hpp"
#include <windows.h>
#include <wincrypt.h>

namespace classpane {

namespace {
constexpr const char* kDpapiPrefix = "dpapi:";
constexpr size_t kDpapiPrefixLen = 6;
} // namespace

std::string Base64EncodeBytes(const uint8_t* data, size_t len) {
    static constexpr char kChars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if (!data || len == 0) return {};
    std::string out;
    out.reserve(((len + 2) / 3) * 4);
    int val = 0;
    int valb = -6;
    for (size_t i = 0; i < len; ++i) {
        val = (val << 8) + data[i];
        valb += 8;
        while (valb >= 0) {
            out.push_back(kChars[(val >> valb) & 0x3F]);
            valb -= 6;
        }
    }
    if (valb > -6) out.push_back(kChars[((val << 8) >> (valb + 8)) & 0x3F]);
    while (out.size() % 4) out.push_back('=');
    return out;
}

std::vector<uint8_t> Base64DecodeString(const std::string& input) {
    static constexpr int T[256] = {
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-1,-1,-1,
        -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
        -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1
    };
    std::vector<uint8_t> out;
    out.reserve((input.size() * 3) / 4);
    int val = 0;
    int valb = -8;
    for (unsigned char c : input) {
        if (T[c] == -1) continue;
        val = (val << 6) + T[c];
        valb += 6;
        if (valb >= 0) {
            out.push_back(static_cast<uint8_t>((val >> valb) & 0xFF));
            valb -= 8;
        }
    }
    return out;
}

std::string ProtectSecretUtf8(const std::string& plainUtf8) {
    if (plainUtf8.empty()) return {};
    if (plainUtf8.rfind(kDpapiPrefix, 0) == 0) return plainUtf8;

    DATA_BLOB inBlob{};
    inBlob.cbData = static_cast<DWORD>(plainUtf8.size());
    inBlob.pbData = reinterpret_cast<BYTE*>(const_cast<char*>(plainUtf8.data()));

    DATA_BLOB outBlob{};
    if (!CryptProtectData(&inBlob, L"ClasspaneSecret", nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &outBlob)) {
        return plainUtf8;
    }

    std::string encoded = std::string(kDpapiPrefix) + Base64EncodeBytes(outBlob.pbData, outBlob.cbData);
    LocalFree(outBlob.pbData);
    return encoded;
}

std::string UnprotectSecretUtf8(const std::string& stored, bool* wasPlaintext) {
    if (wasPlaintext) *wasPlaintext = false;
    if (stored.empty()) return {};
    if (stored.rfind(kDpapiPrefix, 0) != 0) {
        if (wasPlaintext) *wasPlaintext = true;
        return stored;
    }

    std::vector<uint8_t> cipher = Base64DecodeString(stored.substr(kDpapiPrefixLen));
    if (cipher.empty()) return {};

    DATA_BLOB inBlob{};
    inBlob.cbData = static_cast<DWORD>(cipher.size());
    inBlob.pbData = cipher.data();

    DATA_BLOB outBlob{};
    if (!CryptUnprotectData(&inBlob, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &outBlob)) {
        return {};
    }

    std::string plain(reinterpret_cast<const char*>(outBlob.pbData), outBlob.cbData);
    SecureZeroMemory(outBlob.pbData, outBlob.cbData);
    LocalFree(outBlob.pbData);
    return plain;
}

} // namespace classpane
