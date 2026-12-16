import { z } from 'zod'

const text = (max = 500) => z.string().trim().min(1).max(max)
const point = z.tuple([
  z.number().finite().min(-10_000).max(10_000),
  z.number().finite().min(-10_000).max(10_000),
])
const common = {
  title: text(120),
  description: text(500),
  subject: text(80),
  explanation: text(2400),
  assumptions: z.array(text(240)).min(1).max(8),
  limitations: z.array(text(240)).min(1).max(8),
}
const engineCommon = {
  title: text(120),
  description: text(500),
  subject: text(80),
  explanation: text(2400),
  assumptions: z.array(text(240)).min(1).max(8),
  limitations: z.array(text(240)).min(1).max(8),
}

const node = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  label: text(100),
  explanation: text(800),
  position: point.optional(),
}).strict()

const edge = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/).optional(),
  source: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  target: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  label: z.string().max(80).optional(),
}).strict()

const variable = z.object({
  id: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/),
  label: text(80),
  min: z.number().finite(),
  max: z.number().finite(),
  step: z.number().positive().finite(),
  default: z.number().finite(),
  unit: z.string().max(30).optional(),
}).strict().refine((v) => v.min < v.max && v.default >= v.min && v.default <= v.max && Math.abs(v.min) <= 1e9 && Math.abs(v.max) <= 1e9, 'Invalid variable range')

function validGraph<T extends { nodes: { id: string }[]; edges: { source: string; target: string }[] }>(graph: T, ctx: z.RefinementCtx) {
  const ids = new Set(graph.nodes.map((item) => item.id))
  if (ids.size !== graph.nodes.length) ctx.addIssue({ code: 'custom', message: 'Node ids must be unique' })
  for (const edge of graph.edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) ctx.addIssue({ code: 'custom', message: 'Every edge must reference existing nodes' })
  }
}

export const conceptMapSchema = z.object({
  ...common, type: z.literal('concept-map'),
  nodes: z.array(node).min(2).max(30),
  edges: z.array(edge).min(1).max(60),
}).strict().superRefine(validGraph)

export const processSchema = z.object({
  ...common, type: z.literal('process-diagram'),
  nodes: z.array(node).min(2).max(30),
  edges: z.array(edge).min(1).max(60),
}).strict().superRefine(validGraph)

export const chartSchema = z.object({
  ...common, type: z.literal('interactive-chart'),
  chartKind: z.enum(['line', 'bar', 'scatter', 'function']),
  xLabel: text(60), yLabel: text(60),
  synthetic: z.literal(true),
  series: z.array(z.object({
    name: text(60),
    points: z.array(point).min(2).max(300),
  }).strict()).min(1).max(8),
}).strict()

export const simulationSchema = z.object({
  ...common, type: z.literal('mathematical-simulation'),
  template: z.enum(['compound-interest', 'simple-interest', 'supply-demand', 'break-even', 'projectile-motion', 'linear-function', 'quadratic-function']),
  variables: z.array(variable).min(1).max(8),
  formula: text(300),
  derived: z.array(z.object({ label: text(80), expression: text(120), unit: z.string().max(30).optional() }).strict()).max(8).optional(),
}).strict().superRefine((simulation, ctx) => {
  const required: Record<SimulationSpec['template'], string[]> = {
    'compound-interest': ['principal', 'rate', 'years'],
    'simple-interest': ['principal', 'rate', 'years'],
    'supply-demand': ['demand', 'supply', 'slope'],
    'break-even': ['fixed', 'variable', 'price'],
    'projectile-motion': ['speed', 'angle'],
    'linear-function': ['slope', 'intercept'],
    'quadratic-function': ['a', 'b', 'c'],
  }
  const ids = new Set(simulation.variables.map((item) => item.id))
  if (ids.size !== simulation.variables.length) ctx.addIssue({ code: 'custom', path: ['variables'], message: 'Variable ids must be unique' })
  for (const id of required[simulation.template]) {
    if (!ids.has(id)) ctx.addIssue({ code: 'custom', path: ['variables'], message: `Template requires a "${id}" variable` })
  }
  const vars = Object.fromEntries(simulation.variables.map((item) => [item.id, item]))
  const within = (id: string, min: number, max: number) => {
    const item = vars[id]
    return item && item.min >= min && item.max <= max
  }
  const valid = simulation.template === 'compound-interest' || simulation.template === 'simple-interest'
    ? within('principal', 0, 1e9) && within('rate', 0, 1) && within('years', 0, 100)
    : simulation.template === 'supply-demand'
      ? within('demand', 0, 1e6) && within('supply', 0, 1e6) && within('slope', Number.EPSILON, 1e4)
      : simulation.template === 'break-even'
        ? within('fixed', 0, 1e6) && within('variable', 0, 1e4) && within('price', 0, 1e4)
        : simulation.template === 'projectile-motion'
          ? within('speed', 0, 1e3) && within('angle', 0, 90)
          : simulation.template === 'quadratic-function'
            ? ['a', 'b', 'c'].every((id) => within(id, -1e4, 1e4))
            : within('slope', -1e4, 1e4) && within('intercept', -1e4, 1e4)
  if (!valid) ctx.addIssue({ code: 'custom', path: ['variables'], message: 'Variable bounds exceed the safe range for this template' })
})

