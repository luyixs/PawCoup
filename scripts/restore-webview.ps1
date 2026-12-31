param([string]$Package)
$ErrorActionPreference = 'Stop'
$version = '1.0.4402.50'
$expected = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$targets = @(
  'lib/net462/Microsoft.Web.WebView2.Core.dll',
  'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
  'runtimes/win-x64/native/WebView2Loader.dll'
)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$downloaded = $false
try {
  if (!$Package) {
    $Package = [IO.Path]::GetTempFileName()
    $downloaded = $true
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    Invoke-WebRequest -Uri $url -OutFile $Package -UseBasicParsing
  }
  $resolved = (Resolve-Path -LiteralPath $Package).Path
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $resolved).Hash -ne $expected) {
    throw "Unexpected Microsoft.Web.WebView2 package. Expected $version, SHA256 $expected."
  }
  $zip = [IO.Compression.ZipFile]::OpenRead($resolved)
  try {
    foreach ($target in $targets) {
      $entry = $zip.GetEntry($target)
      if (!$entry) { throw "Missing $target" }
      $dest = Join-Path (Split-Path -Parent $PSScriptRoot) $entry.Name
      if (Test-Path -LiteralPath $dest) {
        $source = $entry.Open()
        try { $sum = (Get-FileHash -Algorithm SHA256 -InputStream $source).Hash }
        finally { $source.Dispose() }
        if ($sum -ne (Get-FileHash -Algorithm SHA256 -LiteralPath $dest).Hash) {
          throw "Leaving different local file untouched: $dest"
        }
      } else {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$dest,$false)
      }
      Write-Output "OK $($entry.Name)"
    }
  } finally { $zip.Dispose() }
} finally {
  if ($downloaded) { Remove-Item -LiteralPath $Package -ErrorAction SilentlyContinue }
}
