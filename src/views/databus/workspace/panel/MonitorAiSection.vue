<!--
  监控大盘 · AI 区块。
  只读小时聚合宽表 databus_metric_ai_hourly：玻璃指标卡 + 模型排行 + AI 小时趋势。
  与 MonitorPane 共用时间窗（hours）与刷新令牌；激活时重取（工作台 tab 保活，非激活不请求）。
  视觉与大盘其它区块同源：指标卡走 metric-grid 发丝线分割，排行榜走 .db-list 行列表，
  不另起 el-table / 独立小卡两套语法。
-->
<template>
  <div class="ai-monitor">
    <!-- 概览数字卡：与大盘指标区同款（一整块玻璃 + 0.5px 细线分割） -->
    <div class="metric-grid db-glass">
      <div v-for="card in cards" :key="card.key" class="metric-card">
        <div class="metric-head">
          <span class="metric-label">{{ card.label }}</span>
          <Icon class="metric-icon" :icon="`lucide:${card.icon}`" />
        </div>
        <div class="metric-value" :class="card.valueClass">{{ card.value }}</div>
        <div class="metric-foot">
          <span class="metric-foot-label">{{ card.footLabel }}</span>
          <span class="metric-delta delta-flat">{{ card.footText }}</span>
        </div>
      </div>
    </div>

    <!-- 模型排行 -->
    <el-card shadow="never" class="panel">
      <template #header>
        <div class="panel-head">
          <span class="panel-title">模型排行</span>
          <span class="panel-sub">窗口内 AI 节点按调用量倒序（成功率低于 90% 标红）</span>
        </div>
      </template>
      <el-empty v-if="!loading && ranking.length === 0" description="窗口内暂无 AI 调用" :image-size="80" />
      <ul v-else-if="ranking.length > 0" class="db-list">
        <li v-for="row in ranking" :key="row.model" class="db-row db-float">
          <Icon
            :icon="isBadRate(row.successRate) ? 'lucide:circle-alert' : 'lucide:circle-check'"
            class="db-row__icon"
            :class="isBadRate(row.successRate) ? 'is-bad' : 'is-ok'"
          />
          <div class="db-row__meta">
            <div class="db-row__line">
              <span class="db-row__name db-mono">{{ row.model }}</span>
              <el-tag size="small" effect="plain" :type="isBadRate(row.successRate) ? 'danger' : 'success'">
                {{ formatRate(row.successRate) }}
              </el-tag>
            </div>
            <div class="db-row__summary">
              调用 <span class="db-mono">{{ formatNum(row.calls) }}</span> · 不合 Schema
              <span class="db-mono" :class="{ 'text-bad': (row.invalidCount ?? 0) > 0 }">
                {{ formatNum(row.invalidCount) }}
              </span>
            </div>
          </div>
          <div class="db-row__aside db-mono">
            <span>平均 {{ formatDuration(row.avgLatencyMs) }}</span>
            <span>Token {{ formatNum(row.totalTokens) }}</span>
          </div>
        </li>
      </ul>
    </el-card>

    <!-- 小时趋势 -->
    <el-card shadow="never" class="panel">
      <template #header>
        <div class="panel-head">
          <span class="panel-title">小时趋势</span>
          <span class="panel-sub">最近 12 个有数据的小时：调用量、成功率与耗时</span>
        </div>
      </template>
      <el-empty v-if="!loading && trend.length === 0" description="窗口内暂无 AI 调用" :image-size="80" />
      <ul v-else-if="trend.length > 0" class="db-list">
        <li v-for="row in recentTrend" :key="row.bucketHour" class="db-row db-float">
          <Icon icon="lucide:clock" class="db-row__icon is-ok" />
          <div class="db-row__meta">
            <div class="db-row__line">
              <span class="db-row__name db-mono">{{ formatHour(row.bucketHour) }}</span>
              <el-tag size="small" effect="plain" :type="isBadRate(row.successRate) ? 'danger' : 'success'">
                {{ formatRate(row.successRate) }}
              </el-tag>
            </div>
            <div class="db-row__summary">
              调用 <span class="db-mono">{{ formatNum(row.calls) }}</span> · Token
              <span class="db-mono">{{ formatNum(row.totalTokens) }}</span>
            </div>
          </div>
          <div class="db-row__aside db-mono">平均 {{ formatDuration(row.avgLatencyMs) }}</div>
        </li>
      </ul>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import { monitorAiOverview, monitorAiRanking, monitorAiTrend } from '@/api/databus/monitor';
