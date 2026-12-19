const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const MEDIA_DIR = path.join(PUBLIC_DIR, 'media');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');
const ALBUM_FILE = path.join(DATA_DIR, 'album.json');
const SESSION_SECRET = process.env.ALBUM_SECRET || crypto.createHash('sha256').update(ROOT_DIR + 'amna-muqeet-secret').digest('hex');

const DEFAULT_PAGES = [
  { pageNumber: 1, title: 'The Beginning of Us ♡', subtitle: 'Where two souls found home in each other.' },
  { pageNumber: 2, title: 'Your Smile, My Favorite View', subtitle: 'Every time you smiled, my whole world lit up.' },
  { pageNumber: 3, title: 'Little Moments, Big Feelings', subtitle: 'The quiet seconds that meant everything to me.' },
  { pageNumber: 4, title: 'My Favorite Person', subtitle: 'Nobody else in the world compares to you, Amna.' },
  { pageNumber: 5, title: 'Our Cute Little Memories', subtitle: 'Snapshots of laughter, warmth, and pure love.' },
  { pageNumber: 6, title: 'Moments I Wish Could Last Forever', subtitle: 'If I could freeze time, I would freeze it right here.' },
  { pageNumber: 7, title: 'You & Me Against the World', subtitle: 'Side by side, hand in hand, through everything.' },
  { pageNumber: 8, title: 'The Days I Fell More in Love', subtitle: 'Somehow, every day I loved you even more than yesterday.' },
  { pageNumber: 9, title: 'Our Beautiful Little Universe', subtitle: 'A world built just for the two of us.' },
  { pageNumber: 10, title: "Forever Isn't Enough ♡", subtitle: 'Every memory so far, and a lifetime still to come.' }
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg'
};

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.heic']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.wav', '.ogg']);

function ensureDirectories() {
  for (const dir of [MEDIA_DIR, DATA_DIR, PUBLIC_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  if (!fs.existsSync(ALBUM_FILE)) {
    const initial = {
      pages: DEFAULT_PAGES,
      media: [],
      music: null,
      privacy: {
        enabled: false,
        passcodeHash: null,
        passcodeSalt: null,
        shareKey: crypto.randomBytes(12).toString('hex')
      }
    };
    fs.writeFileSync(ALBUM_FILE, JSON.stringify(initial, null, 2), 'utf8');
  }
}

function readAlbum() {
  ensureDirectories();
  const raw = fs.readFileSync(ALBUM_FILE, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data.pages) || data.pages.length !== 10) {
    data.pages = DEFAULT_PAGES;
  }
  if (!Array.isArray(data.media)) {
    data.media = [];
  }
  if (!data.privacy) {
    data.privacy = {
      enabled: false,
      passcodeHash: null,
      passcodeSalt: null,
      shareKey: crypto.randomBytes(12).toString('hex')
    };
  }
  return data;
}

function writeAlbum(data) {
  ensureDirectories();
  const tmpFile = ALBUM_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, ALBUM_FILE);
}

