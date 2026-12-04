<!--
  监控详情 · 错误：链路失败 Top + 错误热点 Top + 实时错误流。
  实时错误流直读原始总账，不等整点聚合。
-->
<template>
  <div class="monitor-tab">
    <div class="rank-grid">
      <el-card shadow="never" class="panel">
        <template #header>
          <div class="panel-head">
            <span class="panel-title">链路失败 Top</span>
            <span class="panel-sub">失败次数倒序</span>
          </div>
        </template>
        <el-empty v-if="chainFailures.length === 0" description="暂无失败链路" :image-size="60" />
        <ul v-else class="db-list">
          <li v-for="row in chainFailures" :key="row.chainCode" class="db-row db-float">
            <Icon icon="lucide:circle-x" class="db-row__icon rank-fail-icon" />
            <div class="db-row__meta">
              <div class="db-row__line">
                <span class="db-row__name db-mono">#{{ row.chainCode }}</span>
              </div>
              <div class="db-row__summary">
                共 <span class="db-mono">{{ row.totalCount }}</span> 次 · 成功率
                <span class="db-mono">{{ formatRate(row.successRate) }}</span>
              </div>
            </div>
            <div class="db-row__aside db-mono">
              <span class="text-bad">失败 {{ row.failedCount }}</span>
            </div>
          </li>
        </ul>
      </el-card>

      <el-card shadow="never" class="panel">
        <template #header>
          <div class="panel-head">
            <span class="panel-title">错误热点 Top</span>
            <span class="panel-sub">同指纹归并计数（前 8）</span>
          </div>
        </template>
        <MonitorErrorBar :rows="hotErrors" :active="active" />
      </el-card>
    </div>

    <el-card shadow="never" class="panel">
      <template #header>
        <div class="panel-head">
          <span class="panel-title">实时错误流</span>
          <span class="panel-sub">最近失败执行（直读总账，不等整点聚合）</span>
        </div>
      </template>
      <el-empty v-if="errorStream.length === 0" description="暂无失败执行" :image-size="80" />
      <ul v-else class="db-list stream-list">
        <li v-for="item in errorStream" :key="String(item.id)" class="db-row db-float">
          <Icon icon="lucide:circle-x" class="db-row__icon stream-icon" />
          <div class="db-row__meta">
            <div class="db-row__line">
              <span class="db-row__name db-mono">#{{ item.chainCode }}</span>
              <el-tag type="danger" size="small" effect="plain">FAILED</el-tag>
              <span class="db-mono stream-time">{{ formatTime(item.startTime) }}</span>
            </div>
            <!-- 行列表风格单行省略，全量错误信息挂 title -->
            <div class="db-row__summary stream-msg" :title="item.errorMsg || undefined">
              {{ item.errorMsg || '（无错误信息）' }}
            </div>
          </div>
          <div class="db-row__aside db-mono">{{ formatDuration(item.duration) }}</div>
        </li>
      </ul>
    </el-card>
  </div>
</template>

<script setup name="MonitorErrorTab" lang="ts">
import { Icon } from '@iconify/vue';
import type { ChainFailureRankVo, ErrorHotRankVo, MonitorErrorStreamVo } from '@/api/databus/monitor/types';
import { formatDuration, formatRate, formatTime } from './monitorFormat';
import MonitorErrorBar from './MonitorErrorBar.vue';

withDefaults(
  defineProps<{
    chainFailures: ChainFailureRankVo[];
    hotErrors: ErrorHotRankVo[];
    errorStream: MonitorErrorStreamVo[];
    active?: boolean;
  }>(),
  { active: true }
);
</script>

<style scoped lang="scss">
.monitor-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rank-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

@media (max-width: 1100px) {
  .rank-grid {
    grid-template-columns: 1fr;
  }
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

.rank-fail-icon,
.stream-icon {
  color: var(--el-color-danger);
}

.text-bad {
  color: var(--el-color-danger);
  font-weight: 600;
}

.db-list.stream-list {
  max-height: 360px;
  overflow: hidden auto;
}

.stream-time {
  font-size: 12px;
  color: var(--db-ink-muted, #6e6e73);
  white-space: nowrap;
}

.db-row__summary.stream-msg {
  color: var(--db-red, #ff3b30);
}
</style>