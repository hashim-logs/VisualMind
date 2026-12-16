import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, ArrowUpFromLine, Bookmark, Check, CircleHelp, Clock3,
  Fullscreen, Lightbulb, LoaderCircle, Moon, Plus, Send, Sparkles,
  Sun, Trash2, X,
} from 'lucide-react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import VisualCanvas from './components/VisualCanvas'
import { examples } from './lib/examples'
import { getRecent, getSaved, getTheme, addRecent, removeSaved, saveSpec, storeTheme, type StoredSpec } from './lib/storage'
import { calculateSimulation, initialValues } from './lib/math'
import { visualSpecSchema, type VisualSpec } from './lib/spec'
import './App.css'

type View = 'home' | 'examples' | 'history' | 'saved' | 'settings'
type HydrogenStatus = { configured: boolean; model: string; timeoutMs: number }

const promptIdeas = [
  { title: 'The greenhouse effect', subject: 'Earth science', prompt: 'Show how greenhouse gases trap heat in Earth’s atmosphere' },
  { title: 'How a market finds a price', subject: 'Economics', prompt: 'Visualize supply and demand and how they determine equilibrium price' },
  { title: 'A cell at work', subject: 'Biology', prompt: 'Explain how a cell turns glucose into usable energy' },
  { title: 'The internet, in a blink', subject: 'Technology', prompt: 'Map what happens when I type a URL into my browser' },
]

async function getHydrogenStatus(): Promise<HydrogenStatus> {
  const response = await fetch('/api/status')
  if (!response.ok) throw new Error('Local AI service is unavailable')
  const result = await response.json() as { hydrogen?: Omit<HydrogenStatus, 'timeoutMs'>; timeoutMs?: number }
  if (!result.hydrogen || typeof result.hydrogen.configured !== 'boolean' || result.hydrogen.model !== 'gemini-4-hydrogen') throw new Error('Local AI service returned an invalid Hydrogen status.')
  return { ...result.hydrogen, timeoutMs: result.timeoutMs ?? 30_000 }
}