export const stepSchema = z.object({
  ...common, type: z.literal('step-animation'),
  steps: z.array(z.object({ title: text(100), description: text(500), values: z.record(z.string(), z.union([z.string().max(100), z.number().finite()])).optional() }).strict()).min(2).max(100),
}).strict()

export const timelineSchema = z.object({
  ...common, type: z.literal('timeline'),
  events: z.array(z.object({ date: text(40), title: text(100), description: text(400) }).strict()).min(2).max(40),
}).strict()

const mermaidSchema = z.object({
  ...engineCommon,
  engine: z.literal('mermaid'),
  type: z.enum(['flowchart', 'mindmap', 'sequence', 'state', 'timeline']),
  source: text(12_000).refine((source) => !/%%\s*\{|^\s*click\s+/im.test(source), 'Mermaid directives and click handlers are not allowed'),
}).strict()

export const krokiSchema = z.object({
  ...engineCommon,
  engine: z.literal('kroki'),
  type: z.enum(['architecture', 'uml', 'entity-relationship', 'network', 'process']),
  diagramType: z.enum(['graphviz', 'plantuml', 'd2', 'erd', 'bpmn']),
  source: text(12_000).refine((source) => !/!include|(?:https?|file):\/\/|URL\s*=|image\s*=/i.test(source), 'External includes, links, and resources are not allowed'),
}).strict()

const fieldSchema = z.object({
  field: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/),
  type: z.enum(['quantitative', 'nominal', 'ordinal', 'temporal']),
  title: z.string().max(80).optional(),
}).strict()
const vegaRowSchema = z.record(
  z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/),
  z.union([z.string().max(120), z.number().finite(), z.boolean(), z.null()]),
).refine((row) => Object.keys(row).length <= 16, 'Too many columns')

export const vegaLiteSchema = z.object({
  ...engineCommon,
  engine: z.literal('vega-lite'),
  type: z.enum(['comparison', 'relationship', 'distribution', 'trend']),
  specification: z.object({
    data: z.object({ values: z.array(vegaRowSchema).min(2).max(300) }).strict(),
    mark: z.enum(['bar', 'line', 'point', 'circle', 'area', 'tick', 'rect']),
    encoding: z.object({
      x: fieldSchema,
      y: fieldSchema,
      color: fieldSchema.optional(),
      size: fieldSchema.optional(),
      tooltip: z.array(fieldSchema).max(8).optional(),
    }).strict(),
    width: z.number().int().min(200).max(1000).optional(),
    height: z.number().int().min(160).max(700).optional(),
  }).strict(),
}).strict().superRefine((spec, ctx) => {
  const fields = new Set(spec.specification.data.values.flatMap((row) => Object.keys(row)))
  for (const [channel, encoding] of Object.entries(spec.specification.encoding)) {
    if (Array.isArray(encoding)) {
      for (const item of encoding) if (!fields.has(item.field)) ctx.addIssue({ code: 'custom', path: ['specification', 'encoding', channel], message: `Unknown field "${item.field}"` })
    } else if (encoding && !fields.has(encoding.field)) {
      ctx.addIssue({ code: 'custom', path: ['specification', 'encoding', channel], message: `Unknown field "${encoding.field}"` })
    }
  }
})

