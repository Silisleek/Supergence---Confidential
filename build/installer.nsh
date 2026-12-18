!ifndef BUILD_UNINSTALLER
  !include "nsDialogs.nsh"
  !include "WordFunc.nsh"

  Var sgAlreadyInstalled
  Var sgInstalledVersion
  Var sgInstalledDir
  Var sgHasUpdate
  Var sgMaintAction
  Var sgKeepData
  Var sgAppWasRunning
  Var sgInstanceCount
  Var sgNextInstanceNum
  Var sgNewInstanceName
  Var sgExtraDir
  Var sgNewInstanceId

  Var sgMaintDialog
  Var sgRadioUpdate
  Var sgRadioReinstall
  Var sgRadioInstallExtra
  Var sgRadioDelete
  Var sgCheckKeepData
  Var sgEditExtraName
  Var sgEditExtraDir
  Var sgBtnBrowseExtra

  Var sgNameDialog
  Var sgEditFreshName
!endif

!macro customInit
  StrCpy $sgAlreadyInstalled "0"
  StrCpy $sgInstalledVersion ""
  StrCpy $sgInstalledDir ""
  StrCpy $sgHasUpdate "0"
  StrCpy $sgMaintAction "install"
  StrCpy $sgKeepData "1"
  StrCpy $sgAppWasRunning "0"
  StrCpy $sgInstanceCount "0"
  StrCpy $sgNextInstanceNum "1"
  StrCpy $sgNewInstanceName "Supergence 1"
  StrCpy $sgExtraDir "$LOCALAPPDATA\Programs\Supergence-2"

  ; Check live instances registered by the always-running beacon / existing installations
  StrCpy $0 0
  ${Do}
    EnumRegKey $1 HKCU "Software\Supergence\Instances" $0
    ${If} $1 == ""
      ${ExitDo}
    ${EndIf}
    IntOp $sgInstanceCount $sgInstanceCount + 1
    ${If} $sgInstalledDir == ""
      ReadRegStr $2 HKCU "Software\Supergence\Instances\$1" "InstallDir"
      ${If} $2 != ""
      ${AndIf} ${FileExists} "$2\Supergence.exe"
        StrCpy $sgInstalledDir "$2"
        ReadRegStr $sgInstalledVersion HKCU "Software\Supergence\Instances\$1" "Version"
      ${EndIf}
    ${EndIf}
    IntOp $0 $0 + 1
  ${Loop}

  ${If} $sgInstalledDir == ""
    ReadRegStr $sgInstalledVersion HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ReadRegStr $sgInstalledDir HKCU "${UNINSTALL_REGISTRY_KEY}" "InstallLocation"
  ${EndIf}
  ${If} $sgInstalledDir == ""
    ReadRegStr $sgInstalledVersion HKLM "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ReadRegStr $sgInstalledDir HKLM "${UNINSTALL_REGISTRY_KEY}" "InstallLocation"
  ${EndIf}
  ${If} $sgInstalledDir == ""
    ReadRegStr $sgInstalledDir HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\Supergence.exe" "Path"
  ${EndIf}

  ${If} $sgInstalledDir != ""
  ${AndIf} ${FileExists} "$sgInstalledDir\Supergence.exe"
    StrCpy $sgAlreadyInstalled "1"
    StrCpy $INSTDIR "$sgInstalledDir"
    ${If} $sgInstanceCount == "0"
      StrCpy $sgInstanceCount "1"
    ${EndIf}
    IntOp $sgNextInstanceNum $sgInstanceCount + 1
    StrCpy $sgNewInstanceName "Supergence $sgNextInstanceNum"
    StrCpy $sgExtraDir "$LOCALAPPDATA\Programs\Supergence-$sgNextInstanceNum"
    ${If} $sgInstalledVersion != ""
      ${VersionCompare} "${VERSION}" "$sgInstalledVersion" $0
      ${If} $0 == 1
        StrCpy $sgHasUpdate "1"
        StrCpy $sgMaintAction "update"
      ${Else}
        StrCpy $sgHasUpdate "0"
        StrCpy $sgMaintAction "reinstall"
      ${EndIf}
    ${Else}
      StrCpy $sgInstalledVersion "${VERSION}"
      StrCpy $sgMaintAction "reinstall"
    ${EndIf}
  ${EndIf}
