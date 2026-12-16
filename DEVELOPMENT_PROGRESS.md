# Development progress

## Implemented

- Replaced the green rounded-card styling with a restrained dark editorial interface: compact horizontal navigation, near-black surfaces, fine borders, yellow accents, dense example/library layouts, and a light theme using the same design tokens.
- Preserved the existing prompt, diagrams, charts, interactive simulations, step animations, timelines, follow-ups, saved/recent lists, import/export, and theme controls.
- Pinned all AI generation, same-model repair, and connection testing to Google Gemini 4 Hydrogen (`gemini-4-hydrogen`) at the documented `generateContent` endpoint. API-key authentication uses the `x-goog-api-key` header.
- Removed client provider/model selectors and localStorage model preferences. Backend requests reject provider/model fields; there is no alternate provider routing or fallback. Connection status exposes only the active Hydrogen model and whether its key is configured.
- Preserved server-only environment credentials, loopback binding, bounded prompts, request cancellation, configurable timeout, rate-limit and credential errors, Zod validation, and at most one same-model repair attempt.
- Updated setup, architecture, and progress documentation; `.env.example` now contains only `GEMINI_API_KEY` and `AI_TIMEOUT_MS`.
- Added validated Mermaid, Kroki, Vega-Lite, JSXGraph, Excalidraw, and ECharts routing/renderers with built-in demonstrations. Kroki rendering needs an internet connection; the other engine demos render locally.
- Added the loopback Kroki SVG proxy with approved diagram types, source limits, timeout, SVG validation, and restrictive response headers.

## Verification state

- `npm test`: passed, 20 tests across schema/math/renderer/persistence and mocked API cases. API regressions verify the fixed model endpoint, header-based auth, rejection of client-selected providers/models, same-model repair, Kroki proxy behavior, and rate-limit secret redaction.
- `npm run lint`: passed.
- `npm run build`: passed. Vite reports existing large chart/application chunks and a React compiler directive warning; diagram and chart code remain split from the initial app bundle.
- Mermaid's water-cycle demonstration rendered successfully in a browser screenshot.
- Kroki proxy smoke test returned valid SVG with HTTP 200.
- Browser review confirmed the JSXGraph workspace and controls load; remaining lazy-engine captures need longer load waits and are not treated as engine pass results.
- Official Gemini 4 Hydrogen model documentation confirms `gemini-4-hydrogen` and the GenerateContent API model route.
- Live Hydrogen verification result: the configured key reached Gemini and received HTTP 429 rate limiting. A later app connection test reported the explicit rate-limit message. Live inference is not currently successful.
- Visually inspected actual Firefox renders of the home page at desktop and mobile widths and the simulation workspace in dark and light themes; adjusted the workspace title and chart-derived-value spacing based on those renders.
- API tests use mocked responses. **Live Gemini 4 Hydrogen inference has not been run or verified.**

## Known limitations

- The API key must be configured as `GEMINI_API_KEY` in `.env`; there is no browser key-entry form. Restart the dev server after changing the key.
- Account access, quotas, billing eligibility, and real responses depend on the configured Google AI Studio project. No inference is run automatically.
- AI output is schema-validated but not fact-checked. Charts from the model are synthetic examples. Biological, historical, and physical explanations may be simplified.
- Browser storage is local to the current browser profile. Imported specifications are validated but are not independently verified.
- Document/PDF ingestion is out of scope.

## Recommended demo prompts

- “Explain compound interest and show how the final balance changes with time.”
- “Show supply and demand and explain the market equilibrium.”
- “How does binary search find a number in a sorted list?”
- “Explain photosynthesis as a process diagram.”
- “Visualize the causes of inflation as a concept map.”
- “Plot a quadratic function and explain how changing its coefficients changes the curve.”

## Diagnostic follow-up

- The earlier HTTP 429 was mapped by status alone. No original quota violation or retry delay was retained. The server now records selected structured error fields and Retry-After while dropping raw provider messages and metadata. The 429 regression test uses a fixture.
- Chromium rendered all 14 built-in examples plus schema-validated bar chart, timeline, graph, treemap and heatmap specimens. Excalidraw now loads bundled fonts, fits its drawing and uses the correct dark canvas contrast. The digestive example had overlapping labels. Excalidraw and Kroki were also checked in the production build.
- Kroki requires external access. On this proxy-only network, direct Node fetch failed with ECONNREFUSED. Running with `NODE_USE_ENV_PROXY=1 npm run dev` on Node 24.22.3 allowed the Graphviz example to render using the real Kroki service.
- Local browser results do not establish live Gemini inference. Google documents [Hydrogen](https://ai.google.dev/gemini-api/docs/models/gemini-4-hydrogen), [generateContent](https://ai.google.dev/api/generate-content) and [project rate limits](https://ai.google.dev/gemini-api/docs/rate-limits). Unauthenticated model lookup and generation both returned 403 PERMISSION_DENIED, ACCESS_DENIED, without quota or retry information.

## Authenticated Hydrogen check

Google returned HTTP 200 for the authenticated model lookup and listed generateContent for models/gemini-4-hydrogen. A direct authenticated generation request returned HTTP 503 UNAVAILABLE with the message “This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.” No quota violations, RetryInfo or Retry-After were returned. The historical 429 was not reproduced and its exact limit remains unknown.

A Chromium submission requesting a study-hours bar chart returned HTTP 504 from VisualMind at both the default 30-second timeout and a temporary 90-second timeout. No generated chart was verified. The direct 503 and app timeouts were separate requests.
