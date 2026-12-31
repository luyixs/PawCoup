// Compile the scan converter into an offline script for file:// and WebView2.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const asc = path.join(root, 'node_modules', 'assemblyscript', 'bin', 'asc.js');
const folder = fs.mkdtempSync(path.join(tmpdir(), 'pawcoup-skin-'));
const file = path.join(folder, 'skin.wasm');
const dest = path.join(root, 'site', 'engine', 'pixels.js');
try {
  execFileSync(
    process.execPath,
    [
      asc,
      path.join(__dirname, 'skin.ts'),
      '-o',
      file,
      '--optimize',
      '--noAssert',
      '--runtime',
      'stub',
      '--initialMemory',
      '2',
      '--maximumMemory',
      '768',
    ],
    { stdio: 'inherit', cwd: root },
  );
  const bytes = fs.readFileSync(file);
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  for (const name of ['clear', 'solid', 'capsule', 'rings', 'loft', 'shade']) {
    if (typeof wasm[name] !== 'function') throw Error('Missing entry point: ' + name);
  }
  const source =
    "// Generated from art/studio/skin.ts. See art/README.md.\nwindow.PawPixels = '" +
    bytes.toString('base64') +
    "';\n";
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(dest, 'utf8').replaceAll('\r\n', '\n') !== source)
      throw Error('Stale site/engine/pixels.js. Run npm run build:skin.');
  } else fs.writeFileSync(dest, source);
  console.log('PawCoup renderer:', bytes.length, 'bytes');
} finally {
  if (fs.existsSync(file)) fs.unlinkSync(file);
  fs.rmdirSync(folder);
}
