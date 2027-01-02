import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { ZipArchive } = require('archiver');

const root = process.cwd();
const distDir = path.join(root, 'dist');
const updatesDir = path.join(root, 'public', 'updates');
const packageJson = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const version = process.argv[2] ?? packageJson.version;

if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`Invalid OTA version: ${version}`);
  process.exit(1);
}

try {
  await fs.access(distDir);
} catch {
  console.error(`Missing ${path.relative(root, distDir)}. Run "npm run build:static" first.`);
  process.exit(1);
}

await fs.mkdir(updatesDir, { recursive: true });
const zipPath = path.join(updatesDir, `bundle-${version}.zip`);
const archive = new ZipArchive({ zlib: { level: 9 } });
const fileStream = createWriteStream(zipPath);
archive.pipe(fileStream);

async function walk(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'downloads' || entry.name === 'updates') continue;
      files.push(...(await walk(full)));
    } else if (entry.isFile()) files.push(full);
  }
  return files;
}

try {
  for (const file of await walk(distDir)) {
    const relative = path.relative(distDir, file).split(path.sep).join('/');
    archive.file(file, { name: relative });
  }
  await archive.finalize();
  await new Promise((resolve, reject) => {
    fileStream.on('finish', () => resolve());
    fileStream.on('error', reject);
    archive.on('error', reject);
  });
} catch (error) {
  archive.destroy();
  throw error;
}

const bytes = await fs.readFile(zipPath);
const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
const latest = {
  version,
  url: `/updates/bundle-${version}.zip`,
  checksum,
  size: bytes.length,
  releasedAt: new Date().toISOString(),
  notes: `GoWord ${version}`,
};

await fs.writeFile(
  path.join(updatesDir, 'latest.json'),
  `${JSON.stringify(latest, null, 2)}\n`,
  'utf8',
);

console.log(`Published OTA bundle ${version}`);
console.log(`  zip:    ${path.relative(root, zipPath)} (${bytes.length} bytes)`);
console.log(`  sha256: ${checksum}`);