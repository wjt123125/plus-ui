<!--
  链路健康行列表：总览取 Top5，详情取全量，同一套行语法（.db-list / .db-row），不另起 el-table。
-->
<template>
  <el-empty v-if="rows.length === 0" :description="emptyText" :image-size="80" />
  <ul v-else class="db-list">
    <li v-for="row in rows" :key="row.chainCode" class="db-row db-float">
      <Icon
        :icon="isBadRate(row.successRate) ? 'lucide:circle-alert' : 'lucide:circle-check'"
        class="db-row__icon health-icon"
        :class="isBadRate(row.successRate) ? 'is-bad' : 'is-ok'"
      />
      <div class="db-row__meta">
        <div class="db-row__line">
          <span class="db-row__name db-mono">#{{ row.chainCode }}</span>
          <el-tag size="small" effect="plain" :type="isBadRate(row.successRate) ? 'danger' : 'success'">
            {{ formatRate(row.successRate) }}
          </el-tag>
        </div>
        <div class="db-row__summary">
          调用 <span class="db-mono">{{ row.totalCount }}</span> · 成功
          <span class="db-mono">{{ row.successCount }}</span> · 失败
          <span class="db-mono" :class="{ 'text-bad': row.failedCount > 0 }">{{ row.failedCount }}</span>
        </div>
      </div>
      <div class="db-row__aside db-mono">
        <span>平均 {{ formatDuration(row.avgDuration) }}</span>
        <span>P95 {{ formatDuration(row.p95Duration) }}</span>
      </div>
    </li>
  </ul>
</template>

<script setup name="MonitorChainList" lang="ts">
import { Icon } from '@iconify/vue';
import type { ChainHealthVo } from '@/api/databus/monitor/types';
import { formatDuration, formatRate, isBadRate } from './monitorFormat';

withDefaults(defineProps<{ rows: ChainHealthVo[]; emptyText?: string }>(), {
  emptyText: '窗口内暂无链路执行'
});
</script>

<style scoped lang="scss">
.health-icon.is-ok {
  color: var(--el-color-success);
}

.health-icon.is-bad {
  color: var(--el-color-danger);
}

.text-bad {
  color: var(--el-color-danger);
  font-weight: 600;
}
</style>