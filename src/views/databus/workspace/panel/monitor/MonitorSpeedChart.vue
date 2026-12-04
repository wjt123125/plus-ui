<!--
  耗时趋势：平均 / P95 / P99（毫秒），按小时聚合；P95/P99 取桶内各链路最劣值（后端口径）。
-->
<template>
  <div class="trend-wrap">
    <div v-show="hasData" ref="chartEl" class="trend-chart" />
    <el-empty v-if="!hasData" description="窗口内暂无聚合数据" />
  </div>
</template>

<script setup name="MonitorSpeedChart" lang="ts">
import { computed, ref, watch } from 'vue';
import type * as echarts from 'echarts';
import type { MonitorTrendPointVo } from '@/api/databus/monitor/types';
import { areaFill, axisSkin, chartSkin, CHART_LINE, CHART_LINE_RGB, legendSkin, tooltipSkin } from './chartSkin';
import { formatDuration, formatHour } from './monitorFormat';
import { useMonitorChart } from './useMonitorChart';

const props = withDefaults(defineProps<{ points: MonitorTrendPointVo[]; active?: boolean }>(), {
  active: true
});

const chartEl = ref<HTMLDivElement>();
const hasData = computed(() => props.points.length > 0);

const { render } = useMonitorChart(
  chartEl,
  (): echarts.EChartsOption | null => {
    if (!hasData.value || !chartEl.value) {
      return null;
    }
    const skin = chartSkin(chartEl.value);
    const points = props.points;
    return {
      color: [CHART_LINE, '#FF9500', '#FF3B30'],
      grid: { left: 8, right: 8, top: 34, bottom: 4, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: skin.rule } },
        valueFormatter: (v: unknown) => formatDuration(Number(v)),
        ...tooltipSkin(skin)
      },
      legend: { data: ['平均', 'P95', 'P99'], ...legendSkin(skin) },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((p) => formatHour(p.statHour)),
        ...axisSkin(skin, false)
      },
      yAxis: { type: 'value', ...axisSkin(skin) },
      series: [
        {
          name: '平均',
          type: 'line',
          smooth: 0.35,
          symbol: 'none',
          connectNulls: true,
          lineStyle: { width: 2 },
          areaStyle: { color: areaFill(CHART_LINE_RGB, 0.14) },
          emphasis: { focus: 'series' },
          data: points.map((p) => p.avgDuration ?? null)
        },
        {
          name: 'P95',
          type: 'line',
          smooth: 0.35,
          symbol: 'none',
          connectNulls: true,
          lineStyle: { width: 1.5 },
          emphasis: { focus: 'series' },
          data: points.map((p) => p.p95Duration ?? null)
        },
        {
          name: 'P99',
          type: 'line',
          smooth: 0.35,
          symbol: 'none',
          connectNulls: true,
          lineStyle: { width: 1.5 },
          emphasis: { focus: 'series' },
          data: points.map((p) => p.p99Duration ?? null)
        }
      ]
    };
  },
  () => props.active
);

watch([() => props.points, () => props.active], () => void render());
</script>

<style scoped lang="scss">
.trend-wrap {
  min-height: 300px;
}

.trend-chart {
  width: 100%;
  height: 300px;
}
</style>