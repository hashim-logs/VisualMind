import 'dotenv/config'
import express from 'express'
import { z } from 'zod'
import { krokiSchema, visualSpecSchema } from '../src/lib/spec.js'

const HYDROGEN_MODEL = 'gemini-4-hydrogen'
const HYDROGEN_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${HYDROGEN_MODEL}:generateContent`
const timeoutMs = Math.min(90_000, Math.max(5_000, Number(process.env.AI_TIMEOUT_MS) || 30_000))

const app = express()
app.use(express.json({ limit: '24kb' }))

const generationRequestSchema = z.object({
  prompt: z.string().trim().min(3).max(1200),
  context: z.object({
    spec: visualSpecSchema,
    selectedElement: z.string().trim().max(120).optional(),
  }).strict().optional(),
}).strict()

const systemPrompt = `You are VisualMind's visualization router. Choose the most useful engine by meaning and interaction needs. Return one strict JSON object only, with no markdown or executable code. Every object includes title, description, subject, explanation, assumptions (1–8), limitations (1–8), engine, and type. Never imply illustrative values are measured or fact-checked.

Available engines and exact output formats:
1. Mermaid (local, for flows, mind maps, sequence/state diagrams, timelines): engine:"mermaid", type:"flowchart"|"mindmap"|"sequence"|"state"|"timeline", source:string. Output valid Mermaid syntax only in source; no init directives, callbacks, HTML, external links, or frontmatter.
2. Kroki (external SVG rendering, for dense architecture/UML/ER/network/process diagrams): engine:"kroki", type:"architecture"|"uml"|"entity-relationship"|"network"|"process", diagramType:"graphviz"|"plantuml"|"d2"|"erd"|"bpmn", source:string. Use the matching diagram language; no external includes, links, or embedded resources. Diagram source is sent to kroki.io for SVG rendering.
3. Vega-Lite (local, for data comparison/trends/distribution): engine:"vega-lite", type:"comparison"|"relationship"|"distribution"|"trend", specification:{data:{values:[{field:value,...}]},mark:"bar"|"line"|"point"|"circle"|"area"|"tick"|"rect",encoding:{x:{field,type,title?},y:{field,type,title?},color?:{field,type,title?},size?:{field,type,title?},tooltip?:[{field,type,title?}]},width?:number,height?:number}. Field types: quantitative|nominal|ordinal|temporal. Include only declared keys; no URLs, transforms, expressions, or arbitrary Vega code. Add descriptive labels.
4. JSXGraph (local, draggable math/geometry): engine:"jsxgraph", type:"function-plot"|"geometry"|"simulation", template:"linear"|"quadratic"|"sine"|"projectile"|"supply-demand"|"unit-circle", xRange:[min,max], variables:[{id,label,min,max,step,default,unit?}]. Required ids: linear slope,intercept; quadratic a,b,c; sine amplitude,frequency; projectile speed,angle; supply-demand demand,supply,slope; unit-circle none. Use bounded, sensible ranges. Sliders update calculations locally.
5. Excalidraw (local editable sketch): engine:"excalidraw", type:"illustration", elements:[{id,kind:"rectangle"|"ellipse"|"diamond"|"arrow"|"line"|"text",x,y,width,height,label?}]. Coordinates within 2000x1200; max 50 elements. Use simple conceptual schematics, not detailed anatomy.
6. ECharts (local, for relationship networks, flows, hierarchies, heatmaps): engine:"echarts", type:"graph" with nodes:[{name,value?}],edges:[{source,target,value?}]; OR type:"sankey" with nodes:[{name}],links:[{source,target,value}]; OR type:"treemap" with tree:{name,value?,children?:[{name,value?}]}; OR type:"heatmap" with xLabels:[string],yLabels:[string],values:[[xIndex,yIndex,value],...]. Keep datasets illustrative and small.
Existing engine formats are also valid: type:"concept-map"|"process-diagram" with nodes/edges; "interactive-chart" with synthetic:true, chartKind,xLabel,yLabel,series; "mathematical-simulation" with supported template, variables, formula; "step-animation" with steps; or "timeline" with events. Prefer engine-specific formats above. Never return more than one visualization.`

function providerError(status: number): { status: number; message: string } {
  if (status === 401) return { status: 401, message: 'Gemini rejected the API key. Check GEMINI_API_KEY in the server environment.' }
  if (status === 403) return { status: 403, message: 'Gemini denied access to Hydrogen. Check the key, project permissions, and model availability.' }
  if (status === 404) return { status: 502, message: `Gemini could not find ${HYDROGEN_MODEL}; no alternate model will be used.` }
  if (status === 429) return { status: 429, message: 'Gemini rate limit reached. Wait before trying again; no alternate model will be used.' }
  return { status: 502, message: `Gemini request failed with status ${status}. No alternate model will be used.` }
}

// Only retain structured fields. Provider messages and metadata can echo credentials or input.
const diagnosticText = z.string().max(256).optional()
const providerFailure = z.object({
  error: z.object({
    code: z.number().optional(),
    status: diagnosticText,
    details: z.array(z.object({
      reason: diagnosticText,
      retryDelay: diagnosticText,
      violations: z.array(z.object({
        quotaMetric: diagnosticText,
        quotaId: diagnosticText,
        quotaValue: z.union([z.string(), z.number()]).optional(),
        quotaDimensions: z.object({ model: diagnosticText, location: diagnosticText }).optional(),
      })).optional(),
    })).optional(),
  }),
})

async function requestHydrogen(prompt: string, signal: AbortSignal, maxOutputTokens = 8192): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) throw Object.assign(new Error('Hydrogen is not configured. Add GEMINI_API_KEY to the server environment and restart the app.'), { status: 503 })

  let response: Response
  try {
    response = await fetch(HYDROGEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens },
      }),
    })
  } catch (cause) {
    if (signal.aborted) throw cause
    throw Object.assign(new Error('Could not reach Gemini. Check the network and try again.'), { status: 502 })
  }

  if (!response.ok) {
    const parsed = providerFailure.safeParse(await response.json().catch(() => null))
    const diagnostic = JSON.stringify({
      http: response.status,
      retryAfter: response.headers.get('retry-after'),
      ...parsed.data?.error,
    })
    console.warn('Gemini request failed', diagnostic.replaceAll(apiKey, '[redacted]'))
    const mapped = providerError(response.status)
    throw Object.assign(new Error(mapped.message), { status: mapped.status })
  }

  let payload: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  try {
    payload = await response.json() as typeof payload
  } catch {
    throw Object.assign(new Error('Gemini returned an unreadable API response.'), { status: 502 })
  }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim()
  if (!text) throw Object.assign(new Error('Gemini returned no generated content.'), { status: 502 })
  return text
}

function parseJson(text: string): unknown {
  const unfenced = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const start = unfenced.indexOf('{')
  const end = unfenced.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('Hydrogen did not return a JSON object.')
  return JSON.parse(unfenced.slice(start, end + 1)) as unknown
}

function makePrompt(question: string, context?: z.infer<typeof generationRequestSchema>['context']) {
  const contextText = context
    ? `\n\nCurrent validated visualization:\n${JSON.stringify(context.spec)}\nSelected element: ${context.selectedElement ?? 'none'}\nUse this context to answer the follow-up.`
    : ''
  return `${systemPrompt}\n\nUser question: ${question}${contextText}`
}

app.get('/api/status', (_req, res) => {
  res.json({ hydrogen: { configured: Boolean(process.env.GEMINI_API_KEY?.trim()), model: HYDROGEN_MODEL }, timeoutMs })
})

app.post('/api/kroki/render', async (req, res) => {
  const input = z.object({
    diagramType: krokiSchema.shape.diagramType,
    source: z.string().trim().min(1).max(12_000),
  }).strict().safeParse(req.body)
  if (!input.success) return res.status(400).json({ error: 'Invalid Kroki diagram request.' })

  const controller = new AbortController()
  const timeout = AbortSignal.timeout(18_000)
  res.on('close', () => {
    if (!res.writableEnded) controller.abort()
  })
  try {
    const response = await fetch(`https://kroki.io/${input.data.diagramType}/svg`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8', Accept: 'image/svg+xml' },
      body: input.data.source,
      signal: AbortSignal.any([controller.signal, timeout]),
    })
    if (!response.ok) {
      const status = response.status === 429 ? 503 : 502
      return res.status(status).json({ error: response.status === 429 ? 'Kroki is rate-limiting diagram rendering. Try again shortly.' : `Kroki could not render this ${input.data.diagramType} diagram (HTTP ${response.status}).` })
    }
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (contentType !== 'image/svg+xml') return res.status(502).json({ error: 'Kroki returned an unexpected content type; the diagram was not rendered.' })
    const reader = response.body?.getReader()
    if (!reader) return res.status(502).json({ error: 'Kroki returned an empty diagram.' })
    const chunks: Uint8Array[] = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > 2_000_000) {
        await reader.cancel()
        return res.status(502).json({ error: 'Kroki diagram exceeded the 2 MB safety limit.' })
      }
      chunks.push(value)
    }
    const rawSvg = Buffer.concat(chunks).toString('utf8')
    const svg = rawSvg
      .replace(/^\uFEFF?\s*<\?xml[^>]*\?>\s*/i, '')
      .replace(/<!DOCTYPE\s+svg\s+PUBLIC\s+"[^"]*"\s+"[^"]*"\s*>/i, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim()
    if (!/^\s*<svg\b/i.test(svg) || /<!DOCTYPE|<!ENTITY/i.test(svg)) return res.status(502).json({ error: 'Kroki returned invalid SVG; the diagram was not rendered.' })
    res.set({ 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).send(svg)
  } catch {
    if (controller.signal.aborted && !timeout.aborted) return
    if (timeout.aborted) return res.status(504).json({ error: 'Kroki diagram rendering timed out.' })
    res.status(502).json({ error: 'Could not reach Kroki to render this diagram.' })
  }
})

