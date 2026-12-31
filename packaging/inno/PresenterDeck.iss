; PresenterDeck per-user Windows installer (Inno Setup 6).
; Build with:
;   ISCC.exe /DPayloadDir=<unpacked runtime folder> /DOutputDir=<output folder> PresenterDeck.iss
; PayloadDir must contain PresenterDeck.exe and resources\app.asar.

#define AppName "PresenterDeck"
#define AppVersion "0.3.9"
#define AppPublisher "PresenterDeck"

#ifndef PayloadDir
  #define PayloadDir "..\..\dist\win-unpacked"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\dist\release"
#endif
#ifndef InstallerMutex
  #define InstallerMutex "PresenterDeck.Setup.v039"
#endif

[Setup]
AppId={{31A80CB0-345F-4B60-AD48-01C935CDF140}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
VersionInfoProductName={#AppName}
VersionInfoProductVersion={#AppVersion}
VersionInfoVersion={#AppVersion}.0
VersionInfoDescription={#AppName} Setup
VersionInfoCompany={#AppPublisher}
VersionInfoOriginalFileName=PresenterDeck-{#AppVersion}-Setup-x64.exe
DefaultDirName={localappdata}\Programs\{#AppName}
DefaultGroupName={#AppName}
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=PresenterDeck-{#AppVersion}-Setup-x64
SetupIconFile=assets\brand-app.ico
UninstallDisplayIcon={app}\PresenterDeck.exe
UninstallDisplayName={#AppName} {#AppVersion}
WizardStyle=modern
DisableWelcomePage=no
DisableProgramGroupPage=yes
DisableReadyPage=yes
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
InternalCompressLevel=normal
SetupLogging=yes
CloseApplications=yes
RestartApplications=no
ChangesAssociations=no
ChangesEnvironment=no
UsePreviousAppDir=no
DirExistsWarning=no
AllowNoIcons=yes
ShowLanguageDialog=no
LanguageDetectionMethod=none
UsePreviousLanguage=no
SetupMutex={#InstallerMutex}

[Languages]
Name: "chinesesimplified"; MessagesFile: "languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
english.InstallOptionsGroup=Installation options:
chinesesimplified.InstallOptionsGroup=安装选项：
english.UninstallShortcutName=Uninstall PresenterDeck
chinesesimplified.UninstallShortcutName=卸载 PresenterDeck
english.LaunchShortcutComment=Launch PresenterDeck
chinesesimplified.LaunchShortcutComment=启动 PresenterDeck
english.UninstallShortcutComment=Uninstall PresenterDeck
chinesesimplified.UninstallShortcutComment=卸载 PresenterDeck
english.LanguageSwitchFailed=Could not reopen Setup in the selected language. Please start Setup again and choose the language.
chinesesimplified.LanguageSwitchFailed=无法以所选语言重新打开安装程序。请重新启动安装程序并选择语言。
english.OverwriteInstall=Overwrite installation (keep settings and decks; clear to change folder)
chinesesimplified.OverwriteInstall=覆盖安装（保留现有设置和稿件；取消勾选可更改位置）
english.FolderExistsWarning=The target folder already exists. Installing there may overwrite files with the same names. Continue?
chinesesimplified.FolderExistsWarning=目标文件夹已存在。继续安装可能覆盖其中的同名文件，是否继续？

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:InstallOptionsGroup}"

[Files]
Source: "{#PayloadDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\PresenterDeck"; Filename: "{app}\PresenterDeck.exe"; WorkingDir: "{app}"; AppUserModelID: "com.presenterdeck.app"; Comment: "{cm:LaunchShortcutComment}"
Name: "{autodesktop}\PresenterDeck"; Filename: "{app}\PresenterDeck.exe"; WorkingDir: "{app}"; AppUserModelID: "com.presenterdeck.app"; Comment: "{cm:LaunchShortcutComment}"; Tasks: desktopicon
Name: "{autoprograms}\{cm:UninstallShortcutName}"; Filename: "{uninstallexe}"; Comment: "{cm:UninstallShortcutComment}"

[Run]
Filename: "{app}\PresenterDeck.exe"; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,PresenterDeck}"; Flags: nowait postinstall skipifsilent skipifdoesntexist

[Code]
var
  LanguageSwitchButton: TNewButton;
  OverwriteInstallCheckBox: TNewCheckBox;
  SwitchingLanguage: Boolean;
  ExistingInstallDir: String;
  HasExistingInstallation: Boolean;

function NormalizeInstallDir(const Value: String): String;
var
  Dir: String;
begin
  Dir := Trim(Value);
  if (Length(Dir) >= 2) and (Dir[1] = '"') and (Dir[Length(Dir)] = '"') then
    Dir := Copy(Dir, 2, Length(Dir) - 2);
  while (Length(Dir) > 3) and (Dir[Length(Dir)] = '\') do
    Delete(Dir, Length(Dir), 1);
  Result := Dir;
end;

function ReadInstallDir(const RootKey: Integer): String;
var
  Dir: String;
begin
  Result := '';
  if RegQueryStringValue(RootKey,
    'Software\Microsoft\Windows\CurrentVersion\Uninstall\{31A80CB0-345F-4B60-AD48-01C935CDF140}_is1',
    'InstallLocation', Dir) then
  begin
    Dir := NormalizeInstallDir(Dir);
    if Dir <> '' then
      Result := Dir;
  end;
end;

function FindExistingInstallDir: String;
begin
  Result := ReadInstallDir(HKCU);
  if Result = '' then
    Result := ReadInstallDir(HKCU64);
end;

procedure UpdateOverwriteControls;
begin
  if not HasExistingInstallation then
    Exit;
  if OverwriteInstallCheckBox.Checked then
    WizardForm.DirEdit.Text := ExistingInstallDir;
  WizardForm.DirEdit.Enabled := not OverwriteInstallCheckBox.Checked;
  WizardForm.DirBrowseButton.Enabled := not OverwriteInstallCheckBox.Checked;
end;

procedure OverwriteInstallCheckBoxClick(Sender: TObject);
begin
  UpdateOverwriteControls;
end;

procedure LanguageSwitchButtonClick(Sender: TObject);
var
  RequestedLanguage: String;
  SetupExe: String;
  LaunchParameters: String;
  LaunchResultCode: Integer;
begin
  if ActiveLanguage = 'chinesesimplified' then
    RequestedLanguage := 'english'
  else
    RequestedLanguage := 'chinesesimplified';

  SetupExe := ExpandConstant('{srcexe}');
  LaunchParameters := '/D /C ping -n 2 127.0.0.1 >NUL & start "" "' + SetupExe + '" /LANG=' + RequestedLanguage;
  if Exec(ExpandConstant('{cmd}'), LaunchParameters, ExtractFileDir(SetupExe),
    SW_HIDE, ewNoWait, LaunchResultCode) then
  begin
    SwitchingLanguage := True;
    WizardForm.Close;
  end
  else
    MsgBox(CustomMessage('LanguageSwitchFailed'), mbError, MB_OK);
end;

procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean);
begin
  if SwitchingLanguage then
    Confirm := False;
end;

procedure InitializeWizard;
begin
  LanguageSwitchButton := TNewButton.Create(WizardForm);
  LanguageSwitchButton.Parent := WizardForm;
  LanguageSwitchButton.Width := ScaleX(92);
  LanguageSwitchButton.Height := ScaleY(28);
  LanguageSwitchButton.OnClick := @LanguageSwitchButtonClick;

  ExistingInstallDir := FindExistingInstallDir;
  HasExistingInstallation := ExistingInstallDir <> '';
  OverwriteInstallCheckBox := TNewCheckBox.Create(WizardForm);
  { Share the directory page's coordinate system so the option sits below DirEdit. }
  OverwriteInstallCheckBox.Parent := WizardForm.DirEdit.Parent;
  OverwriteInstallCheckBox.Caption := CustomMessage('OverwriteInstall');
  OverwriteInstallCheckBox.Visible := False;
  OverwriteInstallCheckBox.Enabled := HasExistingInstallation;
  OverwriteInstallCheckBox.Checked := HasExistingInstallation;
  OverwriteInstallCheckBox.OnClick := @OverwriteInstallCheckBoxClick;
  if HasExistingInstallation then
    WizardForm.DirEdit.Text := ExistingInstallDir;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  LanguageSwitchButton.Visible := CurPageID = wpWelcome;
  if LanguageSwitchButton.Visible then
  begin
    if ActiveLanguage = 'chinesesimplified' then
      LanguageSwitchButton.Caption := 'English'
    else
      LanguageSwitchButton.Caption := '中文';
    LanguageSwitchButton.Left := WizardForm.ClientWidth - LanguageSwitchButton.Width - ScaleX(20);
    LanguageSwitchButton.Top := WizardForm.ClientHeight - LanguageSwitchButton.Height - ScaleY(82);
    LanguageSwitchButton.BringToFront;
  end;

  OverwriteInstallCheckBox.Visible := (CurPageID = wpSelectDir) and HasExistingInstallation;
  if CurPageID = wpSelectDir then
  begin
    if HasExistingInstallation then
    begin
      { These coordinates are final only after the wizard page is visible. }
      OverwriteInstallCheckBox.Left := WizardForm.DirEdit.Left;
      OverwriteInstallCheckBox.Top := WizardForm.DirEdit.Top + WizardForm.DirEdit.Height + ScaleY(14);
      OverwriteInstallCheckBox.Width := WizardForm.DirEdit.Width + WizardForm.DirBrowseButton.Width;
      OverwriteInstallCheckBox.Height := ScaleY(24);
      OverwriteInstallCheckBox.BringToFront;
      UpdateOverwriteControls
    end
    else
    begin
      WizardForm.DirEdit.Enabled := True;
      WizardForm.DirBrowseButton.Enabled := True;
    end;
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if (CurPageID = wpSelectDir) and
     (not (HasExistingInstallation and OverwriteInstallCheckBox.Checked)) and
     DirExists(WizardForm.DirEdit.Text) then
  begin
    if MsgBox(CustomMessage('FolderExistsWarning'), mbConfirmation, MB_YESNO) = IDNO then
      Result := False;
  end;
end;