import type {
  AiMetricOverviewVo,
  AiMetricTrendPointVo,
  AiModelMetricRankVo
} from '@/api/databus/monitor/types';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import { formatDuration, formatHour, formatRate, isBadRate } from './monitor/monitorFormat';

defineOptions({ name: 'MonitorAiSection' });

useLucideSubset();

const props = withDefaults(
  defineProps<{
    /** 跟随时段选择器的窗口小时数 */
    hours?: number;
    /** 工作台 tab 是否激活（非激活不请求） */
    active?: boolean;
    /** 外部刷新令牌（大盘刷新/手动聚合后自增） */
    refreshToken?: number;
    /** 自动刷新令牌（60s 轮询），命中时静默重取、不闪骨架 */
    autoRefreshToken?: number;
  }>(),
  { hours: 24, active: true, refreshToken: 0, autoRefreshToken: 0 }
);

const loading = ref(false);
const overview = ref<AiMetricOverviewVo | null>(null);
const ranking = ref<AiModelMetricRankVo[]>([]);
const trend = ref<AiMetricTrendPointVo[]>([]);

/** 趋势只展示最近 12 个有数据的小时，避免长窗口把区块撑太高 */
const recentTrend = computed(() => trend.value.slice(-12).reverse());

/** 概览数字卡：与大盘指标卡同结构（标签 + 图标 / 数值 / 底部环比位） */
const cards = computed(() => {
  const o = overview.value;
  const rate = o?.successRate == null ? null : Number(o.successRate);
  return [
    {
      key: 'calls',
      label: '调用次数',
      icon: 'chart-line',
      value: formatNum(o?.calls),
      valueClass: '',
      footLabel: '上一窗口',
      footText: formatNum(o?.prevCalls)
    },
    {
      key: 'rate',
      label: '成功率',
      icon: 'circle-check',
      value: formatRate(o?.successRate),
      valueClass: rate == null ? '' : rate < 90 ? 'value-warn' : 'value-good',
      footLabel: '上一窗口',
      footText: formatRate(o?.prevSuccessRate)
    },
    {
      key: 'invalid',
      label: '不合 Schema',
      icon: 'circle-alert',
      value: formatNum(o?.invalidCount),
      valueClass: (o?.invalidCount ?? 0) > 0 ? 'value-bad' : '',
      footLabel: '失败',
      footText: `${formatNum(o?.errorCount)} 次`
    },
    {
      key: 'latency',
      label: '平均耗时',
      icon: 'timer',
      value: formatDuration(o?.avgLatencyMs),
      valueClass: '',
      footLabel: '活跃模型',
      footText: `${formatNum(o?.activeModelCount)} 个`
    },
    {
      key: 'token',
      label: 'Token',
      icon: 'cpu',
      value: formatNum(o?.totalTokens),
      valueClass: '',
      footLabel: '入 / 出',
      footText: `${formatNum(o?.promptTokens)} / ${formatNum(o?.completionTokens)}`
    }
  ];
});

async function load(silent = false) {
  if (!props.active) {
    return;
  }
  if (!silent) {
    loading.value = true;
  }
  try {
    const [overviewRes, rankingRes, trendRes] = await Promise.all([
      monitorAiOverview(props.hours),
      monitorAiRanking(props.hours, 10),
      monitorAiTrend(props.hours)
    ]);
    overview.value = overviewRes.data ?? null;
    ranking.value = rankingRes.data ?? [];
    trend.value = trendRes.data ?? [];
  } finally {
    loading.value = false;
  }
}

