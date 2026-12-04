<!--
  监控详情 · 流量与质量：量质趋势 + 链路健康全量。
-->
<template>
  <div class="monitor-tab">
    <el-card shadow="never" class="panel">
      <template #header>
        <div class="panel-head">
          <span class="panel-title">量质趋势</span>
          <span class="panel-sub">窗口内按小时聚合：成功/失败次数（左轴）与成功率（右轴）</span>
        </div>
      </template>
      <MonitorVolumeChart :points="trend" :active="active" />
    </el-card>

    <el-card shadow="never" class="panel">
      <template #header>
        <div class="panel-head">
          <span class="panel-title">链路健康</span>
          <span class="panel-sub">窗口内每个链路的量质速度全景（按调用量倒序，成功率低于 90% 标红）</span>
        </div>
      </template>
      <MonitorChainList :rows="chainHealth" empty-text="窗口内暂无链路执行" />
    </el-card>
  </div>
</template>

<script setup name="MonitorFlowTab" lang="ts">
import type { ChainHealthVo, MonitorTrendPointVo } from '@/api/databus/monitor/types';
import MonitorChainList from './MonitorChainList.vue';
import MonitorVolumeChart from './MonitorVolumeChart.vue';

withDefaults(
  defineProps<{ trend: MonitorTrendPointVo[]; chainHealth: ChainHealthVo[]; active?: boolean }>(),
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