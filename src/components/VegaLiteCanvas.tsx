import { useEffect, useRef, useState } from 'react'
import embed from 'vega-embed'
import type { EngineVisualSpec } from '../lib/spec'

type Props = Extract<EngineVisualSpec, { engine: 'vega-lite' }>

export default function VegaLiteCanvas({ spec }: { spec: Props }) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const dark = document.documentElement.dataset.theme !== 'light'

  useEffect(() => {
    if (!host.current) return
    const container = host.current
    let view: Awaited<ReturnType<typeof embed>>['view'] | undefined
    let active = true
    void embed(container, {
      $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
      description: spec.description,
      data: spec.specification.data,
      mark: spec.specification.mark,
      encoding: spec.specification.encoding,
      width: spec.specification.width ?? 'container',
      height: spec.specification.height ?? 320,
      config: {
        background: 'transparent',
        axis: { labelColor: dark ? '#a0a097' : '#66665e', titleColor: dark ? '#a0a097' : '#66665e', gridColor: dark ? '#292925' : '#deded6' },
        legend: { labelColor: dark ? '#a0a097' : '#66665e', titleColor: dark ? '#a0a097' : '#66665e' },
        view: { stroke: dark ? '#292925' : '#deded6' },
        range: { category: ['#f0dc18', '#e6e5dc', '#8d9fbd', '#dc9672'] },
      },
    }, { actions: false, renderer: 'svg', theme: dark ? 'dark' : undefined })
      .then((result) => {
        if (!active) {
          void result.view.finalize()
          return
        }
        view = result.view
        setError('')
      })
      .catch(() => { if (active) setError('Vega-Lite could not render this chart specification.') })

    return () => {
      active = false
      if (view) void view.finalize()
      container.replaceChildren()
    }
  }, [dark, spec.description, spec.specification])

  if (error) return <div className="engine-error" role="alert">{error}</div>
  return <div className="vega-lite-canvas"><small className="chart-note">Illustrative values · not empirical</small><div className="vega-lite-render" ref={host}><div className="renderer-loading">Rendering chart…</div></div></div>
}
