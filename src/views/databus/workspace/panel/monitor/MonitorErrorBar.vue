<!--
  错误热点 Top 条形图：同指纹归并计数（父级已截前 8）。
-->
<template>
  <div class="bar-wrap">
    <div v-show="hasData" ref="chartEl" class="bar-chart" />
    <el-empty v-if="!hasData" description="暂无错误" :image-size="80" />
  </div>
</template>

<script setup name="MonitorErrorBar" lang="ts">
import { computed, ref, watch } from 'vue';
import * as echarts from 'echarts';
import type { ErrorHotRankVo } from '@/api/databus/monitor/types';
import { axisSkin, chartSkin, tooltipSkin } from './chartSkin';
import { escapeHtml, truncate } from './monitorFormat';
import { useMonitorChart } from './useMonitorChart';

const props = withDefaults(defineProps<{ rows: ErrorHotRankVo[]; active?: boolean }>(), {
  active: true
});

const chartEl = ref<HTMLDivElement>();
const hasData = computed(() => props.rows.length > 0);

const { render } = useMonitorChart(
  chartEl,
  (): echarts.EChartsOption | null => {
    const rows = props.rows;
    if (rows.length === 0 || !chartEl.value) {
      return null;
    }
    const skin = chartSkin(chartEl.value);
    return {
      grid: { left: 8, right: 40, top: 8, bottom: 4, containLabel: true },
      tooltip: {
        trigger: 'item',
        formatter: (p: unknown) => {
          const item = (Array.isArray(p) ? p[0] : p) as { dataIndex?: number } | undefined;
          const r = item && typeof item.dataIndex === 'number' ? rows[item.dataIndex] : undefined;
          if (!r) return '';
          return [
            `<b>${escapeHtml(r.errorFingerprint)}</b>`,
            `链路：#${escapeHtml(r.chainCode)}`,
            `发生：${r.happenCount} 次`
          ].join('<br/>');
        },
        ...tooltipSkin(skin)
      },
      xAxis: { type: 'value', minInterval: 1, ...axisSkin(skin) },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((_, i) => `#${i + 1}`),
        ...axisSkin(skin, false),
        axisLabel: {
          color: skin.inkMuted,
          fontSize: 11,
          formatter: (val: string | number) => {
            const key = String(val);
            const r = rows[Number(key.slice(1)) - 1];
            return truncate(r ? r.errorFingerprint : key, 16);
          }
        }
      },
      series: [
        {
          name: '发生次数',
          type: 'bar',
          barWidth: 8,
          showBackground: true,
          backgroundStyle: { color: 'rgba(120, 120, 128, 0.08)', borderRadius: [0, 4, 4, 0] },
          itemStyle: {
            borderRadius: [0, 4, 4, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: 'rgba(255, 59, 48, 0.55)' },
              { offset: 1, color: '#FF3B30' }
            ])
          },
          data: rows.map((r) => r.happenCount ?? 0)
        }
      ]
    };
  },
  () => props.active
);

watch([() => props.rows, () => props.active], () => void render());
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