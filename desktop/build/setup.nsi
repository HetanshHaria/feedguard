; FeedGuard for Windows — per-user installer (no admin rights needed).
; Built on Linux from the electron-builder output:
;   npx electron-builder --win dir --x64 && makensis -NOCD -DVERSION=1.0.0 build/setup.nsi
!define APP "FeedGuard"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
Unicode true
Name "${APP} ${VERSION}"
OutFile "release/FeedGuard-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\FeedGuard"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "build/icon.ico"
UninstallIcon "build/icon.ico"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "CompanyName" "KhetLabs"
VIAddVersionKey "FileDescription" "${APP} installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "KhetLabs"
!include "MUI2.nsh"
!define MUI_ICON "build/icon.ico"
!define MUI_UNICON "build/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\FeedGuard.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open FeedGuard"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Install"
  ; Close a running copy first (updates run while the app is open).
  nsExec::Exec 'taskkill /F /IM FeedGuard.exe'
  Sleep 800
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources"
  File /r "release/win-unpacked/*.*"
  File "build/icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall FeedGuard.exe"
  CreateShortcut "$SMPROGRAMS\FeedGuard.lnk" "$INSTDIR\FeedGuard.exe" "" "$INSTDIR\icon.ico"
  CreateShortcut "$DESKTOP\FeedGuard.lnk" "$INSTDIR\FeedGuard.exe" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FeedGuard" "DisplayName" "FeedGuard"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FeedGuard" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FeedGuard" "Publisher" "KhetLabs"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FeedGuard" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FeedGuard" "UninstallString" '"$INSTDIR\Uninstall FeedGuard.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FeedGuard" "NoModify" 1
  ; A silent update (/S) restarts the app itself.
  IfSilent 0 +2
    Exec '"$INSTDIR\FeedGuard.exe"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM FeedGuard.exe'
  Sleep 800
  Delete "$SMPROGRAMS\FeedGuard.lnk"
  Delete "$DESKTOP\FeedGuard.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FeedGuard"
SectionEnd
