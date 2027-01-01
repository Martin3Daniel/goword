import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');
const foregroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
  <g transform="translate(75.5 75.5) scale(1.5)">
    <path d="M150 128h158c44 0 74 24 74 66v224c0 42-30 66-74 66H150c-28 0-44-18-44-44V172c0-26 16-44 44-44Z" fill="#fff9f0"/>
    <path d="M226 178h104v22c-42 0-68 18-68 52v52c0 34 26 52 68 52v22H226v-96Z" fill="#8a5a1e"/>
  </g>
</svg>`;

const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#8a5a1e"/>
  <path d="M150 128h158c44 0 74 24 74 66v224c0 42-30 66-74 66H150c-28 0-44-18-44-44V172c0-26 16-44 44-44Z" fill="#fff9f0"/>
  <path d="M226 178h104v22c-42 0-68 18-68 52v52c0 34 26 52 68 52v22H226v-96Z" fill="#8a5a1e"/>
</svg>`;

async function png(svg, size) {
  await sharp(Buffer.from(svg))
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(path.join(res, `ic_launcher_${size}.png`));
}

await fs.mkdir(path.join(res, 'drawable'), { recursive: true });
await sharp(Buffer.from(foregroundSvg)).png().toFile(path.join(res, 'drawable', 'ic_launcher_foreground.png'));

const densities = {
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
};

for (const [density, size] of Object.entries(densities)) {
  await sharp(Buffer.from(fullSvg)).resize(size, size, { fit: 'contain' }).png().toFile(path.join(res, `mipmap-${density}`, 'ic_launcher.png'));
  await sharp(Buffer.from(fullSvg)).resize(size, size, { fit: 'contain' }).png().toFile(path.join(res, `mipmap-${density}`, 'ic_launcher_round.png'));
}

await fs.writeFile(
  path.join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`,
);

await fs.writeFile(
  path.join(res, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`,
);

await fs.writeFile(
  path.join(res, 'values', 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#8A5A1E</color>
</resources>
`,
);

console.log('Generated Android adaptive and legacy launcher icons.');