watch(() => [props.hours, props.refreshToken, props.active], () => load(), { immediate: true });

// 全局自动刷新：只静默更新数据，loading 态保持不变
watch(
  () => props.autoRefreshToken,
  (token, prev) => {
    if (token && token !== prev) {
      void load(true);
    }
  }
);

/** 数字卡需要千分位，故不复用大盘的整数直显 formatInt；空值口径一致 */
function formatNum(value?: number | null): string {
  if (value == null) {
    return '—';
  }
  return value.toLocaleString('zh-CN');
}
</script>

<style scoped>
.ai-monitor {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* —— 指标卡：与 MonitorPane 的 metric-grid 同一套语法 —— */
.metric-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0;
  border-radius: var(--db-r-card, 14px);
  box-shadow:
    var(--db-shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.06)),
    inset 0 0 0 0.5px var(--db-rule, rgba(60, 60, 67, 0.12));
}

.metric-card {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  position: relative;
  /* 单行 5 列：只在卡片左侧画细线，第一张不画（顶边由容器自身描边提供） */
  box-shadow: inset 1px 0 0 var(--db-rule, rgba(60, 60, 67, 0.12));
  transition:
    transform var(--db-dur-normal, 0.22s) var(--db-spring, cubic-bezier(0.34, 1.56, 0.64, 1)),
    box-shadow var(--db-dur-normal, 0.22s) var(--db-spring, cubic-bezier(0.34, 1.56, 0.64, 1)),
    background-color var(--db-dur-normal, 0.22s) var(--db-ease, ease);
}

.metric-card:first-child {
  box-shadow: none;
}

/* hover 浮起：与大盘指标卡同档（浮起后补圆角 + 大阴影，不再叠描边） */
.metric-card:hover {
  transform: translateY(var(--db-lift, -2px)) scale(var(--db-zoom, 1.025));
  border-radius: var(--db-r-card, 14px);
  background: var(--db-bg-solid, #fff);
  box-shadow:
    0 0 0 1px var(--db-bg-solid, #fff),
    var(--db-shadow-lg, 0 12px 32px rgba(0, 0, 0, 0.12));
  z-index: 5;
}

.metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.metric-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--db-ink-muted, #6e6e73);
}

.metric-icon {
  font-size: 18px;
  color: var(--db-ink-muted, #6e6e73);
}

.metric-value {
  font-size: 32px;
  font-weight: 700;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--db-ink, #1c1c1e);
  line-height: 1;
}

.value-good {
  color: var(--db-green, #34c759);
}

.value-warn {
  color: var(--db-orange, #ff9500);
}

.value-bad {
  color: var(--db-red, #ff3b30);
}

.metric-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
}

.metric-foot-label {
  color: var(--db-ink-muted, #6e6e73);
}

.metric-delta {
  font-family: var(--db-font-mono, 'JetBrains Mono', 'SF Mono', monospace);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.delta-flat {
  color: var(--db-ink-muted, #6e6e73);
}

/* —— 区块卡片：与大盘 el-card 同款（圆角 + 标题栏） —— */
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

.is-ok {
  color: var(--el-color-success);
}

.is-bad {
  color: var(--el-color-danger);
}

.text-bad {
  color: var(--el-color-danger);
  font-weight: 600;
}

@media (max-width: 1200px) {
  .metric-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  /* 换行后重排网格线：每张卡补上线，第一列只留上线，左上角整张去线 */
  .metric-card {
    box-shadow:
      inset 1px 0 0 var(--db-rule, rgba(60, 60, 67, 0.12)),
      inset 0 1px 0 var(--db-rule, rgba(60, 60, 67, 0.12));
  }

  .metric-card:nth-child(3n + 1) {
    box-shadow: inset 0 1px 0 var(--db-rule, rgba(60, 60, 67, 0.12));
  }

  .metric-card:first-child {
    box-shadow: none;
  }
}
</style>