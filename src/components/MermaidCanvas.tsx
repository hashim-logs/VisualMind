import { useEffect, useState } from 'react'
import mermaid from 'mermaid'
import type { EngineVisualSpec } from '../lib/spec'

type Props = Extract<EngineVisualSpec, { engine: 'mermaid' }>

export default function MermaidCanvas({ spec }: { spec: Props }) {
  const [image, setImage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let url = ''
    const render = async () => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          themeVariables: {
            darkMode: document.documentElement.dataset.theme !== 'light',
            primaryColor: '#171715',
            primaryTextColor: '#f0f0eb',
            primaryBorderColor: '#f0dc18',
            lineColor: '#f0dc18',
            secondaryColor: '#141412',
            tertiaryColor: '#090909',
            fontFamily: 'Inter, system-ui, sans-serif',
          },
        })
        const { svg } = await mermaid.render(`visualmind-${crypto.randomUUID()}`, spec.source)
        if (!active) return
        url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        setImage(url)
        setError('')
      } catch {
        if (active) setError('Mermaid could not render this diagram. Try a more specific request.')
      }
    }
    void render()
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [spec.source])

  if (error) return <div className="engine-error" role="alert">{error}</div>
  return <div className="engine-diagram">{image ? <img src={image} alt={spec.title} /> : <div className="renderer-loading">Rendering diagram…</div>}</div>
}
