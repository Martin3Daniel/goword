import { spawnSync } from 'node:child_process';
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const outDir = path.join(root, 'out');
const distDir = path.join(root, 'dist');

process.env.NEXT_STATIC_EXPORT = 'true';

const result = spawnSync(process.execPath, [nextBin, 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

if (result.status !== 0) process.exit(result.status ?? 1);

await rm(distDir, { recursive: true, force: true });
await cp(outDir, distDir, { recursive: true });
console.log(`Static export copied to ${path.relative(root, distDir)}`);