# Architecture

## Runtime

- **Client:** React + TypeScript + Vite; visual components are split from the initial bundle.
- **Local API:** Node + Express on `127.0.0.1:8787`, proxied by Vite. The Google API key is read only by the backend.
- **AI:** Gemini 4 Hydrogen (`gemini-4-hydrogen`) at `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent`, authenticated with Google's `x-goog-api-key` header. Every generation, repair, and connection test uses this one model. Provider/model selection and automatic fallback are not supported.
- **VisualSpec:** a discriminated Zod union with renderer-specific bounds and checks, including graph references and template-required variables.
- **Renderers:** lazy-loaded Mermaid, Kroki, Vega-Lite, JSXGraph, Excalidraw, and ECharts engine components, plus React Flow diagrams, existing chart/simulation components, and step/timeline views. Kroki SVG output is fetched through a bounded loopback proxy and rendered as an image, while Mermaid SVG is created locally with strict security settings. Simulation calculations run locally.
- **Persistence:** validated visualizations and theme preference in localStorage. API keys are not stored there.

## Generation path

`Prompt + optional validated context → Gemini 4 Hydrogen → JSON parse → Zod validation → one same-model repair attempt if needed → client validation → renderer selection → interactive visual`

An invalid response produces an error; an existing visualization remains open. AI text is rendered as text, not markup or executable code. KaTeX renders formula strings with trust disabled. A successful schema check does not establish factual accuracy.

## Boundaries

The app is a local MVP, not a hosted multi-user service. It does not retrieve sources or verify factual accuracy. Simulations show assumptions and limitations, and empirical-looking chart data is identified as synthetic.