function hashPasscode(passcode, salt) {
  return crypto.pbkdf2Sync(String(passcode), salt, 10000, 32, 'sha256').toString('hex');
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

function createSessionToken() {
  const payload = Buffer.from(JSON.stringify({ iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

function isAuthorized(req, urlObj, album) {
  if (!album.privacy || !album.privacy.enabled) return true;
  const cookies = parseCookies(req);
  if (verifySessionToken(cookies.amna_album_session)) return true;
  const keyParam = urlObj.searchParams.get('key') || req.headers['x-album-key'];
  if (keyParam && album.privacy.shareKey && keyParam === album.privacy.shareKey) {
    return true;
  }
  return false;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function writeRequestStreamToFile(req, destPath, maxBytes = 500 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const out = fs.createWriteStream(destPath);
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        out.destroy();
        fs.unlink(destPath, () => {});
        reject(new Error('File exceeds maximum allowed size (500MB)'));
        req.destroy();
      }
    });
    req.pipe(out);
    out.on('finish', () => resolve(total));
    out.on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
    req.on('error', (err) => {
      out.destroy();
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

function distributeEvenly(mediaList) {
  const total = mediaList.length;
  const pageCount = 10;
  const base = Math.floor(total / pageCount);
  const remainder = total % pageCount;

  let index = 0;
  for (let page = 1; page <= pageCount; page++) {
    const countForPage = base + (page <= remainder ? 1 : 0);
    for (let order = 0; order < countForPage; order++) {
      if (index < total) {
        mediaList[index].page = page;
        mediaList[index].order = order;
        index++;
      }
    }
  }
  return mediaList;
}

function serveFileWithRange(req, res, filePath) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
    if (start >= stat.size || end >= stat.size || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600'
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': stat.size,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
  });
  fs.createReadStream(filePath).pipe(res);
}

function safeResolve(baseDir, reqPath) {
  const cleaned = decodeURIComponent(reqPath).replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, cleaned);
  if (!resolved.startsWith(path.resolve(baseDir))) {
    return null;
  }
  return resolved;
}

function sanitizeMediaFilename(originalName, mimeType) {
  let ext = path.extname(originalName || '').toLowerCase();
  if (!ext && mimeType) {
    if (mimeType.includes('jpeg')) ext = '.jpg';
    else if (mimeType.includes('png')) ext = '.png';
    else if (mimeType.includes('webp')) ext = '.webp';
    else if (mimeType.includes('gif')) ext = '.gif';
    else if (mimeType.includes('mp4')) ext = '.mp4';
    else if (mimeType.includes('webm')) ext = '.webm';
    else if (mimeType.includes('quicktime')) ext = '.mov';
    else if (mimeType.includes('mpeg')) ext = '.mp3';
    else if (mimeType.includes('wav')) ext = '.wav';
    else if (mimeType.includes('ogg')) ext = '.ogg';
  }
  const id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(12).toString('hex');
  return { id, ext, filename: `${id}${ext}` };
}

function detectMediaType(ext, mimeType) {
  if (VIDEO_EXTS.has(ext) || (mimeType && mimeType.startsWith('video/'))) return 'video';
  if (IMAGE_EXTS.has(ext) || (mimeType && mimeType.startsWith('image/'))) return 'image';
  if (AUDIO_EXTS.has(ext) || (mimeType && mimeType.startsWith('audio/'))) return 'audio';
  return null;
}

function publicAlbumPayload(album) {
  return {
    pages: album.pages,
    media: album.media,
    music: album.music,
    albumMusic: album.albumMusic || null,
    pageMusic: album.pageMusic || {},
    privacy: {
      enabled: Boolean(album.privacy && album.privacy.enabled),
      hasPasscode: Boolean(album.privacy && album.privacy.passcodeHash),
      shareKey: album.privacy ? album.privacy.shareKey : null
    }
  };
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    // Public auth status check
    if (req.method === 'GET' && pathname === '/api/status') {
      const album = readAlbum();
      const authorized = isAuthorized(req, urlObj, album);
      const extraHeaders = {};
      if (authorized && album.privacy?.enabled && urlObj.searchParams.get('key') === album.privacy.shareKey) {
        extraHeaders['Set-Cookie'] = `amna_album_session=${encodeURIComponent(createSessionToken())}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
      }
      return sendJson(res, 200, {
        locked: !authorized,
        privacyEnabled: Boolean(album.privacy && album.privacy.enabled)
      }, extraHeaders);
    }

    // Unlock with passcode or share key
    if (req.method === 'POST' && pathname === '/api/auth/unlock') {
      const album = readAlbum();
      const body = await readJsonBody(req);
      if (!album.privacy || !album.privacy.enabled) {
        return sendJson(res, 200, { ok: true });
      }
      const passcode = body.passcode || '';
      const key = body.key || '';
      const keyMatch = key && album.privacy.shareKey && key === album.privacy.shareKey;
      let passMatch = false;
      if (passcode && album.privacy.passcodeHash && album.privacy.passcodeSalt) {
        const candidate = hashPasscode(passcode, album.privacy.passcodeSalt);
        passMatch = crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(album.privacy.passcodeHash));
      }
      if (!keyMatch && !passMatch) {
        return sendJson(res, 401, { error: 'That passcode did not match. Try again with love ♡' });
      }
      const token = createSessionToken();
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': `amna_album_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
      });
    }

    if (req.method === 'POST' && pathname === '/api/auth/lock') {
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': 'amna_album_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
      });
    }

    // Protected API routes
    if (pathname.startsWith('/api/')) {
      const album = readAlbum();
      if (!isAuthorized(req, urlObj, album)) {
        return sendJson(res, 401, { error: 'Album is private. Please unlock first.' });
      }

      if (req.method === 'GET' && pathname === '/api/album') {
        return sendJson(res, 200, publicAlbumPayload(album));
      }

      // Update page title / subtitle
      const pageMatch = /^\/api\/pages\/(\d+)$/.exec(pathname);
      if (req.method === 'PUT' && pageMatch) {
        const pageNum = parseInt(pageMatch[1], 10);
        const page = album.pages.find((p) => p.pageNumber === pageNum);
        if (!page) return sendJson(res, 404, { error: 'Page not found' });
        const body = await readJsonBody(req);
        if (typeof body.title === 'string' && body.title.trim()) {
          page.title = body.title.trim().slice(0, 100);
        }
        if (typeof body.subtitle === 'string') {
          page.subtitle = body.subtitle.trim().slice(0, 200);
        }
        writeAlbum(album);
        return sendJson(res, 200, { page });
      }

      // Upload a single photo or video (raw binary body)
      if (req.method === 'POST' && pathname === '/api/upload') {
        const origName = decodeURIComponent(req.headers['x-file-name'] || 'memory');
        const mimeType = String(req.headers['x-mime-type'] || '');
        const targetPageRaw = parseInt(req.headers['x-target-page'] || '0', 10);
        const autoDistribute = req.headers['x-auto-distribute'] === 'true';

        const { id, ext, filename } = sanitizeMediaFilename(origName, mimeType);
        const mediaType = detectMediaType(ext, mimeType);
        if (!mediaType || mediaType === 'audio') {
          return sendJson(res, 400, { error: 'Unsupported file type. Please upload images or videos.' });
        }

        const destPath = path.join(MEDIA_DIR, filename);
        await writeRequestStreamToFile(req, destPath);

        // Determine page assignment
        let assignedPage = 1;
        if (targetPageRaw >= 1 && targetPageRaw <= 10) {
          assignedPage = targetPageRaw;
        } else {
          // Pick page with fewest items (balances across 10 pages)
          const counts = new Array(10).fill(0);
          for (const m of album.media) {
            if (m.page >= 1 && m.page <= 10) counts[m.page - 1]++;
          }
          let minIdx = 0;
          for (let i = 1; i < 10; i++) {
            if (counts[i] < counts[minIdx]) minIdx = i;
          }
          assignedPage = minIdx + 1;
        }

        const pageItems = album.media.filter((m) => m.page === assignedPage);
        const item = {
          id,
          type: mediaType,
          src: `/media/${filename}`,
          originalName: origName,
          caption: '',
          page: assignedPage,
          order: pageItems.length,
          createdAt: new Date().toISOString()
        };

        album.media.push(item);
        if (autoDistribute) {
          distributeEvenly(album.media);
        }
        writeAlbum(album);
        return sendJson(res, 201, { item, album: publicAlbumPayload(album) });
      }

      // Upload custom background music
      if (req.method === 'POST' && pathname === '/api/upload-music') {
        const origName = decodeURIComponent(req.headers['x-file-name'] || 'song.mp3');
        const mimeType = String(req.headers['x-mime-type'] || '');
        const { ext, filename } = sanitizeMediaFilename(origName, mimeType);
        const mediaType = detectMediaType(ext, mimeType);
        if (mediaType !== 'audio') {
          return sendJson(res, 400, { error: 'Please upload an audio file (.mp3, .m4a, .wav, .ogg).' });
        }
        const destFilename = `music-${filename}`;
        const destPath = path.join(MEDIA_DIR, destFilename);
        await writeRequestStreamToFile(req, destPath, 50 * 1024 * 1024);

        if (album.music && album.music.src) {
          const oldPath = safeResolve(MEDIA_DIR, album.music.src.replace(/^\/media\//, ''));
          if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
        album.music = {
          src: `/media/${destFilename}`,
          name: origName
        };
        writeAlbum(album);
        return sendJson(res, 200, { music: album.music });
      }

      if (req.method === 'DELETE' && pathname === '/api/music') {
        if (album.music && album.music.src) {
          const oldPath = safeResolve(MEDIA_DIR, album.music.src.replace(/^\/media\//, ''));
          if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
        album.music = null;
        writeAlbum(album);
        return sendJson(res, 200, { ok: true });
      }

      // Evenly redistribute all media across 10 pages
      if (req.method === 'POST' && pathname === '/api/album/distribute') {
        distributeEvenly(album.media);
        writeAlbum(album);
        return sendJson(res, 200, { album: publicAlbumPayload(album) });
      }

      // Replace file for an existing media item
      const replaceMatch = /^\/api\/media\/([^/]+)\/replace$/.exec(pathname);
      if (req.method === 'POST' && replaceMatch) {
        const item = album.media.find((m) => m.id === replaceMatch[1]);
        if (!item) return sendJson(res, 404, { error: 'Media item not found' });

        const origName = decodeURIComponent(req.headers['x-file-name'] || 'memory');
        const mimeType = String(req.headers['x-mime-type'] || '');
        const { ext, filename } = sanitizeMediaFilename(origName, mimeType);
        const mediaType = detectMediaType(ext, mimeType);
        if (!mediaType || mediaType === 'audio') {
          return sendJson(res, 400, { error: 'Unsupported file type.' });
        }

        const destPath = path.join(MEDIA_DIR, filename);
        await writeRequestStreamToFile(req, destPath);

        const oldPath = safeResolve(MEDIA_DIR, item.src.replace(/^\/media\//, ''));
        if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);

        item.src = `/media/${filename}`;
        item.type = mediaType;
        item.originalName = origName;
        writeAlbum(album);
        return sendJson(res, 200, { item });
      }

      // Update caption, page, or order
      const mediaMatch = /^\/api\/media\/([^/]+)$/.exec(pathname);
      if (req.method === 'PATCH' && mediaMatch) {
        const item = album.media.find((m) => m.id === mediaMatch[1]);
        if (!item) return sendJson(res, 404, { error: 'Media item not found' });
        const body = await readJsonBody(req);

        if (typeof body.caption === 'string') {
          item.caption = body.caption.slice(0, 240);
        }
        if (typeof body.page === 'number' && body.page >= 1 && body.page <= 10) {
          item.page = body.page;
        }
        if (typeof body.direction === 'string') {
          const samePage = album.media
            .filter((m) => m.page === item.page)
            .sort((a, b) => a.order - b.order);
          const idx = samePage.findIndex((m) => m.id === item.id);
          const swapIdx = body.direction === 'up' ? idx - 1 : body.direction === 'down' ? idx + 1 : -1;
          if (idx >= 0 && swapIdx >= 0 && swapIdx < samePage.length) {
            const temp = samePage[idx].order;
            samePage[idx].order = samePage[swapIdx].order;
            samePage[swapIdx].order = temp;
          }
        }
        writeAlbum(album);
        return sendJson(res, 200, { item, album: publicAlbumPayload(album) });
      }

      // Delete media item
      if (req.method === 'DELETE' && mediaMatch) {
        const idx = album.media.findIndex((m) => m.id === mediaMatch[1]);
        if (idx === -1) return sendJson(res, 404, { error: 'Media item not found' });
        const [removed] = album.media.splice(idx, 1);
        const oldPath = safeResolve(MEDIA_DIR, removed.src.replace(/^\/media\//, ''));
        if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        writeAlbum(album);
        return sendJson(res, 200, { ok: true, album: publicAlbumPayload(album) });
      }

      // Update privacy settings
      if (req.method === 'PUT' && pathname === '/api/privacy') {
        const body = await readJsonBody(req);
        if (typeof body.passcode === 'string' && body.passcode.trim().length > 0) {
          const salt = crypto.randomBytes(16).toString('hex');
          album.privacy.passcodeSalt = salt;
          album.privacy.passcodeHash = hashPasscode(body.passcode.trim(), salt);
        }
        if (body.rotateKey) {
          album.privacy.shareKey = crypto.randomBytes(12).toString('hex');
        }
        if (typeof body.enabled === 'boolean') {
          if (body.enabled && !album.privacy.passcodeHash) {
            return sendJson(res, 400, { error: 'Please set a passcode before enabling private access.' });
          }
          album.privacy.enabled = body.enabled;
        }
        writeAlbum(album);
        const token = createSessionToken();
        return sendJson(res, 200, { privacy: publicAlbumPayload(album).privacy }, {
          'Set-Cookie': `amna_album_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
        });
      }

      return sendJson(res, 404, { error: 'Unknown API endpoint' });
    }

    // Serve uploaded media files (protected if album is private)
    if (pathname.startsWith('/media/')) {
      const album = readAlbum();
      if (!isAuthorized(req, urlObj, album)) {
        res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Unauthorized');
        return;
      }
      const target = safeResolve(MEDIA_DIR, pathname.slice('/media/'.length));
      if (!target) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      return serveFileWithRange(req, res, target);
    }

    // Serve static frontend
    const relPath = pathname === '/' ? 'index.html' : pathname.slice(1);
    const staticTarget = safeResolve(PUBLIC_DIR, relPath);
    if (!staticTarget || !fs.existsSync(staticTarget) || !fs.statSync(staticTarget).isFile()) {
      return serveFileWithRange(req, res, path.join(PUBLIC_DIR, 'index.html'));
    }
    return serveFileWithRange(req, res, staticTarget);
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
  }
});

ensureDirectories();
server.listen(PORT, () => {
  console.log(`\n  ♡ Amna & Muqeet — Our Memory Album is running at http://localhost:${PORT}\n`);
});
