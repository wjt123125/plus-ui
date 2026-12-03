<!--
  监控大盘 · AI 区块。
  只读小时聚合宽表 databus_metric_ai_hourly：概览数字卡 + 模型调用排行 + AI 小时趋势简表。
  与 MonitorPane 共用时间窗（hours）与刷新令牌；激活时重取（工作台 tab 保活，非激活不请求）。
-->
<template>
  <el-card shadow="never" class="panel ai-monitor">
    <template #header>
      <div class="panel-head">
        <span class="panel-title">AI 调用</span>
        <span class="panel-sub">窗口内 AI 节点的调用量、可控性（Schema 合规）与耗时；按小时聚合</span>
        <el-button text size="small" :loading="loading" class="ai-monitor__refresh" @click="load">
          <el-icon><Refresh /></el-icon>
          <span>刷新</span>
        </el-button>
      </div>
    </template>

    <div v-loading="loading" class="ai-monitor__body">
      <div class="ai-monitor__cards">
        <div class="ai-monitor__card">
          <div class="ai-monitor__label">调用次数</div>
          <div class="ai-monitor__value">{{ formatNum(overview?.calls) }}</div>
          <div class="ai-monitor__sub">上一窗口 {{ formatNum(overview?.prevCalls) }}</div>
        </div>
        <div class="ai-monitor__card">
          <div class="ai-monitor__label">成功率</div>
          <div class="ai-monitor__value">{{ formatRate(overview?.successRate) }}</div>
          <div class="ai-monitor__sub">上一窗口 {{ formatRate(overview?.prevSuccessRate) }}</div>
        </div>
        <div class="ai-monitor__card">
          <div class="ai-monitor__label">输出不合 Schema</div>
          <div class="ai-monitor__value" :class="{ 'is-warn': (overview?.invalidCount ?? 0) > 0 }">
            {{ formatNum(overview?.invalidCount) }}
          </div>
          <div class="ai-monitor__sub">失败 {{ formatNum(overview?.errorCount) }} 次</div>
        </div>
        <div class="ai-monitor__card">
          <div class="ai-monitor__label">平均耗时</div>
          <div class="ai-monitor__value">{{ formatDuration(overview?.avgLatencyMs) }}</div>
          <div class="ai-monitor__sub">活跃模型 {{ formatNum(overview?.activeModelCount) }} 个</div>
        </div>
        <div class="ai-monitor__card">
          <div class="ai-monitor__label">Token</div>
          <div class="ai-monitor__value">{{ formatNum(overview?.totalTokens) }}</div>
          <div class="ai-monitor__sub">
            入 {{ formatNum(overview?.promptTokens) }} · 出 {{ formatNum(overview?.completionTokens) }}
          </div>
        </div>
      </div>

      <div class="ai-monitor__section-title">模型排行</div>
      <el-empty v-if="!loading && ranking.length === 0" description="窗口内暂无 AI 调用" :image-size="70" />
      <el-table v-else :data="ranking" size="small" class="ai-monitor__table">
        <el-table-column prop="model" label="模型" min-width="160" show-overflow-tooltip />
        <el-table-column label="调用" width="90" align="right">
          <template #default="{ row }">{{ formatNum(row.calls) }}</template>
        </el-table-column>
        <el-table-column label="成功率" width="100" align="right">
          <template #default="{ row }">
            <span :class="{ 'is-warn': isLowRate(row.successRate) }">{{ formatRate(row.successRate) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="不合 Schema" width="110" align="right">
          <template #default="{ row }">
            <span :class="{ 'is-warn': (row.invalidCount ?? 0) > 0 }">{{ formatNum(row.invalidCount) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="平均耗时" width="110" align="right">
          <template #default="{ row }">{{ formatDuration(row.avgLatencyMs) }}</template>
        </el-table-column>
        <el-table-column label="Token" width="110" align="right">
          <template #default="{ row }">{{ formatNum(row.totalTokens) }}</template>
        </el-table-column>
      </el-table>

      <template v-if="trend.length > 0">
        <div class="ai-monitor__section-title">小时趋势</div>
        <el-table :data="recentTrend" size="small" class="ai-monitor__table">
          <el-table-column label="小时" min-width="140">
            <template #default="{ row }">{{ formatHour(row.bucketHour) }}</template>
          </el-table-column>
          <el-table-column label="调用" width="90" align="right">
            <template #default="{ row }">{{ formatNum(row.calls) }}</template>
          </el-table-column>
          <el-table-column label="成功率" width="100" align="right">
            <template #default="{ row }">{{ formatRate(row.successRate) }}</template>
          </el-table-column>
          <el-table-column label="平均耗时" width="110" align="right">
            <template #default="{ row }">{{ formatDuration(row.avgLatencyMs) }}</template>
          </el-table-column>
          <el-table-column label="Token" width="110" align="right">
            <template #default="{ row }">{{ formatNum(row.totalTokens) }}</template>
          </el-table-column>
        </el-table>
      </template>
    </div>
  </el-card>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import { monitorAiOverview, monitorAiRanking, monitorAiTrend } from '@/api/databus/monitor';
import type {
  AiMetricOverviewVo,
  AiMetricTrendPointVo,
  AiModelMetricRankVo
} from '@/api/databus/monitor/types';

defineOptions({ name: 'MonitorAiSection' });

const props = withDefaults(
  defineProps<{
    /** 跟随时段选择器的窗口小时数 */
    hours?: number;
    /** 工作台 tab 是否激活（非激活不请求） */
    active?: boolean;
    /** 外部刷新令牌（大盘刷新/手动聚合后自增） */
    refreshToken?: number;
  }>(),
  { hours: 24, active: true, refreshToken: 0 }
);

const loading = ref(false);
const overview = ref<AiMetricOverviewVo | null>(null);
const ranking = ref<AiModelMetricRankVo[]>([]);
const trend = ref<AiMetricTrendPointVo[]>([]);

/** 趋势只展示最近 12 个有数据的小时，避免长窗口把区块撑太高 */
const recentTrend = computed(() => trend.value.slice(-12).reverse());

async function load() {
  if (!props.active) {
    return;
  }
  loading.value = true;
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

watch(() => [props.hours, props.refreshToken, props.active], load, { immediate: true });

function formatNum(value?: number | null): string {
  if (value == null) {
    return '-';
  }
  return value.toLocaleString('zh-CN');
}

function formatRate(value?: number | string | null): string {
  if (value == null || value === '') {
    return '-';
  }
  return `${Number(value).toFixed(2)}%`;
}

function isLowRate(value?: number | string | null): boolean {
  return value != null && value !== '' && Number(value) < 90;
}

function formatDuration(value?: number | null): string {
  if (value == null) {
    return '-';
  }
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${value} ms`;
}

/** 小时桶只展示 MM-dd HH:00，节省横向空间 */
function formatHour(value?: string): string {
  if (!value) {
    return '-';
  }
  return value.replace('T', ' ').slice(5, 16);
}
</script>

<style scoped>
.ai-monitor__refresh {
  margin-left: auto;
}

.ai-monitor__cards {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.ai-monitor__card {
  padding: 12px 14px;
  background: var(--el-fill-color-lighter);
  border-radius: 8px;
}

.ai-monitor__label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.ai-monitor__value {
  margin-top: 6px;
  font-size: 20px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.ai-monitor__sub {
  margin-top: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.ai-monitor__section-title {
  margin: 16px 0 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.ai-monitor__table {
  width: 100%;
}

.is-warn {
  color: var(--el-color-danger);
}

@media (max-width: 1200px) {
  .ai-monitor__cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>