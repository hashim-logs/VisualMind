import { useMemo } from 'react'
import { Background, Controls, MarkerType, ReactFlow, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { VisualSpec } from '../lib/spec'

type Props = {
  spec: Extract<VisualSpec, { type: 'concept-map' | 'process-diagram' }>
  onSelect: (title: string, explanation: string) => void
}

export default function DiagramCanvas({ spec, onSelect }: Props) {
  const nodes: Node[] = useMemo(() => {
    const ranks = new Map(spec.nodes.map((item) => [item.id, 0]))
    for (let pass = 0; pass < spec.nodes.length; pass += 1) {
      for (const edge of spec.edges) {
        ranks.set(edge.target, Math.min(spec.nodes.length - 1, Math.max(ranks.get(edge.target) ?? 0, (ranks.get(edge.source) ?? 0) + 1)))
      }
    }
    const rows = new Map<number, number>()
    return spec.nodes.map((item) => {
      const rank = ranks.get(item.id) ?? 0
      const row = rows.get(rank) ?? 0
      rows.set(rank, row + 1)
      const position = item.position ? { x: item.position[0], y: item.position[1] } : { x: rank * 250, y: row * 145 }
      return {
        id: item.id, position, data: { label: item.label },
        style: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 2, padding: '13px 15px', width: 178, color: 'var(--ink)', fontWeight: 550, boxShadow: 'none' },
      }
    })
  }, [spec.nodes, spec.edges])
  const edges: Edge[] = useMemo(() => spec.edges.map((item, index) => ({
    id: item.id ?? `edge-${index}`, source: item.source, target: item.target, label: item.label,
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--accent)' },
    style: { stroke: 'var(--accent)', strokeWidth: 1.5 },
    labelStyle: { fill: 'var(--muted)', fontWeight: 500, fontSize: 10 },
    labelBgStyle: { fill: 'var(--surface)', fillOpacity: 0.96 },
  })), [spec.edges])
  return (
    <div className="flow-area">
      <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.25 }} onNodeClick={(_, node) => {
        const selected = spec.nodes.find((item) => item.id === node.id)
        if (selected) onSelect(selected.label, selected.explanation)
      }} proOptions={{ hideAttribution: true }}>
        <Background color="var(--line)" gap={22} />
        <Controls />
      </ReactFlow>
      <div className="canvas-hint">Drag to explore · Select a node for details</div>
    </div>
  )
}
