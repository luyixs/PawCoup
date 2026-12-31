param([switch]$Check,[switch]$GifTest)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if($GifTest) {
        & $compiler /nologo /codepage:65001 /target:exe /platform:x64 /optimize+ /out:"$env:TEMP\giftest.exe" /r:System.Drawing.dll tests\native\GifTest.cs native\src\Gif.cs
        if ($LASTEXITCODE) {throw "GifTest compile failed"}
        & "$env:TEMP\giftest.exe"
        if ($LASTEXITCODE) {throw "GifTest failed"}
        return
    }
    & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /unsafe /win32icon:native\ui\paw.ico /out:PawCoup.exe /r:Microsoft.Web.WebView2.WinForms.dll /r:Microsoft.Web.WebView2.Core.dll native\src\Windows.cs native\src\Gif.cs native\src\Settings.cs native\src\Config.cs native\src\Growth.cs native\src\WindowSurfaces.cs native\src\AudioMeter.cs native\src\FileFeeder.cs native\src\PetWorld.cs native\src\App.cs
    if ($LASTEXITCODE) {throw "Compilation failed"}
    if($Check) {
        $process=Start-Process -FilePath "$root\PawCoup.exe" -ArgumentList '--check' -PassThru -WindowStyle Hidden
        if(!$process.WaitForExit(110000)){throw 'Check timed out'}
        Get-Content 'tests\out\windows-test.txt'
        if($process.ExitCode){throw "Check failed $($process.ExitCode)"}
    }
}finally{Pop-Location}
