import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

let loaded = false;

export function getRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(import.meta.dirname, '../../..'),
    path.resolve(import.meta.dirname, '../../../..'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'northwind'))) {
      return candidate;
    }
  }

  return process.cwd();
}

export function loadWorkspaceEnv(): void {
  if (loaded) return;
  loaded = true;

  const repoRoot = getRepoRoot();
  const envPaths = [path.join(repoRoot, '.env'), path.join(process.cwd(), '.env')];

  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, override: false });
    }
  }
}
