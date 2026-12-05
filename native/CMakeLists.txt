cmake_minimum_required(VERSION 3.24)
cmake_policy(SET CMP0141 NEW)
set(CMAKE_MSVC_DEBUG_INFORMATION_FORMAT "Embedded")
project(ClasspaneNative LANGUAGES CXX RC)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Native Windows 11 C++20 Host + C++/WinRT + WebView2 + System WinSQLite3
add_executable(Classpane WIN32
    src/main.cpp
    src/db_store.cpp
    src/win_ocr.cpp
    src/tray_notify.cpp
    src/toast_notify.cpp
    src/file_dialog.cpp
    src/reminder_daemon.cpp
    src/secret_store.cpp
    src/app.rc
    src/app.manifest
)

target_include_directories(Classpane PRIVATE
    src
    third_party/webview2/build/native/include
)

target_compile_definitions(Classpane PRIVATE
    UNICODE
    _UNICODE
    WIN32_LEAN_AND_MEAN
    NOMINMAX
    _WIN32_WINNT=0x0A00
)

target_compile_options(Classpane PRIVATE
    /utf-8
    /EHsc
    /bigobj
    /await:strict
)

target_link_libraries(Classpane PRIVATE
    winsqlite3
    "${CMAKE_CURRENT_SOURCE_DIR}/third_party/webview2/build/native/x64/WebView2LoaderStatic.lib"
    user32
    gdi32
    gdiplus
    shell32
    ole32
    oleaut32
    shlwapi
    propsys
    dwmapi
    uxtheme
    advapi32
    crypt32
    windowsapp
    winmm
)

# Copy compiled UI dist/ next to Classpane.exe if present
add_custom_command(TARGET Classpane POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E echo "Classpane native C++20 executable ready."
)
