import { afterEach, describe, expect, it, vi } from 'vitest'
import { examples } from './examples'
import { calculateSimulation, evaluateExpression } from './math'
import { selectRenderer, visualSpecSchema } from './spec'
import { addRecent, getRecent, getSaved, removeSaved, saveSpec } from './storage'

afterEach(() => vi.unstubAllGlobals())

describe('VisualSpec validation', () => {
  it('accepts all offline demonstrations', () => {
    for (const example of examples) expect(visualSpecSchema.safeParse(example).success, example.title).toBe(true)
  })

  it('rejects graph edges to unknown nodes and duplicate ids', () => {
    const example = examples.find((item) => item.type === 'concept-map')!
    expect(visualSpecSchema.safeParse({ ...example, edges: [{ source: 'missing', target: 'body' }] }).success).toBe(false)
    expect(visualSpecSchema.safeParse({ ...example, nodes: [...example.nodes, example.nodes[0]] }).success).toBe(false)
  })

  it('requires template-specific variables', () => {
    const example = examples[0]
    expect(visualSpecSchema.safeParse({ ...example, variables: [] }).success).toBe(false)
  })

  it('requires synthetic labels for charts without empirical sources', () => {
    const chart = {
      type: 'interactive-chart', title: 'Illustrative chart', description: 'Synthetic values for a teaching example.',
      subject: 'Mathematics', explanation: 'A sample trend.', assumptions: ['Values are illustrative.'],
      limitations: ['Not measured data.'], chartKind: 'line', xLabel: 'x', yLabel: 'y',
      series: [{ name: 'Sample', points: [[0, 0], [1, 1]] }],
    }
    expect(visualSpecSchema.safeParse({ ...chart, synthetic: true }).success).toBe(true)
    expect(visualSpecSchema.safeParse({ ...chart, synthetic: false }).success).toBe(false)
  })

  it('validates engine-specific diagrams and rejects Mermaid directives and click handlers', () => {
    const example = examples.find((item) => 'engine' in item && item.engine === 'mermaid')!
    expect(visualSpecSchema.safeParse(example).success).toBe(true)
    if ('engine' in example) {
      expect(visualSpecSchema.safeParse({ ...example, source: '%%{init: {callback: "alert(1)"}}%%\ngraph TD\nA-->B' }).success).toBe(false)
      expect(visualSpecSchema.safeParse({ ...example, source: 'flowchart TD\nA-->B\nclick A "https://example.com"' }).success).toBe(false)
    }
  })

  it('rejects Vega-Lite encodings that reference undeclared data fields', () => {
    const example = examples.find((item) => 'engine' in item && item.engine === 'vega-lite')!
    if (!('engine' in example) || example.engine !== 'vega-lite') throw new Error('Bad Vega-Lite fixture')
    expect(visualSpecSchema.safeParse({
      ...example,
      specification: { ...example.specification, encoding: { ...example.specification.encoding, x: { field: 'unknown', type: 'quantitative' } } },
    }).success).toBe(false)
  })

  it('validates Excalidraw element bounds and ECharts relationships', () => {
    const sketch = examples.find((item) => 'engine' in item && item.engine === 'excalidraw')!
    expect(visualSpecSchema.safeParse(sketch).success).toBe(true)
    if (!('engine' in sketch) || sketch.engine !== 'excalidraw') throw new Error('Bad Excalidraw fixture')
    expect(visualSpecSchema.safeParse({ ...sketch, elements: [{ ...sketch.elements[0], x: -1 }] }).success).toBe(false)
    const sankey = examples.find((item) => 'engine' in item && item.engine === 'echarts')!
    expect(visualSpecSchema.safeParse(sankey).success).toBe(true)
    const kroki = examples.find((item) => 'engine' in item && item.engine === 'kroki')!
    if (!('engine' in kroki) || kroki.engine !== 'kroki') throw new Error('Bad Kroki fixture')
    expect(visualSpecSchema.safeParse({ ...kroki, source: '!includeurl https://example.com/diagram' }).success).toBe(false)
  })
})

describe('safe expressions and local simulations', () => {
  it('evaluates approved arithmetic and functions', async () => {
    expect(await evaluateExpression('sqrt(rate * 100)', { rate: 0.06 })).toBeCloseTo(Math.sqrt(6))
  })

  it('rejects unknown symbols, assignment, and unapproved functions', async () => {
    await expect(evaluateExpression('secret + 1', {})).rejects.toThrow('Unknown variable')
    await expect(evaluateExpression('import(1)', {})).rejects.toThrow()
    await expect(evaluateExpression('x = 3', { x: 1 })).rejects.toThrow()
  })

  it('updates compound interest and projectile metrics locally', () => {
    const compound = examples[0]
    if (compound.type !== 'mathematical-simulation') throw new Error('Bad fixture')
    const result = calculateSimulation(compound, { principal: 1000, rate: 0.1, years: 2 })
    expect(result.derived[0].value).toBeCloseTo(1210)
    const projectile = examples[2]
    if (projectile.type !== 'mathematical-simulation') throw new Error('Bad fixture')
    const flight = calculateSimulation(projectile, { speed: 20, angle: 45 })
    expect(flight.derived.find((item) => item.label === 'Flight time')?.value).toBeCloseTo(2.884, 2)
  })
})

describe('renderer selection', () => {
  it('routes each specification to its intended renderer family', () => {
    expect(selectRenderer('concept-map')).toBe('diagram')
    expect(selectRenderer('process-diagram')).toBe('diagram')
    expect(selectRenderer('interactive-chart')).toBe('chart')
    expect(selectRenderer('mathematical-simulation')).toBe('simulation')
    expect(selectRenderer('step-animation')).toBe('steps')
    expect(selectRenderer('timeline')).toBe('timeline')
    expect(selectRenderer(examples.find((item) => 'engine' in item && item.engine === 'jsxgraph')!)).toBe('jsxgraph')
    expect(selectRenderer(examples.find((item) => 'engine' in item && item.engine === 'vega-lite')!)).toBe('vega-lite')
    expect(selectRenderer(examples.find((item) => 'engine' in item && item.engine === 'excalidraw')!)).toBe('excalidraw')
  })

  describe('local persistence', () => {
    it('saves, reopens, records recents, and deletes validated specs', () => {
      const values = new Map<string, string>()
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      })
      const saved = saveSpec(examples[0])
      expect(getSaved()[0].spec.title).toBe('Compound interest')
      addRecent(examples[1])
      expect(getRecent()[0].spec.title).toBe('Supply and demand')
      removeSaved(saved.id)
      expect(getSaved()).toHaveLength(0)
    })
  })
})
