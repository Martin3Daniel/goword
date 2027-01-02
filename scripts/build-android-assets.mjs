import { cp, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const androidAssetsDir = path.join(root, 'android-assets');
const skippedDirectories = new Set(['downloads', 'updates']);

try {
  await stat(distDir);
} catch {
  console.error(`Missing ${path.relative(root, distDir)}. Run "npm run build:static" first.`);
  process.exit(1);
}

await rm(androidAssetsDir, { recursive: true, force: true });
await cp(distDir, androidAssetsDir, {
  recursive: true,
  filter: (source) => {
    const relative = path.relative(distDir, source);
    const first = relative.split(path.sep)[0];
    return !skippedDirectories.has(first);
  },
});

console.log(`Android assets copied to ${path.relative(root, androidAssetsDir)} (excluded: ${[...skippedDirectories].join(', ')})`);