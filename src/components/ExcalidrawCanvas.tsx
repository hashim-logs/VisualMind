import { useEffect, useMemo, useState } from 'react'
import { convertToExcalidrawElements, Excalidraw } from '@excalidraw/excalidraw'
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { EngineVisualSpec } from '../lib/spec'
import '@excalidraw/excalidraw/index.css'

Object.assign(window, {
  EXCALIDRAW_ASSET_PATH: import.meta.env.DEV ? '/node_modules/@excalidraw/excalidraw/dist/prod/' : import.meta.env.BASE_URL,
})

type Props = Extract<EngineVisualSpec, { engine: 'excalidraw' }>

export default function ExcalidrawCanvas({ spec }: { spec: Props }) {
  const elements = useMemo(() => {
    const skeletons: ExcalidrawElementSkeleton[] = spec.elements.map((element) => {
      const { kind, x, y, width, height, label } = element
      if (kind === 'text') return { type: 'text', x, y, text: label ?? '' }
      if (kind === 'arrow' || kind === 'line') {
        return { type: kind, x, y, width, height, points: [[0, 0], [width, height]], endArrowhead: kind === 'arrow' ? 'arrow' : null, label: label ? { text: label } : undefined }
      }
      return {
        type: kind === 'rectangle' ? 'rectangle' : kind,
        x, y, width, height,
        label: label ? { text: label } : undefined,
      }
    })
    return convertToExcalidrawElements(skeletons)
  }, [spec.elements])
  const [api, setApi] = useState<ExcalidrawImperativeAPI>()
  useEffect(() => {
    if (!api) return
    const frame = requestAnimationFrame(() => api.scrollToContent(elements, { fitToViewport: true, viewportZoomFactor: 0.65 }))
    return () => cancelAnimationFrame(frame)
  }, [api, elements])
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
  return (
    <div className="excalidraw-stage">
      <Excalidraw key={`${spec.title}-${theme}`} theme={theme}
        initialData={{ elements, appState: { viewBackgroundColor: theme === 'dark' ? '#ffffff' : '#f5f5f1' } }}
        excalidrawAPI={setApi}
      />
    </div>
  )
}
