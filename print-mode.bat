@echo off
rem 영수증 바로 인쇄 모드: 인쇄 창 없이 윈도우 기본 프린터로 바로 나옵니다.
rem 먼저 윈도우 설정에서 SEWOO SLK-TS100 을 기본 프린터로 정해 두세요.
echo.
echo  주소를 붙여 넣고 Enter (그냥 Enter = 이 폴더의 index.html)
set "URL="
set /p URL= 주소: 
if "%URL%"=="" set "URL=%~dp0index.html"
start "" msedge --kiosk-printing --no-first-run --no-default-browser-check --user-data-dir="%LOCALAPPDATA%\mungbam-print" "%URL%"
