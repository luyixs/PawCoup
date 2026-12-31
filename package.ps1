param([string]$OutputDirectory = (Split-Path -Parent $PSScriptRoot), [switch]$IncludeStickers)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$destination=[IO.Directory]::CreateDirectory($OutputDirectory).FullName

# Keep the release manifests explicit. Do not collect user profiles, local captures or backups.
$website=@(
  '.nojekyll','index.html','Play.html','Sprite sheet.html','Mechanism.html','Square.html','Hamster.html','Expressions.html',
  'site/index.html','site/app.js','site/style.css','site/atelier.css','site/rig.js','site/motion.js','site/album.js','site/stickers.js',
  'site/forms.js','site/customize.js','site/accessories.js','site/pixels.js','site/structure.js','site/sculpt.js','site/paint.js',
  'site/fonts/Figtree-OFL.txt','site/fonts/figtree.css',
  'site/fonts/_Xms-HUzqDCFdgfMm4q9DbZs.woff2','site/fonts/_Xms-HUzqDCFdgfMm4S9DQ.woff2'
)
$shared=$website+@('Restore.cmd','WebView2-LICENSE.txt','使用说明.txt','native/panel.html','native/renderer.js')
foreach ($id in 'panda','redpanda','beaver','rabbit','hamster','teddy','pig','duck','chick') {
  foreach ($suffix in '.cur','-idle.ani','-walk.ani','-run.ani','-roll.ani','-loading.ani','-signature.ani','-reaction.ani','-affection.ani') {
    $shared+="cursors/$id$suffix"
  }
}
$source=$shared+@(
  '.gitignore','.gitattributes','README.md','REPORT.md',
  'build.ps1','restore-webview.ps1','package.ps1','package.json','package-lock.json',
  'check-site.cjs','export.cjs','preview.cjs','stickers.cjs',
  'art/PawCoup.blend','art/PawCoup.png','art/Expressions.blend','art/Expressions.png','art/Affection.blend','art/Affection.png',
  'art/README.md','art/studio/capture.cjs','art/studio/compile.cjs','art/studio/forms.py','art/studio/export_guides.py',
  'art/studio/make_blend.py','art/studio/surface.py','art/studio/verify.py','art/studio/skin.ts',
  'native/App.cs','native/Windows.cs','native/Gif.cs','native/Settings.cs','native/Config.cs','native/Growth.cs','native/paw.ico',
  'checks/DesktopTest.cs','checks/SwitchProbe.cs','checks/GifTest.cs',
  'checks/sheet.png','checks/bones.png','checks/angles.png','checks/cast.png','checks/motion.png','checks/panel.png',
  'checks/continuity.cjs','checks/silhouettes.cjs','checks/acting.cjs','checks/cursors.cjs',
  'checks/locomotion.cjs','checks/motion-preview.cjs','checks/render-bench.cjs',
  'checks/mobility.png','checks/mobility.gif','checks/forward-roll.gif','checks/locomotion.mp4',
  'checks/motion-comparison.mp4','checks/gait-comparison.png','checks/roll-faces.png','checks/roll-faces.gif',
  'checks/actual-size.png','checks/album.png','checks/affection-album.png','checks/outline.png','checks/portraits.png',
  'checks/affection.png','checks/affection.gif','checks/affection.mp4','checks/expressions.png','checks/expressions.gif',
  'checks/expressions.mp4','checks/flow.mp4','checks/reel.mp4','checks/workshop.mp4','checks/workshop-acts.mp4','checks/workshop-love.mp4',
  'docs/behavior.md','docs/animals.gif','docs/ADDING_ANIMAL.md'
)
$portable=$shared+@('PawCoup.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll')
function Write-PawPackage([string]$Label,[string[]]$Files) {
  $target=Join-Path $destination "PawCoup-$Label.zip"
  $zip=[IO.Compression.ZipFile]::Open($target,[IO.Compression.ZipArchiveMode]::Create,[Text.Encoding]::UTF8)
  try {
    foreach ($file in $Files) {
      $src=Join-Path $PSScriptRoot $file
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$src,"PawCoup/$file",[IO.Compression.CompressionLevel]::Optimal)
    }
  } finally { $zip.Dispose() }
  $zip=[IO.Compression.ZipFile]::OpenRead($target)
  try {
    if($zip.Entries.Count -ne $Files.Count){throw "Wrong entry count in $target"}
    foreach($file in $Files) {
      $stream=$zip.GetEntry("PawCoup/$file").Open()
      try { $hash=(Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
      finally { $stream.Dispose() }
      if($hash -ne (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $file) -Algorithm SHA256).Hash) {throw "Mismatch: $file"}
    }
  } finally { $zip.Dispose() }
  Write-Output "Verified $($Files.Count) files in $target"
}
$plans=[ordered]@{'source'=$source;'Windows-x64'=$portable;'Web'=$website}
if($IncludeStickers) {
  # The exporter checks all image frames and returns only its own expected names.
  $json= & node (Join-Path $PSScriptRoot 'stickers.cjs') --manifest
  if($LASTEXITCODE){throw 'Sticker verification failed'}
  [string[]]$items=ConvertFrom-Json -InputObject ($json -join '')
  if($items.Count -ne 108){throw 'Missing sticker files'}
  foreach($item in $items) {
    if($item -cnotmatch '^stickers/(小剧场|撒娇|招牌动作|日常)/0[1-9]-[一-鿿]+(-[一-鿿]+)?\.(png|gif|webp)$'){throw "Unexpected sticker name $item"}
  }
  $plans['Stickers']=$items
}
# Validate before creating any ZIPs. Leave existing packages untouched.
foreach($label in $plans.Keys){
  $candidate=Join-Path $destination "PawCoup-$label.zip"
  if(Test-Path -LiteralPath $candidate){throw "Use another directory. Keeping existing $candidate"}
  $files=$plans[$label]
  if(@($files | Sort-Object -Unique).Count -ne $files.Count){throw "Duplicate path in $label"}
  foreach($file in $files) {
    if(!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $file) -PathType Leaf)){throw "Missing $file"}
  }
}
foreach($label in $plans.Keys){Write-PawPackage $label $plans[$label]}
