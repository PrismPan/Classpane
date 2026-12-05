#include "win_ocr.hpp"
#include "db_store.hpp"
#include "secret_store.hpp"

#include <windows.h>
#include <objbase.h>
#include <objidl.h>
#include <gdiplus.h>
#include <robuffer.h>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <fstream>
#include <filesystem>
#include <vector>

#include <winrt/Windows.Data.Json.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Globalization.h>
#include <winrt/Windows.Graphics.Imaging.h>
#include <winrt/Windows.Media.Ocr.h>
#include <winrt/Windows.Storage.Streams.h>

namespace classpane {

using namespace winrt;
using namespace winrt::Windows::Data::Json;
using namespace winrt::Windows::Globalization;
using namespace winrt::Windows::Graphics::Imaging;
using namespace winrt::Windows::Media::Ocr;
using namespace winrt::Windows::Storage::Streams;

namespace {

OcrEngine SelectBestEngine() {
    auto langs = OcrEngine::AvailableRecognizerLanguages();
    Language best{ nullptr };
    for (auto const& lang : langs) {
        std::wstring tag(lang.LanguageTag());
        if (tag.rfind(L"zh-Hans", 0) == 0) { best = lang; break; }
        if (!best && tag.rfind(L"zh", 0) == 0) best = lang;
    }
    if (!best && langs.Size() > 0) best = langs.GetAt(0);
    if (best) {
        if (auto eng = OcrEngine::TryCreateFromLanguage(best)) return eng;
    }
    return OcrEngine::TryCreateFromUserProfileLanguages();
}

bool IsCjkChar(wchar_t ch) {
    return ch >= 0x4E00 && ch <= 0x9FFF;
}

std::wstring SanitizeImageExt(const std::string& ext) {
    std::string lower;
    lower.reserve(ext.size() + 1);
    if (!ext.empty() && ext[0] != '.') lower.push_back('.');
    for (unsigned char c : ext) {
        lower.push_back(static_cast<char>(std::tolower(c)));
    }
    if (lower == ".png" || lower == ".jpg" || lower == ".jpeg" ||
        lower == ".bmp" || lower == ".webp" || lower == ".tif" || lower == ".tiff") {
        return Utf8ToWide(lower);
    }
    return L".png";
}

std::wstring MakeUniqueTempSuffix() {
    GUID guid{};
    if (SUCCEEDED(CoCreateGuid(&guid))) {
        wchar_t buf[64]{};
        if (StringFromGUID2(guid, buf, 64) > 0) {
            std::wstring out;
            for (wchar_t ch : std::wstring(buf)) {
                if (iswalnum(ch)) out.push_back(ch);
            }
            if (!out.empty()) return out;
        }
    }
    return std::to_wstring(GetTickCount64());
}

} // namespace

bool IsWindowsOcrAvailable() {
    try {
        return OcrEngine::AvailableRecognizerLanguages().Size() > 0;
    } catch (...) {
        return false;
    }
}

JsonObject RecognizeImageWithWindowsOcr(const std::wstring& imagePath) {
    JsonObject res;
    res.Insert(L"imageWidth", JsonValue::CreateNumberValue(0));
    res.Insert(L"imageHeight", JsonValue::CreateNumberValue(0));
    res.Insert(L"engineName", JsonValue::CreateStringValue(L"Windows 原生离线 OCR"));
    res.Insert(L"fullText", JsonValue::CreateStringValue(L""));
    res.Insert(L"lines", JsonArray());
    res.Insert(L"errorMessage", JsonValue::CreateNullValue());

    try {
        auto engine = SelectBestEngine();
        if (!engine) {
            res.Insert(L"errorMessage", JsonValue::CreateStringValue(L"未检测到本机 Windows 离线 OCR 语言包。"));
            return res;
        }

        Gdiplus::Bitmap srcBmp(imagePath.c_str());
        if (srcBmp.GetLastStatus() != Gdiplus::Ok) {
            res.Insert(L"errorMessage", JsonValue::CreateStringValue(L"无法读取图片文件，请确认格式为 PNG/JPG/BMP/WebP。"));
            return res;
        }

        UINT origW = srcBmp.GetWidth();
        UINT origH = srcBmp.GetHeight();
        if (origW == 0 || origH == 0) {
            res.Insert(L"errorMessage", JsonValue::CreateStringValue(L"图片尺寸无效。"));
            return res;
        }
        res.Insert(L"imageWidth", JsonValue::CreateNumberValue(origW));
        res.Insert(L"imageHeight", JsonValue::CreateNumberValue(origH));

        uint32_t engineMaxDim = 2600u;
        try {
            engineMaxDim = std::min<uint32_t>(2600u, OcrEngine::MaxImageDimension());
        } catch (...) {}

        const int pad = 40;
        const double maxContentDim = static_cast<double>(
            engineMaxDim > static_cast<uint32_t>(pad * 2 + 64) ? engineMaxDim - pad * 2 : engineMaxDim);

        double scale = origW < 1400 ? std::min(2.0, 1600.0 / std::max<UINT>(1, origW)) : 1.0;
        double maxScaleW = maxContentDim / static_cast<double>(origW);
        double maxScaleH = maxContentDim / static_cast<double>(origH);
        scale = std::min(scale, std::min(maxScaleW, maxScaleH));
        scale = std::max(0.05, scale);

        int scaledW = std::max(1, static_cast<int>(std::lround(origW * scale)));
        int scaledH = std::max(1, static_cast<int>(std::lround(origH * scale)));
        int canvasW = scaledW + pad * 2;
        int canvasH = scaledH + pad * 2;

        Gdiplus::Bitmap canvas(canvasW, canvasH, PixelFormat32bppPARGB);
        {
            Gdiplus::Graphics g(&canvas);
            g.Clear(Gdiplus::Color(255, 255, 255, 255));
            g.SetInterpolationMode(Gdiplus::InterpolationModeHighQualityBicubic);
            g.DrawImage(&srcBmp, pad, pad, scaledW, scaledH);
        }

        Gdiplus::Rect lockRect(0, 0, canvasW, canvasH);
        Gdiplus::BitmapData bmpData{};
        if (canvas.LockBits(&lockRect, Gdiplus::ImageLockModeRead, PixelFormat32bppPARGB, &bmpData) != Gdiplus::Ok) {
            res.Insert(L"errorMessage", JsonValue::CreateStringValue(L"图像位图锁定失败。"));
            return res;
        }

        uint32_t byteCount = static_cast<uint32_t>(canvasW) * static_cast<uint32_t>(canvasH) * 4u;
        Buffer buffer(byteCount);
        buffer.Length(byteCount);

        auto bufferByteAccess = buffer.as<::Windows::Storage::Streams::IBufferByteAccess>();
        uint8_t* dstPtr = nullptr;
        bufferByteAccess->Buffer(&dstPtr);

        const uint8_t* srcPtr = reinterpret_cast<const uint8_t*>(bmpData.Scan0);
        const int dstStride = canvasW * 4;
        const ptrdiff_t srcStride = bmpData.Stride;
        for (int y = 0; y < canvasH; ++y) {
            const uint8_t* srcRow = srcPtr + static_cast<ptrdiff_t>(y) * srcStride;
            memcpy(dstPtr + static_cast<size_t>(y) * dstStride, srcRow, dstStride);
        }
        canvas.UnlockBits(&bmpData);

        // Auto-detect dark-mode timetable screenshots (low mean luminance) and invert content pixels
        // with mild contrast enhancement while keeping the white outer pad border intact for WinRT OCR.
        double lumSum = 0.0;
        size_t lumCount = 0;
        const int sampleStep = 4;
        for (int y = pad; y < pad + scaledH; y += sampleStep) {
            const uint8_t* row = dstPtr + static_cast<size_t>(y) * dstStride;
            for (int x = pad; x < pad + scaledW; x += sampleStep) {
                const uint8_t b = row[x * 4 + 0];
                const uint8_t g = row[x * 4 + 1];
                const uint8_t r = row[x * 4 + 2];
                lumSum += 0.114 * b + 0.587 * g + 0.299 * r;
                ++lumCount;
            }
        }
        if (lumCount > 0 && (lumSum / static_cast<double>(lumCount)) < 115.0) {
            auto enhanceInv = [](uint8_t c) -> uint8_t {
                double inv = 255.0 - static_cast<double>(c);
                double boosted = (inv - 128.0) * 1.18 + 128.0;
                return static_cast<uint8_t>(std::clamp(std::lround(boosted), 0L, 255L));
            };
            for (int y = pad; y < pad + scaledH; ++y) {
                uint8_t* row = dstPtr + static_cast<size_t>(y) * dstStride;
                for (int x = pad; x < pad + scaledW; ++x) {
                    uint8_t* px = row + x * 4;
                    px[0] = enhanceInv(px[0]);
                    px[1] = enhanceInv(px[1]);
                    px[2] = enhanceInv(px[2]);
                    px[3] = 255;
                }
            }
        }

        auto softwareBitmap = SoftwareBitmap::CreateCopyFromBuffer(
            buffer, BitmapPixelFormat::Bgra8, canvasW, canvasH, BitmapAlphaMode::Premultiplied);

        auto ocrResult = engine.RecognizeAsync(softwareBitmap).get();
        std::wstring engName = L"Windows 原生离线 OCR (" + std::wstring(engine.RecognizerLanguage().LanguageTag()) + L")";
        res.Insert(L"engineName", JsonValue::CreateStringValue(engName));

        std::wstring fullText;
        JsonArray linesArr;

        for (auto const& line : ocrResult.Lines()) {
            JsonArray wordsArr;
            double minX = 1e9, minY = 1e9, maxR = 0.0, maxB = 0.0;
            std::wstring joined;
            double prevRight = 0.0, prevHeight = 0.0;
            wchar_t prevLast = 0;

            for (auto const& w : line.Words()) {
                auto r = w.BoundingRect();
                double wx = std::max(0.0, (r.X - pad) / scale);
                double wy = std::max(0.0, (r.Y - pad) / scale);
                double ww = r.Width / scale;
                double wh = r.Height / scale;
                std::wstring wt(w.Text());

                minX = std::min(minX, wx);
                minY = std::min(minY, wy);
                maxR = std::max(maxR, wx + ww);
                maxB = std::max(maxB, wy + wh);

                if (!joined.empty() && !wt.empty()) {
                    double gap = wx - prevRight;
                    bool bothCjk = IsCjkChar(prevLast) && IsCjkChar(wt.front());
                    if (!bothCjk || gap > prevHeight * 0.65) joined.push_back(L' ');
                }
                joined += wt;
                if (!wt.empty()) prevLast = wt.back();
                prevRight = wx + ww;
                prevHeight = wh;

                JsonObject wObj;
                wObj.Insert(L"text", JsonValue::CreateStringValue(wt));
                wObj.Insert(L"x", JsonValue::CreateNumberValue(wx));
                wObj.Insert(L"y", JsonValue::CreateNumberValue(wy));
                wObj.Insert(L"width", JsonValue::CreateNumberValue(ww));
                wObj.Insert(L"height", JsonValue::CreateNumberValue(wh));
                wordsArr.Append(wObj);
            }

            if (wordsArr.Size() == 0) continue;
            if (!fullText.empty()) fullText += L"\n";
            fullText += joined;

            JsonObject lObj;
            lObj.Insert(L"text", JsonValue::CreateStringValue(joined));
            lObj.Insert(L"x", JsonValue::CreateNumberValue(minX));
            lObj.Insert(L"y", JsonValue::CreateNumberValue(minY));
            lObj.Insert(L"width", JsonValue::CreateNumberValue(std::max(1.0, maxR - minX)));
            lObj.Insert(L"height", JsonValue::CreateNumberValue(std::max(1.0, maxB - minY)));
            lObj.Insert(L"words", wordsArr);
            linesArr.Append(lObj);
        }

        res.Insert(L"fullText", JsonValue::CreateStringValue(fullText));
        res.Insert(L"lines", linesArr);
    } catch (const winrt::hresult_error& e) {
        res.Insert(L"errorMessage", JsonValue::CreateStringValue(L"WinRT OCR 异常: " + std::wstring(e.message())));
    } catch (...) {
        res.Insert(L"errorMessage", JsonValue::CreateStringValue(L"本地 OCR 识别异常"));
    }

    return res;
}

JsonObject RecognizeBase64ImageWithWindowsOcr(const std::string& base64Data, const std::string& ext) {
    auto bytes = Base64DecodeString(base64Data);
    if (bytes.empty()) {
        JsonObject err;
        err.Insert(L"errorMessage", JsonValue::CreateStringValue(L"无效的图片数据"));
        err.Insert(L"lines", JsonArray());
        return err;
    }

    wchar_t tempDir[MAX_PATH]{};
    GetTempPathW(MAX_PATH, tempDir);
    std::wstring cleanExt = SanitizeImageExt(ext);
    std::wstring tmpPath = std::wstring(tempDir) + L"classpane_ocr_" + MakeUniqueTempSuffix() + cleanExt;

    {
        std::ofstream ofs(std::filesystem::path(tmpPath), std::ios::binary);
        ofs.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
    }

    auto result = RecognizeImageWithWindowsOcr(tmpPath);
    std::error_code ec;
    std::filesystem::remove(std::filesystem::path(tmpPath), ec);
    return result;
}

} // namespace classpane
