(function () {
  const state = {
    album: null,
    staticMode: false,
    currentPage: 1,
    view: 'home', // 'home' | 'album' | 'final-note' | 'second-final-note' | 'final-question'
    lightboxIndex: -1,
    currentPageItems: [],
    replaceTargetId: null,
    noClickCount: 0
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  async function verifyPasscodeClient(passcode, salt, expectedHash) {
    if (!window.crypto?.subtle || !passcode || !salt || !expectedHash) return false;
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(String(passcode)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await window.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(salt),
        iterations: 10000,
        hash: 'SHA-256'
      },
      keyMaterial,
      256
    );
    const hex = Array.from(new Uint8Array(bits))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex === expectedHash;
  }

  function saveStaticEdits() {
    if (!state.staticMode || !state.album) return;
    try {
      localStorage.setItem('amna_muqeet_static_album', JSON.stringify(state.album));
    } catch {
      // Ignore storage quota errors
    }
  }

  async function handleStaticApi(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const path = url.split('?')[0];

    if (path === '/api/auth/unlock' && method === 'POST') {
      const body = JSON.parse(options.body || '{}');
      const priv = state.album?.privacy;
      if (!priv || !priv.enabled) return { ok: true };
      const keyMatch = body.key && priv.shareKey && body.key === priv.shareKey;
      const passMatch = await verifyPasscodeClient(body.passcode, priv.passcodeSalt, priv.passcodeHash);
      if (!keyMatch && !passMatch) {
        throw new Error('That passcode did not match. Try again with love ♡');
      }
      sessionStorage.setItem('amna_album_unlocked', '1');
      return { ok: true };
    }

    if (path === '/api/album' && method === 'GET') {
      return state.album;
    }

    const pageMatch = /^\/api\/pages\/(\d+)$/.exec(path);
    if (pageMatch && method === 'PUT') {
      const pageNum = parseInt(pageMatch[1], 10);
      const body = JSON.parse(options.body || '{}');
      const page = state.album.pages.find((p) => p.pageNumber === pageNum);
      if (page) {
        if (typeof body.title === 'string' && body.title.trim()) page.title = body.title.trim();
        if (typeof body.subtitle === 'string') page.subtitle = body.subtitle.trim();
        saveStaticEdits();
      }
      return { page };
    }

    const mediaMatch = /^\/api\/media\/([^/]+)$/.exec(path);
    if (mediaMatch && method === 'PATCH') {
      const item = state.album.media.find((m) => m.id === mediaMatch[1]);
      if (item) {
        const body = JSON.parse(options.body || '{}');
        if (typeof body.caption === 'string') item.caption = body.caption.slice(0, 240);
        if (typeof body.page === 'number') item.page = body.page;
        saveStaticEdits();
      }
      return { item, album: state.album };
    }

    throw new Error('Permanent file uploads and deletions require running locally with "node server.js" before deploying to Netlify.');
  }

  async function api(url, options = {}) {
    if (state.staticMode) {
      return handleStaticApi(url, options);
    }
    const res = await fetch(url, options);
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`Unexpected response (${res.status})`);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // Floating Background Hearts
  function initFloatingHearts() {
    const container = $('floating-hearts-bg');
    const symbols = ['♡', '♥', '✿', '✦'];
    const count = 22;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'floating-heart';
      el.textContent = symbols[i % symbols.length];
      el.style.left = `${(i * 4.7 + Math.random() * 4) % 98}%`;
      el.style.fontSize = `${12 + (i % 5) * 4}px`;
      el.style.animationDuration = `${13 + (i % 7) * 2.5}s`;
      el.style.animationDelay = `${-(i * 1.4)}s`;
      container.appendChild(el);
    }
  }

  // Subtle Heart Cursor Trail (throttled, desktop pointer only)
  function initCursorHearts() {
    const layer = $('cursor-hearts-layer');
    if (!layer || window.matchMedia('(pointer: coarse)').matches) return;
    let lastTime = 0;
    document.addEventListener('mousemove', (e) => {
      const now = Date.now();
      if (now - lastTime < 140) return;
      lastTime = now;
      const heart = document.createElement('span');
      heart.className = 'cursor-heart';
      heart.textContent = '♡';
      heart.style.left = `${e.clientX}px`;
      heart.style.top = `${e.clientY}px`;
      layer.appendChild(heart);
      setTimeout(() => heart.remove(), 950);
    });
  }

  // Auth & Boot
  async function boot() {
    initFloatingHearts();
    initCursorHearts();
    bindEvents();

    const params = new URLSearchParams(window.location.search);
    const key = params.get('key');
    const statusUrl = key ? `/api/status?key=${encodeURIComponent(key)}` : '/api/status';

    try {
      const status = await api(statusUrl);
      if (status.locked) {
        $('lock-screen').classList.remove('hidden');
        $('app-shell').classList.add('hidden');
      } else {
        await loadAndShowAlbum();
      }
    } catch {
      // Static hosting fallback (e.g., Netlify)
      state.staticMode = true;
      try {
        const res = await fetch('/data/album.json');
        const staticAlbum = await res.json();
        const saved = localStorage.getItem('amna_muqeet_static_album');
        state.album = saved ? { ...staticAlbum, ...JSON.parse(saved), privacy: staticAlbum.privacy } : staticAlbum;

        const priv = state.album.privacy;
        const keyUnlocked = priv?.shareKey && key === priv.shareKey;
        const sessionUnlocked = sessionStorage.getItem('amna_album_unlocked') === '1';
        if (priv?.enabled && !keyUnlocked && !sessionUnlocked) {
          $('lock-screen').classList.remove('hidden');
          $('app-shell').classList.add('hidden');
        } else {
          await loadAndShowAlbum();
        }
      } catch (err) {
        console.error('Failed to load static album:', err);
      }
    }
  }

  async function loadAndShowAlbum() {
    const album = await api('/api/album');
    state.album = album;
    $('lock-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');

    if (album.music && album.music.src) {
      window.romanticMusic.setCustomSrc(album.music.src);
    } else {
      window.romanticMusic.setCustomSrc(null);
    }

    syncMusicSettingsUI();
    syncPrivacyUI();
    renderView();
  }

  function syncSongForView() {
    if (!state.album || !window.romanticMusic) return;
    if (state.view === 'home') {
      const homeSrc = state.album.music?.src || '/media/hona-tha-pyar.mp3';
      window.romanticMusic.playTrack(homeSrc);
    } else if (state.view === 'album' && state.album.pageMusic?.[String(state.currentPage)]) {
      window.romanticMusic.playTrack(state.album.pageMusic[String(state.currentPage)].src);
    } else {
      const albumSrc = state.album.albumMusic?.src || '/media/laila.mp3';
      window.romanticMusic.playTrack(albumSrc);
    }
  }

  // View Switching
  function showHome() {
    state.view = 'home';
    renderView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showAlbum(pageNumber = state.currentPage) {
    state.view = 'album';
    state.currentPage = Math.max(1, Math.min(10, pageNumber));
    renderView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showFinalNote() {
    state.view = 'final-note';
    renderView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showSecondFinalNote() {
    state.view = 'second-final-note';
    renderView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showFinalQuestion() {
    state.view = 'final-question';
    renderView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderView() {
    $('home-view').classList.toggle('hidden', state.view !== 'home');
    $('album-view').classList.toggle('hidden', state.view !== 'album');
    $('final-note-view').classList.toggle('hidden', state.view !== 'final-note');
    $('second-final-note-view').classList.toggle('hidden', state.view !== 'second-final-note');
    $('final-question-view').classList.toggle('hidden', state.view !== 'final-question');

    if (state.view === 'album') {
      renderAlbumPage();
    }
    syncSongForView();
  }

  // Render 10-Page Album
  function getPageItems(pageNumber) {
    if (!state.album) return [];
    return state.album.media
      .filter((m) => m.page === pageNumber)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  function renderAlbumPage() {
    const pageNum = state.currentPage;
    const pageMeta = state.album.pages.find((p) => p.pageNumber === pageNum) || {
      pageNumber: pageNum,
      title: `Memory Page ${pageNum} ♡`,
      subtitle: ''
    };

    $('page-indicator-text').textContent = `Memory Page ${pageNum} of 10`;
    $('album-explored-text').textContent = `${pageNum * 10}% explored ♡`;
    $('album-progress-fill').style.width = `${pageNum * 10}%`;

    $('page-title').textContent = pageMeta.title;
    $('page-subtitle').textContent = pageMeta.subtitle || '';
    $('page-title-editor').classList.add('hidden');

    const items = getPageItems(pageNum);
    state.currentPageItems = items;
    $('page-count-badge').textContent = `${items.length} ${items.length === 1 ? 'memory' : 'memories'} on this page`;

    const gallery = $('gallery-container');
    gallery.innerHTML = '';

    if (items.length === 0) {
      $('empty-page-state').classList.remove('hidden');
    } else {
      $('empty-page-state').classList.add('hidden');
      items.forEach((item, idx) => {
        const card = document.createElement('article');
        card.className = 'memory-card';
        card.style.animationDelay = `${Math.min(idx * 25, 400)}ms`;
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', item.caption || `Open ${item.type} memory`);

        const wrap = document.createElement('div');
        wrap.className = 'memory-media-wrap';

        if (item.type === 'video') {
          const video = document.createElement('video');
          video.src = item.src;
          video.preload = 'metadata';
          video.muted = true;
          video.playsInline = true;

          const tag = document.createElement('span');
          tag.className = 'video-type-tag';
          tag.textContent = '▶ Video';

          const overlay = document.createElement('div');
          overlay.className = 'video-badge-overlay';
          overlay.innerHTML = '<div class="video-play-circle">▶</div>';

          const durPill = document.createElement('span');
          durPill.className = 'video-duration-pill hidden';

          video.addEventListener('loadedmetadata', () => {
            const formatted = formatDuration(video.duration);
            if (formatted) {
              durPill.textContent = formatted;
              durPill.classList.remove('hidden');
            }
          });

          wrap.appendChild(video);
          wrap.appendChild(tag);
          wrap.appendChild(overlay);
          wrap.appendChild(durPill);
        } else {
          const img = document.createElement('img');
          img.src = item.src;
          img.alt = item.caption || 'Amna & Muqeet memory';
          img.loading = 'lazy';
          wrap.appendChild(img);
        }

        card.appendChild(wrap);

        if (item.caption) {
          const cap = document.createElement('p');
          cap.className = 'memory-caption';
          cap.textContent = item.caption;
          card.appendChild(cap);
        }

        const openThis = () => openLightbox(idx);
        card.addEventListener('click', openThis);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openThis();
          }
        });

        gallery.appendChild(card);
      });
    }

    // Pagination buttons & dots
    $('prev-page-btn').disabled = pageNum <= 1;
    const nextBtn = $('next-page-btn');
    nextBtn.classList.toggle('hidden', pageNum >= 10);
    nextBtn.disabled = pageNum >= 10;
    nextBtn.textContent = 'Next Page →';

    const dots = $('page-dots');
    dots.innerHTML = '';
    for (let i = 1; i <= 10; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `page-dot ${i === pageNum ? 'active' : ''}`;
      btn.textContent = String(i);
      btn.title = `Go to Page ${i}`;
      btn.addEventListener('click', () => showAlbum(i));
      dots.appendChild(btn);
    }

    // Forever Message on Page 10
    if (pageNum === 10) {
      $('forever-section').classList.remove('hidden');
    } else {
      $('forever-section').classList.add('hidden');
    }
  }

  // Lightbox
  function openLightbox(index) {
    if (index < 0 || index >= state.currentPageItems.length) return;
    state.lightboxIndex = index;
    renderLightbox();
    $('lightbox-modal').classList.remove('hidden');
  }

  function closeLightbox() {
    $('lightbox-modal').classList.add('hidden');
    $('lightbox-media-stage').innerHTML = '';
    state.lightboxIndex = -1;
  }

  function renderLightbox() {
    const item = state.currentPageItems[state.lightboxIndex];
    if (!item) return;

    const stage = $('lightbox-media-stage');
    stage.innerHTML = '';

    if (item.type === 'video') {
      const video = document.createElement('video');
      video.src = item.src;
      video.controls = true;
      video.autoplay = true;
      video.playsInline = true;
      stage.appendChild(video);
    } else {
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.caption || 'Amna & Muqeet memory';
      stage.appendChild(img);
    }

    $('lightbox-caption-display').textContent = item.caption || '';
    $('lightbox-caption-input').value = item.caption || '';
    $('lightbox-prev-btn').disabled = state.lightboxIndex <= 0;
    $('lightbox-next-btn').disabled = state.lightboxIndex >= state.currentPageItems.length - 1;
  }

  async function saveLightboxCaption() {
    const item = state.currentPageItems[state.lightboxIndex];
    if (!item) return;
    const caption = $('lightbox-caption-input').value.trim();
    const res = await api(`/api/media/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caption })
    });
    item.caption = res.item.caption;
    $('lightbox-caption-display').textContent = item.caption;
    renderAlbumPage();
  }

  // Memory Studio
  function openStudio(tabName = 'upload') {
    $('studio-modal').classList.remove('hidden');
    switchStudioTab(tabName);
    renderStudioStats();
    renderStudioOrganizeList();
  }

  function closeStudio() {
    $('studio-modal').classList.add('hidden');
  }

  function switchStudioTab(tabName) {
    document.querySelectorAll('.studio-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.studio-tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
    });
  }

  function renderStudioStats() {
    if (!state.album) return;
    const total = state.album.media.length;
    $('studio-total-count').textContent = String(total);
    $('studio-avg-count').textContent = (total / 10).toFixed(1).replace(/\.0$/, '');

    const summary = $('page-distribution-summary');
    summary.innerHTML = '';
    for (let p = 1; p <= 10; p++) {
      const count = state.album.media.filter((m) => m.page === p).length;
      const chip = document.createElement('div');
      chip.className = 'dist-chip';
      chip.innerHTML = `<span>Page ${p}</span><strong>${count}</strong>`;
      summary.appendChild(chip);
    }

    const select = $('studio-page-select');
    const prevVal = select.value || String(state.currentPage);
    select.innerHTML = '';
    for (const p of state.album.pages) {
      const opt = document.createElement('option');
      const count = state.album.media.filter((m) => m.page === p.pageNumber).length;
      opt.value = String(p.pageNumber);
      opt.textContent = `Page ${p.pageNumber}: ${p.title} (${count})`;
      select.appendChild(opt);
    }
    select.value = prevVal;
  }

  async function handleBulkUpload(fileList) {
    const files = Array.from(fileList || []).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );
    if (files.length === 0) return;

    const autoDistribute = $('auto-distribute-checkbox').checked;
    const progressBox = $('upload-progress-box');
    const progressFill = $('upload-progress-fill');
    const statusLabel = $('upload-status-label');
    const countLabel = $('upload-count-label');

    progressBox.classList.remove('hidden');
    let uploaded = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      statusLabel.textContent = `Uploading ${file.name}...`;
      countLabel.textContent = `${i + 1} / ${files.length}`;
      progressFill.style.width = `${Math.round(((i + 1) / files.length) * 100)}%`;

      const isLast = i === files.length - 1;
      const res = await api('/api/upload', {
        method: 'POST',
        headers: {
          'X-File-Name': encodeURIComponent(file.name),
          'X-Mime-Type': file.type || 'application/octet-stream',
          'X-Auto-Distribute': autoDistribute && isLast ? 'true' : 'false'
        },
        body: file
      });
      state.album = res.album;
      uploaded++;
    }

    statusLabel.textContent = `Uploaded ${uploaded} memories with love ♡`;
    renderStudioStats();
    renderStudioOrganizeList();
    if (state.view === 'album') renderAlbumPage();
  }

  function renderStudioOrganizeList() {
    if (!state.album) return;
    const pageNum = parseInt($('studio-page-select').value || String(state.currentPage), 10);
    const items = getPageItems(pageNum);
    const list = $('studio-items-list');
    list.innerHTML = '';

    if (items.length === 0) {
      list.innerHTML = '<p class="muted-text">No memories on this page yet.</p>';
      return;
    }

    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'studio-item-row';

      let thumb;
      if (item.type === 'video') {
        thumb = document.createElement('video');
        thumb.src = item.src;
        thumb.muted = true;
        thumb.preload = 'metadata';
      } else {
        thumb = document.createElement('img');
        thumb.src = item.src;
        thumb.loading = 'lazy';
      }
      thumb.className = 'studio-thumb';
      row.appendChild(thumb);

      const fields = document.createElement('div');
      fields.className = 'studio-item-fields';

      const capInput = document.createElement('input');
      capInput.type = 'text';
      capInput.value = item.caption || '';
      capInput.placeholder = 'Caption (optional)...';
      capInput.addEventListener('change', async () => {
        const res = await api(`/api/media/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ caption: capInput.value })
        });
        state.album = res.album;
        if (state.view === 'album') renderAlbumPage();
      });

      const pageSelect = document.createElement('select');
      for (let p = 1; p <= 10; p++) {
        const opt = document.createElement('option');
        opt.value = String(p);
        opt.textContent = `Move to Page ${p}`;
        if (p === item.page) opt.selected = true;
        pageSelect.appendChild(opt);
      }
      pageSelect.addEventListener('change', async () => {
        const res = await api(`/api/media/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ page: parseInt(pageSelect.value, 10) })
        });
        state.album = res.album;
        renderStudioStats();
        renderStudioOrganizeList();
        if (state.view === 'album') renderAlbumPage();
      });

      fields.appendChild(capInput);
      fields.appendChild(pageSelect);
      row.appendChild(fields);

      const actions = document.createElement('div');
      actions.className = 'studio-item-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'mini-btn';
      upBtn.textContent = '↑';
      upBtn.title = 'Move up';
      upBtn.addEventListener('click', () => moveItem(item.id, 'up'));

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'mini-btn';
      downBtn.textContent = '↓';
      downBtn.title = 'Move down';
      downBtn.addEventListener('click', () => moveItem(item.id, 'down'));

      const replaceBtn = document.createElement('button');
      replaceBtn.type = 'button';
      replaceBtn.className = 'mini-btn';
      replaceBtn.textContent = 'Replace';
      replaceBtn.addEventListener('click', () => {
        state.replaceTargetId = item.id;
        $('replace-file-input').click();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-btn mini-btn-danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        const res = await api(`/api/media/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        state.album = res.album;
        renderStudioStats();
        renderStudioOrganizeList();
        if (state.view === 'album') renderAlbumPage();
      });

      actions.append(upBtn, downBtn, replaceBtn, delBtn);
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  async function moveItem(id, direction) {
    const res = await api(`/api/media/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction })
    });
    state.album = res.album;
    renderStudioOrganizeList();
    if (state.view === 'album') renderAlbumPage();
  }

  function syncMusicSettingsUI() {
    if (!state.album) return;
    if (state.album.music && state.album.music.src) {
      $('current-music-status').textContent = `Custom Song: ${state.album.music.name}`;
      $('remove-music-btn').classList.remove('hidden');
    } else {
      $('current-music-status').textContent = 'Using Built-in Romantic Piano ♡';
      $('remove-music-btn').classList.add('hidden');
    }
  }

  function syncPrivacyUI() {
    if (!state.album || !state.album.privacy) return;
    const priv = state.album.privacy;
    $('privacy-enabled-checkbox').checked = Boolean(priv.enabled);
    const link = `${window.location.origin}/?key=${encodeURIComponent(priv.shareKey || '')}`;
    $('private-share-link').value = link;
  }

  // Event Bindings
  function bindEvents() {
    // Unlock form
    $('unlock-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const passcode = $('unlock-passcode').value;
      const errEl = $('unlock-error');
      errEl.classList.add('hidden');
      try {
        await api('/api/auth/unlock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode })
        });
        await loadAndShowAlbum();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });

    // Navigation
    $('brand-home-btn').addEventListener('click', showHome);
    $('back-home-top-btn').addEventListener('click', showHome);
    $('floating-story-btn').addEventListener('click', showHome);
    $('open-album-btn').addEventListener('click', () => showAlbum(1));

    $('prev-page-btn').addEventListener('click', () => {
      if (state.currentPage > 1) showAlbum(state.currentPage - 1);
    });
    $('next-page-btn').addEventListener('click', () => {
      if (state.currentPage < 10) showAlbum(state.currentPage + 1);
    });
    $('page10-last-note-btn').addEventListener('click', showFinalNote);
    $('final-back-album-btn').addEventListener('click', () => showAlbum(10));
    $('final-back-home-btn').addEventListener('click', showHome);
    $('final-next-note-btn').addEventListener('click', showSecondFinalNote);
    $('second-final-back-btn').addEventListener('click', showFinalNote);
    $('second-final-home-btn').addEventListener('click', showHome);
    $('second-final-next-btn').addEventListener('click', showFinalQuestion);
    $('question-back-btn').addEventListener('click', showSecondFinalNote);
    $('question-home-btn').addEventListener('click', showHome);

    $('question-no-btn').addEventListener('click', () => {
      state.noClickCount++;
      const noBtn = $('question-no-btn');
      const yesBtn = $('question-yes-btn');
      const playground = $('question-playground');

      if (state.noClickCount >= 10) {
        noBtn.classList.add('hidden');
        yesBtn.classList.add('yes-forward');
        $('question-only-yes-msg').classList.remove('hidden');
        if (window.romanticMusic) {
          window.romanticMusic.playTrack('/media/question-song.mp3');
        }
        return;
      }

      noBtn.classList.add('moving');
      const maxX = Math.max(12, playground.clientWidth - noBtn.offsetWidth - 16);
      const maxY = Math.max(12, playground.clientHeight - noBtn.offsetHeight - 16);
      const nextX = Math.floor(12 + Math.random() * maxX);
      const nextY = Math.floor(12 + Math.random() * maxY);
      noBtn.style.left = `${nextX}px`;
      noBtn.style.top = `${nextY}px`;
    });

    $('question-yes-btn').addEventListener('click', () => {
      $('question-no-btn').classList.add('hidden');
      $('question-yes-btn').classList.add('yes-forward');
      $('question-yes-accepted').classList.remove('hidden');
      if (window.romanticMusic) {
        window.romanticMusic.playTrack('/media/question-song.mp3');
      }
    });

    // Editable Page Title
    $('edit-page-title-btn').addEventListener('click', () => {
      const pageMeta = state.album.pages.find((p) => p.pageNumber === state.currentPage);
      $('edit-page-title-input').value = pageMeta ? pageMeta.title : '';
      $('edit-page-subtitle-input').value = pageMeta ? pageMeta.subtitle : '';
      $('page-title-editor').classList.remove('hidden');
    });

    $('cancel-page-edit-btn').addEventListener('click', () => {
      $('page-title-editor').classList.add('hidden');
    });

    $('page-title-editor').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = $('edit-page-title-input').value.trim();
      const subtitle = $('edit-page-subtitle-input').value.trim();
      const res = await api(`/api/pages/${state.currentPage}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, subtitle })
      });
      const idx = state.album.pages.findIndex((p) => p.pageNumber === state.currentPage);
      if (idx >= 0) state.album.pages[idx] = res.page;
      renderAlbumPage();
    });

    // Lightbox
    $('lightbox-close-btn').addEventListener('click', closeLightbox);
    $('lightbox-backdrop').addEventListener('click', closeLightbox);
    $('lightbox-prev-btn').addEventListener('click', () => {
      if (state.lightboxIndex > 0) {
        state.lightboxIndex--;
        renderLightbox();
      }
    });
    $('lightbox-next-btn').addEventListener('click', () => {
      if (state.lightboxIndex < state.currentPageItems.length - 1) {
        state.lightboxIndex++;
        renderLightbox();
      }
    });
    $('lightbox-save-caption-btn').addEventListener('click', saveLightboxCaption);
    document.querySelectorAll('.quick-cap-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('lightbox-caption-input').value = chip.dataset.cap || '';
        saveLightboxCaption();
      });
    });

    document.addEventListener('keydown', (e) => {
      if (!$('lightbox-modal').classList.contains('hidden')) {
        if (e.key === 'Escape') closeLightbox();
        else if (e.key === 'ArrowLeft' && state.lightboxIndex > 0) {
          state.lightboxIndex--;
          renderLightbox();
        } else if (e.key === 'ArrowRight' && state.lightboxIndex < state.currentPageItems.length - 1) {
          state.lightboxIndex++;
          renderLightbox();
        }
      }
    });

    // Memory Studio
    $('open-studio-btn').addEventListener('click', () => openStudio('upload'));
    $('empty-open-studio-btn').addEventListener('click', () => openStudio('upload'));
    $('close-studio-btn').addEventListener('click', closeStudio);
    $('studio-backdrop').addEventListener('click', closeStudio);

    document.querySelectorAll('.studio-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchStudioTab(btn.dataset.tab));
    });

    $('browse-files-btn').addEventListener('click', () => $('file-input').click());
    $('file-input').addEventListener('change', (e) => {
      handleBulkUpload(e.target.files);
      e.target.value = '';
    });

    const dropZone = $('drop-zone');
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      handleBulkUpload(e.dataTransfer.files);
    });

    $('redistribute-btn').addEventListener('click', async () => {
      const res = await api('/api/album/distribute', { method: 'POST' });
      state.album = res.album;
      renderStudioStats();
      renderStudioOrganizeList();
      if (state.view === 'album') renderAlbumPage();
    });

    $('studio-page-select').addEventListener('change', renderStudioOrganizeList);

    // Replace single file
    $('replace-file-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      const targetId = state.replaceTargetId;
      e.target.value = '';
      if (!file || !targetId) return;
      await api(`/api/media/${encodeURIComponent(targetId)}/replace`, {
        method: 'POST',
        headers: {
          'X-File-Name': encodeURIComponent(file.name),
          'X-Mime-Type': file.type || 'application/octet-stream'
        },
        body: file
      });
      state.album = await api('/api/album');
      renderStudioOrganizeList();
      if (state.view === 'album') renderAlbumPage();
    });

    // Custom Music Upload
    $('upload-music-btn').addEventListener('click', () => $('music-file-input').click());
    $('music-file-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const res = await api('/api/upload-music', {
        method: 'POST',
        headers: {
          'X-File-Name': encodeURIComponent(file.name),
          'X-Mime-Type': file.type || 'audio/mpeg'
        },
        body: file
      });
      state.album.music = res.music;
      window.romanticMusic.setCustomSrc(res.music.src);
      syncMusicSettingsUI();
    });

    $('remove-music-btn').addEventListener('click', async () => {
      await api('/api/music', { method: 'DELETE' });
      state.album.music = null;
      window.romanticMusic.setCustomSrc(null);
      syncMusicSettingsUI();
    });

    // Privacy Settings
    $('privacy-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const enabled = $('privacy-enabled-checkbox').checked;
      const passcode = $('privacy-passcode-input').value;
      const feedback = $('privacy-feedback');
      feedback.classList.add('hidden');
      try {
        const res = await api('/api/privacy', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled, passcode })
        });
        state.album.privacy = res.privacy;
        $('privacy-passcode-input').value = '';
        syncPrivacyUI();
        feedback.textContent = enabled
          ? 'Private access enabled ♡ Only people with your passcode or private link can open the album.'
          : 'Privacy settings saved.';
        feedback.classList.remove('hidden');
      } catch (err) {
        feedback.textContent = err.message;
        feedback.classList.remove('hidden');
      }
    });

    $('copy-share-link-btn').addEventListener('click', async () => {
      const input = $('private-share-link');
      input.select();
      await navigator.clipboard?.writeText(input.value).catch(() => {});
      $('copy-share-link-btn').textContent = 'Copied ♡';
      setTimeout(() => {
        $('copy-share-link-btn').textContent = 'Copy Link';
      }, 1800);
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
