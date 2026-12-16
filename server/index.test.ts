import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AddressInfo } from 'node:net'
import { app } from './index.js'
import { examples } from '../src/lib/examples.js'

let server: ReturnType<typeof app.listen>
let baseUrl = ''
const realFetch = globalThis.fetch.bind(globalThis)
const hydrogenEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent'

beforeAll(async () => {
  process.env.GEMINI_API_KEY = 'test-key-not-a-real-secret'
  process.env.NVIDIA_API_KEY = 'must-not-be-used'
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  delete process.env.GEMINI_API_KEY
  delete process.env.NVIDIA_API_KEY
  await new Promise<void>((resolve, reject) => server.close((error?: Error) => error ? reject(error) : resolve()))
  vi.unstubAllGlobals()
})

describe('Hydrogen-only AI API', () => {
  it('reports the fixed Hydrogen model without exposing provider choices', async () => {
    const response = await fetch(`${baseUrl}/api/status`)
    const status = await response.json()
    expect(status.hydrogen).toEqual({ configured: true, model: 'gemini-4-hydrogen' })
    expect(status.nvidia).toBeUndefined()
    expect(status.timeoutMs).toBeGreaterThan(0)
  })

  it('repairs malformed Hydrogen JSON once, validates it, and returns a spec', async () => {
    const builtIn = examples[0]
    let hydrogenCalls = 0
    const observed: Array<{ url: string; key: string | null }> = []
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith(baseUrl)) return realFetch(input, init)
      observed.push({ url: String(input), key: new Headers(init?.headers).get('x-goog-api-key') })
      hydrogenCalls += 1
      const body = hydrogenCalls === 1 ? 'not json' : JSON.stringify(builtIn)
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: body }] } }] }), { status: 200 })
    }))
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Explain compound interest' }),
    })
    expect(response.status).toBe(200)
    expect((await response.json()).spec.title).toBe('Compound interest')
    expect(hydrogenCalls).toBe(2)
    expect(observed).toEqual([
      { url: hydrogenEndpoint, key: 'test-key-not-a-real-secret' },
      { url: hydrogenEndpoint, key: 'test-key-not-a-real-secret' },
    ])
    expect(observed.every(({ url }) => !url.includes('key='))).toBe(true)
  })

  it('returns a validated engine-specific spec from a single Hydrogen request', async () => {
    const mermaid = examples.find((item) => 'engine' in item && item.engine === 'mermaid')
    if (!mermaid) throw new Error('Missing Mermaid fixture')
    let providerCalls = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith(baseUrl)) return realFetch(input, init)
      providerCalls += 1
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(mermaid) }] } }] }), { status: 200 })
    }))
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Explain the water cycle as a process' }),
    })
    const result = await response.json()
    expect(response.status).toBe(200)
    expect(result.spec.engine).toBe('mermaid')
    expect(providerCalls).toBe(1)
  })

  it('rejects client-supplied providers and models without making any provider request', async () => {
    let externalCalls = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith(baseUrl)) return realFetch(input, init)
      externalCalls += 1
      return new Response('{}', { status: 200 })
    }))
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Explain binary search', provider: 'nvidia', model: 'some-other-model' }),
    })
    expect(response.status).toBe(400)
    expect(externalCalls).toBe(0)
  })

  it('rejects provider or model selection on the connection test route', async () => {
    let externalCalls = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith(baseUrl)) return realFetch(input, init)
      externalCalls += 1
      return new Response('{}', { status: 200 })
    }))
    const response = await fetch(`${baseUrl}/api/test-hydrogen`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'nvidia', model: 'some-other-model' }),
    })
    expect(response.status).toBe(400)
    expect(externalCalls).toBe(0)
  })

  it('uses only Hydrogen for the connection test and reports rate limits without leaking credentials', async () => {
    let observedUrl = ''
    let observedKey: string | null = null
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith(baseUrl)) return realFetch(input, init)
      observedUrl = String(input)
      observedKey = new Headers(init?.headers).get('x-goog-api-key')
      return new Response('private provider response', { status: 429 })
    }))
    const response = await fetch(`${baseUrl}/api/test-hydrogen`, { method: 'POST' })
    const result = await response.json()
    expect(response.status).toBe(429)
    expect(result.error).toContain('rate limit')
    expect(JSON.stringify(result)).not.toContain('test-key-not-a-real-secret')
    expect(JSON.stringify(result)).not.toContain('private provider response')
    expect(observedUrl).toBe(hydrogenEndpoint)
    expect(observedKey).toBe('test-key-not-a-real-secret')
  })

  it('retains only sanitized quota and retry diagnostics on the server', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const violation = { quotaMetric: 'requests', quotaId: 'perMinute', quotaValue: '5', quotaDimensions: { model: 'gemini-4-hydrogen' } }
      const error = {
        code: 429, status: 'RESOURCE_EXHAUSTED', message: 'private message',
        details: [{ violations: [violation] }, { retryDelay: '12s' }, { reason: process.env.GEMINI_API_KEY }],
      }
      vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) =>
        String(input).startsWith(baseUrl) ? realFetch(input, init) :
          Response.json({ error }, { status: 429, headers: { 'Retry-After': '12' } })))
      const response = await fetch(`${baseUrl}/api/test-hydrogen`, { method: 'POST' })
      expect(response.status).toBe(429)
      expect(JSON.parse(warn.mock.calls[0][1])).toEqual({
        http: 429, code: 429, status: 'RESOURCE_EXHAUSTED', retryAfter: '12',
        details: [{ violations: [violation] }, { retryDelay: '12s' }, { reason: '[redacted]' }],
      })
    } finally {
      warn.mockRestore()
    }
  })

  it('proxies validated Kroki SVG requests through the documented endpoint', async () => {
    let targetUrl = ''
    let postedSource = ''
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith(baseUrl)) return realFetch(input, init)
      targetUrl = String(input)
      postedSource = String(init?.body)
      return new Response('<?xml version="1.0"?><!DOCTYPE svg PUBLIC "public-id" "system-id"><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', {
        status: 200, headers: { 'Content-Type': 'image/svg+xml' },
      })
    }))
    const response = await fetch(`${baseUrl}/api/kroki/render`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diagramType: 'graphviz', source: 'digraph G { A -> B }' }),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('image/svg+xml')
    expect(response.headers.get('content-security-policy')).toContain('sandbox')
    expect(targetUrl).toBe('https://kroki.io/graphviz/svg')
    expect(postedSource).toBe('digraph G { A -> B }')
    const svg = await response.text()
    expect(svg).toContain('<svg')
    expect(svg).not.toContain('<?xml')
    expect(svg).not.toContain('<!DOCTYPE')
  })

  it('rejects unknown Kroki diagram types without making an external request', async () => {
    let externalCalls = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith(baseUrl)) return realFetch(input, init)
      externalCalls += 1
      return new Response('', { status: 200 })
    }))
    const response = await fetch(`${baseUrl}/api/kroki/render`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diagramType: 'not-a-real-renderer', source: 'source' }),
    })
    expect(response.status).toBe(400)
    expect(externalCalls).toBe(0)
  })
})
