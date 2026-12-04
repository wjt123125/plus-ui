<!--
  量质趋势：成功 / 失败堆叠面积（左轴）+ 成功率折线（右轴），按小时聚合。
  隐藏容器（未选中的 workbench tab / 未激活的内部 tab）不 init，避免 0×0 崩图。
-->
<template>
  <div class="trend-wrap">
    <div v-show="hasData" ref="chartEl" class="trend-chart" />
    <el-empty v-if="!hasData" :description="emptyText" />
  </div>
</template>

<script setup name="MonitorVolumeChart" lang="ts">
import { computed, ref, watch } from 'vue';
import type * as echarts from 'echarts';
import type { MonitorTrendPointVo } from '@/api/databus/monitor/types';
import { areaFill, axisSkin, chartSkin, CHART_LINE, CHART_LINE_RGB, legendSkin, tooltipSkin } from './chartSkin';
import { formatHour } from './monitorFormat';
import { useMonitorChart } from './useMonitorChart';

const props = withDefaults(
  defineProps<{ points: MonitorTrendPointVo[]; active?: boolean; emptyText?: string }>(),
  {
    active: true,
    emptyText: '窗口内暂无聚合数据（执行链路后点「手动聚合」立即出数，或等整点定时聚合）'
  }
);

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
      color: [CHART_LINE, '#FF3B30', '#34C759'],
      grid: { left: 8, right: 8, top: 34, bottom: 4, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: skin.rule } },
        ...tooltipSkin(skin)
      },
      legend: { data: ['成功', '失败', '成功率'], ...legendSkin(skin) },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((p) => formatHour(p.statHour)),
        ...axisSkin(skin, false)
      },
      yAxis: [
        { type: 'value', minInterval: 1, ...axisSkin(skin) },
        {
          type: 'value',
          min: 0,
          max: 100,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { formatter: '{value}%', color: skin.inkMuted, fontSize: 11 }
        }
      ],
      series: [
        {
          name: '成功',
          type: 'line',
          smooth: 0.35,
          symbol: 'none',
          stack: 'count',
          lineStyle: { width: 2 },
          areaStyle: { color: areaFill(CHART_LINE_RGB, 0.16) },
          emphasis: { focus: 'series' },
          data: points.map((p) => p.successCount ?? 0)
        },
        {
          name: '失败',
          type: 'line',
          smooth: 0.35,
          symbol: 'none',
          stack: 'count',
          lineStyle: { width: 2 },
          areaStyle: { color: areaFill('255, 59, 48', 0.16) },
          emphasis: { focus: 'series' },
          data: points.map((p) => p.failedCount ?? 0)
        },
        {
          name: '成功率',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.35,
          symbol: 'none',
          connectNulls: true,
          lineStyle: { width: 1.5 },
          emphasis: { focus: 'series' },
          data: points.map((p) => (p.successRate != null ? Number(p.successRate) : null))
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