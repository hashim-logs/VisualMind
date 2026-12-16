import { useEffect, useState } from 'react'
import type { EngineVisualSpec } from '../lib/spec'

type Props = Extract<EngineVisualSpec, { engine: 'kroki' }>

export default function KrokiCanvas({ spec }: { spec: Props }) {
  const [image, setImage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    const render = async () => {
      try {
        const response = await fetch('/api/kroki/render', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ diagramType: spec.diagramType, source: spec.source }),
        })
        if (!response.ok) {
          const result = await response.json() as { error?: string }
          throw new Error(result.error ?? 'Kroki diagram rendering failed.')
        }
        const svg = await response.blob()
        if (svg.size > 2_000_000 || svg.type.split(';')[0] !== 'image/svg+xml') throw new Error('Kroki returned an unsupported image.')
        url = URL.createObjectURL(svg)
        setImage(url)
        setError('')
      } catch (cause) {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : 'Kroki diagram rendering failed.')
      }
    }
    void render()
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [spec.diagramType, spec.source])

  if (error) return <div className="engine-error" role="alert">{error}</div>
  return <div className="engine-diagram">{image ? <img src={image} alt={spec.title} referrerPolicy="no-referrer" /> : <div className="renderer-loading">Rendering with Kroki…</div>}<small className="external-renderer-note">Diagram source is sent to Kroki for SVG rendering; your API key is not.</small></div>
}
