<!--
  定时调度 pane（2026-12-02 由 ChainScheduleDialog 弹窗改 tab，kind=schedule，同链路单例）。
  选型依据 docs/databus-workspace-tabs.md §2.3：单链路 cron 配置是「页面级功能」，有表单有状态，
  应进 tab 常驻而非每次弹窗重取；tab 只存 chainId，链路状态/名称由 pane 自取，刷新后可独立恢复。
    - 一个链路一份配置，cron 解释时区、启停、入参、备注都在这里维护；
    - Cron 表达式字段（校验/建议/未来 5 次）自洽在 CronExpressionField，pane 只拿值和保存兜底；
    - 启用仅对已发布链路开放（后端强校验），下线会自动停用，不在前端假装可用。
  入口：资源树链路右键「定时调度」。
-->
<template>
  <div class="sched-pane">
    <header class="sched-pane__head">
      <span class="sched-pane__title">{{ title }}</span>
      <span v-if="chainCode" class="sched-pane__code">#{{ chainCode }}</span>
      <span class="sched-pane__spacer" />
      <span v-if="dirty" class="sched-pane__dirty">有未保存的改动</span>
      <el-tooltip content="停用后不再按 cron 触发；下线链路会自动停用" placement="top" :show-after="200">
        <el-switch
          v-model="form.enabled"
          active-value="1"
          inactive-value="0"
          :disabled="!published && form.enabled !== '1'"
        />
      </el-tooltip>
    </header>

    <div class="sched-pane__scroll">
      <div v-loading="loading" class="db-pane-inner">
        <el-alert
          v-if="!published"
          title="链路未发布：可以先保存配置，但「启用」会被后端拒绝；请先发布链路。"
          type="warning"
          :closable="false"
          show-icon
          style="margin-bottom: 12px"
        />
        <el-alert
          v-else
          title="定时触发走正式执行通道，执行记录来源标记为「定时调度」；错过窗口不补跑，同一链路不并发执行。"
          type="info"
          :closable="false"
          show-icon
          style="margin-bottom: 12px"
        />

        <el-form label-position="top" @submit.prevent>
          <!-- Cron 与时区各占一半：Cron 校验/建议/预览自洽在字段组件里，时区只提交值 -->
          <div class="sched-pane__row">
            <el-form-item label="Cron 表达式" required>
              <CronExpressionField ref="cronFieldRef" v-model="form.cronExpression" :timezone="form.timezone" />
            </el-form-item>

            <el-form-item label="时区">
              <el-select v-model="form.timezone" class="tz-select" filterable allow-create default-first-option>
                <el-option v-for="tz in TIMEZONE_OPTIONS" :key="tz" :label="tz" :value="tz" />
              </el-select>
            </el-form-item>
          </div>

          <el-form-item label="调度入参">
            <JsonCodeEditor
              :model-value="form.inputParams"
              height="200px"
              placeholder='定时执行入参 JSON，作为上下文文档根 $，如 {"flag":true}'
              @update:model-value="form.inputParams = $event"
            />
          </el-form-item>

          <el-form-item label="备注">
            <el-input
              v-model="form.remark"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              placeholder="调度用途说明"
            />
          </el-form-item>

          <el-form-item v-if="schedule.lastResult" label="最近一次">
            <div class="last-info">
              <el-tag :type="resultTagType(schedule.lastResult)" size="small">
                {{ resultLabel(schedule.lastResult) }}
              </el-tag>
              <span v-if="schedule.lastFireTime">计划 {{ formatTime(schedule.lastFireTime) }}</span>
              <span v-if="schedule.lastStartTime">开始 {{ formatTime(schedule.lastStartTime) }}</span>
              <span v-if="schedule.lastRecordId">记录 #{{ schedule.lastRecordId }}</span>
              <span v-if="schedule.nextFireTime">下次 {{ formatTime(schedule.nextFireTime) }}</span>
            </div>
          </el-form-item>
        </el-form>
      </div>
    </div>

    <footer class="sched-pane__footer">
      <span class="hint">配置保存后由后端调度器生效，无需重启。</span>
      <span class="sched-pane__spacer" />
      <el-button type="primary" :loading="saving" @click="handleSave">保存</el-button>
    </footer>
  </div>
