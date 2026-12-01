@echo off
setlocal DisableDelayedExpansion
set "SEED_SETUP_FILE=%~f0"
powershell.exe -NoProfile -Command "$x=[IO.File]::ReadAllText($env:SEED_SETUP_FILE); & ([ScriptBlock]::Create($x.Substring($x.LastIndexOf('# POWERSHELL START')+18)))"
if errorlevel 1 (pause & exit /b 1)
pause
exit /b 0
# POWERSHELL START
$ErrorActionPreference='Stop'
try {
  $src=Split-Path $env:SEED_SETUP_FILE
  $installRoot=Join-Path $env:ProgramFiles 'Blackmagic Design\DaVinci Resolve'
  $running=Get-Process -Name Resolve -ErrorAction SilentlyContinue | Select-Object -First 1
  if($running.Path){$installRoot=Split-Path $running.Path}
  $exe=Get-ChildItem -LiteralPath $installRoot -Recurse -Filter Electron.exe -File | Select-Object -First 1
  if(!$exe){throw 'Start DaVinci Resolve Studio and run the installer again.'}
  function FileDigest([string]$file) {
    $sha=[Security.Cryptography.SHA256]::Create()
    $stream=[IO.File]::OpenRead($file)
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','').ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
  }
  # This section is read as UTF-8 by .NET, including both Unicode menu names.
  $entries=@('Seed Audio Studio.lua','ElevenLabs 电影配音.lua')
  $checkedEntries=@()
  $manifest=Join-Path $src 'checksums.sha256'
  $version='release-'+(FileDigest $manifest).Substring(0,16).ToLower()
  $root=Join-Path $env:APPDATA 'Seed Audio Studio'
  $target=Join-Path $root $version
  $stage=Join-Path $root ('.stage-'+[guid]::NewGuid())
  $scripts=Join-Path $env:APPDATA 'Blackmagic Design\DaVinci Resolve\Support\Fusion\Scripts\Utility'
  [IO.Directory]::CreateDirectory($stage) | Out-Null
  [IO.Directory]::CreateDirectory($scripts) | Out-Null
  foreach($line in [IO.File]::ReadAllLines($manifest)){
    if($line -notmatch '^([0-9a-f]{64})  (.+)$'){throw 'Invalid manifest'}
    $hash=$Matches[1]; $rel=$Matches[2]
    if($rel -cin $entries){ $checkedEntries += $rel }
    elseif($rel -cnotmatch '^app/[A-Za-z0-9_./-]+$' -or $rel.Contains('..')){throw 'Invalid path'}
    $file=Join-Path $src $rel
    if((FileDigest $file) -ne $hash){throw "Package verification failed: $rel"}
    if($rel.StartsWith('app/')){
      $dst=Join-Path $stage $rel.Substring(4)
      [IO.Directory]::CreateDirectory((Split-Path $dst)) | Out-Null
      [IO.File]::Copy($file,$dst)
      if(Test-Path -LiteralPath $target){
        if((FileDigest (Join-Path $target $rel.Substring(4))) -ne $hash){throw 'Installed copy damaged'}
      }
    }
  }
  foreach($entry in $entries){if($entry -cnotin $checkedEntries){throw 'Menu script missing from manifest'}}
  if(!(Test-Path -LiteralPath $target)){[IO.Directory]::Move($stage,$target)}
  function Publish($file,$bytes){
    $tmp=$file+'.'+[guid]::NewGuid()+'.tmp'
    [IO.File]::WriteAllBytes($tmp,$bytes)
    if([IO.File]::Exists($file)){$backup=$file+'.'+[guid]::NewGuid()+'.bak'; [IO.File]::Replace($tmp,$file,$backup); [IO.File]::Delete($backup)}else{[IO.File]::Move($tmp,$file)}
  }
  Publish (Join-Path $root 'electron.txt') ([Text.Encoding]::UTF8.GetBytes($exe.FullName))
  Publish (Join-Path $root 'active.txt') ([Text.Encoding]::UTF8.GetBytes($version))
  foreach($entry in $entries){
    Publish (Join-Path $scripts $entry) ([IO.File]::ReadAllBytes((Join-Path $src $entry)))
  }
  Write-Host 'Installed. Resolve > Workspace > Scripts > Seed Audio Studio / ElevenLabs 电影配音.'
} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
finally { if($stage -and [IO.Directory]::Exists($stage)){[IO.Directory]::Delete($stage,$true)} }
