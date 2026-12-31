param([string]$OutputDirectory, [switch]$IncludeStickers)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
if (!$OutputDirectory) { $OutputDirectory = Split-Path -Parent $root }
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$destination=[IO.Directory]::CreateDirectory($OutputDirectory).FullName

# Keep the release manifests explicit. Do not collect user profiles, local captures or backups.
$website=@(
  '.nojekyll','index.html',
  'shortcuts/Play.html','shortcuts/Sprite sheet.html','shortcuts/Mechanism.html','shortcuts/Square.html','shortcuts/Hamster.html','shortcuts/Expressions.html',
  'site/index.html','site/app.js','site/style.css','site/atelier.css','site/album.js','site/stickers.js',
  'site/engine/rig.js','site/engine/motion.js','site/engine/forms.js','site/engine/customize.js','site/engine/accessories.js',
  'site/engine/pixels.js','site/engine/structure.js','site/engine/sculpt.js','site/engine/paint.js','site/engine/desktop-pet.js',
  'site/fonts/Figtree-OFL.txt','site/fonts/figtree.css',
  'site/fonts/_Xms-HUzqDCFdgfMm4q9DbZs.woff2','site/fonts/_Xms-HUzqDCFdgfMm4S9DQ.woff2'
)
$shared=$website+@('Restore.cmd','docs/WebView2-LICENSE.txt','docs/使用说明.txt','native/ui/panel.html','native/ui/renderer.js')
foreach ($id in 'panda','redpanda','beaver','rabbit','hamster','teddy','pig','duck','chick') {
  foreach ($suffix in '.cur','-idle.ani','-walk.ani','-run.ani','-roll.ani','-loading.ani','-signature.ani','-reaction.ani','-affection.ani') {
    $shared+="cursors/$id$suffix"
  }
}
$source=$shared+@(
  '.gitignore','.gitattributes','README.md','package.json','package-lock.json',
  'scripts/build.ps1','scripts/restore-webview.ps1','scripts/package.ps1',
  'scripts/export-cursors.cjs','scripts/render-previews.cjs','scripts/export-stickers.cjs',
  'art/PawCoup.blend','art/PawCoup.png','art/Expressions.blend','art/Expressions.png','art/Affection.blend','art/Affection.png',
  'art/README.md','art/studio/capture.cjs','art/studio/compile.cjs','art/studio/forms.py','art/studio/export_guides.py',
  'art/studio/make_blend.py','art/studio/surface.py','art/studio/verify.py','art/studio/skin.ts',
  'native/src/App.cs','native/src/Windows.cs','native/src/Gif.cs','native/src/Settings.cs','native/src/Config.cs','native/src/Growth.cs',
  'native/src/PetWorld.cs','native/src/WindowSurfaces.cs','native/src/FileFeeder.cs','native/src/AudioMeter.cs','native/ui/paw.ico',
  'tests/site.cjs','tests/continuity.cjs','tests/silhouettes.cjs','tests/acting.cjs','tests/cursors.cjs',
  'tests/locomotion.cjs','tests/motion-preview.cjs','tests/render-bench.cjs',
  'tests/native/DesktopTest.cs','tests/native/SwitchProbe.cs','tests/native/GifTest.cs',
  'media/sheet.png','media/bones.png','media/angles.png','media/cast.png','media/motion.png','media/panel.png',
  'media/mobility.png','media/mobility.gif','media/forward-roll.gif','media/locomotion.mp4',
  'media/motion-comparison.mp4','media/gait-comparison.png','media/roll-faces.png','media/roll-faces.gif',
  'media/actual-size.png','media/album.png','media/affection-album.png','media/outline.png','media/portraits.png',
  'media/affection.png','media/affection.gif','media/affection.mp4','media/expressions.png','media/expressions.gif',
  'media/expressions.mp4','media/flow.mp4','media/reel.mp4','media/workshop.mp4','media/workshop-acts.mp4','media/workshop-love.mp4',
  'docs/REPORT.md','docs/behavior.md','docs/animals.gif','docs/ADDING_ANIMAL.md'
)
$portable=$shared+@('PawCoup.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll')
function Write-PawPackage([string]$Label,[string[]]$Files) {
  $target=Join-Path $destination "PawCoup-$Label.zip"
  $zip=[IO.Compression.ZipFile]::Open($target,[IO.Compression.ZipArchiveMode]::Create,[Text.Encoding]::UTF8)
  try {
    foreach ($file in $Files) {
      $src=Join-Path $root $file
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
      if($hash -ne (Get-FileHash -LiteralPath (Join-Path $root $file) -Algorithm SHA256).Hash) {throw "Mismatch: $file"}
    }
  } finally { $zip.Dispose() }
  Write-Output "Verified $($Files.Count) files in $target"
}
$plans=[ordered]@{'source'=$source;'Windows-x64'=$portable;'Web'=$website}
if($IncludeStickers) {
  # The exporter checks all image frames and returns only its own expected names.
  $json= & node (Join-Path $root 'scripts\export-stickers.cjs') --manifest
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
    if(!(Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)){throw "Missing $file"}
  }
}
foreach($label in $plans.Keys){Write-PawPackage $label $plans[$label]}
