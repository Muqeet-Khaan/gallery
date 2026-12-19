# Amna & Muqeet — Our Memory Album ♡

*Every little moment with you became a memory worth keeping forever.*

## 1. Prepare Your Memories Locally

1. Start the local studio server (no external dependencies required):
   ```bash
   node server.js
   ```
2. Open `http://localhost:3000` in your browser.
3. Click **Memory Studio** to:
   - Upload your ~265 photos & videos (they are saved to `public/media/` and indexed in `public/data/album.json`, evenly distributed across all 10 pages).
   - Or bulk-import from a folder via CLI:
     ```bash
     node scripts/import-media.js "C:\path\to\your\photos-and-videos"
     ```
   - Edit page titles, add captions, upload a custom romantic song, and optionally enable the **Private Access Passcode**.

## 2. Deploy to Netlify

Because all media (`public/media/`) and album data (`public/data/album.json`) live inside `public/`, deploying to Netlify is instant:

### Option A: Git + Netlify (Recommended)
1. Push this repository to GitHub/GitLab.
2. In Netlify, click **Add new site → Import an existing project**.
3. Netlify automatically reads `netlify.toml` (`publish = "public"`). Click **Deploy site**.

### Option B: Netlify CLI
```bash
npx netlify-cli deploy --prod --dir=public
```

### Option C: Netlify Drop
Drag and drop the `public` folder directly onto [app.netlify.com/drop](https://app.netlify.com/drop).

> **Note:** Your passcode lock and private share link (`/?key=...`) work automatically on Netlify too!
