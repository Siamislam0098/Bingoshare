Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptFolder = fso.GetParentFolderName(WScript.ScriptFullName)

Set execObj = shell.Exec("""" & scriptFolder & "\run-cleanup.bat""")

Do While execObj.Status = 0
  WScript.Sleep 100
Loop