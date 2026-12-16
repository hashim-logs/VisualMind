import { lazy, Suspense, useEffect, useState } from 'react'
import { selectRenderer, type VisualSpec } from '../lib/spec'

const ChartCanvas = lazy(() => import('./ChartCanvas'))
const DiagramCanvas = lazy(() => import('./DiagramCanvas'))
const MermaidCanvas = lazy(() => import('./MermaidCanvas'))
const KrokiCanvas = lazy(() => import('./KrokiCanvas'))
const VegaLiteCanvas = lazy(() => import('./VegaLiteCanvas'))
const JsxGraphCanvas = lazy(() => import('./JsxGraphCanvas'))
const ExcalidrawCanvas = lazy(() => import('./ExcalidrawCanvas'))
const EchartsEngineCanvas = lazy(() => import('./EchartsEngineCanvas'))

type Props = {
  spec: VisualSpec
  values: Record<string, number>
  onSelect: (title: string, explanation: string) => void
}

function StepPlayer({ spec, onSelect }: { spec: Extract<VisualSpec, { type: 'step-animation' }>; onSelect: Props['onSelect'] }) {
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const current = spec.steps[step]
  useEffect(() => {
    if (!playing) return undefined
    const timer = window.setInterval(() => setStep((value) => value >= spec.steps.length - 1 ? 0 : value + 1), 1400 / speed)
    return () => window.clearInterval(timer)
  }, [playing, speed, spec.steps.length])
  return (
    <div className="steps-view">
      <div className="step-track">
        {spec.steps.map((item, index) => <div key={`${item.title}-${index}`} className={`step-dot ${index === step ? 'active' : ''} ${index < step ? 'done' : ''}`} />)}
      </div>
      <span className="eyebrow">STEP {String(step + 1).padStart(2, '0')} / {String(spec.steps.length).padStart(2, '0')}</span>
      <h3>{current.title}</h3>
      <p>{current.description}</p>
      <div className="step-state">
        {Object.entries(current.values ?? {}).map(([key, value]) => <div key={key}><span>{key}</span><strong>{value}</strong></div>)}
      </div>
      <div className="step-controls">
        <button className="button secondary" onClick={() => { setStep(0); setPlaying(false) }}>Restart</button>
        <button className="button secondary" onClick={() => setStep((value) => Math.max(0, value - 1))}>Previous</button>
        <button className="button primary" onClick={() => setPlaying((value) => !value)}>{playing ? 'Pause' : 'Play'}</button>
        <button className="button secondary" onClick={() => setStep((value) => Math.min(spec.steps.length - 1, value + 1))}>Next</button>
        <label className="speed-control">Speed <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value={0.6}>0.6×</option><option value={1}>1×</option><option value={1.5}>1.5×</option></select></label>
      </div>
      <button className="text-button" onClick={() => onSelect(current.title, current.description)}>Show this step in explanation →</button>
    </div>
  )
}

function Timeline({ spec, onSelect }: { spec: Extract<VisualSpec, { type: 'timeline' }>; onSelect: Props['onSelect'] }) {
  return <div className="timeline-view">{spec.events.map((event, index) => (
    <button className="timeline-event" key={`${event.date}-${index}`} onClick={() => onSelect(event.title, event.description)}>
      <span className="timeline-date">{event.date}</span><span className="timeline-marker" /><span className="timeline-copy"><strong>{event.title}</strong><small>{event.description}</small></span>
    </button>
  ))}</div>
}

export default function VisualCanvas({ spec, values, onSelect }: Props) {
  const renderer = selectRenderer(spec)
  if ('engine' in spec && spec.engine === 'mermaid') {
    return <Suspense fallback={<div className="renderer-loading">Loading Mermaid…</div>}><MermaidCanvas spec={spec} /></Suspense>
  }
  if ('engine' in spec && spec.engine === 'kroki') {
    return <Suspense fallback={<div className="renderer-loading">Loading Kroki diagram…</div>}><KrokiCanvas spec={spec} /></Suspense>
  }
  if ('engine' in spec && spec.engine === 'vega-lite') {
    return <Suspense fallback={<div className="renderer-loading">Loading Vega-Lite…</div>}><VegaLiteCanvas spec={spec} /></Suspense>
  }
  if ('engine' in spec && spec.engine === 'jsxgraph') {
    return <Suspense fallback={<div className="renderer-loading">Loading JSXGraph…</div>}><JsxGraphCanvas spec={spec} values={values} /></Suspense>
  }
  if ('engine' in spec && spec.engine === 'excalidraw') {
    return <Suspense fallback={<div className="renderer-loading">Loading Excalidraw…</div>}><ExcalidrawCanvas spec={spec} /></Suspense>
  }
  if ('engine' in spec && spec.engine === 'echarts') {
    return <Suspense fallback={<div className="renderer-loading">Loading ECharts…</div>}><EchartsEngineCanvas spec={spec} /></Suspense>
  }
  if (!('engine' in spec) && renderer === 'diagram' && (spec.type === 'concept-map' || spec.type === 'process-diagram')) {
    return <Suspense fallback={<div className="renderer-loading">Loading diagram…</div>}><DiagramCanvas key={spec.title} spec={spec} onSelect={onSelect} /></Suspense>
  }
  if (!('engine' in spec) && ((renderer === 'chart' && spec.type === 'interactive-chart') || (renderer === 'simulation' && spec.type === 'mathematical-simulation'))) {
    return <Suspense fallback={<div className="renderer-loading">Loading chart…</div>}><ChartCanvas spec={spec} values={values} /></Suspense>
  }
  if (!('engine' in spec) && renderer === 'steps' && spec.type === 'step-animation') return <StepPlayer key={spec.title} spec={spec} onSelect={onSelect} />
  if (!('engine' in spec) && renderer === 'timeline' && spec.type === 'timeline') return <Timeline spec={spec} onSelect={onSelect} />
  return <div className="empty-library">This visualization type is not supported.</div>
}
