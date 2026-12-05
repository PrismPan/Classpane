#include "reminder_daemon.hpp"
#include "db_store.hpp"
#include "toast_notify.hpp"
#include "tray_notify.hpp"
#ifdef GetObject
#undef GetObject
#endif
#include <algorithm>
#include <chrono>
#include <ctime>

namespace classpane {

using winrt::Windows::Data::Json::JsonArray;
using winrt::Windows::Data::Json::JsonObject;
using winrt::Windows::Data::Json::JsonValue;
using winrt::Windows::Data::Json::JsonValueType;

namespace {

constexpr size_t kMaxFiredHistory = 300;
constexpr int64_t kCatchupWindowMs = 180000; // 3-minute catch-up window after sleep/wake

std::wstring FormatUtcNow() {
    std::time_t tt = std::time(nullptr);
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

std::wstring ReadOptString(const JsonObject& obj, const wchar_t* key) {
    if (!obj || !obj.HasKey(key)) return {};
    auto v = obj.Lookup(key);
    if (!v || v.ValueType() != JsonValueType::String) return {};
    return std::wstring(v.GetString());
}

int ReadOptInt(const JsonObject& obj, const wchar_t* key, int def = 0) {
    if (!obj || !obj.HasKey(key)) return def;
    auto v = obj.Lookup(key);
    if (!v || v.ValueType() != JsonValueType::Number) return def;
    return static_cast<int>(v.GetNumber());
}

bool ReadOptBool(const JsonObject& obj, const wchar_t* key, bool def = false) {
    if (!obj || !obj.HasKey(key)) return def;
    auto v = obj.Lookup(key);
    if (!v || v.ValueType() != JsonValueType::Boolean) return def;
    return v.GetBoolean();
}

std::vector<NativeReminderItem> ParseScheduleArray(const JsonArray& arr) {
    std::vector<NativeReminderItem> out;
    out.reserve(arr.Size());
    for (auto const& val : arr) {
        if (!val || val.ValueType() != JsonValueType::Object) continue;
        JsonObject obj = val.GetObject();
        if (!obj.HasKey(L"key") || !obj.HasKey(L"fireAtMs")) continue;
        try {
            NativeReminderItem item;
            item.key = std::wstring(obj.GetNamedString(L"key"));
            item.title = ReadOptString(obj, L"title");
            if (item.title.empty()) item.title = L"Classpane 提醒";
            item.body = ReadOptString(obj, L"body");
            item.fireAtMs = static_cast<int64_t>(obj.GetNamedNumber(L"fireAtMs"));
            item.playSound = ReadOptBool(obj, L"playSound", true);
            item.targetType = ReadOptString(obj, L"targetType");
            item.targetId = ReadOptString(obj, L"targetId");
            item.iconKind = ReadOptString(obj, L"iconKind");
            item.isOverdueFollowUp = ReadOptBool(obj, L"isOverdueFollowUp", false);
            item.followUpIndex = ReadOptInt(obj, L"followUpIndex", 0);
            item.intervalMinutes = ReadOptInt(obj, L"intervalMinutes", 0);
            item.tag = ReadOptString(obj, L"tag");
            if (!item.key.empty() && item.fireAtMs > 0) {
                out.push_back(std::move(item));
            }
        } catch (...) {
            // Skip malformed reminder item
        }
    }
    std::sort(out.begin(), out.end(), [](const NativeReminderItem& a, const NativeReminderItem& b) {
        return a.fireAtMs < b.fireAtMs;
    });
    return out;
}

JsonObject ItemToJson(const NativeReminderItem& item) {
    JsonObject o;
    o.Insert(L"key", JsonValue::CreateStringValue(item.key));
    o.Insert(L"title", JsonValue::CreateStringValue(item.title));
    o.Insert(L"body", JsonValue::CreateStringValue(item.body));
    o.Insert(L"fireAtMs", JsonValue::CreateNumberValue(static_cast<double>(item.fireAtMs)));
    o.Insert(L"playSound", JsonValue::CreateBooleanValue(item.playSound));
    if (!item.targetType.empty()) o.Insert(L"targetType", JsonValue::CreateStringValue(item.targetType));
    if (!item.targetId.empty()) o.Insert(L"targetId", JsonValue::CreateStringValue(item.targetId));
    if (!item.iconKind.empty()) o.Insert(L"iconKind", JsonValue::CreateStringValue(item.iconKind));
    if (item.isOverdueFollowUp) o.Insert(L"isOverdueFollowUp", JsonValue::CreateBooleanValue(true));
    if (item.followUpIndex > 0) o.Insert(L"followUpIndex", JsonValue::CreateNumberValue(item.followUpIndex));
    if (item.intervalMinutes > 0) o.Insert(L"intervalMinutes", JsonValue::CreateNumberValue(item.intervalMinutes));
    if (!item.tag.empty()) o.Insert(L"tag", JsonValue::CreateStringValue(item.tag));
    return o;
}

} // namespace

void ReminderDaemon::LoadFromDb(DbStore& db) {
    std::lock_guard lock(mutex_);
    schedule_.clear();
    firedOrder_.clear();
    firedSet_.clear();

    std::string firedRaw = db.LoadRawJsonUtf8("firedReminders");
    if (!firedRaw.empty()) {
        JsonArray firedArr{ nullptr };
        if (JsonArray::TryParse(Utf8ToWide(firedRaw), firedArr) && firedArr) {
            for (auto const& v : firedArr) {
                if (v && v.ValueType() == JsonValueType::String) {
                    RecordFiredLocked(std::wstring(v.GetString()));
                }
            }
        }
    }

    std::string schedRaw = db.LoadRawJsonUtf8("scheduledReminders");
    if (!schedRaw.empty()) {
        JsonArray schedArr{ nullptr };
        if (JsonArray::TryParse(Utf8ToWide(schedRaw), schedArr) && schedArr) {
            schedule_ = ParseScheduleArray(schedArr);
        }
    }
}

void ReminderDaemon::SyncSchedule(DbStore& db, const JsonArray& items) {
    std::lock_guard lock(mutex_);
    schedule_ = ParseScheduleArray(items);
    db.SaveKey("scheduledReminders", WideToUtf8(std::wstring(items.Stringify())));
}

void ReminderDaemon::RecordFiredLocked(const std::wstring& key) {
    if (key.empty() || firedSet_.contains(key)) return;
    firedSet_.insert(key);
    firedOrder_.push_back(key);
    while (firedOrder_.size() > kMaxFiredHistory) {
        firedSet_.erase(firedOrder_.front());
        firedOrder_.pop_front();
    }
}

void ReminderDaemon::PersistFiredLocked(DbStore& db) {
    JsonArray arr;
    for (auto const& k : firedOrder_) {
        arr.Append(JsonValue::CreateStringValue(k));
    }
    db.SaveKey("firedReminders", WideToUtf8(std::wstring(arr.Stringify())));
}

void ReminderDaemon::PersistScheduleLocked(DbStore& db) {
    JsonArray arr;
    for (auto const& item : schedule_) {
        arr.Append(ItemToJson(item));
    }
    db.SaveKey("scheduledReminders", WideToUtf8(std::wstring(arr.Stringify())));
}

void ReminderDaemon::CancelTarget(DbStore& db, const std::wstring& targetId) {
    if (targetId.empty()) return;
    std::lock_guard lock(mutex_);
    auto oldSize = schedule_.size();
    schedule_.erase(
        std::remove_if(schedule_.begin(), schedule_.end(), [&](const NativeReminderItem& item) {
            return item.targetId == targetId;
        }),
        schedule_.end());
    if (schedule_.size() != oldSize) {
        PersistScheduleLocked(db);
    }
}

void ReminderDaemon::RescheduleSnoozedTodo(
    DbStore& db,
    const std::wstring& todoId,
    const std::wstring& title,
    const std::wstring& body,
    int delayMinutes,
    bool playSound,
    int remainingRepeats,
    int intervalMinutes,
    int startingIndex) {
    if (todoId.empty()) return;
    std::lock_guard lock(mutex_);
    schedule_.erase(
        std::remove_if(schedule_.begin(), schedule_.end(), [&](const NativeReminderItem& item) {
            return item.targetId == todoId;
        }),
        schedule_.end());

    const int64_t nowMs = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    const int64_t primaryMs = nowMs + static_cast<int64_t>(std::max(1, delayMinutes)) * 60000;
    const std::wstring todoTag = L"todo_" + todoId;

    NativeReminderItem primary;
    primary.key = L"todo:" + todoId + L":snooze:" + std::to_wstring(primaryMs);
    primary.title = title.empty() ? L"待办提醒" : title;
    primary.body = body;
    primary.fireAtMs = primaryMs;
    primary.playSound = playSound;
    primary.targetType = L"todo";
    primary.targetId = todoId;
    primary.iconKind = L"todo";
    primary.isOverdueFollowUp = false;
    primary.tag = todoTag;
    schedule_.push_back(std::move(primary));

    int safeInterval = std::max(5, intervalMinutes);
    int64_t cursorMs = primaryMs;
    for (int i = 0; i < remainingRepeats; ++i) {
        cursorMs += static_cast<int64_t>(safeInterval) * 60000;
        int followIdx = std::max(1, startingIndex) + i;
        NativeReminderItem f;
        f.key = L"todo:" + todoId + L":overdue:" + std::to_wstring(followIdx) + L":" + std::to_wstring(cursorMs);
        f.title = title.empty() ? L"待办提醒" : title;
        f.body = L"未完成跟进 · 第 " + std::to_wstring(followIdx) + L" 次（每 " + std::to_wstring(safeInterval) + L" 分钟）";
        f.fireAtMs = cursorMs;
        f.playSound = playSound;
        f.targetType = L"todo";
        f.targetId = todoId;
        f.iconKind = L"overdue";
        f.isOverdueFollowUp = true;
        f.followUpIndex = followIdx;
        f.intervalMinutes = safeInterval;
        f.tag = todoTag;
        schedule_.push_back(std::move(f));
    }

    std::sort(schedule_.begin(), schedule_.end(), [](const NativeReminderItem& a, const NativeReminderItem& b) {
        return a.fireAtMs < b.fireAtMs;
    });
    PersistScheduleLocked(db);
}

std::vector<NativeReminderItem> ReminderDaemon::Tick(
    DbStore& db,
    ToastNotify& toast,
    TrayNotify& tray,
    bool* outTodosMutated) {
    std::lock_guard lock(mutex_);
    std::vector<NativeReminderItem> firedNow;
    if (outTodosMutated) *outTodosMutated = false;
    if (schedule_.empty()) return firedNow;

    const int64_t nowMs = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    const std::wstring nowIso = FormatUtcNow();

    for (auto const& item : schedule_) {
        if (item.fireAtMs > nowMs) break; // sorted ascending
        if (item.fireAtMs < nowMs - kCatchupWindowMs) continue;
        if (firedSet_.contains(item.key)) continue;

        ToastPayload payload;
        payload.title = item.title;
        payload.body = item.body;
        payload.playSound = item.playSound;
        payload.targetType = item.targetType.empty() ? L"system" : item.targetType;
        payload.targetId = item.targetId;
        payload.iconKind = item.iconKind;
        payload.isOverdueFollowUp = item.isOverdueFollowUp;
        payload.includeTodoActions = (item.targetType == L"todo" && !item.targetId.empty());
        payload.tag = !item.tag.empty()
            ? item.tag
            : (payload.includeTodoActions ? (L"todo_" + item.targetId) : L"");
        payload.group = payload.includeTodoActions ? L"classpane_todo" : L"classpane_general";

        if (!toast.ShowToast(payload)) {
            tray.ShowNotification(item.title, item.body, item.playSound);
        }

        RecordFiredLocked(item.key);
        firedNow.push_back(item);

        if (item.targetType == L"todo" && !item.targetId.empty()) {
            if (db.RecordTodoReminderFired(item.targetId, item.isOverdueFollowUp, item.followUpIndex, nowIso)) {
                if (outTodosMutated) *outTodosMutated = true;
            }
        }
    }

    if (!firedNow.empty()) {
        PersistFiredLocked(db);
    }
    return firedNow;
}

} // namespace classpane
