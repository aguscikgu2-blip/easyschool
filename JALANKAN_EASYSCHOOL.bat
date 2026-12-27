@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (
  echo Dependensi belum terpasang. Menjalankan npm install...
  call npm install
  if errorlevel 1 exit /b 1
)
echo EasySchool development server: http://localhost:5173/easyschool/
call npm run dev
