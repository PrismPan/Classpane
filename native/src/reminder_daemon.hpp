#pragma once
#include <cstdint>
#include <deque>
#include <mutex>
#include <string>
#include <unordered_set>
#include <vector>
#include <winrt/Windows.Data.Json.h>

namespace classpane {

class DbStore;
class ToastNotify;
class TrayNotify;

struct NativeReminderItem {
    std::wstring key;
    std::wstring title;
    std::wstring body;
    int64_t fireAtMs = 0;
    bool playSound = true;
    std::wstring targetType;
    std::wstring targetId;
    std::wstring iconKind;
    bool isOverdueFollowUp = false;
    int followUpIndex = 0;
    int intervalMinutes = 0;
    std::wstring tag;
};

// Lightweight C++20 background reminder daemon so reminders keep firing
// reliably even when WebView2 is suspended in system tray low-power mode.
class ReminderDaemon {
public:
    void LoadFromDb(DbStore& db);
    void SyncSchedule(DbStore& db, const winrt::Windows::Data::Json::JsonArray& items);
    void CancelTarget(DbStore& db, const std::wstring& targetId);
    void RescheduleSnoozedTodo(
        DbStore& db,
        const std::wstring& todoId,
        const std::wstring& title,
        const std::wstring& body,
        int delayMinutes,
        bool playSound,
        int remainingRepeats,
        int intervalMinutes,
        int startingIndex);
    std::vector<NativeReminderItem> Tick(
        DbStore& db,
        ToastNotify& toast,
        TrayNotify& tray,
        bool* outTodosMutated = nullptr);

private:
    void RecordFiredLocked(const std::wstring& key);
    void PersistFiredLocked(DbStore& db);
    void PersistScheduleLocked(DbStore& db);

    std::mutex mutex_;
    std::vector<NativeReminderItem> schedule_;
    std::deque<std::wstring> firedOrder_;
    std::unordered_set<std::wstring> firedSet_;
};

} // namespace classpane
