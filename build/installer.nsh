!macro customInstall
  DetailPrint "Configuring Supergence AppData & Shell Registration..."

  ; Register in Windows App Paths (for Run dialog and shell execution)
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\Supergence.exe" "" "$INSTDIR\Supergence.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\Supergence.exe" "Path" "$INSTDIR"

  ; Register in Windows Applications for shell:appsfolder recognition
  WriteRegStr HKCU "Software\Classes\Applications\Supergence.exe" "FriendlyAppName" "Supergence SIS 1.0"
  WriteRegStr HKCU "Software\Classes\Applications\Supergence.exe" "ApplicationCompany" "Supergence"
  WriteRegStr HKCU "Software\Classes\Applications\Supergence.exe\DefaultIcon" "" "$INSTDIR\Supergence.exe,0"

  ; Initialize canonical C:\Supergence structure for persistent user cognitive data
  CreateDirectory "C:\Supergence"
  CreateDirectory "C:\Supergence\data"
  CreateDirectory "C:\Supergence\data\conversations"
  CreateDirectory "C:\Supergence\data\memory"
  CreateDirectory "C:\Supergence\data\theories"
  CreateDirectory "C:\Supergence\data\research"
  CreateDirectory "C:\Supergence\data\rules"
  CreateDirectory "C:\Supergence\data\skills"
  CreateDirectory "C:\Supergence\data\tools\custom"
  CreateDirectory "C:\Supergence\workspace"
  CreateDirectory "C:\Supergence\workspace\chats"

  ; Initialize AppData structure as secondary fallback
  CreateDirectory "$APPDATA\Supergence"
  CreateDirectory "$APPDATA\Supergence\data"
  CreateDirectory "$APPDATA\Supergence\workspace"

  ; Refresh Windows Shell so shell:appsfolder updates immediately
  System::Call 'shell32.dll::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\Supergence.exe"
  DeleteRegKey HKCU "Software\Classes\Applications\Supergence.exe"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Supergence"
  Delete "$SMSTARTUP\Supergence.lnk"
  Delete "$SMSTARTUP\Supergence-Autostart.vbs"
  Delete "$SMSTARTUP\Supergence-Autostart.bat"
  System::Call 'shell32.dll::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
