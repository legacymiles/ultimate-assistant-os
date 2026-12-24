' gflow image's local endpoint, started with no console window.
'
' This is what the Startup shortcut runs (install-autostart.ps1 puts it there),
' so http://127.0.0.1:3392 is already answering when the owner signs in to
' Windows and Image Studio never has to say "start gflow". It opens no browser:
' Chrome only appears when a Flow step actually needs it. Output goes to
' out\flow-serve.log, because a hidden process with nowhere to write is a
' process you cannot debug.
'
' flow-serve.mjs is named by its FULL path, not relative to the working
' directory: that path is the only thing that tells this node apart from every
' other node on the machine, and stopping the right one later depends on it.
' A second start while one is already up exits quietly (flow-serve.mjs).

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
If Not fso.FolderExists(here & "\out") Then fso.CreateFolder here & "\out"
sh.CurrentDirectory = here
sh.Run "cmd /c node """ & here & "\flow-serve.mjs"" >> ""out\flow-serve.log"" 2>&1", 0, False
