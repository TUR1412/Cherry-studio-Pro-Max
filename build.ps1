param([switch]$Test)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
  $compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
  $parameters=@('/nologo','/utf8output','/codepage:65001','/platform:x64','/optimize+','/r:System.Core.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:System.Web.Extensions.dll','/r:System.Runtime.Serialization.dll','/resource:Rules.json,Rules.json','/win32icon:cherry.ico','/win32manifest:CherryPlus.manifest')
  $sources=@('Program.cs','LauncherInstall.cs','PatchEngine.cs','Asar.cs')
  & $compiler @parameters '/target:winexe' '/out:CherryPlus.exe' @sources
  if($LASTEXITCODE -ne 0){throw 'CherryPlus build failed'}
  if($Test){
    & $compiler @parameters '/target:exe' '/main:TestLauncher' '/out:TestLauncher.exe' @sources 'TestLauncher.cs'
    if($LASTEXITCODE -ne 0){throw 'Test build failed'}
  }
} finally {Pop-Location}
