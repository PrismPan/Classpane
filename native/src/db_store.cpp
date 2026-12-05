#include "db_store.hpp"
#include "secret_store.hpp"
#include <windows.h>
#ifdef GetObject
#undef GetObject
#endif
#include <array>
#include <chrono>
#include <ctime>
#include <filesystem>
#include <random>

namespace classpane {

using winrt::Windows::Data::Json::IJsonValue;
using winrt::Windows::Data::Json::JsonArray;
using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValue;
using winrt::Windows::Data::Json::JsonValueType;

namespace {

std::wstring FormatUtcIsoWithOffsetMinutes(int offsetMinutes = 0) {
    using namespace std::chrono;
    auto tp = system_clock::now() + minutes(offsetMinutes);
    std::time_t tt = system_clock::to_time_t(tp);
    std::tm utcTm{};
    _gmtime64_s(&utcTm, &tt);
    wchar_t buf[32]{};
    swprintf_s(
        buf,
        L"%04d-%02d-%02dT%02d:%02d:%02d.000Z",
        utcTm.tm_year + 1900,
        utcTm.tm_mon + 1,
        utcTm.tm_mday,
        utcTm.tm_hour,
        utcTm.tm_min,
        utcTm.tm_sec);
    return buf;
}

bool ParseLocalIsoHm(const std::wstring& iso, std::time_t& outTime) {
    if (iso.size() < 16) return false;
    int y = 0, m = 0, d = 0, hh = 0, mm = 0;
    if (swscanf_s(iso.c_str(), L"%d-%d-%dT%d:%d", &y, &m, &d, &hh, &mm) < 5) {
        return false;
    }
    std::tm tmVal{};
    tmVal.tm_year = y - 1900;
    tmVal.tm_mon = m - 1;
    tmVal.tm_mday = d;
    tmVal.tm_hour = hh;
    tmVal.tm_min = mm;
    tmVal.tm_isdst = -1;
    std::time_t tt = std::mktime(&tmVal);
    if (tt == static_cast<std::time_t>(-1)) return false;
    outTime = tt;
    return true;
}

std::wstring FormatLocalIsoHm(std::time_t tt) {
    std::tm localTm{};
    _localtime64_s(&localTm, &tt);
    wchar_t buf[24]{};
    swprintf_s(
        buf,
        L"%04d-%02d-%02dT%02d:%02d",
        localTm.tm_year + 1900,
        localTm.tm_mon + 1,
        localTm.tm_mday,
        localTm.tm_hour,
        localTm.tm_min);
    return buf;
}

std::wstring AddDaysToLocalIsoHm(const std::wstring& iso, int addDays, std::time_t* outNextTime = nullptr) {
    int y = 0, m = 0, d = 0, hh = 0, mm = 0;
    if (swscanf_s(iso.c_str(), L"%d-%d-%dT%d:%d", &y, &m, &d, &hh, &mm) < 5) {
        return {};
    }
    std::tm tmVal{};
    tmVal.tm_year = y - 1900;
    tmVal.tm_mon = m - 1;
    tmVal.tm_mday = d + addDays;
    tmVal.tm_hour = hh;
    tmVal.tm_min = mm;
    tmVal.tm_isdst = -1;
    std::time_t nextTt = std::mktime(&tmVal);
    if (nextTt == static_cast<std::time_t>(-1)) return {};
    if (outNextTime) *outNextTime = nextTt;
    return FormatLocalIsoHm(nextTt);
}

std::wstring MakeTodoId() {
    std::random_device rd;
    uint32_t v = rd();
    wchar_t buf[20]{};
    swprintf_s(buf, L"t_%08x", v);
    return buf;
}

std::wstring TryGetStringField(const JsonObject& obj, const wchar_t* key) {
    if (!obj || !obj.HasKey(key)) return {};
    auto v = obj.Lookup(key);
    if (!v || v.ValueType() != JsonValueType::String) return {};
    return std::wstring(v.GetString());
}

void ResetOverdueFieldsOnTodo(const JsonObject& obj) {
    obj.Insert(L"overdueRemindCount", JsonValue::CreateNumberValue(0));
    obj.Insert(L"lastOverdueRemindedAt", JsonValue::CreateNullValue());
    obj.Insert(L"initialRemindedAt", JsonValue::CreateNullValue());
}

constexpr std::array<const char*, 7> kBackupKeys = {
    "courses",
    "tempEntries",
    "periodSlots",
    "todos",
    "notes",
    "settings",
    "initialized"
};

bool IsBackupKey(const std::string& key) {
    for (const char* k : kBackupKeys) {
        if (key == k) return true;
    }
    return false;
}

} // namespace

std::wstring Utf8ToWide(const std::string& utf8) {
    if (utf8.empty()) return {};
    int len = MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
    if (len <= 0) return {};
    std::wstring out(len, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), out.data(), len);
    return out;
}

