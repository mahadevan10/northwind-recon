import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');
const envExamplePath = path.join(root, '.env.example');
const coreEntry = path.join(root, 'packages', 'recon', 'dist', 'http-entry.js');
const mcpEntry = path.join(root, 'packages', 'recon', 'dist', 'mcp-entry.js');
const webIndex = path.join(root, 'apps', 'web', 'dist', 'index.html');

if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
  fs.copyFileSync(envExamplePath, envPath);
  console.log('[recon] Created .env from .env.example — add your SARVAM_API_KEY in .env.');
}

if (!fs.existsSync(coreEntry) || !fs.existsSync(webIndex)) {
  console.log('[recon] Building @recon/core and @recon/web...');
  const build = spawnSync('npm', ['run', 'build'], {
    cwd: root,
    stdio: 'inherit',
  });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

const port = process.env.RECON_PORT || '4310';
console.log('');
console.log('==========================================================');
console.log('  Northwind Recon');
console.log(`  UI & API:       http://127.0.0.1:${port}`);
console.log(`  Streamable MCP: http://127.0.0.1:${port}/mcp`);
console.log('  Stdio MCP cmd:  node ' + mcpEntry);
console.log('==========================================================');
console.log('');

const child = spawn(process.execPath, [coreEntry], {
  cwd: root,
  stdio: 'inherit',
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
