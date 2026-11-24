# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `bun dev` — Start Vite dev server (port 5173)
- `bun build` — Production build (outputs to `dist/`)
- `bun preview` — Preview production build locally
- `bun test` — Run unit tests with Vitest (jsdom environment)
- `bun vitest run <pattern>` — Run specific test files (e.g., `bun vitest run src/utils/__tests__/fileParser.test.js`)
- `bun run test:watch` — Vitest in watch mode
- `bun run test:ui` — Vitest with browser UI
- `bun run test:e2e` — Run Playwright e2e tests (auto-starts dev server via `webServer` config)
- `bun run test:e2e:headed` — Playwright in headed browser
- `bun run test:e2e:ui` — Playwright with UI debugger
- `bun run lint` — ESLint
- `cd log-server && npm start` — Start the logging server (port 3001, SQLite). The `log-server/` directory uses npm, not bun.

## Architecture Overview

This is a Chinese-language TTS (text-to-speech) web editor built with **React 19 + Vite + Material UI v7**. The main application lives in `src/pages/TtsEditor.jsx` (route `/tts-editor`).

### Routes

- `/` — Home landing page
- `/tts-editor` — Main TTS editor
- `/test` — Alias to the TTS editor
- `/logs` — Logs viewer (reads from `log-server`)

### TTS Pipeline

1. **Input** — Three tabs:
   - **Baize import**: Fetch scripts/corpus from the Baize API and load existing audio
   - **Excel upload**: Parse `.xlsx` or paste TSV data (`fileParser.js`)
   - **Direct text**: One line per corpus item. Preset example/hint texts are defined in `src/constants/ttsConfig.js` (`contentLeft`, `contentRight1/2/3`)
2. **Synthesis** — `POST /synthesize` via `fetchWithRetry` (in `utils/networkUtils.js`, 3 retries, exponential backoff) with voice, speed, volume, pitch parameters
3. **Audio model** — Data is stored as `audioGroups[]`, each group containing `segments[]` of `{text, blob, url, error}`
4. **Merge** — Segments are merged client-side into WAV via Web Audio API (`audioUtils.js`)
5. **Output** — Download as ZIP, single WAV, export Excel, or upload back to Baize

### Audio Editing (`WaveformEditor.jsx`)

A modal waveform editor using **WaveSurfer.js + RegionsPlugin** that supports:
- Selection-based copy / cut / paste / delete
- Insert silence
- Time stretch with **SoundTouchJS** (`PitchShifter`)
- Loudness adjustment (selection or global)
- Undo/redo history stack of `AudioBuffer` instances
- Keyboard shortcuts: Space (play/stop), Ctrl+C/X/V/S/Z/Y

### Baize Integration (`utils/baizeApi.js`)

All Baize API calls route through an external proxy at `/api/proxy/get` and `/api/proxy/post` (no Vite proxy is configured in-repo). The proxy target is `http://ai.api.bountech.com/aiprod`.

Key operations:
- `login` — **Direct POST to Baize** (the only call that does not use the proxy)
- `fetchScripts` / `fetchScriptCorpus` — Load scripts and corpus units
- `uploadAudio` — Upload merged WAV to a corpus content ID
- `updateScriptText` — Sync edited text back to Baize if changed
- `lockScript` / `unlockScript` — Required around upload operations
- `verifyAudio` / `fetchRemoteAudio` — Check a corpus content has audio and download the existing remote WAV (used when re-importing)

`fetchScripts` has a non-obvious workaround: the backend `status` parameter is a **required enum** (`STOP/ACTIVE/PREVIEW/VERIFY/EDIT/REJECT`) with no "fetch all" option, so the client fires one request **per status concurrently** and merges/dedupes by `id` client-side (`ALL_SCRIPT_STATUSES` in `baizeApi.js`).

Auth token and user are persisted in `localStorage` (managed by `useBaizeAuth.js`).

### Synthesis Concurrency

- **MinMax voices** (voice value contains `minmax`): Parallel generation with a concurrency limit of **50** (`runWithConcurrency` in `TtsEditor.jsx`).
- **Other voices**: Sequential generation, one segment at a time.
- Voice options and parameters are defined in `src/constants/ttsConfig.js`.

### Voice-Specific Pipelines

- **Qwen voices** (voice value contains `千问`, see `QWEN_VOICE_MARK` in `ssmlUtils.js`): Use the Alibaba Cloud (Qwen/CosyVoice) SSML pipeline — text is wrapped in `<speak>` with rate/pitch/volume attributes and sentence `<break>` tags via `buildQwenSsml()`. XML special characters are escaped.
- **MinMax voices**: Parallel generation (see concurrency below).
- **Other voices**: Standard query-parameter synthesis.

### Error Handling

- All user-facing errors are shown as a **modal MUI Dialog** (must click 确定 to dismiss); success/info messages use an inline `Alert`.
- `TtsEditor.jsx` registers global `window.onerror` / `unhandledrejection` listeners so even errors missing a local `catch` pop the dialog.
- `useWorkspacePersistence` accepts an optional `setMessage` to surface workspace load/clear failures. Workspace *save* failures intentionally stay `console.error`-only (debounced auto-save would otherwise spam modal dialogs).

### State & Persistence

- **Workspace persistence** (`useWorkspacePersistence.js` + `workspaceStorage.js`): Saves `audioGroups`, text input, target script, and active tab to **IndexedDB**. Blob URLs are stripped on save and regenerated on restore.
- **Merged audio cache** (`mergedAudiosRef`): A `useRef` object caching merged WAV blobs per group index to avoid re-merging on repeated downloads/uploads.
- **Upload state tracking** (`uploadingGroupIndices`): A `Set` tracking which groups are currently being uploaded to prevent duplicate uploads.

### Upload Flow

1. User selects a target script (validation context)
2. `findMatchedCorpus` (`corpusUtils.js`) matches local group name/content to Baize corpus entries
3. Script is **locked**
4. For each matched group, segments are merged to WAV, uploaded per target content ID, and text is optionally synced
5. Script is **unlocked**
6. Group is marked `isUploaded: true`

### Logging

`utils/logger.js` sends action logs (login, import, synthesis, upload, export, etc.) to `http://192.168.23.176:3001/api/logs`. The `log-server/` directory contains a separate Express/SQLite server for receiving these logs.

### UI / Theme

- Custom MUI v7 theme in `src/theme.js` with a purple/cyan palette and gradient-contained buttons.
- Update notification dialog (`useUpdateNotification.js`) checks `src/constants/updateInfo.js` against `localStorage` to show release notes.

### Build Notes

- Vite config includes a custom plugin that renames `index.html` to `tts-editor.html` in the output bundle.
- `vercel.json` rewrites all routes to `/tts-editor.html` for SPA routing.
- Unit tests use jsdom with mocks for `AudioContext`, `URL.createObjectURL`, and `WaveSurfer` (see `setupTests.js`).
- Vitest is configured with `globals: true`, so test files do not need to import `describe` / `it` / `expect`.
- **Known baseline**: the `audioUtils` test suite has ~31 pre-existing failures — do not assume your change caused them; compare counts before/after.