std::string WideToUtf8(const std::wstring& wide) {
    if (wide.empty()) return {};
    int len = WideCharToMultiByte(CP_UTF8, 0, wide.data(), static_cast<int>(wide.size()), nullptr, 0, nullptr, nullptr);
    if (len <= 0) return {};
    std::string out(len, '\0');
    WideCharToMultiByte(CP_UTF8, 0, wide.data(), static_cast<int>(wide.size()), out.data(), len, nullptr, nullptr);
    return out;
}

DbStore::DbStore(const std::wstring& dbPath) {
    std::filesystem::path p(dbPath);
    if (p.has_parent_path()) {
        std::error_code ec;
        std::filesystem::create_directories(p.parent_path(), ec);
    }

    std::string pathUtf8 = WideToUtf8(dbPath);
    if (sqlite3_open(pathUtf8.c_str(), &db_) == SQLITE_OK) {
        sqlite3_busy_timeout(db_, 3000);
        InitSchema();
    } else {
        if (db_) {
            sqlite3_close(db_);
            db_ = nullptr;
        }
    }
}

DbStore::~DbStore() {
    if (db_) {
        sqlite3_close(db_);
        db_ = nullptr;
    }
}

void DbStore::InitSchema() {
    std::lock_guard lock(mutex_);
    if (!db_) return;
    const char* sql = R"SQL(
        PRAGMA journal_mode=WAL;
        PRAGMA synchronous=NORMAL;
        CREATE TABLE IF NOT EXISTS AppState (
            Key TEXT PRIMARY KEY,
            JsonValue TEXT NOT NULL,
            UpdatedAt INTEGER NOT NULL
        );
    )SQL";
    sqlite3_exec(db_, sql, nullptr, nullptr, nullptr);
}

std::string DbStore::PrepareSettingsJsonForStorage(const std::string& rawJsonUtf8) const {
    JsonObject obj{ nullptr };
    if (!JsonObject::TryParse(Utf8ToWide(rawJsonUtf8), obj) || !obj) {
        return rawJsonUtf8;
    }
    if (obj.HasKey(L"visionApiKey")) {
        auto val = obj.Lookup(L"visionApiKey");
        if (val && val.ValueType() == JsonValueType::String) {
            std::string rawKey = WideToUtf8(std::wstring(val.GetString()));
            if (!rawKey.empty() && rawKey.rfind("dpapi:", 0) != 0) {
                std::string enc = ProtectSecretUtf8(rawKey);
                obj.Insert(L"visionApiKey", JsonValue::CreateStringValue(Utf8ToWide(enc)));
                return WideToUtf8(std::wstring(obj.Stringify()));
            }
        }
    }
    return rawJsonUtf8;
}

bool DbStore::SaveKeyLocked(const std::string& key, const std::string& rawJsonUtf8) {
    if (!db_) return false;

    const char* sql = R"SQL(
        INSERT INTO AppState (Key, JsonValue, UpdatedAt)
        VALUES (?1, ?2, strftime('%s', 'now'))
        ON CONFLICT(Key) DO UPDATE SET
            JsonValue = excluded.JsonValue,
            UpdatedAt = excluded.UpdatedAt;
    )SQL";

    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        return false;
    }

    sqlite3_bind_text(stmt, 1, key.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, rawJsonUtf8.c_str(), -1, SQLITE_TRANSIENT);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    return rc == SQLITE_DONE;
}

