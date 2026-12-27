' The 3D Assets builder, started with no console window. This is what the
' Startup shortcut runs. Its log is out\worker.log: a hidden process with
' nowhere to write is a process you cannot debug.

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
If Not fso.FolderExists(here & "\out") Then fso.CreateFolder here & "\out"
sh.CurrentDirectory = here
sh.Run "cmd /c node """ & here & "\worker.mjs"" >> ""out\worker.log"" 2>&1", 0, False
