import * as echarts from 'echarts/core'
import { GraphChart, HeatmapChart, SankeyChart, TreemapChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import ReactEChartsCore from 'echarts-for-react/lib/core'
import type { EngineVisualSpec } from '../lib/spec'

type Props = Extract<EngineVisualSpec, { engine: 'echarts' }>

echarts.use([GraphChart, HeatmapChart, SankeyChart, TreemapChart, GridComponent, LegendComponent, TooltipComponent, VisualMapComponent, CanvasRenderer])

export default function EchartsEngineCanvas({ spec }: { spec: Props }) {
  const dark = document.documentElement.dataset.theme !== 'light'
  const textColor = dark ? '#a0a097' : '#66665e'
  const lineColor = dark ? '#292925' : '#deded6'
  const common = { backgroundColor: 'transparent', textStyle: { color: textColor }, tooltip: { backgroundColor: dark ? '#171715' : '#fff', borderColor: lineColor, textStyle: { color: dark ? '#f0f0eb' : '#171714' } }, color: ['#f0dc18', '#e6e5dc', '#8d9fbd', '#dc9672'] }
  const illustrativeNote = <small className="chart-note">Illustrative relationships · not empirical</small>

  if (spec.type === 'graph') {
    return <div className="advanced-chart">{illustrativeNote}<ReactEChartsCore echarts={echarts} option={{ ...common, series: [{ type: 'graph', layout: 'force', roam: true, draggable: true, data: spec.nodes, links: spec.edges, label: { show: true, color: textColor }, force: { repulsion: 130, edgeLength: 100 }, lineStyle: { color: '#77776f', opacity: .8 }, emphasis: { focus: 'adjacency' } }] }} notMerge lazyUpdate style={{ height: '100%' }} /></div>
  }
  if (spec.type === 'sankey') {
    return <div className="advanced-chart">{illustrativeNote}<ReactEChartsCore echarts={echarts} option={{ ...common, series: [{ type: 'sankey', data: spec.nodes, links: spec.links, nodeAlign: 'justify', emphasis: { focus: 'adjacency' }, lineStyle: { color: 'gradient', opacity: .35 }, label: { color: textColor } }] }} notMerge lazyUpdate style={{ height: '100%' }} /></div>
  }
  if (spec.type === 'treemap') {
    return <div className="advanced-chart">{illustrativeNote}<ReactEChartsCore echarts={echarts} option={{ ...common, series: [{ type: 'treemap', data: [spec.tree], roam: true, breadcrumb: { show: false }, label: { show: true, color: '#11110a' }, upperLabel: { show: true, height: 24 } }] }} notMerge lazyUpdate style={{ height: '100%' }} /></div>
  }
  return <div className="advanced-chart">{illustrativeNote}<ReactEChartsCore echarts={echarts} option={{
    ...common,
    grid: { left: 65, right: 20, top: 20, bottom: 60 },
    xAxis: { type: 'category', data: spec.xLabels, axisLabel: { color: textColor }, splitArea: { show: true } },
    yAxis: { type: 'category', data: spec.yLabels, axisLabel: { color: textColor }, splitArea: { show: true } },
    visualMap: { min: Math.min(...spec.values.map(([, , value]) => value)), max: Math.max(...spec.values.map(([, , value]) => value)), calculable: true, orient: 'horizontal', left: 'center', bottom: 4, textStyle: { color: textColor }, inRange: { color: dark ? ['#24241a', '#f0dc18'] : ['#f5f0c7', '#b6a600'] } },
    series: [{ type: 'heatmap', data: spec.values, label: { show: false }, emphasis: { itemStyle: { borderColor: '#f0dc18', borderWidth: 1 } } }],
  }} notMerge lazyUpdate style={{ height: '100%' }} /></div>
}
