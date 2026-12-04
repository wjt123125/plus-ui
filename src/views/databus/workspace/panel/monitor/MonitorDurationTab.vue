<!--
  监控详情 · 耗时：耗时趋势 + 节点耗时 Top。
-->
<template>
  <div class="monitor-tab">
    <el-card shadow="never" class="panel">
      <template #header>
        <div class="panel-head">
          <span class="panel-title">耗时趋势</span>
          <span class="panel-sub">平均 / P95 / P99（毫秒）；P95/P99 取桶内各链路最劣值</span>
        </div>
      </template>
      <MonitorSpeedChart :points="trend" :active="active" />
    </el-card>

    <el-card shadow="never" class="panel">
      <template #header>
        <div class="panel-head">
          <span class="panel-title">节点耗时 Top</span>
          <span class="panel-sub">平均耗时倒序（前 8）</span>
        </div>
      </template>
      <MonitorNodeBar :nodes="slowNodes" :active="active" />
    </el-card>
  </div>
</template>

<script setup name="MonitorDurationTab" lang="ts">
import type { MonitorTrendPointVo, NodeSlowRankVo } from '@/api/databus/monitor/types';
import MonitorNodeBar from './MonitorNodeBar.vue';
import MonitorSpeedChart from './MonitorSpeedChart.vue';

withDefaults(
  defineProps<{ trend: MonitorTrendPointVo[]; slowNodes: NodeSlowRankVo[]; active?: boolean }>(),
  { active: true }
);
</script>

<style scoped lang="scss">
.monitor-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.panel {
  border-radius: var(--db-r-card, 14px);
}

.panel-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.panel-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--db-ink);
}

.panel-sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>