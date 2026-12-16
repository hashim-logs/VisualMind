import type { FunctionNode, MathNode, OperatorNode, SymbolNode } from 'mathjs'
import type { SimulationSpec, VisualSpec } from './spec'

const allowedFunctions = new Set(['abs', 'sqrt', 'sin', 'cos', 'tan', 'log', 'log10', 'exp', 'min', 'max', 'pow'])
const allowedOperators = new Set(['+', '-', '*', '/', '^', '%', '==', '<', '>', '<=', '>='])

export async function evaluateExpression(expression: string, scope: Record<string, number>): Promise<number> {
  if (expression.length > 120 || /[;=]/.test(expression) || ['[', ']', '{', '}', '..'].some((part) => expression.includes(part))) {
    throw new Error('Expression contains unsupported syntax')
  }
  const { all, create } = await import('mathjs')
  const math = create(all, { predictable: true })
  const tree = math.parse(expression)
  tree.traverse((node: MathNode) => {
    if (node.type === 'OperatorNode' && !allowedOperators.has((node as OperatorNode).op)) throw new Error('Unsupported operator')
    if (node.type === 'FunctionNode') {
      const fn = (node as FunctionNode).fn
      if (fn.type !== 'SymbolNode' || !allowedFunctions.has((fn as SymbolNode).name)) throw new Error('Unsupported function')
    }
    if (node.type === 'SymbolNode') {
      const name = (node as SymbolNode).name
      if (!Object.hasOwn(scope, name) && !allowedFunctions.has(name) && name !== 'e' && name !== 'pi') throw new Error(`Unknown variable: ${name}`)
    }
    if (!['OperatorNode', 'FunctionNode', 'SymbolNode', 'ConstantNode', 'ParenthesisNode'].includes(node.type)) throw new Error('Unsupported expression syntax')
  })
  const result = tree.compile().evaluate(scope)
  if (typeof result !== 'number' || !Number.isFinite(result)) throw new Error('Expression did not produce a finite number')
  return result
}

const sample = (fn: (x: number) => number, min: number, max: number, count = 81) =>
  Array.from({ length: count }, (_, i) => {
    const x = min + ((max - min) * i) / (count - 1)
    return [Number(x.toFixed(2)), Number(fn(x).toFixed(2))] as [number, number]
  }).filter(([, y]) => Number.isFinite(y))

export function calculateSimulation(spec: SimulationSpec, values: Record<string, number>) {
  const v = (id: string) => values[id] ?? spec.variables.find((item) => item.id === id)?.default ?? 0
  let series: { name: string; points: [number, number][] }[] = []
  let xLabel = 'Time'
  let yLabel = 'Value'
  let derived: { label: string; value: number; unit?: string }[] = []

  switch (spec.template) {
    case 'compound-interest': {
      const principal = v('principal'), rate = v('rate'), years = v('years')
      series = [{ name: 'Balance', points: sample((year) => principal * (1 + rate) ** year, 0, years, Math.max(2, Math.ceil(years) + 1)) }]
      xLabel = 'Years'; yLabel = 'Balance ($)'
      derived = [{ label: 'Final balance', value: principal * (1 + rate) ** years, unit: '$' }]
      break
    }

    case 'simple-interest': {
      const principal = v('principal'), rate = v('rate'), years = v('years')
      series = [{ name: 'Balance', points: sample((year) => principal * (1 + rate * year), 0, years) }]
      xLabel = 'Years'; yLabel = 'Balance'
      derived = [{ label: 'Final balance', value: principal * (1 + rate * years) }]
      break
    }
    case 'supply-demand': {
      const a = v('demand'), c = v('supply'), slope = v('slope')
      series = [
        { name: 'Demand', points: sample((price) => a - slope * price, 0, Math.max(a, 100) / slope) },
        { name: 'Supply', points: sample((price) => c + slope * price, 0, Math.max(a, 100) / slope) },
      ]
      xLabel = 'Price (illustrative)'; yLabel = 'Quantity (units)'
      derived = [{ label: 'Equilibrium price', value: Math.max(0, (a - c) / (2 * slope)) }]
      break
    }
    case 'projectile-motion': {
      const speed = v('speed'), radians = (v('angle') * Math.PI) / 180, g = 9.81
      const flight = (2 * speed * Math.sin(radians)) / g
      series = [{ name: 'Trajectory', points: sample((time) => speed * Math.cos(radians) * time, 0, flight).map(([time]) => [speed * Math.cos(radians) * time, Math.max(0, speed * Math.sin(radians) * time - 0.5 * g * time ** 2)]) }]
      xLabel = 'Distance (m)'; yLabel = 'Height (m)'
      derived = [{ label: 'Flight time', value: flight, unit: 's' }, { label: 'Range', value: speed * Math.cos(radians) * flight, unit: 'm' }]
      break
    }
    case 'quadratic-function': {
      const a = v('a'), b = v('b'), c = v('c')
      series = [{ name: 'y = ax² + bx + c', points: sample((x) => a * x * x + b * x + c, -10, 10) }]
      xLabel = 'x'; yLabel = 'y'
      if (a !== 0) derived = [{ label: 'Vertex x', value: -b / (2 * a) }, { label: 'Vertex y', value: c - (b * b) / (4 * a) }]
      break
    }
    case 'linear-function': {
      const slope = v('slope'), intercept = v('intercept')
      series = [{ name: 'y = mx + b', points: sample((x) => slope * x + intercept, -10, 10) }]
      xLabel = 'x'; yLabel = 'y'
      break
    }
    case 'break-even': {
      const fixed = v('fixed'), variable = v('variable'), price = v('price')
      series = [
        { name: 'Revenue', points: sample((units) => price * units, 0, 100) },
        { name: 'Total cost', points: sample((units) => fixed + variable * units, 0, 100) },
      ]
      xLabel = 'Units sold'; yLabel = 'Amount'
      derived = price > variable ? [{ label: 'Break-even units', value: fixed / (price - variable), unit: 'units' }] : []
      break
    }
  }
  return { series, xLabel, yLabel, derived }
}

export function initialValues(spec: VisualSpec): Record<string, number> {
  return spec.type === 'mathematical-simulation' || ('engine' in spec && spec.engine === 'jsxgraph')
    ? Object.fromEntries(spec.variables.map((item) => [item.id, item.default]))
    : {}
}
