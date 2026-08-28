# Melora — by Moin Malik

Melora is a mobile-first installable PWA music player with five complete app styles, independent accent/font themes, light/dark mode, search, favorites, offline-capable downloads when the source track permits them, background Media Session controls, and a dynamic animated visualizer.

## Run locally

Use a local web server (service workers do not work from `file://`):

```bash
npx serve .
```

or VS Code Live Server.

## Music catalog

The suspended Jamendo testing client ID has been removed. This build uses Audius' public discovery catalog endpoint for search, streaming and trending tracks. Searches prioritize `hindi`, `punjabi`, `bollywood`, and `india`, then merge in trending music so the app does not stay empty.

For a production release, create a free Audius API key and move to the current official Audius SDK/API plan. Audius documents that its frontend API key is safe to include client-side; never expose a bearer token in a web app.

Downloads are attempted only for tracks whose Audius metadata says they are downloadable. Saved audio is stored in IndexedDB for offline playback.

## Firebase

Firebase authentication is intentionally not connected yet. The Profile page behaves as an already logged-in demo user. Add Firebase Auth after the player is finalized.

## GitHub Pages

All app-shell paths are relative (`./`), so the PWA can be deployed from a GitHub Pages project path such as `https://username.github.io/repository/`.

After replacing an older build on the same URL, reload once or clear site data so the browser activates the new `melora-shell-v3` service worker.

## App identity

- Name: **Melora**
- Credit: **by Moin Malik**
- PWA icon: supplied Melora icon, exported to 192×192 and 512×512 PNG files.
