import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function roundedRectSdf(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - halfW + r;
  const qy = Math.abs(py - cy) - halfH + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function renderRsDevPng(size, isRound = false) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const navy = [11, 18, 32, 255];
  const emerald = [16, 185, 129, 255];
  const cyan = [56, 189, 248, 255];
  const teal = [20, 184, 166, 255];
  const white = [255, 255, 255, 255];

  const strokeW = Math.max(0.022, 1.5 / size);
  const letterW = 0.026;

  // Coordenadas normalizadas (0..1)
  const segsLeft = [[0.35, 0.41, 0.25, 0.49], [0.25, 0.49, 0.35, 0.57]];
  const segsRight = [[0.65, 0.41, 0.75, 0.49], [0.75, 0.49, 0.65, 0.57]];
  const segsR = [
    [0.41, 0.57, 0.41, 0.41],
    [0.41, 0.41, 0.47, 0.41],
    [0.47, 0.41, 0.49, 0.44],
    [0.49, 0.44, 0.47, 0.48],
    [0.47, 0.48, 0.41, 0.48],
    [0.46, 0.48, 0.49, 0.57],
  ];
  const segsS = [
    [0.59, 0.42, 0.54, 0.41],
    [0.54, 0.41, 0.52, 0.44],
    [0.52, 0.44, 0.55, 0.48],
    [0.55, 0.48, 0.59, 0.51],
    [0.59, 0.51, 0.59, 0.55],
    [0.59, 0.55, 0.54, 0.57],
    [0.54, 0.57, 0.52, 0.55],
  ];

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    const ny = (y + 0.5) / size;

    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      let col = [...navy];

      if (isRound && Math.hypot(nx - 0.5, ny - 0.5) > 0.495) {
        col = [0, 0, 0, 0];
      } else {
        // Borda arredondada gradiente verde -> azul
        const boxD = Math.abs(roundedRectSdf(nx, ny, 0.5, 0.5, 0.34, 0.34, 0.09));
        if (boxD < strokeW) {
          const t = Math.max(0, Math.min(1, (nx + ny - 0.32) / 1.36));
          col = [
            Math.round(emerald[0] + (cyan[0] - emerald[0]) * t),
            Math.round(emerald[1] + (cyan[1] - emerald[1]) * t),
            Math.round(emerald[2] + (cyan[2] - emerald[2]) * t),
            255,
          ];
        }
        // Ponto verde superior direito
        if (Math.hypot(nx - 0.72, ny - 0.28) <= 0.036) col = emerald;
        // Seta <
        for (const [x1, y1, x2, y2] of segsLeft) {
          if (distToSegment(nx, ny, x1, y1, x2, y2) <= strokeW) col = emerald;
        }
        // Seta >
        for (const [x1, y1, x2, y2] of segsRight) {
          if (distToSegment(nx, ny, x1, y1, x2, y2) <= strokeW) col = cyan;
        }
        // Letras RS
        for (const [x1, y1, x2, y2] of [...segsR, ...segsS]) {
          if (distToSegment(nx, ny, x1, y1, x2, y2) <= letterW) col = white;
        }
        // Traco inferior
        if (distToSegment(nx, ny, 0.41, 0.65, 0.59, 0.65) <= 0.018) col = teal;
      }

      const off = rowStart + 1 + x * 4;
      raw[off] = col[0];
      raw[off + 1] = col[1];
      raw[off + 2] = col[2];
      raw[off + 3] = col[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function prepareAndroidProject(rootDir = process.cwd()) {
  const androidDir = path.join(rootDir, 'android');
  const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
  if (!fs.existsSync(resDir)) return;

  // 1. Nome e cor de fundo do app
  const stringsPath = path.join(resDir, 'values', 'strings.xml');
  fs.mkdirSync(path.dirname(stringsPath), { recursive: true });
  fs.writeFileSync(
    stringsPath,
    `<?xml version='1.0' encoding='utf-8'?>\n<resources>\n    <string name="app_name">RSDev ColetorPro</string>\n    <string name="title_activity_main">RSDev ColetorPro</string>\n    <string name="package_name">com.coletorpro.mobile</string>\n    <string name="custom_url_scheme">com.coletorpro.mobile</string>\n</resources>\n`,
    'utf8'
  );

  const bgPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
  fs.writeFileSync(
    bgPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B1220</color>\n</resources>\n`,
    'utf8'
  );

  // 2. Vector drawable + adaptive icons
  const fgXmlPath = path.join(resDir, 'drawable', 'ic_launcher_foreground.xml');
  fs.mkdirSync(path.dirname(fgXmlPath), { recursive: true });
  fs.writeFileSync(
    fgXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n    <path android:pathData="M30,22 L78,22 A8,8 0 0,1 86,30 L86,78 A8,8 0 0,1 78,86 L30,86 A8,8 0 0,1 22,78 L22,30 A8,8 0 0,1 30,22 Z" android:strokeWidth="3.5" android:strokeColor="#10B981" android:fillColor="#0B1220" />\n    <path android:pathData="M73,33 m-3,0 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0" android:fillColor="#10B981" />\n    <path android:pathData="M39,45 L30,54 L39,63" android:strokeWidth="4.2" android:strokeColor="#10B981" android:strokeLineCap="round" android:strokeLineJoin="round" />\n    <path android:pathData="M69,45 L78,54 L69,63" android:strokeWidth="4.2" android:strokeColor="#38BDF8" android:strokeLineCap="round" android:strokeLineJoin="round" />\n    <path android:pathData="M43,62 L43,46 L50,46 C52.8,46 54,47.5 54,50 C54,52.2 52.7,53.6 50.5,54 L54.2,62 M43,53.5 L50,53.5" android:strokeWidth="3.2" android:strokeColor="#FFFFFF" android:strokeLineCap="round" android:strokeLineJoin="round" />\n    <path android:pathData="M64.5,48.2 C64,46.6 62.5,46 60.5,46 C58,46 56.8,47.3 56.8,49.2 C56.8,51.2 58.2,52 60.8,52.7 C63.4,53.4 64.8,54.3 64.8,56.6 C64.8,59 63.1,62 60.3,62 C58,62 56.6,61 56.1,59.2" android:strokeWidth="3.2" android:strokeColor="#FFFFFF" android:strokeLineCap="round" android:strokeLineJoin="round" />\n    <path android:pathData="M45,70 L63,70" android:strokeWidth="3.2" android:strokeColor="#14B8A6" android:strokeLineCap="round" />\n</vector>\n`,
    'utf8'
  );

  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpiDir, { recursive: true });
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

  // 3. PNGs multiplataforma para todas as densidades (celular e tablet)
  const densities = {
    'mipmap-mdpi': [48, 108],
    'mipmap-hdpi': [72, 162],
    'mipmap-xhdpi': [96, 216],
    'mipmap-xxhdpi': [144, 324],
    'mipmap-xxxhdpi': [192, 432],
  };
  for (const [folder, [sz, fgSz]] of Object.entries(densities)) {
    const dir = path.join(resDir, folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), renderRsDevPng(sz, false));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), renderRsDevPng(sz, true));
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), renderRsDevPng(fgSz, false));
  }

  // 4. Permissoes no AndroidManifest.xml
  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    let manifest = fs.readFileSync(manifestPath, 'utf8');
    const perms = [
      'android.permission.ACCESS_WIFI_STATE',
      'android.permission.CHANGE_WIFI_STATE',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.CHANGE_NETWORK_STATE',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.NEARBY_WIFI_DEVICES',
      'android.permission.CAMERA',
      'android.permission.FLASHLIGHT',
    ];
    const missing = perms.filter((p) => !manifest.includes(p));
    if (missing.length > 0) {
      const tags = missing.map((p) => `    <uses-permission android:name="${p}" />`).join('\n');
      manifest = manifest.replace('</manifest>', `${tags}\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>`);
      fs.writeFileSync(manifestPath, manifest, 'utf8');
    }
  }

  console.log('Projeto Android configurado (icone RSDev para celular/tablet + permissoes).');
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('prepare-android.mjs')) {
  prepareAndroidProject(process.cwd());
}
