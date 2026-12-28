#define MyAppName "BingoShare"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "BingoGames"

[Setup]
AppId={{B1E6F5A2-9C3D-4E1A-8F2B-BINGOSHARE01}}
SetupIconFile=electron\assets\icon.ico
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\bingoshare
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=BingoShare-Setup
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64compatible
UsePreviousAppDir=yes
DirExistsWarning=no

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\app\BingoShare.exe"

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
; CLI + cleanup script (unchanged — used by the scheduled cleanup task)
Source: "src\*"; DestDir: "{app}\src"; Flags: recursesubdirs ignoreversion
Source: "node_modules\*"; DestDir: "{app}\node_modules"; Flags: recursesubdirs ignoreversion
Source: "runtime\*"; DestDir: "{app}\runtime"; Flags: recursesubdirs ignoreversion
Source: "credentials\client_secret.json"; DestDir: "{app}\credentials"; Flags: ignoreversion
Source: "run-cleanup.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "run-cleanup.vbs"; DestDir: "{app}"; Flags: ignoreversion

; Packaged Electron GUI app (replaces progress-gui.ps1 + runtime node for the GUI)
Source: "dist-electron\win-unpacked\*"; DestDir: "{app}\app"; Flags: recursesubdirs ignoreversion

; Launcher + docs
Source: "launch.vbs"; DestDir: "{app}"; Flags: ignoreversion
Source: "package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "README.md"; DestDir: "{app}"; Flags: ignoreversion

[Code]
function NormalizeDir(Dir: String): String;
begin
  if (ExtractFileName(RemoveBackslashUnlessRoot(Dir)) <> 'bingoshare') then
    Result := AddBackslash(Dir) + 'bingoshare'
  else
    Result := Dir;
end;

procedure InitializeWizard();
begin
  WizardForm.DirEdit.Text := NormalizeDir(WizardForm.DirEdit.Text);
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := MemoDirInfo;
end;

[Run]
Filename: "schtasks.exe"; Parameters: "/Create /SC MINUTE /MO 30 /TN ""BingoShareCleanup"" /TR ""wscript.exe \""{app}\run-cleanup.vbs\"""" /F"; Flags: runhidden; StatusMsg: "Scheduling cleanup task..."

Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare"" /v MUIVerb /t REG_SZ /d ""Share with bingoshare"" /f"; Flags: runhidden
Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare"" /v SubCommands /t REG_SZ /d """" /f"; Flags: runhidden

Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\01_5m"" /v MUIVerb /t REG_SZ /d ""5 minutes"" /f"; Flags: runhidden
Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\01_5m\command"" /ve /t REG_SZ /d ""wscript.exe \""{app}\launch.vbs\"" \""%1\"" \""5m\"""" /f"; Flags: runhidden

Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\02_10m"" /v MUIVerb /t REG_SZ /d ""10 minutes"" /f"; Flags: runhidden
Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\02_10m\command"" /ve /t REG_SZ /d ""wscript.exe \""{app}\launch.vbs\"" \""%1\"" \""10m\"""" /f"; Flags: runhidden

Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\03_1h"" /v MUIVerb /t REG_SZ /d ""1 hour"" /f"; Flags: runhidden
Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\03_1h\command"" /ve /t REG_SZ /d ""wscript.exe \""{app}\launch.vbs\"" \""%1\"" \""1h\"""" /f"; Flags: runhidden

Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\04_never"" /v MUIVerb /t REG_SZ /d ""Never"" /f"; Flags: runhidden
Filename: "reg.exe"; Parameters: "add ""HKCU\Software\Classes\*\shell\BingoShare\shell\04_never\command"" /ve /t REG_SZ /d ""wscript.exe \""{app}\launch.vbs\"" \""%1\"" \""never\"""" /f"; Flags: runhidden
Filename: "{app}\app\BingoShare.exe"; Flags: nowait postinstall skipifsilent; Description: "Launch BingoShare"

[UninstallRun]
Filename: "schtasks.exe"; Parameters: "/Delete /TN ""BingoShareCleanup"" /F"; Flags: runhidden; RunOnceId: "DelCleanupTask"
Filename: "reg.exe"; Parameters: "delete ""HKCU\Software\Classes\*\shell\BingoShare"" /f"; Flags: runhidden; RunOnceId: "DelContextMenu"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
Type: filesandordirs; Name: "{localappdata}\BingoShare"