!macroend

!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    ; Do not force-stop Supergence when updating, reinstalling, or adding another instance.
    ${nsProcess::FindProcess} "Supergence.exe" $R0
    ${If} $R0 == 0
      StrCpy $sgAppWasRunning "1"
    ${Else}
      StrCpy $sgAppWasRunning "0"
    ${EndIf}
  !else
    ${nsProcess::FindProcess} "Supergence.exe" $R0
    ${If} $R0 == 0
      ${nsProcess::CloseProcess} "Supergence.exe" $R0
      Sleep 500
    ${EndIf}
  !endif
!macroend

!ifndef BUILD_UNINSTALLER
!macro customPageAfterChangeDir
  Page custom sgFreshNamePageCreate sgFreshNamePageLeave
  Page custom sgMaintenancePageCreate sgMaintenancePageLeave

  Function sgFreshNamePageCreate
    ${If} $sgAlreadyInstalled == "1"
      Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "Name your Supergence instance" "Give this Supergence installation a custom name (e.g. Supergence 1)."

    nsDialogs::Create 1018
    Pop $sgNameDialog
    ${If} $sgNameDialog == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 24u "Install folder: $INSTDIR"
    Pop $0

    ${NSD_CreateLabel} 0 30u 100% 14u "Instance name (shown in titlebar, shortcuts, and Settings):"
    Pop $0

    ${NSD_CreateText} 0 48u 100% 16u "$sgNewInstanceName"
    Pop $sgEditFreshName

    nsDialogs::Show
  FunctionEnd

  Function sgFreshNamePageLeave
    ${NSD_GetText} $sgEditFreshName $0
    ${If} $0 != ""
      StrCpy $sgNewInstanceName "$0"
    ${Else}
      StrCpy $sgNewInstanceName "Supergence 1"
    ${EndIf}
  FunctionEnd

  Function sgBrowseExtraDir
    ${NSD_GetText} $sgEditExtraDir $0
    nsDialogs::SelectFolderDialog "Select folder for the new Supergence installation" "$0"
    Pop $1
    ${If} $1 != "error"
      ${NSD_SetText} $sgEditExtraDir "$1"
    ${EndIf}
  FunctionEnd

  Function sgMaintenanceRadioChanged
    ${NSD_GetState} $sgRadioDelete $0
    ${If} $0 == ${BST_CHECKED}
      EnableWindow $sgCheckKeepData 1
    ${Else}
      EnableWindow $sgCheckKeepData 0
    ${EndIf}

    ${NSD_GetState} $sgRadioInstallExtra $1
    ${If} $1 == ${BST_CHECKED}
      EnableWindow $sgEditExtraName 1
      EnableWindow $sgEditExtraDir 1
      EnableWindow $sgBtnBrowseExtra 1
    ${Else}
      EnableWindow $sgEditExtraName 0
      EnableWindow $sgEditExtraDir 0
      EnableWindow $sgBtnBrowseExtra 0
    ${EndIf}
  FunctionEnd

  Function sgMaintenancePageCreate
    ${If} $sgAlreadyInstalled != "1"
      Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "Supergence is already installed" "Update, reinstall, delete, or install another Supergence in a new folder."

    nsDialogs::Create 1018
    Pop $sgMaintDialog
    ${If} $sgMaintDialog == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 14u "Installed ($sgInstanceCount): v$sgInstalledVersion at $sgInstalledDir"
    Pop $0

    ${If} $sgHasUpdate == "1"
      ${NSD_CreateRadioButton} 0 18u 100% 14u "Update Supergence to v${VERSION} (keeps all chats, history, and data)"
      Pop $sgRadioUpdate
      ${NSD_Check} $sgRadioUpdate
    ${Else}
      ${NSD_CreateRadioButton} 0 18u 100% 14u "Update Supergence (already on latest v$sgInstalledVersion — no newer update)"
      Pop $sgRadioUpdate
      EnableWindow $sgRadioUpdate 0
    ${EndIf}
    ${NSD_OnClick} $sgRadioUpdate sgMaintenanceRadioChanged

    ${NSD_CreateRadioButton} 0 34u 100% 14u "Reinstall Supergence (keeps older chats, memory, and workspace working)"
    Pop $sgRadioReinstall
    ${If} $sgHasUpdate != "1"
      ${NSD_Check} $sgRadioReinstall
    ${EndIf}
    ${NSD_OnClick} $sgRadioReinstall sgMaintenanceRadioChanged

    ${NSD_CreateRadioButton} 0 50u 100% 14u "Install one more Supergence somewhere else (isolated port & data)"
    Pop $sgRadioInstallExtra
    ${NSD_OnClick} $sgRadioInstallExtra sgMaintenanceRadioChanged

    ${NSD_CreateLabel} 16u 66u 22% 12u "Name:"
    Pop $0
    ${NSD_CreateText} 38% 64u 58% 14u "$sgNewInstanceName"
    Pop $sgEditExtraName
    EnableWindow $sgEditExtraName 0

    ${NSD_CreateLabel} 16u 82u 22% 12u "Folder:"
    Pop $0
    ${NSD_CreateText} 38% 80u 44% 14u "$sgExtraDir"
    Pop $sgEditExtraDir
    EnableWindow $sgEditExtraDir 0
    ${NSD_CreateButton} 83% 80u 13% 14u "..."
    Pop $sgBtnBrowseExtra
    ${NSD_OnClick} $sgBtnBrowseExtra sgBrowseExtraDir
    EnableWindow $sgBtnBrowseExtra 0

    ${NSD_CreateRadioButton} 0 99u 100% 14u "Delete Supergence from this computer"
    Pop $sgRadioDelete
    ${NSD_OnClick} $sgRadioDelete sgMaintenanceRadioChanged

    ${NSD_CreateCheckBox} 16u 115u 92% 14u "Keep my chats, history, and interactions for future use"
    Pop $sgCheckKeepData
    ${NSD_Check} $sgCheckKeepData
    EnableWindow $sgCheckKeepData 0

    nsDialogs::Show
  FunctionEnd

  Function sgMaintenancePageLeave
    ${NSD_GetState} $sgRadioDelete $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $sgMaintAction "delete"
      ${NSD_GetState} $sgCheckKeepData $1
      ${If} $1 == ${BST_CHECKED}
        StrCpy $sgKeepData "1"
      ${Else}
        StrCpy $sgKeepData "0"
      ${EndIf}

      ; Close running instance only when user explicitly chooses Delete
      ${nsProcess::FindProcess} "Supergence.exe" $R0
      ${If} $R0 == 0
        ${nsProcess::CloseProcess} "Supergence.exe" $R1
        Sleep 800
      ${EndIf}

      ${If} ${FileExists} "$sgInstalledDir\Uninstall Supergence.exe"
        ExecWait '"$sgInstalledDir\Uninstall Supergence.exe" /S _?=$sgInstalledDir'
      ${EndIf}

      DeleteRegKey HKCU "Software\Supergence\Instances"

      ${If} $sgKeepData != "1"
        RMDir /r "C:\Supergence\data"
        RMDir /r "C:\Supergence\workspace"
        RMDir "C:\Supergence"
        RMDir /r "$APPDATA\Supergence"
        RMDir /r "$LOCALAPPDATA\Supergence"
      ${EndIf}

      ${If} $sgKeepData == "1"
        MessageBox MB_OK|MB_ICONINFORMATION "Supergence has been deleted. Your chats, history, and workspace data were preserved."
      ${Else}
        MessageBox MB_OK|MB_ICONINFORMATION "Supergence and its local data have been removed."
      ${EndIf}
      Quit
    ${EndIf}

    ${NSD_GetState} $sgRadioInstallExtra $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $sgMaintAction "install-extra"
      ${NSD_GetText} $sgEditExtraName $1
      ${If} $1 != ""
        StrCpy $sgNewInstanceName "$1"
      ${EndIf}
      ${NSD_GetText} $sgEditExtraDir $2
      ${If} $2 == ""
        MessageBox MB_OK|MB_ICONEXCLAMATION "Please choose an installation folder for the new Supergence."
        Abort
      ${EndIf}
      StrCpy $INSTDIR "$2"
      Return
    ${EndIf}

    ${NSD_GetState} $sgRadioUpdate $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $sgMaintAction "update"
    ${Else}
      StrCpy $sgMaintAction "reinstall"
    ${EndIf}
  FunctionEnd
