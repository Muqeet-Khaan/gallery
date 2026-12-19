const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const MEDIA_DIR = path.join(PUBLIC_DIR, 'media');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');
const ALBUM_FILE = path.join(DATA_DIR, 'album.json');

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.heic']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v']);

const sourceDir = process.argv[2];
if (!sourceDir) {
  console.log('Usage: node scripts/import-media.js <path-to-media-folder>');
  process.exit(1);
}

const resolvedSource = path.resolve(sourceDir);
if (!fs.existsSync(resolvedSource) || !fs.statSync(resolvedSource).isDirectory()) {
  console.error('Source folder does not exist:', resolvedSource);
  process.exit(1);
}

if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const album = fs.existsSync(ALBUM_FILE)
  ? JSON.parse(fs.readFileSync(ALBUM_FILE, 'utf8'))
  : { pages: [], media: [], music: null, privacy: { enabled: false } };

const files = fs.readdirSync(resolvedSource).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
let imported = 0;

for (const file of files) {
  const fullPath = path.join(resolvedSource, file);
  if (!fs.statSync(fullPath).isFile()) continue;
  const ext = path.extname(file).toLowerCase();
  let type = null;
  if (IMAGE_EXTS.has(ext)) type = 'image';
  else if (VIDEO_EXTS.has(ext)) type = 'video';
  if (!type) continue;

  const id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(12).toString('hex');
  const destName = `${id}${ext}`;
  fs.copyFileSync(fullPath, path.join(MEDIA_DIR, destName));

  album.media.push({
    id,
    type,
    src: `/media/${destName}`,
    originalName: file,
    caption: '',
    page: 1,
    order: 0,
    createdAt: new Date().toISOString()
  });
  imported++;
}

// Distribute evenly across 10 pages
const total = album.media.length;
const base = Math.floor(total / 10);
const rem = total % 10;
let idx = 0;
for (let page = 1; page <= 10; page++) {
  const count = base + (page <= rem ? 1 : 0);
  for (let order = 0; order < count; order++) {
    if (idx < total) {
      album.media[idx].page = page;
      album.media[idx].order = order;
      idx++;
    }
  }
}

fs.writeFileSync(ALBUM_FILE, JSON.stringify(album, null, 2), 'utf8');
console.log(`Imported ${imported} items. Total in album: ${total}, distributed evenly across 10 pages.`);
