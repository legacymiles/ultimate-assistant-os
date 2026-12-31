' Jarvis's local voice (Phonon TTS), started with no console window.
'
' This is what the Startup shortcut runs, so the voice is already listening on
' 127.0.0.1:8123 before Jarvis is opened. Without it the chat probes the port,
' finds nothing and falls back to the browser's robot voice - which is what
' happened every single reboot until 2026-12-30.
'
' Output goes to out\phonon.log, because a hidden process with nowhere to
' write is a process you cannot debug. start.mjs builds its own .venv on the
' first run, so a fresh checkout heals itself instead of failing quietly.
'
' start.mjs is named by its FULL path, not relative to the working directory:
' that path is the only thing that tells this node apart from every other node
' on the machine, and stopping the right one later depends on it.

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
If Not fso.FolderExists(here & "\out") Then fso.CreateFolder here & "\out"
sh.CurrentDirectory = here
sh.Run "cmd /c node """ & here & "\start.mjs"" >> ""out\phonon.log"" 2>&1", 0, False