const jsxgraphVariableSchema = variable
export const jsxgraphSchema = z.object({
  ...engineCommon,
  engine: z.literal('jsxgraph'),
  type: z.enum(['function-plot', 'geometry', 'simulation']),
  template: z.enum(['linear', 'quadratic', 'sine', 'projectile', 'supply-demand', 'unit-circle']),
  variables: z.array(jsxgraphVariableSchema).min(1).max(8),
  xRange: z.tuple([z.number().finite().min(-1000).max(1000), z.number().finite().min(-1000).max(1000)]),
}).strict().superRefine((plot, ctx) => {
  const ids = new Set(plot.variables.map(({ id }) => id))
  if (ids.size !== plot.variables.length) ctx.addIssue({ code: 'custom', path: ['variables'], message: 'Variable ids must be unique' })
  const required: Record<typeof plot.template, string[]> = {
    linear: ['slope', 'intercept'],
    quadratic: ['a', 'b', 'c'],
    sine: ['amplitude', 'frequency'],
    projectile: ['speed', 'angle'],
    'supply-demand': ['demand', 'supply', 'slope'],
    'unit-circle': [],
  }
  for (const id of required[plot.template]) {
    if (!ids.has(id)) ctx.addIssue({ code: 'custom', path: ['variables'], message: `Template requires a "${id}" variable` })
  }
  if (plot.xRange[0] >= plot.xRange[1]) ctx.addIssue({ code: 'custom', path: ['xRange'], message: 'xRange must be increasing' })
})

const sketchElementSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  kind: z.enum(['rectangle', 'ellipse', 'diamond', 'arrow', 'line', 'text']),
  x: z.number().finite().min(0).max(2000),
  y: z.number().finite().min(0).max(1200),
  width: z.number().finite().min(1).max(1000),
  height: z.number().finite().min(1).max(700),
  label: z.string().max(240).optional(),
}).strict().refine((item) => item.kind === 'text' ? Boolean(item.label?.trim()) : true, 'Text elements require a label')
export const excalidrawSchema = z.object({
  ...engineCommon,
  engine: z.literal('excalidraw'),
  type: z.literal('illustration'),
  elements: z.array(sketchElementSchema).min(1).max(50),
}).strict().superRefine((spec, ctx) => {
  const ids = new Set(spec.elements.map(({ id }) => id))
  if (ids.size !== spec.elements.length) ctx.addIssue({ code: 'custom', path: ['elements'], message: 'Element ids must be unique' })
})

