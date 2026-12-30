param([switch]$Check,[switch]$GifTest)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    $compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if($GifTest) {
        & $compiler /nologo /codepage:65001 /target:exe /platform:x64 /optimize+ /out:"$env:TEMP\giftest.exe" /r:System.Drawing.dll checks\GifTest.cs native\Gif.cs
        if ($LASTEXITCODE) {throw "GifTest compile failed"}
        & "$env:TEMP\giftest.exe"
        if ($LASTEXITCODE) {throw "GifTest failed"}
        return
    }
    & $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /unsafe /win32icon:native\paw.ico /out:PawCoup.exe /r:Microsoft.Web.WebView2.WinForms.dll /r:Microsoft.Web.WebView2.Core.dll native\Windows.cs native\Gif.cs native\Settings.cs native\Config.cs native\Growth.cs native\App.cs
    if ($LASTEXITCODE) {throw "Compilation failed"}
    if($Check) {
        $process=Start-Process -FilePath "$PSScriptRoot\PawCoup.exe" -ArgumentList '--check' -PassThru -WindowStyle Hidden
        if(!$process.WaitForExit(110000)){throw 'Check timed out'}
        Get-Content 'checks\windows-test.txt'
        if($process.ExitCode){throw "Check failed $($process.ExitCode)"}
    }
}finally{Pop-Location}
