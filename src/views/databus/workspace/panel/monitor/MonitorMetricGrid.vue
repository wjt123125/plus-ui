<!--
  监控指标 8 宫格：一整块玻璃容器，内部用 0.5px 发丝线分割（不是 8 张独立卡片）。
  「告警中」卡可点，直达告警记录；其余为只读数字。
-->
<template>
  <div class="metric-grid db-glass">
    <div
      v-for="card in cards"
      :key="card.key"
      class="metric-card"
      :class="{ 'is-clickable': !!card.onClick }"
      @click="card.onClick?.()"
    >
      <svg
        v-if="card.spark.length > 0"
        class="metric-spark"
        width="60"
        height="24"
        viewBox="0 0 60 24"
        aria-hidden="true"
      >
        <!-- 两点以上画折线；只有单点时只画端点，不伪造趋势 -->
        <polyline
          v-if="card.spark.length > 1"
          :points="sparkPoints(card.spark)"
          fill="none"
          :stroke="card.sparkColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <circle v-else cx="57" cy="12" r="2" :fill="card.sparkColor" />
      </svg>
      <div class="metric-head">
        <span class="metric-label">{{ card.label }}</span>
        <Icon class="metric-icon" :icon="`lucide:${card.icon}`" />
      </div>
      <div class="metric-value" :class="card.valueClass">
        {{ card.value }}
        <span v-if="card.suffix" class="metric-suffix">{{ card.suffix }}</span>
      </div>
      <div class="metric-foot">
        <span class="metric-foot-label">{{ card.deltaLabel ?? '环比' }}</span>
        <span class="metric-delta" :class="card.deltaClass">{{ card.deltaText }}</span>
      </div>
    </div>
  </div>
</template>

<script setup name="MonitorMetricGrid" lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import type { MonitorOverviewVo, MonitorTrendPointVo } from '@/api/databus/monitor/types';
import { formatDuration, formatInt } from './monitorFormat';

const props = withDefaults(
  defineProps<{ overview?: MonitorOverviewVo | null; trend?: MonitorTrendPointVo[] }>(),
  { overview: null, trend: () => [] }
);

const emit = defineEmits<{ (e: 'open-alert'): void }>();

interface MetricCard {
  key: string;
  label: string;
  icon: string;
  value: string;
  suffix: string;
  valueClass: string;
  deltaLabel?: string;
  deltaText: string;
  deltaClass: string;
  /** 趋势小图数据（来自整点聚合序列），少于 2 个点不画 */
  spark: number[];
  /** 小图描边色，跟随指标语义 */
  sparkColor: string;
  onClick?: () => void;
}

/**
 * 趋势小图路径：min-max 归一化铺满 60×24 画布。
 * 只算坐标，颜色与透明度由样式控制。
 */
