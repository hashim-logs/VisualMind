import { useEffect, useRef } from 'react'
import JXG from 'jsxgraph'
import type { EngineVisualSpec } from '../lib/spec'
import '../../node_modules/jsxgraph/distrib/jsxgraph.css'

type Props = Extract<EngineVisualSpec, { engine: 'jsxgraph' }>

export default function JsxGraphCanvas({ spec, values }: { spec: Props; values: Record<string, number> }) {
  const element = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!element.current) return
    const value = (id: string) => values[id] ?? spec.variables.find((item) => item.id === id)?.default ?? 0
    const fn = (x: number) => {
      switch (spec.template) {
        case 'linear': return value('slope') * x + value('intercept')
        case 'quadratic': return value('a') * x * x + value('b') * x + value('c')
        case 'sine': return value('amplitude') * Math.sin(value('frequency') * x)
        case 'projectile': {
          const speed = value('speed')
          const angle = value('angle') * Math.PI / 180
          const time = x / Math.max(0.001, speed * Math.cos(angle))
          return Math.max(0, speed * Math.sin(angle) * time - 4.905 * time * time)
        }
        case 'supply-demand': return value('demand') - value('slope') * x
        case 'unit-circle': return 0
      }
    }
    const angleRadians = value('angle') * Math.PI / 180
    const projectileRange = value('speed') ** 2 * Math.sin(2 * angleRadians) / 9.81
    const endX = spec.template === 'projectile' ? Math.min(spec.xRange[1], Math.max(spec.xRange[0] + .1, projectileRange)) : spec.xRange[1]
    const samples = Array.from({ length: 81 }, (_, index) => fn(spec.xRange[0] + (endX - spec.xRange[0]) * index / 80))
    const maxY = spec.template === 'unit-circle' ? 1.25 : Math.max(10, ...samples) * 1.1
    const minY = spec.template === 'unit-circle' ? -1.25 : spec.template === 'projectile' || spec.template === 'supply-demand' ? 0 : Math.min(-1, ...samples) * 1.1
    const board = JXG.JSXGraph.initBoard(element.current, {
      boundingbox: [spec.xRange[0], maxY, endX, minY],
      axis: true,
      showNavigation: true,
      showCopyright: false,
      pan: { enabled: true },
      zoom: { wheel: true },
      defaultAxes: {
        x: { strokeColor: document.documentElement.dataset.theme === 'light' ? '#77776f' : '#898981', name: 'x' },
        y: { strokeColor: document.documentElement.dataset.theme === 'light' ? '#77776f' : '#898981', name: 'y' },
      },
    })
    const curveColor = '#d6c000'
    if (spec.template === 'unit-circle') {
      const circle = board.create('circle', [[0, 0], 1], { strokeColor: curveColor, strokeWidth: 2, fillOpacity: 0 })
      board.create('glider', [1, 0, circle], { name: 'P', size: 4, color: curveColor, withLabel: true })
      board.create('line', [[0, 0], [1, 0]], { straightFirst: false, straightLast: false, strokeColor: '#8d9fbd', dash: 2 })
    } else {
      board.create('functiongraph', [fn, spec.xRange[0], endX], { strokeColor: curveColor, strokeWidth: 3 })
      if (spec.template === 'supply-demand') {
        board.create('functiongraph', [(x: number) => value('supply') + value('slope') * x, spec.xRange[0], endX], { strokeColor: '#8d9fbd', strokeWidth: 2 })
      }
    }
    return () => JXG.JSXGraph.freeBoard(board)
  }, [spec, values])

  return <div className="jsxgraph-stage"><div ref={element} className="jxgbox" aria-label={spec.title} /></div>
}
