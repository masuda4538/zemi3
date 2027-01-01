@echo off
rem ───────────────────────────────────────────────────────────────
rem  学習支援アプリ：exe を 作る（ダブルクリックで 動く）
rem   1. npm run tauri build で アプリを 作る（はじめは 数分 かかる）
rem   2. できた exe を この フォルダーに「学習支援アプリ.exe」として 置く → ダブルクリックで 起動できる
rem  ※ プログラムを 変えたら、もう一度 この ファイルを ダブルクリックして 作りなおす
rem  ※ 開発中の 確認は 今までどおり、ターミナルで npm run tauri dev（こちらは すぐ 反映される）
rem  ※ 学習支援アプリ.exe は git に 入れない（.gitignore の *.exe）
rem  データベースの つなぎ先は 今までどおり src-tauri\.env（exe も ここを 読む）
rem ───────────────────────────────────────────────────────────────
setlocal
cd /d "%~dp0"
title 学習支援アプリ：exe を 作る

where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js（npm）が 見つかりません。setup-kit で 環境を 作ってから もう一度 ためしてください。
  pause
  exit /b 1
)
if not exist node_modules (
  echo 部品を 入れています（npm install）…
  call npm install
  if errorlevel 1 goto fail
)

echo.
echo exe を 作っています（はじめは 数分 かかります）…
echo.
call npm run tauri build -- --no-bundle
if errorlevel 1 goto fail

set "EXE="
for %%f in ("src-tauri\target\release\*.exe") do set "EXE=%%~f"
if not defined EXE goto fail

copy /y "%EXE%" "学習支援アプリ.exe" >nul
if errorlevel 1 (
  echo.
  echo 「学習支援アプリ.exe」を 置けませんでした。学習支援アプリ.exe を 閉じてから、もう一度 ためしてください。
  pause
  exit /b 1
)

echo.
echo ────────────────────────────────────────
echo  できました：%~dp0学習支援アプリ.exe
echo  ダブルクリックで 起動します。
echo ────────────────────────────────────────
pause
exit /b 0

:fail
echo.
echo 作れませんでした。上の エラーの 文を 見てください。
pause
exit /b 1
