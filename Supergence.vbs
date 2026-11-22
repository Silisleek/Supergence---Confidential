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
    WshShell.Run "node bin\supergence.mjs start", 0, False
    WScript.Sleep 1500
    WshShell.Run "http://localhost:3009/", 1, False
End If
