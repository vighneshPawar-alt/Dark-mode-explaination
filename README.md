# Auto Dark Mode — Chrome Extension

Convert any website into a readable dark theme with one toggle.

## Quick install

1. Open Chrome and go to `chrome://extensions/`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this folder: `dark-mode-extension`
5. Pin the extension, open any website, click the icon, toggle **Dark Mode** ON

## Files

| File | Role |
|------|------|
| `manifest.json` | Extension config (MV3) |
| `content.js` | Dark mode engine + dynamic DOM watcher |
| `styles.css` | Filter-based theme + transitions |
| `popup.html/css/js` | Toolbar popup toggle |
| `plan.md` (parent folder) | Full project plan |

## Tips

- Reload tabs that were open before you installed the extension.
- Does not run on `chrome://` or the Chrome Web Store (Chrome restriction).
- Optional: add `icons/icon16.png`, `icon48.png`, `icon128.png` and register them in `manifest.json`.