!macroend
!endif

!macro customInstall
  DetailPrint "Configuring Supergence Instance & Shell Registration..."

  System::Call 'kernel32::GetTickCount() i .r0'
  StrCpy $sgNewInstanceId "sg-$0"
  ${If} $sgMaintAction == "install"
    StrCpy $sgNewInstanceId "sg-primary"
  ${EndIf}

  ; Persist per-instance manifest inside $INSTDIR so Supergence knows its custom name & isolated userData
  CreateDirectory "$LOCALAPPDATA\Supergence"
  CreateDirectory "$LOCALAPPDATA\Supergence\instances"
  CreateDirectory "$LOCALAPPDATA\Supergence\instances\$sgNewInstanceId"
  CreateDirectory "$LOCALAPPDATA\Supergence\instances\$sgNewInstanceId\userData"

  ${IfNot} ${FileExists} "$INSTDIR\supergence-instance.json"
    ${WordReplace} "$INSTDIR" "\" "\\" "+" $R1
    ${WordReplace} "$LOCALAPPDATA\Supergence\instances\$sgNewInstanceId\userData" "\" "\\" "+" $R2
    FileOpen $1 "$INSTDIR\supergence-instance.json" w
    FileWrite $1 '{"id":"$sgNewInstanceId","name":"$sgNewInstanceName","installDir":"$R1","userDataDir":"$R2"}'
    FileClose $1
  ${EndIf}

  ; Register this instance in HKCU\Software\Supergence\Instances\<id>
  WriteRegStr HKCU "Software\Supergence\Instances\$sgNewInstanceId" "Name" "$sgNewInstanceName"
  WriteRegStr HKCU "Software\Supergence\Instances\$sgNewInstanceId" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Supergence\Instances\$sgNewInstanceId" "UserDataDir" "$LOCALAPPDATA\Supergence\instances\$sgNewInstanceId\userData"
  WriteRegStr HKCU "Software\Supergence\Instances\$sgNewInstanceId" "ExecutablePath" "$INSTDIR\Supergence.exe"
  WriteRegStr HKCU "Software\Supergence\Instances\$sgNewInstanceId" "Version" "${VERSION}"

  ; Create instance-named shortcut on Desktop & Start Menu when installing an additional or named instance
  CreateShortCut "$DESKTOP\$sgNewInstanceName (Beta).lnk" "$INSTDIR\Supergence.exe" "" "$INSTDIR\Supergence.exe" 0
  CreateShortCut "$SMPROGRAMS\$sgNewInstanceName (Beta).lnk" "$INSTDIR\Supergence.exe" "" "$INSTDIR\Supergence.exe" 0

  ; Register in Windows App Paths (for Run dialog and shell execution)
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\Supergence.exe" "" "$INSTDIR\Supergence.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\Supergence.exe" "Path" "$INSTDIR"

  ; Register in Windows Applications for shell:appsfolder recognition
  WriteRegStr HKCU "Software\Classes\Applications\Supergence.exe" "FriendlyAppName" "$sgNewInstanceName (Beta)"
  WriteRegStr HKCU "Software\Classes\Applications\Supergence.exe" "ApplicationCompany" "Supergence"
  WriteRegStr HKCU "Software\Classes\Applications\Supergence.exe\DefaultIcon" "" "$INSTDIR\Supergence.exe,0"

  ; Initialize AppData live-patch channel
  CreateDirectory "$APPDATA\Supergence"
  CreateDirectory "$APPDATA\Supergence\live-patch"

  ; Signal any already-running Supergence instance ONLY when updating or reinstalling
  ${If} $sgAppWasRunning == "1"
    ${If} $sgMaintAction == "update"
    ${OrIf} $sgMaintAction == "reinstall"
      System::Call 'kernel32::GetTickCount() i .r0'
      FileOpen $1 "$APPDATA\Supergence\live-patch\manifest.json" w
      FileWrite $1 '{"version":"${VERSION}","mode":"$sgMaintAction","requiresRestart":true,"tick":$0}'
      FileClose $1
    ${EndIf}
  ${EndIf}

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
