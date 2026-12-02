; HMS offline (LAN) installer -> HMS-Setup-<version>.exe
; Built by deploy\offline\build.ps1 (needs Inno Setup 6). Manual build:
;   ISCC.exe /DSourceDir=<dist-offline\HMS-Offline> /DOutputDir=<dist-offline> /DAppVersion=1.1.0 hms.iss
;
; The wizard extracts the package to a temp folder and runs the same install.ps1 used by the zip
; (fresh install or upgrade that keeps data\, .env and storage), so both ways behave identically.

#ifndef SourceDir
  #define SourceDir "..\..\..\dist-offline\HMS-Offline"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\..\dist-offline"
#endif
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{8E7A0C52-5B1E-4C7D-9A11-3F2B6D9C4A10}
AppName=Hospital Management System
AppVersion={#AppVersion}
AppVerName=Hospital Management System {#AppVersion}
AppPublisher=Taqaan Tech
AppPublisherURL=https://taqaantech.com
AppSupportURL=https://taqaantech.com
AppSupportPhone=0304-2320765
VersionInfoCompany=Taqaan Tech
VersionInfoDescription=Hospital Management System - offline (LAN) setup
VersionInfoProductName=Hospital Management System
VersionInfoVersion={#AppVersion}
DefaultDirName=C:\HMS
UsePreviousAppDir=yes
DirExistsWarning=no
DefaultGroupName=Hospital Management
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutputDir}
OutputBaseFilename=HMS-Setup-{#AppVersion}
SetupIconFile=..\files\hms.ico
UninstallDisplayIcon={app}\hms.ico
UninstallDisplayName=Hospital Management System
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=no
SetupLogging=yes

[Messages]
WelcomeLabel2=This will install the Hospital Management System server [ver] on this computer.%n%nOther computers and phones on the same network open it in their browser — nothing is installed on them.%n%nIf HMS is already installed, it will be updated. Your patients, bills, license and backups are kept (a backup is made first).
FinishedLabel=Hospital Management System is installed and running.

[Files]
; the whole package, unpacked to a temp folder; install.ps1 copies it into place
Source: "{#SourceDir}\*"; DestDir: "{tmp}\pkg"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
; "Hospital Management" (app window) icons on the desktop and in this folder are made by install.ps1,
; because they need the port and the browser found on this PC
Name: "{group}\Backup now"; Filename: "{app}\Backup now.bat"; WorkingDir: "{app}"
Name: "{group}\Restore backup"; Filename: "{app}\Restore backup.bat"; WorkingDir: "{app}"
Name: "{group}\Start HMS server"; Filename: "{app}\Start HMS.bat"; WorkingDir: "{app}"
Name: "{group}\Stop HMS server"; Filename: "{app}\Stop HMS.bat"; WorkingDir: "{app}"
Name: "{group}\Read me"; Filename: "{app}\README.txt"
Name: "{group}\Uninstall Hospital Management"; Filename: "{uninstallexe}"

[Run]
Filename: "{app}\Hospital Management.lnk"; Description: "Open Hospital Management now (enter the license key on first use)"; Flags: postinstall shellexec nowait skipifsilent runasoriginaluser

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\uninstall.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "HMSRemoveTask"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\php"
Type: filesandordirs; Name: "{app}\nginx"
Type: filesandordirs; Name: "{app}\templates"
Type: files; Name: "{app}\*.ps1"
Type: files; Name: "{app}\*.bat"
Type: files; Name: "{app}\*.txt"
Type: files; Name: "{app}\*.url"
Type: files; Name: "{app}\*.lnk"
Type: files; Name: "{app}\hms.ico"
Type: files; Name: "{group}\Hospital Management.lnk"
Type: files; Name: "{group}\Hospital Management.url"

[Code]
var
  InstallOk: Boolean;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  // nginx / PHP paths must not contain spaces
  if (CurPageID = wpSelectDir) and (Pos(' ', WizardDirValue) > 0) then
  begin
    MsgBox('Please choose a folder without spaces, for example C:\HMS', mbError, MB_OK);
    Result := False;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  rc: Integer;
  err: AnsiString;
  params: String;
begin
  if CurStep = ssPostInstall then
  begin
    WizardForm.StatusLabel.Caption := 'Setting up the database and starting the server... (this can take a minute)';
    WizardForm.ProgressGauge.Style := npbstMarquee;
    params := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\pkg\install.ps1') + '" -Target "' + ExpandConstant('{app}') + '" -Unattended';
    InstallOk := Exec('powershell.exe', params, ExpandConstant('{tmp}\pkg'), SW_HIDE, ewWaitUntilTerminated, rc) and (rc = 0);
    WizardForm.ProgressGauge.Style := npbstNormal;
    if not InstallOk then
    begin
      err := '';
      LoadStringFromFile(ExpandConstant('{%TEMP}\hms-install-error.txt'), err);
      SuppressibleMsgBox('HMS could not be set up:' + #13#10#13#10 + String(err) + #13#10#13#10 +
        'Logs are in ' + ExpandConstant('{app}\data\logs') + '. Please contact Taqaan Tech: 0304-2320765.', mbError, MB_OK, IDOK);
    end;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
var
  addr: AnsiString;
begin
  if CurPageID = wpFinished then
  begin
    if InstallOk and LoadStringFromFile(ExpandConstant('{app}\data\server-address.txt'), addr) then
      WizardForm.FinishedLabel.Caption := 'Hospital Management System is installed and running.' + #13#10#13#10 + String(addr) + #13#10 +
        'Give this computer a fixed IP address in the router so the address does not change.' + #13#10#13#10 +
        'Database and backups: ' + ExpandConstant('{app}\data')
    else if not InstallOk then
      WizardForm.FinishedLabel.Caption := 'Files were copied but the server could not be started. See the message shown before, or contact Taqaan Tech: 0304-2320765.';
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  // data\ = database, license, backups. Kept unless the user clearly says delete.
  if (CurUninstallStep = usPostUninstall) and DirExists(ExpandConstant('{app}\data')) and not UninstallSilent then
  begin
    if MsgBox('Also delete ALL hospital data (database, license and backups) in ' + ExpandConstant('{app}\data') + '?' + #13#10#13#10 +
      'Choose "No" to keep it (recommended) - installing HMS again will use it.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(ExpandConstant('{app}'), True, True, True);
  end;
end;
