@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Nguyet Da Sat Thu

echo.
echo  ==============================================
echo    Nguyệt Dạ Sát Thủ - chạy game trên máy này
echo  ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [!] Chưa có Node.js. Hãy cài bản LTS tại https://nodejs.org rồi chạy lại file này.
  echo      Node.js is not installed. Install the LTS version from https://nodejs.org and run this file again.
  start "" "https://nodejs.org"
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo  [1/3] Cài thư viện lần đầu, chờ một chút...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
) else (
  echo  [1/3] Thư viện đã có sẵn.
)

echo  [2/3] Build game...
call npx vite build --logLevel warn
if errorlevel 1 goto :fail

echo  [3/3] Mở game trong trình duyệt. Cổng đang bận thì tự chuyển sang cổng khác.
echo        Điện thoại cùng Wi-Fi: mở địa chỉ "Network" in bên dưới.
echo        Đóng cửa sổ này hoặc bấm Ctrl+C để tắt game.
echo.
call npx vite preview --open --host --port 4173
goto :end

:fail
echo.
echo  [!] Có lỗi ở bước trên. Chụp màn hình cửa sổ này để hỏi tác giả.
pause
exit /b 1

:end
pause
