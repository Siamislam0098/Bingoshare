Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptFolder = fso.GetParentFolderName(WScript.ScriptFullName)
appExe = scriptFolder & "\app\BingoShare.exe"

filePath = WScript.Arguments(0)
expiry = "1h"
If WScript.Arguments.Count > 1 Then expiry = WScript.Arguments(1)

cmd = """" & appExe & """ """ & filePath & """ """ & expiry & """"
shell.Run cmd, 0, False