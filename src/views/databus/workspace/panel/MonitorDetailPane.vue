<!--
  监控详情 pane（databus-workspace-tabs.md §4.4）：全局单例 tab，key = monitor:detail。
  总览只留「一屏半」的健康摘要，深度排查按四域拆在这里看：
    流量与质量 / 耗时 / 错误 / AI
  时间窗与刷新令牌来自 useMonitorWindow 单例，与总览共享（改时段两页一起重取）。
  AI 域直接复用 MonitorAiSection，不复制一份；其余域由子组件承载，避免再造 1500 行单文件。
-->
<template>
  <div class="monitor-detail">
    <div class="monitor-detail__scroll">
      <div class="db-pane-inner">
        <div class="page-header">
          <div class="page-title-wrap">
            <h2 class="page-title">监控详情</h2>
            <p class="page-subtitle">按「流量与质量 / 耗时 / 错误 / AI」四域拆看；时间窗与总览共享。</p>
          </div>
          <div class="header-actions">
            <span v-if="lastUpdatedAt" class="freshness">更新于 {{ formatClock(lastUpdatedAt) }}</span>
            <MonitorWindowBar :disabled="loading" />
            <el-button :loading="loading" @click="bumpRefresh">
              <el-icon><Refresh /></el-icon>
              <span>刷新</span>
            </el-button>
          </div>
        </div>

        <el-tabs v-model="activeTab" class="db-tabs monitor-detail__tabs">
          <el-tab-pane label="流量与质量" name="flow">
            <MonitorFlowTab :trend="trend" :chain-health="chainHealth" :active="flowActive" />
          </el-tab-pane>
          <el-tab-pane label="耗时" name="duration">
            <MonitorDurationTab :trend="trend" :slow-nodes="slowNodes" :active="durationActive" />
          </el-tab-pane>
          <el-tab-pane label="错误" name="error">
            <MonitorErrorTab
              :chain-failures="ranking.chainFailures"
              :hot-errors="hotErrors"
              :error-stream="errorStream"
              :active="errorActive"
            />
          </el-tab-pane>
          <el-tab-pane label="AI" name="ai">
            <MonitorAiSection
              :hours="hours"
              :refresh-token="refreshToken"
              :auto-refresh-token="autoRefreshToken"
              :active="aiActive"
            />
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>
  </div>
</template>

<script setup name="MonitorDetailPane" lang="ts">
import { computed, ref, watch } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import { monitorChainHealth, monitorErrorStream, monitorRanking, monitorTrend } from '@/api/databus/monitor';
import type {
  ChainHealthVo,
  MonitorErrorStreamVo,
  MonitorRankingVo,
  MonitorTrendPointVo
} from '@/api/databus/monitor/types';
import { useLoading } from '@/hooks/async/useLoading';
import {
  useMonitorAutoRefresh,
  useMonitorWindow,
  type MonitorDetailTab
} from '../composables/useMonitorWindow';
import MonitorAiSection from './MonitorAiSection.vue';
import MonitorWindowBar from './monitor/MonitorWindowBar.vue';
import MonitorFlowTab from './monitor/MonitorFlowTab.vue';
import MonitorDurationTab from './monitor/MonitorDurationTab.vue';
import MonitorErrorTab from './monitor/MonitorErrorTab.vue';
import { formatClock } from './monitor/monitorFormat';

// 离线注入 lucide 子集，避免运行时联网拉图标
useLucideSubset();

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true });

const { hours, refreshToken, autoRefreshToken, lastUpdatedAt, markUpdated, detailTab, bumpRefresh } =
  useMonitorWindow();
const { loading, withLoading } = useLoading(true);

const activeTab = ref<MonitorDetailTab>(detailTab.value);

// 总览入口可深链指定落地页签；单例 tab 复用时跟随外部切换
watch(detailTab, (tab) => {
  activeTab.value = tab;
});

const trend = ref<MonitorTrendPointVo[]>([]);
const chainHealth = ref<ChainHealthVo[]>([]);
const ranking = ref<MonitorRankingVo>({
  hours: 24,
  topN: 10,
  chainFailures: [],
  slowNodes: [],
  hotErrors: []
});
const errorStream = ref<MonitorErrorStreamVo[]>([]);

const slowNodes = computed(() => ranking.value.slowNodes.slice(0, 8));
const hotErrors = computed(() => ranking.value.hotErrors.slice(0, 8));

// 四个域各自的可见性：内部 tab 被 v-show 隐藏时图表拿不到尺寸，必须等可见再渲染
const flowActive = computed(() => props.active && activeTab.value === 'flow');
const durationActive = computed(() => props.active && activeTab.value === 'duration');
const errorActive = computed(() => props.active && activeTab.value === 'error');
const aiActive = computed(() => props.active && activeTab.value === 'ai');

const reload = async (silent = false) => {
  const task = async () => {
    const [trendRes, healthRes, rankRes, streamRes] = await Promise.all([
      monitorTrend(hours.value),
      monitorChainHealth(hours.value),
      monitorRanking(hours.value),
      monitorErrorStream(20)
    ]);
    trend.value = trendRes.data ?? [];
    chainHealth.value = healthRes.data ?? [];
    ranking.value =
      rankRes.data ?? { hours: hours.value, topN: 10, chainFailures: [], slowNodes: [], hotErrors: [] };
    errorStream.value = streamRes.data ?? [];
    markUpdated();
  };
  // 自动刷新静默重取，避免每分钟把详情页骨架闪一次
  if (silent) {
    await task();
  } else {
    await withLoading(task);
  }
};

// 时段 / 刷新令牌 / 激活态任一变化都重取；非激活时跳过，等激活再补
watch(
  () => [hours.value, refreshToken.value, props.active] as const,
  () => {
    if (props.active) {
      void reload();
    }
  },
  { immediate: true }
);

// 自动刷新由全局调度器驱动（60s 一跳），与总览同步
watch(autoRefreshToken, () => {
  // 手动刷新未结束时丢弃这一跳，避免两批请求叠加
  if (props.active && !loading.value) {
    void reload(true);
  }
});

useMonitorAutoRefresh(() => props.active);
</script>

<style lang="scss" scoped>
/* pane 骨架：吃满宿主高度，滚动收在内层（外层不出现双滚动条） */
.monitor-detail {
  height: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: transparent;
}

.monitor-detail__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.page-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.page-title {
  margin: 0;
  font-size: var(--app-font-size-title, 22px);
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--db-ink, #1c1c1e);
}

.page-subtitle {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.header-actions {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  flex: 0 0 auto;
  gap: 12px;
}

/* 新鲜度提示：自动刷新每跳更新 */
.freshness {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.monitor-detail__tabs {
  margin-top: 8px;
}
</style>