std::string DbStore::LoadRawJsonUtf8Locked(const std::string& key) {
    if (!db_) return {};

    const char* sql = "SELECT JsonValue FROM AppState WHERE Key = ?1 LIMIT 1;";
    sqlite3_stmt* stmt = nullptr;
    std::string out;
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) == SQLITE_OK) {
        sqlite3_bind_text(stmt, 1, key.c_str(), -1, SQLITE_TRANSIENT);
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            const char* v = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 0));
            if (v) out = v;
        }
        sqlite3_finalize(stmt);
    }
    return out;
}

std::string DbStore::LoadRawJsonUtf8(const std::string& key) {
    std::lock_guard lock(mutex_);
    return LoadRawJsonUtf8Locked(key);
}

JsonObject DbStore::LoadAll() {
    std::lock_guard lock(mutex_);
    JsonObject result;
    if (!db_) return result;

    std::string upgradedSettingsJson;
    const char* sql = "SELECT Key, JsonValue FROM AppState;";
    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr) == SQLITE_OK) {
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            const char* k = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 0));
            const char* v = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1));
            if (!k || !v) continue;

            std::string keyStr(k);
            JsonValue parsed{ nullptr };
            if (!JsonValue::TryParse(Utf8ToWide(v), parsed) || !parsed) continue;

            if (keyStr == "settings" && parsed.ValueType() == JsonValueType::Object) {
                JsonObject settingsObj = parsed.GetObject();
                if (settingsObj.HasKey(L"visionApiKey")) {
                    auto keyVal = settingsObj.Lookup(L"visionApiKey");
                    if (keyVal && keyVal.ValueType() == JsonValueType::String) {
                        std::string stored = WideToUtf8(std::wstring(keyVal.GetString()));
                        bool wasPlain = false;
                        std::string plain = UnprotectSecretUtf8(stored, &wasPlain);
                        if (wasPlain && !plain.empty()) {
                            std::string enc = ProtectSecretUtf8(plain);
                            JsonObject encClone;
                            if (JsonObject::TryParse(Utf8ToWide(v), encClone) && encClone) {
                                encClone.Insert(L"visionApiKey", JsonValue::CreateStringValue(Utf8ToWide(enc)));
                                upgradedSettingsJson = WideToUtf8(std::wstring(encClone.Stringify()));
                            }
                        }
                        settingsObj.Insert(L"visionApiKey", JsonValue::CreateStringValue(Utf8ToWide(plain)));
                    }
                }
            }

            result.Insert(Utf8ToWide(keyStr), parsed);
        }
        sqlite3_finalize(stmt);
    }

    if (!upgradedSettingsJson.empty()) {
        SaveKeyLocked("settings", upgradedSettingsJson);
    }
    return result;
}

bool DbStore::SaveKey(const std::string& key, const std::string& rawJsonUtf8) {
    std::lock_guard lock(mutex_);
    if (!db_) return false;
    std::string payload = (key == "settings") ? PrepareSettingsJsonForStorage(rawJsonUtf8) : rawJsonUtf8;
    return SaveKeyLocked(key, payload);
}

JsonObject DbStore::ExportBackupObject() {
    JsonObject all = LoadAll();
    JsonObject backup;
    backup.Insert(L"backupVersion", JsonValue::CreateNumberValue(1));
    backup.Insert(L"appVersion", JsonValue::CreateStringValue(L"alpha_1.0.0"));

    for (const char* k : kBackupKeys) {
        std::wstring wk = Utf8ToWide(k);
        if (!all.HasKey(wk)) continue;
        IJsonValue val = all.Lookup(wk);
        if (std::string(k) == "settings" && val.ValueType() == JsonValueType::Object) {
            JsonObject sanitized;
            if (JsonObject::TryParse(val.Stringify(), sanitized) && sanitized) {
                sanitized.Insert(L"visionApiKey", JsonValue::CreateStringValue(L""));
                backup.Insert(wk, sanitized);
                continue;
            }
        }
        backup.Insert(wk, val);
    }
    return backup;
}

