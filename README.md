# VisualMind

VisualMind turns a natural-language question into a validated, interactive visual explanation. Thirteen of its fourteen built-in demonstrations render offline; the Kroki architecture example needs an internet connection. AI generation uses **Google Gemini 4 Hydrogen only**; the model is fixed to `gemini-4-hydrogen`, with no provider selection or automatic model fallback.

## Run locally

Requirements: Node.js 20.19 or newer and npm.

```bash
npm install
```

If you do not already have `.env`, copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`). Do not overwrite an existing `.env`; add your Google AI Studio API key as `GEMINI_API_KEY` there. Then start the app:

```bash
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://127.0.0.1:5173`). The Express API listens on `127.0.0.1:8787`. On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

The built-in examples work before configuring a key. The key stays in the server environment and is sent only to Google’s GenerateContent endpoint using the `x-goog-api-key` header. Never commit `.env`. To adjust the request timeout, set `AI_TIMEOUT_MS` to 5000–90000 milliseconds (default 30000); restart the dev server after changing `.env`.

## Commands

```bash
npm run dev       # Vite frontend + Express API
npm run build     # Type-check and production frontend build
npm test          # Schema, math, renderer, persistence, and mocked API tests
npm run lint      # Oxlint
```

## Prompt to visualization

The browser sends a bounded prompt and optional validated visualization context to the loopback API. The server requests declarative JSON from Gemini 4 Hydrogen, validates it against the VisualSpec Zod schemas, and makes at most one repair request to the same model if needed. The client validates again and renders the selected Mermaid, Kroki, Vega-Lite, JSXGraph, Excalidraw, ECharts, legacy diagram/chart/simulation, step animation, or timeline renderer. Model output is never executed as code. Interactive sliders and chart updates recalculate locally without further inference.

Saved and recent visualizations and theme preference use browser localStorage. JSON imports are validated before opening. Use Export JSON to create a shareable specification; it contains no API key.

See [ARCHITECTURE.md](./ARCHITECTURE.md) and [DEVELOPMENT_PROGRESS.md](./DEVELOPMENT_PROGRESS.md) for design and verification status.