app.post('/api/test-hydrogen', async (req, res) => {
  if (!z.object({}).strict().safeParse(req.body ?? {}).success) return res.status(400).json({ error: 'Connection test does not accept provider or model selection.' })
  const timeout = AbortSignal.timeout(timeoutMs)
  try {
    const text = await requestHydrogen('Reply with the single word OK.', timeout, 8)
    if (!text) throw Object.assign(new Error('Gemini returned an empty connection-test response.'), { status: 502 })
    res.json({ message: 'Hydrogen connection successful.' })
  } catch (cause) {
    const error = cause as Error & { status?: number }
    if (timeout.aborted) return res.status(504).json({ error: `Hydrogen connection test timed out after ${timeoutMs} ms.` })
    res.status(error.status ?? 502).json({ error: error.message || 'Hydrogen connection test failed.' })
  }
})

app.post('/api/generate', async (req, res) => {
  const input = generationRequestSchema.safeParse(req.body)
  if (!input.success) return res.status(400).json({ error: 'Request must contain a 3–1200 character prompt and optional valid visualization context. Provider and model selection are not accepted.' })

  const controller = new AbortController()
  const timeout = AbortSignal.timeout(timeoutMs)
  res.on('close', () => {
    if (!res.writableEnded) controller.abort()
  })

  try {
    const signal = AbortSignal.any([controller.signal, timeout])
    let raw = await requestHydrogen(makePrompt(input.data.prompt, input.data.context), signal)
    let parsed: unknown
    let validation = visualSpecSchema.safeParse(undefined)
    try {
      parsed = parseJson(raw)
      validation = visualSpecSchema.safeParse(parsed)
    } catch {
      // One bounded repair request below handles malformed JSON and schema output.
    }

    if (!validation.success) {
      const repairPrompt = `${systemPrompt}\n\nReturn a corrected VisualSpec JSON object only. The previous response was invalid. Validation issues: ${validation.error?.issues.map((issue) => issue.message).join('; ') || 'malformed JSON'}. Previous response (truncated):\n${raw.slice(0, 12_000)}`
      raw = await requestHydrogen(repairPrompt, signal)
      try {
        parsed = parseJson(raw)
        validation = visualSpecSchema.safeParse(parsed)
      } catch {
        validation = visualSpecSchema.safeParse(undefined)
      }
    }

    if (!validation.success) return res.status(502).json({ error: 'Hydrogen returned an invalid visualization after one repair attempt. Try a more specific prompt.' })
    res.json({ spec: validation.data })
  } catch (cause) {
    if (controller.signal.aborted && !timeout.aborted) return
    const error = cause as Error & { status?: number }
    if (timeout.aborted) return res.status(504).json({ error: `Hydrogen request timed out after ${timeoutMs} ms.` })
    res.status(error.status ?? 502).json({ error: error.message || 'Hydrogen generation failed.' })
  }
})

if (process.env.NODE_ENV !== 'test') {
  const port = Number(process.env.API_PORT) || 8787
  app.listen(port, '127.0.0.1', () => console.log(`VisualMind API listening on http://127.0.0.1:${port}`))
}

export { app }
