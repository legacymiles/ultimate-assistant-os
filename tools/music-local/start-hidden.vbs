' The music studio (Mashup, Remix, Sample, Song in Jarvis Audio Studio), started
' with no console window. This is what the Startup shortcut runs
' (install-autostart.ps1), so 127.0.0.1:3393 is already answering when the owner
' signs in and the studio never says "your PC is off".
' Output goes to out\music-local.log.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
sh.Run "cmd /c """ & here & "\run.cmd""", 0, False
