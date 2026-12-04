<!--
  监控总览 pane（databus-workspace-tabs.md §4.4 瘦身版）。
  只回答「现在健不健康」：8 指标卡 → 异常摘要 → 量质趋势 → 链路健康 Top5。
  深度排查（耗时 / 错误热点 / 实时错误流 / AI）收进 monitor-detail 单例 tab，
  由本页的「查看详情」与异常摘要进入。
  时间窗与刷新令牌来自 useMonitorWindow 单例，与详情共享（改时段两页一起重取）。
  「告警中」卡片点击一律 emit('open-alert')，不自行 router.push。
-->
<template>
  <div class="monitor-pane">
    <div class="monitor-pane__scroll">
      <div class="db-pane-inner">
        <!-- 顶部标题栏 -->
        <div class="page-header">
          <div class="page-title-wrap">
            <h2 class="page-title">监控大盘</h2>
            <p class="page-subtitle">数据每小时汇总一次；刚跑完的链路可点「手动聚合」立即出数。</p>
          </div>
          <div class="header-actions">
            <span v-if="lastUpdatedAt" class="freshness">更新于 {{ formatClock(lastUpdatedAt) }}</span>
            <MonitorWindowBar :disabled="loading" />
            <el-button :loading="loading" @click="bumpRefresh">
              <el-icon><Refresh /></el-icon>
              <span>刷新</span>
            </el-button>
            <el-button
              v-hasPermi="['databus:monitor:aggregate']"
              type="primary"
              :loading="aggregating"
              @click="handleAggregate"
            >
              <el-icon><DataLine /></el-icon>
              <span>手动聚合</span>
            </el-button>
          </div>
        </div>

        <!-- 指标卡片（8 宫格） -->
        <MonitorMetricGrid :overview="overview" :trend="trend" @open-alert="emit('open-alert')" />

        <!-- 异常摘要：一眼看异常规模，点进去看对应域 -->
        <div class="anomaly-strip db-glass">
          <button
            type="button"
            class="anomaly-cell"
            :class="{ 'is-bad': (overview?.firingAlertCount ?? 0) > 0 }"
            @click="emit('open-alert')"
          >
            <span class="anomaly-label">告警中</span>
            <span class="anomaly-value db-mono">{{ formatInt(overview?.firingAlertCount) }}</span>
            <span class="anomaly-hint">去告警记录</span>
          </button>
          <button
            type="button"
            class="anomaly-cell"
            :class="{ 'is-bad': failedChainCount > 0 }"
            @click="emit('open-detail', 'error')"
          >
            <span class="anomaly-label">失败链路</span>
            <span class="anomaly-value db-mono">{{ failedChainCount }}</span>
            <span class="anomaly-hint">查看链路失败 Top</span>
          </button>
          <button
            type="button"
            class="anomaly-cell"
            :class="{ 'is-bad': (overview?.failedCount ?? 0) > 0 }"
            @click="emit('open-detail', 'error')"
          >
            <span class="anomaly-label">失败执行</span>
            <span class="anomaly-value db-mono">{{ formatInt(overview?.failedCount) }}</span>
            <span class="anomaly-hint">查看实时错误流</span>
          </button>
        </div>

        <!-- 合并趋势：请求量 + 成功率双轴 -->
        <el-card shadow="never" class="panel">
          <template #header>
            <div class="panel-head">
              <span class="panel-title">量质趋势</span>
              <span class="panel-sub">窗口内按小时聚合：成功/失败次数（左轴）与成功率（右轴）</span>
              <el-button class="panel-action" link type="primary" size="small" @click="emit('open-detail', 'flow')">
                查看详情
              </el-button>
            </div>
          </template>
          <MonitorVolumeChart :points="trend" :active="active" />
        </el-card>

        <!-- 链路健康 Top5 -->
        <el-card shadow="never" class="panel">
          <template #header>
            <div class="panel-head">
              <span class="panel-title">链路健康 Top5</span>
              <span class="panel-sub">窗口内调用量前 5（成功率低于 90% 标红）</span>
              <el-button class="panel-action" link type="primary" size="small" @click="emit('open-detail', 'flow')">
                查看全部
              </el-button>
            </div>
          </template>
          <MonitorChainList :rows="topChains" empty-text="窗口内暂无链路执行" />
        </el-card>
      </div>
    </div>
  </div>
</template>

<script setup name="MonitorPane" lang="ts">
import { computed, ref, watch } from 'vue';
import { DataLine, Refresh } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import { monitorAggregate, monitorChainHealth, monitorOverview, monitorTrend } from '@/api/databus/monitor';
import type {
  ChainHealthVo,
  MetricAggregateVo,
  MonitorOverviewVo,
  MonitorTrendPointVo
} from '@/api/databus/monitor/types';
import { useLoading } from '@/hooks/async/useLoading';
import {
  useMonitorAutoRefresh,
  useMonitorWindow,
  type MonitorDetailTab
} from '../composables/useMonitorWindow';
import MonitorChainList from './monitor/MonitorChainList.vue';
import MonitorMetricGrid from './monitor/MonitorMetricGrid.vue';
import MonitorVolumeChart from './monitor/MonitorVolumeChart.vue';
import MonitorWindowBar from './monitor/MonitorWindowBar.vue';
import { formatClock, formatInt, formatTime } from './monitor/monitorFormat';