</template>

<script setup lang="ts" name="SchedulePane">
import { ElMessage } from 'element-plus';
import { getChain, getChainSchedule, saveChainSchedule } from '@/api/databus/chain';
import type { ChainInputParam, ChainScheduleBo, ChainScheduleVo } from '@/api/databus/chain/types';
import { CHAIN_STATUS } from '@/constants/databus';
import { buildDefaultsJson } from '@/views/databus/editor/input-params';
import JsonCodeEditor from '@/views/databus/editor/components/common/JsonCodeEditor.vue';
import CronExpressionField from '../components/CronExpressionField.vue';
import { usePaneRefresh } from '../composables/usePaneRefresh';

const props = defineProps<{
  /** 链路 id（tab 身份，单链路一份配置） */
  chainId: number | string;
  /** 宿主自增令牌：别处改了同链调度后重取 */
  refreshToken?: number;
}>();

const emit = defineEmits<{
  (e: 'dirty-change', dirty: boolean): void;
}>();

const TIMEZONE_OPTIONS = ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York'];

/** 上次触发结果标签（与后端 ScheduleResultEnum 对齐） */
const RESULT_LABELS: Record<string, string> = {
  RUNNING: '执行中',
  SUCCESS: '成功',
  FAILED: '失败',
  SKIPPED_RUNNING: '跳过 · 上轮未结束',
  SKIPPED_MISFIRE: '跳过 · 错过窗口',
  SKIPPED_DISABLED: '跳过 · 链路不可用',
  SKIPPED_REJECTED: '跳过 · 线程池繁忙'
};

const loading = ref(false);
const saving = ref(false);
const schedule = ref<ChainScheduleVo>({});
const chainName = ref('');
const chainCode = ref('');
const chainStatus = ref('');
const cronFieldRef = ref<InstanceType<typeof CronExpressionField>>();

const form = ref<ChainScheduleBo>({
  cronExpression: '',
  timezone: 'Asia/Shanghai',
  enabled: '0',
  inputParams: '',
  remark: ''
});

const published = computed(() => chainStatus.value === CHAIN_STATUS.ENABLED);
const title = computed(() => (chainName.value ? `定时调度 · ${chainName.value}` : '定时调度'));

/* ---------------- 脏状态：表单快照比对（口径同 ConnectionFormBody） ---------------- */

const dirty = ref(false);
/** null=尚未完成初次基线（加载期间不上报，避免瞬时脏误报） */
let baseline: string | null = null;

function snapshot(): string {
  return JSON.stringify(form.value);
}

function markBaseline() {
  baseline = snapshot();
  dirty.value = false;
  emit('dirty-change', false);
}

watch(snapshot, (val) => {
  if (baseline === null) {
    return;
  }
  const next = val !== baseline && !loading.value;
  if (next !== dirty.value) {
    dirty.value = next;
    emit('dirty-change', next);
  }
});

/* ---------------- 加载 / 预览 / 保存 ---------------- */

/** 拉配置与链路状态（silent=令牌刷新：不挂 loading、不重置已经清空脏态的表单） */
const load = async (silent = false) => {
  if (!silent) {
    loading.value = true;
  }
  try {
    const [scheduleRes, chainRes] = await Promise.all([
      getChainSchedule(props.chainId),
      getChain(props.chainId)
    ]);
    const vo = scheduleRes.data ?? {};
    schedule.value = vo;
    chainName.value = chainRes.data?.chainName ?? '';
    chainCode.value = chainRes.data?.chainCode ?? '';
    chainStatus.value = chainRes.data?.status ?? '';
    form.value = {
      cronExpression: vo.cronExpression ?? '',
      timezone: vo.timezone || 'Asia/Shanghai',
      enabled: vo.enabled === '1' ? '1' : '0',
      inputParams: vo.inputParams ?? '',
      remark: vo.remark ?? ''
    };
    if (!form.value.inputParams) {
      prefillDefaults(chainRes.data?.inputParams);
    }
    await nextTick();
    markBaseline();
  } finally {
    loading.value = false;
  }
};