bool DbStore::ImportSnapshot(const JsonObject& snapshot) {
    std::lock_guard lock(mutex_);
    if (!db_) return false;

    int matchedKeys = 0;
    for (const char* k : kBackupKeys) {
        if (snapshot.HasKey(Utf8ToWide(k))) matchedKeys++;
    }
    if (matchedKeys == 0) return false;

    if (sqlite3_exec(db_, "BEGIN IMMEDIATE;", nullptr, nullptr, nullptr) != SQLITE_OK) {
        return false;
    }

    bool allOk = true;
    for (const char* k : kBackupKeys) {
        std::wstring wk = Utf8ToWide(k);
        if (!snapshot.HasKey(wk)) continue;
        auto val = snapshot.Lookup(wk);
        std::string rawUtf8 = WideToUtf8(std::wstring(val.Stringify()));
        if (std::string(k) == "settings") {
            rawUtf8 = PrepareSettingsJsonForStorage(rawUtf8);
        }
        if (!SaveKeyLocked(k, rawUtf8)) {
            allOk = false;
            break;
        }
    }

    if (allOk) {
        sqlite3_exec(db_, "COMMIT;", nullptr, nullptr, nullptr);
    } else {
        sqlite3_exec(db_, "ROLLBACK;", nullptr, nullptr, nullptr);
    }
    return allOk;
}

JsonArray DbStore::LoadTodosArray() {
    std::lock_guard lock(mutex_);
    JsonArray out;
    if (!db_) return out;
    std::string raw = LoadRawJsonUtf8Locked("todos");
    if (raw.empty()) return out;
    JsonArray parsed{ nullptr };
    if (JsonArray::TryParse(Utf8ToWide(raw), parsed) && parsed) {
        return parsed;
    }
    return out;
}

bool DbStore::CompleteTodoById(const std::wstring& todoId, std::wstring* outTitle) {
    std::lock_guard lock(mutex_);
    if (!db_ || todoId.empty()) return false;

    std::string raw = LoadRawJsonUtf8Locked("todos");
    if (raw.empty()) return false;

    JsonArray arr{ nullptr };
    if (!JsonArray::TryParse(Utf8ToWide(raw), arr) || !arr) return false;

    bool found = false;
    bool changed = false;
    JsonObject spawned{ nullptr };

    for (uint32_t i = 0; i < arr.Size(); ++i) {
        auto val = arr.GetAt(i);
        if (!val || val.ValueType() != JsonValueType::Object) continue;
        JsonObject item = val.GetObject();
        if (TryGetStringField(item, L"id") != todoId) continue;

        found = true;
        if (outTitle) {
            *outTitle = TryGetStringField(item, L"title");
        }

        bool alreadyDone = false;
        if (item.HasKey(L"isCompleted")) {
            try { alreadyDone = item.GetNamedBoolean(L"isCompleted"); } catch (...) {}
        }
        if (alreadyDone) {
            return true;
        }

        const std::wstring nowUtc = FormatUtcIsoWithOffsetMinutes(0);
        item.Insert(L"isCompleted", JsonValue::CreateBooleanValue(true));
        item.Insert(L"completedAt", JsonValue::CreateStringValue(nowUtc));
        item.Insert(L"snoozeUntil", JsonValue::CreateNullValue());
        ResetOverdueFieldsOnTodo(item);

        const std::wstring repeatRule = TryGetStringField(item, L"repeatRule");
        const std::wstring dueAt = TryGetStringField(item, L"dueAt");
        const std::wstring prevSpawned = TryGetStringField(item, L"recurrenceSpawnedId");

        if ((repeatRule == L"daily" || repeatRule == L"weekly") && !dueAt.empty() && prevSpawned.empty()) {
            const int addDays = (repeatRule == L"daily") ? 1 : 7;
            std::time_t nextDueTt = 0;
            std::wstring nextDueIso = AddDaysToLocalIsoHm(dueAt, addDays, &nextDueTt);
            if (!nextDueIso.empty()) {
                JsonObject clone{ nullptr };
                if (JsonObject::TryParse(item.Stringify(), clone) && clone) {
                    const std::wstring spawnedId = MakeTodoId();
                    item.Insert(L"recurrenceSpawnedId", JsonValue::CreateStringValue(spawnedId));

                    std::wstring remAt = TryGetStringField(item, L"reminderAt");
                    std::wstring nextRemIso;
                    std::time_t origDueTt = 0;
                    std::time_t origRemTt = 0;
                    if (!remAt.empty() && ParseLocalIsoHm(dueAt, origDueTt) && ParseLocalIsoHm(remAt, origRemTt)) {
                        std::time_t diffSec = origDueTt - origRemTt;
                        nextRemIso = FormatLocalIsoHm(nextDueTt - diffSec);
                    }

                    clone.Insert(L"id", JsonValue::CreateStringValue(spawnedId));
                    clone.Insert(L"isCompleted", JsonValue::CreateBooleanValue(false));
                    clone.Insert(L"completedAt", JsonValue::CreateNullValue());
                    clone.Insert(L"snoozeUntil", JsonValue::CreateNullValue());
                    clone.Insert(L"recurrenceSpawnedId", JsonValue::CreateNullValue());
                    clone.Insert(L"dueAt", JsonValue::CreateStringValue(nextDueIso));
                    clone.Insert(
                        L"reminderAt",
                        nextRemIso.empty() ? JsonValue::CreateNullValue().as<IJsonValue>()
                                           : JsonValue::CreateStringValue(nextRemIso).as<IJsonValue>());
                    clone.Insert(L"createdAt", JsonValue::CreateStringValue(nowUtc));
                    ResetOverdueFieldsOnTodo(clone);
                    spawned = clone;
                }
            }
        }

        changed = true;
        break;
    }

    if (!found || !changed) return false;

    JsonArray finalArr;
    if (spawned) {
        finalArr.Append(spawned);
    }
    for (uint32_t i = 0; i < arr.Size(); ++i) {
        finalArr.Append(arr.GetAt(i));
    }
    return SaveKeyLocked("todos", WideToUtf8(std::wstring(finalArr.Stringify())));
}