function sparkPoints(data: number[], w = 60, h = 24): string {
  if (data.length < 2) {
    return '';
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const step = w / (data.length - 1);
  return data
    .map((v, i) => `${(i * step).toFixed(1)},${(h - ((v - min) / range) * h).toFixed(1)}`)
    .join(' ');
}

/**
 * 环比百分比：上一窗口为 0/空时无法计算，返回 null 表示「无对比基准」。
 */
const deltaPercent = (cur?: number | null, prev?: number | null): number | null => {
  if (cur === null || cur === undefined || prev === null || prev === undefined || prev === 0) {
    return null;
  }
  return ((cur - prev) / prev) * 100;
};

/**
 * 环比展示：升/降箭头 + 数值；无基准显示「—」。
 * @param inverse 为 true 时「上升」视为变差（如失败次数、耗时）
 */
const buildDelta = (cur?: number | null, prev?: number | null, inverse = false) => {
  const pct = deltaPercent(cur, prev);
  if (pct === null) {
    return { text: '—', cls: 'delta-flat' };
  }
  const rounded = Math.abs(pct) < 0.05 ? 0 : pct;
  if (rounded === 0) {
    return { text: '持平', cls: 'delta-flat' };
  }
  const up = rounded > 0;
  const better = inverse ? !up : up;
  return {
    text: `${up ? '↑' : '↓'} ${Math.abs(rounded).toFixed(1)}%`,
    cls: better ? 'delta-good' : 'delta-bad'
  };
};

const cards = computed<MetricCard[]>(() => {
  const o = props.overview;
  const trend = props.trend;
  const total = buildDelta(o?.totalCount, o?.prevTotalCount);
  const failed = buildDelta(o?.failedCount, o?.prevFailedCount, true);
  const avg = buildDelta(o?.avgDuration, o?.prevAvgDuration, true);
  const p95 = buildDelta(o?.p95Duration, o?.prevP95Duration, true);
  const p99 = buildDelta(o?.p99Duration, o?.prevP99Duration, true);
  const chains = buildDelta(o?.activeChainCount, o?.prevActiveChainCount);
  // 成功率为百分比绝对差（百分点），不走百分比环比
  const rateCur = o?.successRate != null ? Number(o.successRate) : null;
  const ratePrev = o?.prevSuccessRate != null ? Number(o.prevSuccessRate) : null;
  const rateDelta =
    rateCur != null && ratePrev != null
      ? {
          text: `${rateCur >= ratePrev ? '↑' : '↓'} ${Math.abs(rateCur - ratePrev).toFixed(2)}pp`,
          cls: rateCur >= ratePrev ? 'delta-good' : 'delta-bad'
        }
      : { text: '—', cls: 'delta-flat' };
  const firing = o?.firingAlertCount ?? 0;

  // 各指标的趋势序列（整点聚合，null 视为缺样本剔除，避免把缺失画成 0）
  const series = {
    total: trend.map((p) => p.totalCount),
    rate: trend
      .map((p) => p.successRate)
      .filter((v) => v != null)
      .map((v) => Number(v)),
    failed: trend.map((p) => p.failedCount),
    duration: trend.map((p) => p.avgDuration).filter((v): v is number => v != null),
    p95: trend.map((p) => p.p95Duration).filter((v): v is number => v != null),
    p99: trend.map((p) => p.p99Duration).filter((v): v is number => v != null),
    chains: trend.map((p) => p.chainCount).filter((v): v is number => v != null)
  };

  return [
    {
      key: 'total',
      label: '执行总次数',
      icon: 'chart-line',
      spark: series.total,
      sparkColor: 'var(--db-ink-muted, #8e8e93)',
      value: formatInt(o?.totalCount),
      suffix: '',
      valueClass: '',
      deltaText: total.text,
      deltaClass: total.cls
    },
    {
      key: 'rate',
      label: '成功率',
      icon: 'circle-check',
      spark: series.rate,
      sparkColor: 'var(--db-green, #34c759)',
      value: o?.successRate != null ? Number(o.successRate).toFixed(2) : '—',
      suffix: o?.successRate != null ? '%' : '',
      valueClass: rateCur != null && rateCur < 90 ? 'value-warn' : 'value-good',
      deltaText: rateDelta.text,
      deltaClass: rateDelta.cls
    },
    {
      key: 'failed',
      label: '失败次数',
      icon: 'circle-x',
      spark: series.failed,
      sparkColor: 'var(--db-red, #ff3b30)',
      value: formatInt(o?.failedCount),
      suffix: '',
      valueClass: o && o.failedCount > 0 ? 'value-bad' : '',
      deltaText: failed.text,
      deltaClass: failed.cls
    },
    {
      key: 'duration',
      label: '平均耗时',
      icon: 'timer',
      spark: series.duration,
      sparkColor: 'var(--db-ink-muted, #8e8e93)',
      value: formatDuration(o?.avgDuration),
      suffix: '',
      valueClass: '',
      deltaText: avg.text,
      deltaClass: avg.cls
    },
    {
      key: 'p95',
      label: 'P95 耗时',
      icon: 'gauge',
      spark: series.p95,
      sparkColor: 'var(--db-ink-muted, #8e8e93)',
      value: formatDuration(o?.p95Duration),
      suffix: '',
      valueClass: '',
      deltaText: p95.text,
      deltaClass: p95.cls
    },
    {
      key: 'p99',
      label: 'P99 耗时',
      icon: 'alarm-clock',
      spark: series.p99,
      sparkColor: 'var(--db-ink-muted, #8e8e93)',
      value: formatDuration(o?.p99Duration),
      suffix: '',
      valueClass: '',
      deltaText: p99.text,
      deltaClass: p99.cls
    },
    {
      key: 'chains',
      label: '活跃链路',
      icon: 'link',
      spark: series.chains,
      sparkColor: 'var(--db-gray, #8e8e93)',
      value: formatInt(o?.activeChainCount),
      suffix: '',
      valueClass: '',
      deltaText: chains.text,
      deltaClass: chains.cls
    },
    {
      key: 'firing',
      label: '告警中',
      icon: 'bell',
      spark: [], // 告警数不在整点聚合序列里，无趋势可画
      sparkColor: 'var(--db-red, #ff3b30)',
      value: formatInt(firing),
      suffix: '',
      valueClass: firing > 0 ? 'value-bad' : 'value-good',
      deltaLabel: '实时',
      deltaText: firing > 0 ? '有告警待处理' : '一切正常',
      deltaClass: firing > 0 ? 'delta-bad' : 'delta-flat',
      onClick: () => emit('open-alert')
    }
  ];
});
</script>

<style scoped lang="scss">
/* 指标区：一整块容器，内部用 0.5px 细线分割（不是 8 张独立卡片） */
.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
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
  box-shadow:
    inset 1px 0 0 var(--db-rule, rgba(60, 60, 67, 0.12)),
    inset 0 1px 0 var(--db-rule, rgba(60, 60, 67, 0.12));
}

