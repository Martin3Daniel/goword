import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const downloadsDir = path.join(root, 'public', 'downloads');
const updatesDir = path.join(root, 'public', 'updates');

const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="GoWord">
  <rect width="512" height="512" rx="112" fill="#8a5a1e"/>
  <path d="M150 128h158c44 0 74 24 74 66v224c0 42-30 66-74 66H150c-28 0-44-18-44-44V172c0-26 16-44 44-44Z" fill="#fff9f0"/>
  <path d="M226 178h104v22c-42 0-68 18-68 52v52c0 34 26 52 68 52v22H226v-96Z" fill="#8a5a1e"/>
</svg>`;

const maskableSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="GoWord">
  <rect width="512" height="512" fill="#8a5a1e"/>
  <g transform="translate(256 256) scale(0.62) translate(-256 -256)">
    <path d="M150 128h158c44 0 74 24 74 66v224c0 42-30 66-74 66H150c-28 0-44-18-44-44V172c0-26 16-44 44-44Z" fill="#fff9f0"/>
    <path d="M226 178h104v22c-42 0-68 18-68 52v52c0 34 26 52 68 52v22H226v-96Z" fill="#8a5a1e"/>
  </g>
</svg>`;

const appleSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180">
  <rect width="180" height="180" rx="38" fill="#8a5a1e"/>
  <path d="M53 45h50c14 0 24 8 24 22v72c0 14-10 22-24 22H53c-9 0-14-6-14-14V63c0-8 5-14 14-14Z" fill="#fff9f0"/>
  <path d="M74 59h34v7c-28 0-44 6-44 34v17c0 11 9 18 24 18v7H74V59Z" fill="#8a5a1e"/>
</svg>`;

const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#fbf7f1"/>
  <circle cx="1040" cy="120" r="220" fill="#e8d8c4" opacity="0.75"/>
  <circle cx="1080" cy="520" r="260" fill="#e8d8c4" opacity="0.55"/>
  <rect x="90" y="92" width="104" height="104" rx="28" fill="#8a5a1e"/>
  <path d="M124 142h52c14 0 24 8 24 22v48c0 14-10 22-24 22h-52c-9 0-14-6-14-14V156c0-8 5-14 14-14Z" fill="#fff9f0"/>
  <path d="M178 166h36v7c-23 0-36 5-36 28v14c0 9 7 15 20 15v6h-40V166Z" fill="#8a5a1e"/>
  <text x="90" y="340" font-family="Georgia, 'Times New Roman', serif" font-size="96" font-weight="700" fill="#2b2118">GoWord</text>
  <text x="94" y="412" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="600" fill="#6f5a45">Daily Bible reading &amp; reflection</text>
  <text x="94" y="472" font-family="Arial, Helvetica, sans-serif" font-size="26" fill="#8a7560">Local-first. Full scripture. Your rhythm, your device.</text>
  <rect x="90" y="520" width="180" height="10" rx="5" fill="#c9a46b"/>
</svg>`;

async function writePng(name, svg, width, height) {
  await sharp(Buffer.from(svg)).resize(width, height, { fit: 'contain', background: '#8a5a1e' }).png().toFile(path.join(publicDir, name));
}

await fs.mkdir(downloadsDir, { recursive: true });
await fs.mkdir(updatesDir, { recursive: true });

await writePng('icon-192.png', baseSvg, 192, 192);
await writePng('icon-512.png', baseSvg, 512, 512);
await writePng('icon-maskable-512.png', maskableSvg, 512, 512);
await writePng('icon-maskable-192.png', maskableSvg, 192, 192);
await writePng('apple-touch-icon.png', appleSvg, 180, 180);
await sharp(Buffer.from(ogSvg)).png().toFile(path.join(publicDir, 'og.png'));

console.log('Generated icons and OG image.');