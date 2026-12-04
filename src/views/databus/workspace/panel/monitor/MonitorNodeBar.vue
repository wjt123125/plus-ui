<!--
  节点耗时 Top 条形图（平均耗时倒序，父级已截前 8）。
-->
<template>
  <div class="bar-wrap">
    <div v-show="hasData" ref="chartEl" class="bar-chart" />
    <el-empty v-if="!hasData" description="暂无节点明细（FULL 档才有）" :image-size="80" />
  </div>
</template>

<script setup name="MonitorNodeBar" lang="ts">
import { computed, ref, watch } from 'vue';
import * as echarts from 'echarts';
import type { NodeSlowRankVo } from '@/api/databus/monitor/types';
import { axisSkin, chartSkin, CHART_LINE, CHART_LINE_RGB, tooltipSkin } from './chartSkin';
import { escapeHtml, formatDuration, truncate } from './monitorFormat';
import { useMonitorChart } from './useMonitorChart';

const props = withDefaults(defineProps<{ nodes: NodeSlowRankVo[]; active?: boolean }>(), {
  active: true
});

const chartEl = ref<HTMLDivElement>();
const hasData = computed(() => props.nodes.length > 0);

const { render } = useMonitorChart(
  chartEl,
  (): echarts.EChartsOption | null => {
    const nodes = props.nodes;
    if (nodes.length === 0 || !chartEl.value) {
      return null;
    }
    const skin = chartSkin(chartEl.value);
    return {
      grid: { left: 8, right: 40, top: 8, bottom: 4, containLabel: true },
      tooltip: {
        trigger: 'item',
        formatter: (p: unknown) => {
          const item = (Array.isArray(p) ? p[0] : p) as { dataIndex?: number } | undefined;
          const n = item && typeof item.dataIndex === 'number' ? nodes[item.dataIndex] : undefined;
          if (!n) return '';
          return [
            `<b>${escapeHtml(n.tag)}</b> <span style="color:${skin.inkMuted}">${escapeHtml(n.nodeType)}</span>`,
            `链路：#${escapeHtml(n.chainCode)}`,
            `平均：${formatDuration(n.avgDuration)} / 最大：${formatDuration(n.maxDuration)}`,
            `调用：${n.totalCount} 次`
          ].join('<br/>');
        },
        ...tooltipSkin(skin)
      },
      xAxis: { type: 'value', ...axisSkin(skin) },
      yAxis: {
        type: 'category',
        inverse: true,
        data: nodes.map((_, i) => `#${i + 1}`),
        ...axisSkin(skin, false),
        axisLabel: {
          color: skin.inkMuted,
          fontSize: 11,
          formatter: (val: string | number) => {
            const key = String(val);
            const n = nodes[Number(key.slice(1)) - 1];
            return truncate(n ? n.tag : key, 12);
          }
        }
      },
      series: [
        {
          name: '平均耗时',
          type: 'bar',
          barWidth: 8,
          showBackground: true,
          backgroundStyle: { color: 'rgba(120, 120, 128, 0.08)', borderRadius: [0, 4, 4, 0] },
          itemStyle: {
            borderRadius: [0, 4, 4, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: `rgba(${CHART_LINE_RGB}, 0.55)` },
              { offset: 1, color: CHART_LINE }
            ])
          },
          data: nodes.map((n) => n.avgDuration ?? 0)
        }
      ]
    };
  },
  () => props.active
);

watch([() => props.nodes, () => props.active], () => void render());
</script>

<style scoped lang="scss">
.bar-wrap {
  min-height: 300px;
}

.bar-chart {
  width: 100%;
  height: 300px;
}
</style>