bool DbStore::SnoozeTodoById(
    const std::wstring& todoId,
    int minutes,
    std::wstring* outTitle,
    std::wstring* outBody,
    int* outRemainingRepeats,
    int* outIntervalMinutes,
    bool* outPlaySound,
    int* outStartingIndex) {
    std::lock_guard lock(mutex_);
    if (!db_ || todoId.empty()) return false;

    std::string raw = LoadRawJsonUtf8Locked("todos");
    if (raw.empty()) return false;
    JsonArray arr{ nullptr };
    if (!JsonArray::TryParse(Utf8ToWide(raw), arr) || !arr) return false;

    bool overdueEnabled = true;
    int maxRepeats = 6;
    bool soundEnabled = true;
    std::string settingsRaw = LoadRawJsonUtf8Locked("settings");
    if (!settingsRaw.empty()) {
        JsonObject sObj{ nullptr };
        if (JsonObject::TryParse(Utf8ToWide(settingsRaw), sObj) && sObj) {
            if (sObj.HasKey(L"overdueAutoRemindEnabled")) {
                try { overdueEnabled = sObj.GetNamedBoolean(L"overdueAutoRemindEnabled"); } catch (...) {}
            }
            if (sObj.HasKey(L"overdueMaxRepeats")) {
                try { maxRepeats = std::clamp(static_cast<int>(sObj.GetNamedNumber(L"overdueMaxRepeats")), 0, 20); } catch (...) {}
            }
            if (sObj.HasKey(L"soundEnabled")) {
                try { soundEnabled = sObj.GetNamedBoolean(L"soundEnabled"); } catch (...) {}
            }
        }
    }

    bool updated = false;
    for (uint32_t i = 0; i < arr.Size(); ++i) {
        auto val = arr.GetAt(i);
        if (!val || val.ValueType() != JsonValueType::Object) continue;
        JsonObject item = val.GetObject();
        if (TryGetStringField(item, L"id") != todoId) continue;

        bool isCompleted = false;
        if (item.HasKey(L"isCompleted")) {
            try { isCompleted = item.GetNamedBoolean(L"isCompleted"); } catch (...) {}
        }
        if (isCompleted) return false;

        const std::wstring snoozeIso = FormatUtcIsoWithOffsetMinutes(std::max(1, minutes));
        item.Insert(L"snoozeUntil", JsonValue::CreateStringValue(snoozeIso));

        const std::wstring title = TryGetStringField(item, L"title");
        const std::wstring courseTag = TryGetStringField(item, L"courseTag");
        const std::wstring priority = TryGetStringField(item, L"priority");
        const std::wstring dueAt = TryGetStringField(item, L"dueAt");

        int curCount = 0;
        if (item.HasKey(L"overdueRemindCount")) {
            try { curCount = std::max(0, static_cast<int>(item.GetNamedNumber(L"overdueRemindCount"))); } catch (...) {}
        }

        int interval = 10;
        if (priority == L"high") interval = 5;
        else if (priority == L"low") interval = 15;
        std::time_t dueTt = 0;
        if (!dueAt.empty() && ParseLocalIsoHm(dueAt, dueTt)) {
            std::time_t fireTt = std::time(nullptr) + static_cast<std::time_t>(std::max(1, minutes)) * 60;
            if (fireTt >= dueTt) interval = 5;
        }

        if (outTitle) *outTitle = title;
        if (outBody) *outBody = courseTag.empty() ? L"稍后提醒" : (courseTag + L" · 稍后提醒");
        if (outRemainingRepeats) *outRemainingRepeats = overdueEnabled ? std::max(0, maxRepeats - curCount) : 0;
        if (outIntervalMinutes) *outIntervalMinutes = interval;
        if (outPlaySound) *outPlaySound = soundEnabled;
        if (outStartingIndex) *outStartingIndex = curCount + 1;

        updated = SaveKeyLocked("todos", WideToUtf8(std::wstring(arr.Stringify())));
        break;
    }

    return updated;
}

