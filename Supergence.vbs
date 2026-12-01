' Supergence Silent Launcher
' Starts Supergence without showing a persistent command prompt window.
Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")
strDir = FSO.GetParentFolderName(WScript.ScriptFullName)

If FSO.FileExists(strDir & "\release\Supergence-Portable-1.0.0.exe") Then
    WshShell.Run """" & strDir & "\release\Supergence-Portable-1.0.0.exe""", 1, False
ElseIf FSO.FileExists(strDir & "\release\win-unpacked\Supergence.exe") Then
    WshShell.Run """" & strDir & "\release\win-unpacked\Supergence.exe""", 1, False
Else
    WshShell.CurrentDirectory = strDir
    If WshShell.Run("cmd /c where node >nul 2>&1", 0, True) = 0 Then
        WshShell.Run "node bin\supergence.mjs start", 0, False
    Else
        MsgBox "Neither a compiled Supergence desktop binary nor Node.js runtime was detected." & vbCrLf & vbCrLf & "Please install Node.js from https://nodejs.org or run install.bat.", vbExclamation, "Supergence Launcher"
    End If
End If
