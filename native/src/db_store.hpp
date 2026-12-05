#pragma once
#include <mutex>
#include <string>
#include <winsqlite/winsqlite3.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Data.Json.h>

namespace classpane {

std::wstring Utf8ToWide(const std::string& utf8);
std::string WideToUtf8(const std::wstring& wide);

class DbStore {
public:
    explicit DbStore(const std::wstring& dbPath);
    ~DbStore();

    DbStore(const DbStore&) = delete;
    DbStore& operator=(const DbStore&) = delete;

    bool IsOpen() const { return db_ != nullptr; }

    winrt::Windows::Data::Json::JsonObject LoadAll();
    std::string LoadRawJsonUtf8(const std::string& key);
    bool SaveKey(const std::string& key, const std::string& rawJsonUtf8);

    // Exports a portable backup object (strips API keys so backups are safe to share).
    winrt::Windows::Data::Json::JsonObject ExportBackupObject();

    // Atomically imports whitelisted state keys in a SQLite transaction.
    bool ImportSnapshot(const winrt::Windows::Data::Json::JsonObject& snapshot);

    // Background reminder / toast action persistence helpers (thread-safe).
    winrt::Windows::Data::Json::JsonArray LoadTodosArray();
    bool CompleteTodoById(const std::wstring& todoId, std::wstring* outTitle = nullptr);
    bool SnoozeTodoById(
        const std::wstring& todoId,
        int minutes,
        std::wstring* outTitle = nullptr,
        std::wstring* outBody = nullptr,
        int* outRemainingRepeats = nullptr,
        int* outIntervalMinutes = nullptr,
        bool* outPlaySound = nullptr,
        int* outStartingIndex = nullptr);
    bool RecordTodoReminderFired(
        const std::wstring& todoId,
        bool isOverdueFollowUp,
        int followUpIndex,
        const std::wstring& nowIso);

private:
    void InitSchema();
    std::string LoadRawJsonUtf8Locked(const std::string& key);
    bool SaveKeyLocked(const std::string& key, const std::string& rawJsonUtf8);
    std::string PrepareSettingsJsonForStorage(const std::string& rawJsonUtf8) const;

    sqlite3* db_ = nullptr;
    std::mutex mutex_;
};

} // namespace classpane
