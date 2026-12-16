import * as echarts from 'echarts/core'
import { BarChart, LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import ReactEChartsCore from 'echarts-for-react/lib/core'
import type { VisualSpec } from '../lib/spec'
import { calculateSimulation } from '../lib/math'

echarts.use([BarChart, LineChart, ScatterChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

type Props = {
  spec: Extract<VisualSpec, { type: 'interactive-chart' | 'mathematical-simulation' }>
  values: Record<string, number>
}

export default function ChartCanvas({ spec, values }: Props) {
  const result = spec.type === 'mathematical-simulation' ? calculateSimulation(spec, values) : null
  const series = result?.series ?? (spec.type === 'interactive-chart' ? spec.series : [])
  const xLabel = result?.xLabel ?? (spec.type === 'interactive-chart' ? spec.xLabel : '')
  const yLabel = result?.yLabel ?? (spec.type === 'interactive-chart' ? spec.yLabel : '')
  const chartKind = spec.type === 'interactive-chart' ? spec.chartKind : 'line'
  const hasDerived = Boolean(result?.derived.length)
  const dark = document.documentElement.dataset.theme !== 'light'
  const textColor = dark ? '#a0a097' : '#66665e'
  const gridColor = dark ? '#292925' : '#deded6'
  const option = {
    animationDuration: 0,
    color: ['#f0dc18', '#e6e5dc', '#8d9fbd', '#dc9672'],
    grid: { left: 52, right: 24, top: 42, bottom: 56 },
    tooltip: { trigger: 'axis', backgroundColor: dark ? '#171715' : '#fff', borderColor: dark ? '#393932' : '#d8d8d0', borderWidth: 1, textStyle: { color: dark ? '#f0f0eb' : '#171714' } },
    legend: { top: 4, textStyle: { color: textColor } },
    xAxis: {
      type: 'value', name: xLabel, nameLocation: 'middle', nameGap: 34,
      axisLabel: { color: textColor }, nameTextStyle: { color: textColor },
      splitLine: { lineStyle: { color: gridColor } },
    },
    yAxis: {
      type: 'value', name: yLabel, nameLocation: 'middle', nameGap: 42,
      axisLabel: { color: textColor }, nameTextStyle: { color: textColor },
      splitLine: { lineStyle: { color: gridColor } },
    },
    series: series.map((item) => ({
      name: item.name, type: chartKind === 'scatter' ? 'scatter' : chartKind === 'bar' ? 'bar' : 'line',
      data: item.points, showSymbol: chartKind === 'scatter' || item.points.length < 20,
      symbolSize: chartKind === 'scatter' ? 8 : 5, smooth: chartKind === 'line',
      lineStyle: { width: 2 }, areaStyle: undefined,
    })),
  }
  return (
    <div className="chart-wrap">
      {spec.type === 'interactive-chart' && spec.synthetic && <span className="chart-note">Illustrative synthetic data · not empirical</span>}
      <ReactEChartsCore echarts={echarts} option={option} notMerge lazyUpdate style={{ height: hasDerived ? 'calc(100% - 30px)' : '100%', minHeight: hasDerived ? 280 : 340 }} />
      {result?.derived.map((item) => <div key={item.label} className="metric-chip"><span>{item.label}</span><strong>{item.value.toFixed(2)} {item.unit}</strong></div>)}
    </div>
  )
}