// 离线注入 lucide 子集，避免运行时联网拉图标
useLucideSubset();

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true });

const emit = defineEmits<{ (e: 'open-alert'): void; (e: 'open-detail', tab: MonitorDetailTab): void }>();

const { hours, refreshToken, autoRefreshToken, lastUpdatedAt, markUpdated, bumpRefresh } = useMonitorWindow();
const { loading, withLoading } = useLoading(false);

const overview = ref<MonitorOverviewVo | null>(null);
const trend = ref<MonitorTrendPointVo[]>([]);
const chainHealth = ref<ChainHealthVo[]>([]);

const topChains = computed(() => chainHealth.value.slice(0, 5));
const failedChainCount = computed(() => chainHealth.value.filter((r) => (r.failedCount ?? 0) > 0).length);

const reload = async (silent = false) => {
  const task = async () => {
    const [ovRes, trendRes, healthRes] = await Promise.all([
      monitorOverview(hours.value),
      monitorTrend(hours.value),
      monitorChainHealth(hours.value)
    ]);
    overview.value = ovRes.data ?? null;
    trend.value = trendRes.data ?? [];
    chainHealth.value = healthRes.data ?? [];
    markUpdated();
  };
  // 静默模式（自动刷新）不闪 loading，避免每分钟整盘骨架跳一次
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

// 自动刷新由 useMonitorWindow 的全局调度器驱动（60s 一跳），本页只订阅、静默重取
watch(autoRefreshToken, () => {
  // 手动刷新未结束时丢弃这一跳，避免两批请求叠加
  if (props.active && !loading.value) {
    void reload(true);
  }
});

useMonitorAutoRefresh(() => props.active);

const aggregating = ref(false);

/**
 * 当前整点小时参数（后端按 yyyy-MM-ddTHH:mm:ss 解析后截断到小时）。
 * 手动聚合默认只补上一个完整小时，测试/对数场景要看当前小时必须显式传当前桶；
 * 该桶为部分数据，hh:05 定时任务会用上一小时全量数据幂等覆盖。
 */
const currentHourParam = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00:00`;
};

const handleAggregate = async () => {
  aggregating.value = true;
  try {
    const res = await monitorAggregate(currentHourParam());
    const data: MetricAggregateVo = res.data;
    ElMessage.success(
      `${formatTime(data.statHour).slice(0, 16)} 起的数据已统计（本小时数据每小时第 5 分钟自动重算）：链路 ${data.chainRows} 行 / 节点 ${data.nodeRows} 行 / 错误 ${data.errorRows} 行，耗时 ${data.costMillis} ms`
    );
    // 令牌自增：总览与详情同帧按新数据重取
    bumpRefresh();
  } finally {
    aggregating.value = false;
  }
};
</script>

<style lang="scss" scoped>
/* pane 骨架：吃满宿主高度，滚动收在内层（外层不出现双滚动条） */
.monitor-pane {
  height: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* 透明：底色由工作台面板 .ws-panel 统一铺，pane 再铺一层实色都会截胡玻璃采样 */
  background: transparent;
}

.monitor-pane__scroll {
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

/* 新鲜度提示：自动刷新每跳更新，不用猜数据有多旧 */
.freshness {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

/* 异常摘要：一整块玻璃 + 三格等宽，发丝线分割 */
.anomaly-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-radius: var(--db-r-card, 14px);
  overflow: hidden;
  box-shadow:
    var(--db-shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.06)),
    inset 0 0 0 0.5px var(--db-rule, rgba(60, 60, 67, 0.12));
}

.anomaly-cell {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 12px 16px;
  border: 0;
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  box-shadow: inset 1px 0 0 var(--db-rule, rgba(60, 60, 67, 0.12));
  transition: background-color var(--db-dur-fast, 0.14s) var(--db-ease, ease);

  &:first-child {
    box-shadow: none;
  }

  &:hover {
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }
}

.anomaly-label {
  font-size: 12px;
  color: var(--db-ink-muted, #6e6e73);
}

.anomaly-value {
  font-size: 20px;
  font-weight: 700;
  line-height: 1;
  color: var(--db-ink, #1c1c1e);
  font-variant-numeric: tabular-nums;
}

.anomaly-hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--db-ink-muted, #6e6e73);
  white-space: nowrap;
}

.anomaly-cell.is-bad .anomaly-value {
  color: var(--db-red, #ff3b30);
}

@media (max-width: 720px) {
  .anomaly-strip {
    grid-template-columns: 1fr;
  }

  .anomaly-cell {
    box-shadow: inset 0 1px 0 var(--db-rule, rgba(60, 60, 67, 0.12));

    &:first-child {
      box-shadow: none;
    }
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
  color: var(--db-ink, #1c1c1e);
}

.panel-sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.panel-action {
  margin-left: auto;
}
</style>