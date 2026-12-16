# Pluck

A minimal desktop app for downloading YouTube videos, playlists and channels as video or audio. Built with Electron + React on top of [yt-dlp](https://github.com/yt-dlp/yt-dlp) and ffmpeg.

![Pluck first-run screen](docs/images/pluck-first-run.jpg)

> **Early preview:** Pluck is still under development. Pluck itself does not auto-update; the checksum-verified updater applies to yt-dlp.

## Features

- Single videos, playlists and channels (pick exactly which videos with select all, shift-click ranges and filtering)
- Video in every available quality (144p up to 8K, 60fps and HDR shown) as MP4 or MKV, with size estimates
- Audio only as MP3 (128–320 kbps), M4A, Opus, FLAC or WAV, with cover art and metadata embedded
- Resumable: pausing, network drops, crashes and closing the app all keep partial files, and downloads continue from the same byte on restart; finished playlist items are never downloaded again
- Automatic retries with back-off for network errors; waits for the connection to return when offline
- Speed profiles in the Downloads header: **Slow** (1 connection, capped at 1 MB/s), **Normal** (4 connections) and **Fast** (12 connections per file); switching applies to running downloads immediately
- Fast start: single videos reuse the details fetched when you pasted the link, and playlists fetch the next videos' details in the background
- Parallel downloads (1–6), taskbar progress, notifications, light/dark theme
- Built-in YouTube sign-in (or cookies from a browser / cookies.txt) for bot checks and age-restricted videos
- yt-dlp updates itself on launch (checksum-verified), because YouTube changes often

## Develop

```powershell
npm install
npm run fetch-binaries
npm run dev
```

## Build the installer

```powershell
npm run dist
```

The installer is written to `release/Pluck-Setup-<version>.exe`.

## Notes

- The installer is not code-signed, so Windows SmartScreen shows "Windows protected your PC" the first time. Click **More info → Run anyway**.
- yt-dlp needs a JavaScript runtime for YouTube. Pluck reuses its own bundled Node (Electron) for that, so nothing extra is installed.
- Download only content you have the right to save.