bool DbStore::RecordTodoReminderFired(
    const std::wstring& todoId,
    bool isOverdueFollowUp,
    int followUpIndex,
    const std::wstring& nowIso) {
    std::lock_guard lock(mutex_);
    if (!db_ || todoId.empty()) return false;

    std::string raw = LoadRawJsonUtf8Locked("todos");
    if (raw.empty()) return false;
    JsonArray arr{ nullptr };
    if (!JsonArray::TryParse(Utf8ToWide(raw), arr) || !arr) return false;

    const std::wstring stamp = nowIso.empty() ? FormatUtcIsoWithOffsetMinutes(0) : nowIso;
    bool dirty = false;

    for (uint32_t i = 0; i < arr.Size(); ++i) {
        auto val = arr.GetAt(i);
        if (!val || val.ValueType() != JsonValueType::Object) continue;
        JsonObject item = val.GetObject();
        if (TryGetStringField(item, L"id") != todoId) continue;

        bool isCompleted = false;
        if (item.HasKey(L"isCompleted")) {
            try { isCompleted = item.GetNamedBoolean(L"isCompleted"); } catch (...) {}
        }
        if (isCompleted) return false;

        if (!isOverdueFollowUp) {
            if (TryGetStringField(item, L"initialRemindedAt").empty()) {
                item.Insert(L"initialRemindedAt", JsonValue::CreateStringValue(stamp));
                dirty = true;
            }
        } else {
            int curCount = 0;
            if (item.HasKey(L"overdueRemindCount")) {
                try { curCount = std::max(0, static_cast<int>(item.GetNamedNumber(L"overdueRemindCount"))); } catch (...) {}
            }
            int nextCount = std::max(curCount + 1, followUpIndex);
            item.Insert(L"overdueRemindCount", JsonValue::CreateNumberValue(nextCount));
            item.Insert(L"lastOverdueRemindedAt", JsonValue::CreateStringValue(stamp));
            dirty = true;
        }
        break;
    }

    if (!dirty) return false;
    return SaveKeyLocked("todos", WideToUtf8(std::wstring(arr.Stringify())));
}

} // namespace classpane
