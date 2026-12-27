; Custom NSIS hooks for Tech Monster (electron-builder includes this file automatically).

; Older builds (1.3.x - 1.5.x) accidentally packaged Android Gradle build output
; under resources\app.asar.unpacked\node_modules\@capacitor. Some of those files
; produce paths longer than MAX_PATH once the old uninstaller tries to move them
; to its temp folder (the atomic rename used during silent/--updated installs),
; which makes the legacy uninstaller abort and blocks automatic updates.
; They are dead weight on desktop, so remove that folder from the previous
; installation before the old uninstaller runs.
!macro customInit
  StrCmp $INSTDIR "" +3
  nsExec::Exec 'cmd.exe /c if exist "\\?\$INSTDIR\resources\app.asar.unpacked" rd /s /q "\\?\$INSTDIR\resources\app.asar.unpacked"'
  Pop $0
!macroend