/** 调度入参为空时，按链路入参登记表默认值预填，避免每次都手写 JSON */
const prefillDefaults = (inputParams?: ChainInputParam[]) => {
  const defaults = buildDefaultsJson(inputParams ?? []);
  if (Object.keys(defaults).length > 0) {
    form.value.inputParams = JSON.stringify(defaults, null, 2);
  }
};

const handleSave = async () => {
  if (!form.value.cronExpression?.trim()) {
    ElMessage.warning('请填写 Cron 表达式');
    return;
  }
  if (!(await cronFieldRef.value?.ensureValid())) {
    ElMessage.error(cronFieldRef.value?.errorText || 'Cron 表达式未通过校验');
    return;
  }
  const inputParams = form.value.inputParams?.trim();
  if (inputParams) {
    try {
      JSON.parse(inputParams);
    } catch {
      ElMessage.error('调度入参不是合法 JSON，请修正后再保存');
      return;
    }
  }
  if (form.value.enabled === '1' && !published.value) {
    ElMessage.warning('链路未发布，不能启用定时调度');
    return;
  }
  saving.value = true;
  try {
    await saveChainSchedule(props.chainId, {
      cronExpression: form.value.cronExpression.trim(),
      timezone: form.value.timezone,
      enabled: form.value.enabled,
      inputParams: inputParams || undefined,
      remark: form.value.remark
    });
    ElMessage.success('定时调度配置已保存');
    markBaseline();
    // 保存后后端会重算下次触发时间，静默回读一次让「最近一次/下次」跟上
    await load(true);
  } finally {
    saving.value = false;
  }
};

const resultLabel = (result?: string) => (result ? RESULT_LABELS[result] ?? result : '');

const resultTagType = (result?: string): 'success' | 'danger' | 'warning' | 'info' => {
  if (result === 'SUCCESS') return 'success';
  if (result === 'FAILED') return 'danger';
  if (result === 'RUNNING') return 'warning';
  return 'info';
};

/**
 * 后端时间列存 UTC 墙钟且序列化不带时区（如 2026-12-02T03:00:00），
 * 展示时按已保存的调度时区换算；时区非法时退回原字符串。
 */
const formatTime = (t?: string | null) => {
  if (!t) return '-';
  const hasZone = t.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(t);
  const date = new Date(hasZone ? t : `${t}Z`);
  if (Number.isNaN(date.getTime())) {
    return t.replace('T', ' ').slice(0, 19);
  }
  try {
    const parts = new Intl.DateTimeFormat('zh-CN', {
      timeZone: schedule.value.timezone || 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(date);
    const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}:${pick('second')}`;
  } catch {
    return date.toLocaleString();
  }
};

onMounted(() => {
  void load();
});

// 令牌刷新：他处改了同一链路的调度则回读；用户有未保存改动时不动，避免吞掉输入
usePaneRefresh(
  props,
  () => {
    if (!dirty.value) {
      void load(true);
    }
  },
  { immediate: false }
);
</script>

<style lang="scss" scoped>
.sched-pane {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.sched-pane__head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--el-border-color-lighter, #ebeef5);
}

.sched-pane__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary, #1d2129);
  white-space: nowrap;
}

.sched-pane__code {
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.sched-pane__spacer {
  flex: 1;
}

.sched-pane__dirty {
  font-size: 12px;
  color: var(--el-color-warning, #e6a23c);
}

.sched-pane__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

/* Cron + 时区各占一半：label 都在上方 */
.sched-pane__row {
  display: flex;
  align-items: flex-start;
  gap: 16px;

  > .el-form-item {
    margin-bottom: 18px;
  }

  > .el-form-item:first-child,
  > .el-form-item:last-child {
    flex: 1 1 0;
    min-width: 0;
  }
}

.sched-pane__footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 24px;
  border-top: 1px solid var(--el-border-color-lighter, #ebeef5);
}

.hint {
  margin-left: 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.tz-select {
  width: 100%;
}

.last-info {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>