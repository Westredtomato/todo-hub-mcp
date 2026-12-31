import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
fs.mkdirSync(distDir, { recursive: true });

// 1. Bundle MCP + standalone web server into a single executable file
await esbuild.build({
  entryPoints: [path.join(__dirname, 'src/server/index.mjs')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: path.join(distDir, 'server.mjs'),
  banner: {
    js: `#!/usr/bin/env node\nimport { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);`,
  },
});
fs.chmodSync(path.join(distDir, 'server.mjs'), 0o755);

// 2. Bundle UI JS into memory and inline into single self-contained HTML
const uiResult = await esbuild.build({
  entryPoints: [path.join(__dirname, 'src/ui/app.js')],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: ['es2022'],
  minify: true,
  write: false,
});

const jsBundle = uiResult.outputFiles[0].text;
const cssContent = fs.readFileSync(path.join(__dirname, 'src/ui/styles.css'), 'utf8');
const htmlTemplate = fs.readFileSync(path.join(__dirname, 'src/ui/index.html'), 'utf8');

const finalHtml = htmlTemplate
  .replace('/* __INLINE_CSS__ */', () => cssContent)
  .replace('/* __INLINE_JS__ */', () => jsBundle);

fs.writeFileSync(path.join(distDir, 'app.html'), finalHtml, 'utf8');
console.log(
  `Built dist/server.mjs and dist/app.html (${(Buffer.byteLength(finalHtml, 'utf8') / 1024).toFixed(1)} KiB)`,
);