/* 第一列去掉左线、第一行去掉上线，避免容器边缘出现双线 */
.metric-card:nth-child(4n + 1) {
  box-shadow: inset 0 1px 0 var(--db-rule, rgba(60, 60, 67, 0.12));
}

.metric-card:nth-child(-n + 4) {
  box-shadow: inset 1px 0 0 var(--db-rule, rgba(60, 60, 67, 0.12));
}

/* 窄屏改 2 列时网格线重排：第一列去左线、第一行去上线 */
@media (max-width: 1100px) {
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .metric-card:nth-child(4n + 1) {
    box-shadow:
      inset 1px 0 0 var(--db-rule, rgba(60, 60, 67, 0.12)),
      inset 0 1px 0 var(--db-rule, rgba(60, 60, 67, 0.12));
  }

  .metric-card:nth-child(2n + 1) {
    box-shadow: inset 0 1px 0 var(--db-rule, rgba(60, 60, 67, 0.12));
  }

  .metric-card:nth-child(-n + 2) {
    box-shadow: inset 1px 0 0 var(--db-rule, rgba(60, 60, 67, 0.12));
  }
}

.metric-card.is-clickable {
  cursor: pointer;
}

.metric-card {
  transition:
    transform var(--db-dur-normal, 0.22s) var(--db-spring, cubic-bezier(0.34, 1.56, 0.64, 1)),
    box-shadow var(--db-dur-normal, 0.22s) var(--db-spring, cubic-bezier(0.34, 1.56, 0.64, 1)),
    background-color var(--db-dur-normal, 0.22s) var(--db-ease, ease);
}

/* hover：从整块里浮起来，补回完整圆角 + 大阴影。
   数值取全局「hover 浮起」令牌（_primitives.scss / _tokens.scss），不在这里另立一套；
   本块必须放在上面网格线的 :nth-child 规则与窄屏重排之后，否则同级选择器会把它盖回去。 */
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

/* 趋势小图：右上角，压到 0.4 透明度只做形状提示，不抢数字 */
.metric-spark {
  position: absolute;
  right: var(--db-p-lg, 16px);
  top: 40px;
  opacity: 0.4;
  pointer-events: none;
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

.metric-suffix {
  font-size: 15px;
  font-weight: 500;
  margin-left: 2px;
  color: var(--db-ink-muted, #6e6e73);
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

.delta-good {
  color: var(--db-green, #34c759);
}

.delta-bad {
  color: var(--db-red, #ff3b30);
}

.delta-flat {
  color: var(--db-ink-muted, #6e6e73);
}
</style>