function App() {
  const [theme, setTheme] = useState(getTheme)
  const [view, setView] = useState<View>('home')
  const [spec, setSpec] = useState<VisualSpec | null>(null)
  const [values, setValues] = useState<Record<string, number>>({})
  const [prompt, setPrompt] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [hydrogenStatus, setHydrogenStatus] = useState<HydrogenStatus | null>(null)
  const [providerError, setProviderError] = useState('')
  const [loading, setLoading] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testMessage, setTestMessage] = useState('')
  const [error, setError] = useState('')
  const [selectedDetails, setSelectedDetails] = useState<{ title: string; explanation: string } | null>(null)
  const [saved, setSaved] = useState<StoredSpec[]>(getSaved)
  const [recent, setRecent] = useState<StoredSpec[]>(getRecent)
  const importRef = useRef<HTMLInputElement>(null)
  const activeAbort = useRef<AbortController | null>(null)
  const [source, setSource] = useState<'built-in' | 'ai' | 'imported'>('built-in')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    storeTheme(theme)
  }, [theme])

  useEffect(() => {
    getHydrogenStatus().then(setHydrogenStatus)
      .catch((cause: unknown) => setProviderError(cause instanceof Error ? cause.message : 'Local AI service is unavailable'))
    return () => activeAbort.current?.abort()
  }, [])

  const activeVariables = spec && (spec.type === 'mathematical-simulation' || ('engine' in spec && spec.engine === 'jsxgraph')) ? spec.variables : []
  const hydrogenConfigured = hydrogenStatus?.configured ?? false

  const openSpec = (next: VisualSpec, nextSource: typeof source = 'built-in') => {
    setSpec(next)
    setValues(initialValues(next))
    setSelectedDetails(null)
    setSource(nextSource)
    setError('')
    setView('home')
    try {
      addRecent(next)
      setRecent(getRecent())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save recent history.')
    }
  }

  const generate = async (value: string, context?: boolean) => {
    const trimmed = value.trim()
    if (trimmed.length < 3 || trimmed.length > 1200) {
      setError('Write a question between 3 and 1200 characters.')
      return
    }
    activeAbort.current?.abort()
    const controller = new AbortController()
    activeAbort.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/generate', {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          ...(context && spec ? { context: { spec, selectedElement: selectedDetails?.title } } : {}),
        }),
      })
      const payload = await response.json() as { spec?: unknown; error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Visualization generation failed.')
      const parsed = visualSpecSchema.safeParse(payload.spec)
      if (!parsed.success) throw new Error('The server returned an invalid visualization. Your current view was kept.')
      setPrompt('')
      setFollowUp('')
      openSpec(parsed.data, 'ai')
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      setError(cause instanceof Error ? cause.message : 'Visualization generation failed.')
    } finally {
      if (activeAbort.current === controller) setLoading(false)
    }
  }

  const selectExample = (index: number) => openSpec(examples[index])
  const snapshot = () => {
    if (!spec) return null
    return visualSpecSchema.parse(spec.type === 'mathematical-simulation' || ('engine' in spec && spec.engine === 'jsxgraph')
      ? { ...spec, variables: spec.variables.map((variable) => ({ ...variable, default: values[variable.id] ?? variable.default })) }
      : spec)
  }
  const onSave = () => {
    const current = snapshot()
    if (!current) return
    try {
      saveSpec(current)
      setSaved(getSaved())
      setError('')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this visualization.') }
  }
  const exportJson = () => {
    const current = snapshot()
    if (!current) return
    const file = new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = `${current.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`
    link.click()
    URL.revokeObjectURL(url)
  }
  const importJson = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 200_000) throw new Error('Import files must be smaller than 200 KB.')
      const result = visualSpecSchema.safeParse(JSON.parse(await file.text()))
      if (!result.success) throw new Error('This file is not a valid VisualMind visualization.')
      openSpec(result.data, 'imported')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not import this file.') }
    if (importRef.current) importRef.current.value = ''
  }
  const testHydrogen = async () => {
    setTesting(true)
    setTestMessage('')
    try {
      const response = await fetch('/api/test-hydrogen', { method: 'POST' })
      const result = await response.json() as { message?: string; error?: string }
      if (!response.ok) throw new Error(result.error ?? 'Connection test failed.')
      setTestMessage(result.message ?? 'Connection successful.')
    } catch (cause) { setTestMessage(cause instanceof Error ? cause.message : 'Connection test failed.') }
    finally { setTesting(false) }
  }

  const heading = useMemo(() => ({
    home: 'What do you want to understand?',
    examples: 'Built-in examples',
    history: 'Recent visualizations',
    saved: 'Saved visualizations',
    settings: 'Hydrogen connection',
  })[view], [view])

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => { setView('home'); setSpec(null) }} aria-label="VisualMind home">
          <span className="brand-mark"><span /><span /><span /></span>
          <span className="brand-word">visual<span>mind</span></span>
        </button>
        <nav className="top-nav" aria-label="Main navigation">
          <button className={view === 'home' ? 'active' : ''} onClick={() => { setView('home'); setSpec(null) }}>Create</button>
          <button className={view === 'examples' ? 'active' : ''} onClick={() => setView('examples')}>Examples</button>
          <button className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}>History <span className="nav-count">{recent.length || ''}</span></button>
          <button className={view === 'saved' ? 'active' : ''} onClick={() => setView('saved')}>Saved <span className="nav-count">{saved.length || ''}</span></button>
          <button className={view === 'settings' ? 'active' : ''} onClick={() => setView('settings')}>Connection</button>
        </nav>
        <div className="top-actions">
          <span className="model-indicator"><i className={`provider-dot ${hydrogenConfigured ? 'online' : ''}`} /> Gemini 4 Hydrogen</span>
          <button className="icon-button theme-toggle" aria-label="Toggle theme" onClick={() => setTheme((value) => value === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}</button>
          <button className="button primary new-button" onClick={() => { setSpec(null); setPrompt(''); setError(''); setView('home') }}><Plus size={15} /> New</button>
        </div>
      </header>

      <main className="main-area">
        <div className={`content-area ${spec && view === 'home' ? 'workspace-content' : ''}`}>
          {(view !== 'home' || spec) && <div className="page-title-row">
            <div><div className="eyebrow">{view === 'home' && spec ? (source === 'ai' ? 'AI-GENERATED VISUALIZATION' : source === 'imported' ? 'IMPORTED VISUALIZATION' : 'BUILT-IN DEMONSTRATION') : view === 'settings' ? 'GOOGLE AI STUDIO' : 'YOUR LIBRARY'}</div><h1>{view === 'home' && spec ? spec.title : heading}</h1>
            <p>{view === 'home' && spec ? spec.description : view === 'settings' ? 'A single model connection for AI-generated visual explanations.' : view === 'examples' ? 'Explore working demonstrations. Each runs locally without an API key.' : 'Open an earlier visualization or manage your saved work.'}</p>
            </div>
            {view === 'home' && spec && <div className="quick-tools">
              <button className="tool-button" title="Save visualization" onClick={onSave}><Bookmark size={16} /> Save</button>
              <button className="tool-button" title="Export validated JSON" onClick={exportJson}><ArrowDownToLine size={16} /></button>
              <button className="tool-button" title="Import validated JSON" onClick={() => importRef.current?.click()}><ArrowUpFromLine size={16} /></button>
              <button className="tool-button" title="Reset interactive controls" onClick={() => setValues(initialValues(spec))}><span className="reset-glyph">↺</span></button>
              <button className="tool-button" title="Fullscreen canvas" onClick={() => document.querySelector('.visualization-card')?.requestFullscreen()}><Fullscreen size={16} /></button>
              <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(event) => void importJson(event.target.files?.[0])} />
            </div>}
          </div>}

          {error && <div role="alert" className="error-banner"><CircleHelp size={17} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}

          {view === 'settings' ? (
            <section className="settings-page">
              <div className="section-head"><div><h2>Google AI Studio</h2><p>Gemini 4 Hydrogen is the only model used. Credentials stay on the local backend and are never saved in this browser.</p></div><span className={`status-pill ${hydrogenConfigured ? 'ready' : ''}`}><i />{hydrogenConfigured ? 'Key configured' : 'Key not configured'}</span></div>
              <article className="hydrogen-settings">
                <div className="hydrogen-model-row"><div><span className="eyebrow">ACTIVE MODEL</span><strong>gemini-4-hydrogen</strong></div><span className={`connection-state ${hydrogenConfigured ? 'ready' : ''}`}><i />{hydrogenConfigured ? 'Key configured' : 'Key not configured'}</span></div>
                <div className="settings-foot"><span>Set <code>GEMINI_API_KEY</code> in the server <code>.env</code> file, then restart the app.</span><button className="button secondary compact" disabled={testing || !hydrogenConfigured} onClick={() => void testHydrogen()}>{testing ? <LoaderCircle className="spin" size={14} /> : null} Test connection</button></div>
                <p className="field-hint">Request timeout: {hydrogenStatus ? `${Math.round(hydrogenStatus.timeoutMs / 1000)} seconds` : '30 seconds by default; configure with AI_TIMEOUT_MS.'}</p>
                {testMessage && <div className={`test-result ${testMessage.includes('successful') ? 'success' : ''}`}>{testMessage}</div>}
              </article>
              {providerError && <p className="error-text">{providerError}</p>}
              <div className="settings-note"><Lightbulb size={17} /><p>The API key is read only by the local backend. Built-in examples work without a key. Failed Hydrogen requests never switch to another model.</p></div>
            </section>
          ) : view === 'history' || view === 'saved' ? (
            <LibraryList items={view === 'history' ? recent : saved} kind={view} onOpen={(item) => openSpec(item.spec, 'imported')} onDelete={(id) => { removeSaved(id); setSaved(getSaved()) }} />
          ) : view === 'examples' ? (
            <ExamplesGrid onSelect={selectExample} />
          ) : spec ? (
            <div className="workspace-grid">
              <section className="workspace-main">
                <div className="visualization-card">
                  <div className="visualization-header"><div><span className="visualization-type"><span className="type-dot" />{'engine' in spec ? spec.engine : spec.type.replaceAll('-', ' ')}</span><h2>{spec.title}</h2></div><span className="subject-tag">{spec.subject}</span></div>
                  <VisualCanvas spec={spec} values={values} onSelect={(title, explanation) => setSelectedDetails({ title, explanation })} />
                </div>
                {activeVariables.length > 0 && <section className="controls-card">
                  <div className="controls-heading"><div><h3>Explore the variables</h3><span>Move a slider to update the visualization.</span></div><button className="text-button" onClick={() => setValues(initialValues(spec))}>Reset</button></div>
                  <div className="slider-grid">{activeVariables.map((variable) => {
                    const value = values[variable.id] ?? variable.default
                    const shown = variable.unit === '%' ? `${(value * 100).toFixed(1)}%` : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${variable.unit ? ` ${variable.unit}` : ''}`
                    return <label className="slider-item" key={variable.id}><span className="slider-label">{variable.label}<b>{shown}</b></span><input type="range" min={variable.min} max={variable.max} step={variable.step} value={value} onChange={(event) => setValues((current) => ({ ...current, [variable.id]: Number(event.target.value) }))} /></label>
                  })}</div>
                </section>}
                <section className="followup-card"><div className="followup-icon"><Sparkles size={16} /></div><div className="followup-body"><strong>Keep exploring</strong><span>Ask a follow-up about this visualization.</span><form onSubmit={(event) => { event.preventDefault(); void generate(followUp, true) }}><input value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder="Make this simpler, explain the formula…" maxLength={1200} disabled={loading} /><button type="submit" disabled={loading || followUp.trim().length < 3} aria-label="Send follow-up">{loading ? <LoaderCircle className="spin" size={17} /> : <Send size={16} />}</button></form></div></section>
              </section>
              <aside className="inspector">
                <div className="inspector-title"><span>THE EXPLANATION</span></div>
                {selectedDetails ? <div className="selected-detail"><span className="eyebrow">SELECTED ELEMENT</span><h3>{selectedDetails.title}</h3><p>{selectedDetails.explanation}</p><button className="text-button" onClick={() => setSelectedDetails(null)}>Back to overview</button></div> : <div className="explanation-copy"><p>{spec.explanation}</p></div>}
                {spec.type === 'mathematical-simulation' && <div className="inspector-section"><div className="inspector-label"><span>MODEL FORMULA</span><span className="mini-badge">SIMPLIFIED</span></div><Formula expression={spec.formula} /></div>}
                {spec.type === 'mathematical-simulation' && spec.derived && spec.derived.length > 0 && <div className="inspector-section"><div className="inspector-label"><span>DERIVED VALUES</span></div>{calculateSimulation(spec, values).derived.map((item) => <div className="derived-item" key={item.label}><span>{item.label}</span><span>{item.value.toFixed(2)} {item.unit}</span></div>)}</div>}
                {spec.assumptions.length > 0 && <div className="inspector-section"><div className="inspector-label"><span>ASSUMPTIONS</span></div>{spec.assumptions.map((item, index) => <div className="assumption-item" key={`${index}-${item}`}><span className="assumption-check"><Check size={11} /></span><span>{item}</span></div>)}</div>}
                {spec.limitations.length > 0 && <div className="inspector-section"><div className="inspector-label"><span>KEEP IN MIND</span></div>{spec.limitations.map((item, index) => <div className="limitation-item" key={`${index}-${item}`}>{item}</div>)}</div>}
                <div className="inspector-disclaimer"><Lightbulb size={14} /><span>Schema checks ensure structure, not factual accuracy. Treat this as a learning aid.</span></div>
              </aside>
            </div>
          ) : (
            <div className="home-content">
              <section className="prompt-panel">
                <div className="eyebrow">VISUALMIND / CREATE</div>
                <h1>What do you want to understand?</h1>
                <p>Enter a concept or question to create an interactive diagram, chart or simulation.</p>
                <form className="prompt-form" onSubmit={(event) => { event.preventDefault(); void generate(prompt) }}>
                  <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="e.g. How does compound interest make savings grow?" maxLength={1200} rows={2} disabled={loading} />
                  <div className="prompt-form-bottom"><span className="prompt-hint">{prompt.length}/1200 · <span className={`provider-dot small ${hydrogenConfigured ? 'online' : ''}`} /> {hydrogenStatus ? hydrogenConfigured ? 'API key configured' : 'Hydrogen key required' : providerError ? 'Hydrogen status unavailable' : 'Checking Hydrogen'}</span><button className="button primary generate-button" type="submit" disabled={loading || prompt.trim().length < 3}><span>{loading ? 'Generating…' : 'Generate visualization'}</span>{loading ? <LoaderCircle className="spin" size={16} /> : null}</button></div>
                </form>
                {loading && <button className="text-button cancel-button" onClick={() => activeAbort.current?.abort()}>Cancel request</button>}
                <div className="prompt-ideas"><span>EXAMPLE QUESTIONS</span>{promptIdeas.map((idea) => <button key={idea.title} onClick={() => setPrompt(idea.prompt)}><small>{idea.subject}</small>{idea.title}<span>↗</span></button>)}</div>
              </section>
              <div className="home-section-heading"><div><span className="eyebrow">OFFLINE DEMONSTRATIONS</span><h2>Explore a working example</h2></div><button className="text-button" onClick={() => setView('examples')}>View all <span>→</span></button></div>
              <ExamplesGrid onSelect={selectExample} compact />
              {recent.length > 0 && <div className="recent-strip"><div className="home-section-heading"><div><span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span><h2>Recently explored</h2></div><button className="text-button" onClick={() => setView('history')}>View history →</button></div><LibraryList items={recent.slice(0, 3)} kind="history" onOpen={(item) => openSpec(item.spec, 'imported')} onDelete={() => undefined} compact /></div>}
            </div>
          )}
        </div>
        <footer className="footer-line"><span>Made for curious minds.</span><span><span className="footer-status" /> 13 demos work offline · Kroki needs internet</span></footer>
      </main>
    </div>
  )
}

function ExamplesGrid({ onSelect, compact = false }: { onSelect: (index: number) => void; compact?: boolean }) {
  return <div className={`examples-grid ${compact ? 'compact-grid' : ''}`}>{examples.map((example, index) => (
    <button className="example-card" key={example.title} onClick={() => onSelect(index)}>
      <span className="example-card-copy"><span className="example-subject">{example.subject.split(' · ')[0]}</span><strong>{example.title}</strong><small>{example.description}</small><span className="example-open">Open example <span>↗</span></span></span>
    </button>
  ))}</div>
}

function LibraryList({ items, kind, onOpen, onDelete, compact = false }: { items: StoredSpec[]; kind: 'history' | 'saved'; onOpen: (item: StoredSpec) => void; onDelete: (id: string) => void; compact?: boolean }) {
  if (!items.length) return <div className="empty-library"><span className="empty-icon">{kind === 'saved' ? <Bookmark size={21} /> : <Clock3 size={21} />}</span><h2>{kind === 'saved' ? 'Nothing saved yet' : 'No recent visualizations'}</h2><p>Explore a built-in example or generate a new visualization to see it here.</p></div>
  return <div className={`library-list ${compact ? 'compact-library' : ''}`}>{items.map((item) => <article className="library-item" key={item.id}>
    <button className="library-open" onClick={() => onOpen(item)}><span className="library-type-icon">{item.spec.type.replaceAll('-', ' ')}</span><span className="library-copy"><strong>{item.spec.title}</strong><small>{item.spec.subject} · {new Date(item.savedAt).toLocaleDateString()}</small></span><span className="library-arrow">↗</span></button>
    {kind === 'saved' && <button className="icon-button delete-button" aria-label={`Delete ${item.spec.title}`} onClick={() => onDelete(item.id)}><Trash2 size={15} /></button>}
  </article>)}</div>
}

export default App

function Formula({ expression }: { expression: string }) {
  const html = katex.renderToString(expression, { throwOnError: false, trust: false, output: 'html' })
  return <div className="formula-block" dangerouslySetInnerHTML={{ __html: html }} />
}