const echartsNode = z.object({ name: text(100), value: z.number().finite().min(0).max(1e9).optional() }).strict()
export const echartsSchema = z.discriminatedUnion('type', [
  z.object({
    ...engineCommon, engine: z.literal('echarts'), type: z.literal('graph'),
    nodes: z.array(echartsNode).min(2).max(50),
    edges: z.array(z.object({ source: text(100), target: text(100), value: z.number().finite().min(0).max(1e9).optional() }).strict()).min(1).max(100),
  }).strict().superRefine((graph, ctx) => {
    const names = new Set(graph.nodes.map(({ name }) => name))
    if (names.size !== graph.nodes.length) ctx.addIssue({ code: 'custom', path: ['nodes'], message: 'Graph node names must be unique' })
    for (const edge of graph.edges) if (!names.has(edge.source) || !names.has(edge.target)) ctx.addIssue({ code: 'custom', path: ['edges'], message: 'Graph edges must reference existing nodes' })
  }),
  z.object({
    ...engineCommon, engine: z.literal('echarts'), type: z.literal('sankey'),
    nodes: z.array(z.object({ name: text(100) }).strict()).min(2).max(50),
    links: z.array(z.object({ source: text(100), target: text(100), value: z.number().finite().positive().max(1e9) }).strict()).min(1).max(100),
  }).strict().superRefine((graph, ctx) => {
    const names = new Set(graph.nodes.map(({ name }) => name))
    for (const link of graph.links) if (!names.has(link.source) || !names.has(link.target)) ctx.addIssue({ code: 'custom', path: ['links'], message: 'Sankey links must reference existing nodes' })
  }),
  z.object({
    ...engineCommon, engine: z.literal('echarts'), type: z.literal('treemap'),
    tree: z.object({ name: text(100), value: z.number().finite().min(0).max(1e9).optional(), children: z.array(z.object({ name: text(100), value: z.number().finite().min(0).max(1e9).optional() }).strict()).max(50).optional() }).strict(),
  }).strict(),
  z.object({
    ...engineCommon, engine: z.literal('echarts'), type: z.literal('heatmap'),
    xLabels: z.array(text(60)).min(2).max(30), yLabels: z.array(text(60)).min(2).max(30),
    values: z.array(z.tuple([z.number().int().min(0).max(29), z.number().int().min(0).max(29), z.number().finite().min(-1e9).max(1e9)])).min(2).max(300),
  }).strict().superRefine((heatmap, ctx) => {
    for (const [x, y] of heatmap.values) if (x >= heatmap.xLabels.length || y >= heatmap.yLabels.length) ctx.addIssue({ code: 'custom', path: ['values'], message: 'Heatmap value references a missing axis label' })
  }),
])

const legacyVisualSpecSchema = z.discriminatedUnion('type', [
  conceptMapSchema, processSchema, chartSchema, simulationSchema, stepSchema, timelineSchema,
])
const engineVisualSpecSchema = z.union([
  mermaidSchema, krokiSchema, vegaLiteSchema, jsxgraphSchema, excalidrawSchema, echartsSchema,
])
export const visualSpecSchema = z.union([legacyVisualSpecSchema, engineVisualSpecSchema])

export type VisualSpec = z.infer<typeof visualSpecSchema>
export type SimulationSpec = z.infer<typeof simulationSchema>
export type EngineVisualSpec = z.infer<typeof mermaidSchema | typeof krokiSchema | typeof vegaLiteSchema | typeof jsxgraphSchema | typeof excalidrawSchema | typeof echartsSchema>

export const visualizationEngineRegistry = {
  mermaid: { validator: mermaidSchema, renderer: 'mermaid' },
  kroki: { validator: krokiSchema, renderer: 'kroki' },
  'vega-lite': { validator: vegaLiteSchema, renderer: 'vega-lite' },
  jsxgraph: { validator: jsxgraphSchema, renderer: 'jsxgraph' },
  excalidraw: { validator: excalidrawSchema, renderer: 'excalidraw' },
  echarts: { validator: echartsSchema, renderer: 'echarts' },
} as const

const rendererRegistry = {
  diagram: 'diagram',
  chart: 'chart',
  simulation: 'simulation',
  steps: 'steps',
  timeline: 'timeline',
} as const

export function selectRenderer(spec: VisualSpec | VisualSpec['type']) {
  if (typeof spec === 'string') {
    if (spec === 'concept-map' || spec === 'process-diagram') return rendererRegistry.diagram
    if (spec === 'interactive-chart') return rendererRegistry.chart
    if (spec === 'mathematical-simulation') return rendererRegistry.simulation
    if (spec === 'step-animation') return rendererRegistry.steps
    return rendererRegistry.timeline
  }
  if ('engine' in spec) return visualizationEngineRegistry[spec.engine].renderer
  if (spec.type === 'concept-map' || spec.type === 'process-diagram') return rendererRegistry.diagram
  if (spec.type === 'interactive-chart') return rendererRegistry.chart
  if (spec.type === 'mathematical-simulation') return rendererRegistry.simulation
  if (spec.type === 'step-animation') return rendererRegistry.steps
  return rendererRegistry.timeline
}

export function parseVisualSpec(value: unknown): VisualSpec {
  return visualSpecSchema.parse(value)
}
