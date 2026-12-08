<!--
  执行记录正文（会话化）。

  打开一条执行记录即进入「记录会话」：系统消息（执行入参 / 节点过程 / 执行出参）与
  人、AI 的提问回答共用同一条时间线，沿用同一个 conversationId 继续追问。
  tab kind / key 不变（key 仍是记录 id），宿主只感知「打开了一条记录」。

  不轮询：运行中只显示开始时间 + 本地计时 + 手动刷新；切/点 tab 时由 active 触发一次刷新。
  文件统一按 fileKey 路由：exec:{fileId} 走执行文件内容接口，att:{attachmentId} 走附件内容接口。
-->
<template>
  <div class="exec-record">
    <!-- 头部：标题 + 状态 + 运行计时 + 刷新/重跑 -->
    <div class="record-head">
      <div class="record-head__main">
        <SvgIcon class="record-head__icon" icon-class="lucide:message-square-text" />
        <span class="record-head__title" :title="timeline?.title">{{ headerTitle }}</span>
        <el-tag v-if="recordStatus" :type="statusTagType(recordStatus)" effect="light" size="small">
          {{ statusLabel(recordStatus) }}
        </el-tag>
        <span v-if="recordRunning" class="record-head__timer">
          <span class="record-head__pulse" aria-hidden="true" />
          开始 {{ timeText(timeline?.startTime) }} · 已运行 {{ elapsedText }}
        </span>
      </div>
      <div class="record-head__actions">
        <el-button size="small" :loading="refreshing" @click="refresh()">
          <el-icon><RefreshRight /></el-icon>刷新
        </el-button>
        <el-button
          v-hasPermi="['databus:execution:execute']"
          type="primary"
          size="small"
          :loading="rerunning"
          @click="handleRerun"
        >
          <el-icon><RefreshRight /></el-icon>重跑
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="timeline && !timeline.processCollected && !timeline.recordMissing"
      class="record-alert"
      title="该记录为 BASIC 基础档，未采集节点过程；仍可在下方围绕这条记录提问。"
      type="info"
      :closable="false"
      show-icon
    />
    <el-alert
      v-if="loadError"
      class="record-alert"
      :title="loadError"
      type="error"
      :closable="false"
      show-icon
    >
      <template #default>
        <el-button size="small" @click="openConversation(props.recordId, true)">重试</el-button>
      </template>
    </el-alert>

    <!-- 时间线 -->
    <div ref="bodyRef" v-loading="loading" class="record-body">
      <el-empty
        v-if="!loading && !items.length"
        :description="emptyText"
        :image-size="90"
      />
      <template v-for="item in items" :key="item.id">
        <!-- 系统消息：入参 / 节点 / 出参 -->
        <div
          v-if="item.kind === 'system'"
          class="rec-sys"
          :class="[`is-${(item.sourceType || '').toLowerCase()}`, { 'is-open': isExpanded(item) }]"
        >
          <button type="button" class="rec-sys__head" @click="toggle(item)">
            <span class="rec-sys__dot" aria-hidden="true" />
            <SvgIcon class="rec-sys__icon" :icon-class="sysIcon(item.sourceType)" />
            <span class="rec-sys__title">{{ item.title || '执行消息' }}</span>
            <el-tag
              v-if="item.status"
              :type="statusTagType(item.status)"
              effect="light"
              size="small"
            >
              {{ statusLabel(item.status) }}
            </el-tag>
            <span class="rec-sys__time">{{ timeText(item.createTime) }}</span>
            <SvgIcon class="rec-sys__caret" icon-class="lucide:chevron-down" />
          </button>
          <div v-show="isExpanded(item)" class="rec-sys__panel">
            <pre v-if="item.content" class="rec-sys__content">{{ item.content }}</pre>
            <div v-if="item.files?.length" class="rec-files">
              <DbFileCard
                v-for="file in item.files"
                :key="file.fileKey"
                :name="file.fileName || file.fileKey"
                :size="file.fileSize"
                :ext="fileExtFromName(file.fileName) || fileExtFromMime(file.mimeType)"
                :mime-type="file.mimeType"
                :thumb-url="thumbOf(file)"
                @open="onFileOpen(file)"
                @preview="onFileOpen(file)"
              />
            </div>
          </div>
        </div>

        <!-- 系统提示（流式兜底 / 错误行） -->
        <div v-else-if="item.kind === 'notice'" class="rec-notice">{{ item.text }}</div>

        <!-- 用户提问 -->
        <div v-else-if="item.kind === 'human'" class="rec-row is-human">
          <div class="rec-human">
            <p v-if="item.text" class="rec-human__text">{{ item.text }}</p>
            <div v-if="item.files?.length" class="rec-files">
              <DbFileCard
                v-for="file in item.files"
                :key="file.fileKey"
                :name="file.fileName || file.fileKey"
                :size="file.fileSize"
                :ext="fileExtFromName(file.fileName) || fileExtFromMime(file.mimeType)"
                :mime-type="file.mimeType"
                :thumb-url="thumbOf(file)"
                @open="onFileOpen(file)"
                @preview="onFileOpen(file)"
              />
            </div>
            <span class="rec-human__time">{{ timeText(item.createTime) }}</span>
          </div>
        </div>

        <!-- AI 回答 -->
        <div v-else class="rec-row is-ai">
          <div class="rec-ai">
            <div class="rec-ai__who" :class="{ 'is-streaming': item.streaming }">
              <span class="rec-ai__spark">
                <SvgIcon icon-class="lucide:sparkle-filled" />
              </span>
              <span>DB Copilot</span>
              <span v-if="item.streaming" class="rec-ai__live" aria-hidden="true" />
            </div>
            <div class="rec-ai__bubble">
              <MarkdownBlock v-if="!item.segments?.length && item.text" :text="item.text" />
              <template v-else>
                <template v-for="(seg, si) in item.segments || []" :key="si">
                  <ThinkingBlock
                    v-if="seg.kind === 'thinking'"
                    :text="seg.text"
                    :streaming="item.streaming && si === (item.segments?.length ?? 0) - 1"
                  />
                  <AgentStageLine v-else-if="seg.kind === 'stage'" :stage="seg" />
                  <p v-else-if="seg.kind === 'error'" class="rec-ai__error">
                    <SvgIcon icon-class="lucide:circle-alert" />
                    <span>{{ seg.error.message }}</span>
                  </p>
                  <p v-else-if="seg.kind === 'notice'" class="rec-ai__notice">{{ seg.text }}</p>
                  <AgentCardBlock
                    v-else-if="seg.kind === 'card'"
                    :card="seg.card"
                    :status="seg.status"
                    :picked="seg.picked"
                    :card-text="seg.cardText"
                    :draft-codes="[]"
                    @pick="(option, scope) => onCardPick(seg, option, scope)"
                    @submit="(actions, text, label) => onCardSubmit(seg, actions, text, label)"
                    @cancel="onCardCancel(seg)"
                  />
                  <MarkdownBlock v-else-if="seg.kind === 'text'" :text="seg.text" />
                </template>
                <p v-if="item.streaming && !hasAnswerText(item)" class="rec-ai__waiting">
                  <span class="rec-ai__cursor" />
                  <span>正在生成</span>
                </p>
              </template>
            </div>
          </div>
        </div>
      </template>

      <div v-if="timeline?.truncated" class="rec-truncated">仅展示最近 200 条消息</div>
    </div>

    <!-- 追问输入：复用工作台输入框；记录会话固定绑定自己的 conversationId -->
    <div class="record-input">
      <AgentComposer
        v-model:text="draft"
        :chips="[]"
        placeholder="围绕这条记录提问，例如：这次执行为什么失败？"
        @send="handleSend"
      />
      <div class="record-input__bar">
        <span class="record-input__hint">
          {{ running ? 'AI 正在回答…' : 'Enter 发送 · Shift + Enter 换行' }}
        </span>
        <el-button v-if="running" size="small" @click="handleStop">停止</el-button>
        <el-button type="primary" size="small" :disabled="!canSend" @click="handleSend">发送</el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { RefreshRight } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { buildDatabusFileContentUrl } from '@/api/databus/file';
import { rerunExecution } from '@/api/databus/execution';
import type { DatabusExecutionFileVo } from '@/api/databus/execution/types';
import {
  getRecordConversationTimeline,
  openRecordConversation,
  buildAgentAttachmentContentUrl
} from '@/api/databus/agent';
import type {
  AgentConversationTimelineVo,
  AgentFileDescriptorVo,
  AgentTimelineMessageVo
} from '@/api/databus/agent/types';
import { EXECUTION_STATUS } from '@/constants/databus';
import DbFileCard from '@/views/databus/components/DbFileCard.vue';
import { fileExtFromMime, fileExtFromName } from '@/views/databus/components/file-meta';
import AgentComposer from '@/views/databus/workbench/ai/AgentComposer.vue';
import AgentCardBlock from '@/views/databus/workbench/ai/AgentCardBlock.vue';
import AgentStageLine from '@/views/databus/workbench/ai/AgentStageLine.vue';
import MarkdownBlock from '@/views/databus/workbench/ai/MarkdownBlock.vue';
import ThinkingBlock from '@/views/databus/workbench/ai/ThinkingBlock.vue';
import { textOf, useAgentChat, type AgentChatMessage, type AgentSegment } from '@/views/databus/workbench/ai/useAgentChat';
import { usePaneRefresh } from '../composables/usePaneRefresh';

defineOptions({ name: 'ExecutionRecordBody' });

const props = withDefaults(
  defineProps<{
    /** 执行记录 id；空值=尚未选中记录 */
    recordId?: number | string | null;
    /** 宿主切/点 tab 时自增，触发一次时间线刷新 */
    refreshToken?: number;
    /** 当前 tab 是否激活（激活时刷新一次，不轮询） */
    active?: boolean;
  }>(),
  { recordId: null, refreshToken: 0, active: true }
);

const emit = defineEmits<{
  /** 重跑成功：由宿主决定开新记录 tab 还是切内部视图 */
  rerun: [result: unknown];
  /** 打开执行文件预览 */
  openFile: [file: DatabusExecutionFileVo];
}>();

interface RecordItem {
  id: string;
  kind: 'system' | 'human' | 'ai' | 'notice';
  sourceType?: string;
  title?: string;
  content?: string;
  text?: string;
  files?: AgentFileDescriptorVo[];
  collapsed?: boolean;
  status?: string;
  createTime?: string;
  segments?: AgentSegment[];
  streaming?: boolean;
}

const { sendIn, stopIn, answerCardIn, sessionMessages, sessionRunning } = useAgentChat();

const timeline = ref<AgentConversationTimelineVo>();
const conversationId = ref('');
const loading = ref(false);
const refreshing = ref(false);
const rerunning = ref(false);
const loadError = ref('');
const draft = ref('');
const now = ref(Date.now());
const bodyRef = ref<HTMLElement>();
/** 用户手动展开/收起过的系统消息（未动过的按后端 collapsed 默认值） */
const overrides = reactive<Record<string, boolean>>({});

let ticker: ReturnType<typeof setInterval> | null = null;

const headerTitle = computed(() => timeline.value?.title || (props.recordId ? `执行记录 #${props.recordId}` : '执行记录'));

const recordStatus = computed(() => {
  const messages = timeline.value?.messages ?? [];
  const input = messages.find((m) => m.id === `exec:${props.recordId}`) || messages.find((m) => m.sourceType === 'EXECUTION_INPUT');
  const output = messages.find((m) => m.sourceType === 'EXECUTION_OUTPUT');
  return input?.status || output?.status || '';
});

const recordRunning = computed(
  () => !!timeline.value?.running || recordStatus.value === EXECUTION_STATUS.RUNNING
);

const running = computed(() => recordRunning.value || sessionRunning(conversationId.value));

const elapsedText = computed(() => {
  const start = parseTime(timeline.value?.startTime);
  if (!start) {
    return '--:--';
  }
  return formatElapsed(Math.max(0, now.value - start.getTime()));
});

const emptyText = computed(() => {
  if (timeline.value?.recordMissing) {
    return '执行记录不存在或已被清理';
  }
  if (timeline.value && !timeline.value.processCollected) {
    return '该记录未采集过程明细，可直接在下方提问';
  }
  return '暂无会话消息';
});

const liveMessages = computed(() => sessionMessages(conversationId.value));

const items = computed<RecordItem[]>(() => {
  const source = timeline.value?.messages ?? [];
  const list = source.map(toDisplayItem);
  const knownRuns = new Set(
    source.filter((m) => m.role !== 'SYSTEM' && m.runId).map((m) => m.runId as string)
  );
  for (const message of liveMessages.value) {
    // 时间线里已有的历史轮次不重复渲染；只补本次打开后新发起的轮次
    if (message.runId && knownRuns.has(message.runId)) {
      continue;
    }
    list.push(fromChatMessage(message));
  }
  return list;
});

const canSend = computed(
  () => !!conversationId.value && !!draft.value.trim() && !sessionRunning(conversationId.value)
);

watch(
  () => props.recordId,
  (id) => {
    resetState();
    if (id === null || id === undefined || id === '') {
      return;
    }
    void openConversation(id, false);
  },
  { immediate: true }
);

watch(
  () => props.active,
  (active) => {
    if (active && conversationId.value && !loading.value) {
      void loadTimeline(true);
    }
  }
);

watch(recordRunning, (value) => {
  if (value) {
    startTicker();
  } else {
    stopTicker();
  }
});

// 首屏由 recordId 的 immediate watch 取数，这里只承接 refreshToken 变化，避免挂载时重复请求
usePaneRefresh(props, () => refresh(), { immediate: false });

function parseTime(value?: string | null): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function timeText(value?: string | null): string {
  const date = parseTime(value);
  if (!date) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function startTicker() {
  if (ticker) {
    return;
  }
  now.value = Date.now();
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1000);
}

function stopTicker() {
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

onBeforeUnmount(stopTicker);

function resetState() {
  timeline.value = undefined;
  conversationId.value = '';
  loadError.value = '';
  draft.value = '';
  Object.keys(overrides).forEach((key) => delete overrides[key]);
  stopTicker();
}

/** 打开记录会话：先幂等取 conversationId，再拉统一时间线 */
async function openConversation(id: number | string | null | undefined, silent: boolean) {
  if (id === null || id === undefined || id === '') {
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    if (!conversationId.value) {
      const { data } = await openRecordConversation(id);
      conversationId.value = data.conversationId;
    }
    await loadTimeline(silent);
  } catch (error: any) {
    loadError.value = error?.message || '加载记录会话失败';
  } finally {
    loading.value = false;
  }
}

async function loadTimeline(silent: boolean) {
  if (!conversationId.value) {
    return;
  }
  if (!silent) {
    loading.value = true;
  } else {
    refreshing.value = true;
  }
  try {
    const { data } = await getRecordConversationTimeline(conversationId.value);
    timeline.value = data;
    loadError.value = '';
    if (!silent) {
      await nextTick();
      scrollToBottom();
    }
  } catch (error: any) {
    if (!silent) {
      loadError.value = error?.message || '加载记录会话失败';
    }
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

function refresh() {
  if (!conversationId.value) {
    return openConversation(props.recordId, false);
  }
  return loadTimeline(true);
}

function scrollToBottom() {
  const el = bodyRef.value;
  if (el) {
    el.scrollTop = el.scrollHeight;
  }
}

function toDisplayItem(message: AgentTimelineMessageVo): RecordItem {
  if (message.role === 'SYSTEM') {
    return {
      id: message.id,
      kind: 'system',
      sourceType: message.sourceType,
      title: message.title,
      content: message.content,
      files: message.files,
      collapsed: message.collapsed,
      status: message.status,
      createTime: message.createTime
    };
  }
  if (message.role === 'HUMAN') {
    return {
      id: message.id,
      kind: 'human',
      text: message.content,
      files: message.files,
      createTime: message.createTime
    };
  }
  return {
    id: message.id,
    kind: 'ai',
    text: message.content,
    createTime: message.createTime
  };
}

function fromChatMessage(message: AgentChatMessage): RecordItem {
  if (message.role === 'system') {
    return {
      id: message.id,
      kind: 'notice',
      text: message.segments
        .map((seg) => (seg.kind === 'notice' || seg.kind === 'text' ? seg.text : ''))
        .join('')
    };
  }
  if (message.role === 'user') {
    return {
      id: message.id,
      kind: 'human',
      text: textOf(message),
      files: message.contexts
        ?.filter((item) => !!item.media?.attachmentId)
        .map((item) => ({
          fileKey: `att:${item.media!.attachmentId}`,
          attachmentId: item.media!.attachmentId,
          fileName: item.title,
          mimeType: item.media?.mimeType,
          fileSize: item.media?.size
        }))
    };
  }
  return {
    id: message.id,
    kind: 'ai',
    segments: message.segments,
    streaming: message.status === 'streaming'
  };
}

function hasAnswerText(item: RecordItem): boolean {
  return !!item.segments?.some((seg) => (seg.kind === 'text' && seg.text) || seg.kind === 'thinking' || seg.kind === 'stage');
}

function isExpanded(item: RecordItem): boolean {
  return overrides[item.id] ?? !item.collapsed;
}

function toggle(item: RecordItem) {
  overrides[item.id] = !isExpanded(item);
}

function sysIcon(sourceType?: string): string {
  if (sourceType === 'EXECUTION_INPUT') {
    return 'lucide:log-in';
  }
  if (sourceType === 'EXECUTION_OUTPUT') {
    return 'lucide:log-out';
  }
  return 'lucide:boxes';
}

function statusLabel(status?: string): string {
  switch (status) {
    case EXECUTION_STATUS.RUNNING:
      return '运行中';
    case EXECUTION_STATUS.SUCCESS:
      return '成功';
    case EXECUTION_STATUS.FAILED:
      return '失败';
    default:
      return status || '-';
  }
}

function statusTagType(status?: string): 'success' | 'danger' | 'warning' | 'info' {
  switch (status) {
    case EXECUTION_STATUS.SUCCESS:
      return 'success';
    case EXECUTION_STATUS.FAILED:
      return 'danger';
    case EXECUTION_STATUS.RUNNING:
      return 'warning';
    default:
      return 'info';
  }
}

function thumbOf(file: AgentFileDescriptorVo): string | undefined {
  if (!file.mimeType?.startsWith('image/')) {
    return undefined;
  }
  if (file.fileId) {
    return buildDatabusFileContentUrl(file.fileId);
  }
  if (file.attachmentId) {
    return buildAgentAttachmentContentUrl(file.attachmentId);
  }
  return undefined;
}

/** 统一文件卡：按 fileKey 路由到执行文件预览或附件内容 */
function onFileOpen(file: AgentFileDescriptorVo) {
  if (file.fileId) {
    emit('openFile', {
      fileId: file.fileId,
      fileName: file.fileName,
      mimeType: file.mimeType
    } as DatabusExecutionFileVo);
    return;
  }
  if (file.attachmentId) {
    window.open(buildAgentAttachmentContentUrl(file.attachmentId), '_blank');
  }
}

async function handleSend() {
  const text = draft.value.trim();
  if (!text || !conversationId.value || sessionRunning(conversationId.value)) {
    return;
  }
  draft.value = '';
  await sendIn(conversationId.value, text);
  await nextTick();
  scrollToBottom();
}

async function handleStop() {
  if (conversationId.value) {
    await stopIn(conversationId.value);
  }
}

async function handleRerun() {
  if (!props.recordId) {
    return;
  }
  rerunning.value = true;
  try {
    const { data } = await rerunExecution(props.recordId);
    // 提示与「切到新记录」由宿主统一处理，这里只上报结果
    emit('rerun', data);
  } catch (error: any) {
    ElMessage.error(error?.message || '重跑失败');
  } finally {
    rerunning.value = false;
  }
}

function onCardPick(segment: Extract<AgentSegment, { kind: 'card' }>, option: any, _scope?: string) {
  if (!conversationId.value || segment.status !== 'pending') {
    return;
  }
  void answerCardIn(conversationId.value, segment.card.cardId, [option.key], option.label || option.key);
}

function onCardSubmit(
  segment: Extract<AgentSegment, { kind: 'card' }>,
  actions: string[],
  text: string | undefined,
  label: string
) {
  if (!conversationId.value || segment.status !== 'pending') {
    return;
  }
  void answerCardIn(conversationId.value, segment.card.cardId, actions, label, text);
}

function onCardCancel(segment: Extract<AgentSegment, { kind: 'card' }>) {
  if (!conversationId.value || segment.status !== 'pending') {
    return;
  }
  void answerCardIn(conversationId.value, segment.card.cardId, ['keep'], '保持不变');
}
</script>

<style scoped lang="scss">
.exec-record {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--el-bg-color);
}

.record-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  flex: none;
}

.record-head__main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.record-head__icon {
  color: var(--el-color-primary);
  font-size: 16px;
}

.record-head__title {
  font-weight: 600;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-head__timer {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;
}

.record-head__pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--el-color-warning);
  box-shadow: 0 0 0 0 var(--el-color-warning);
  animation: rec-pulse 1.6s infinite;
}

@keyframes rec-pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(230 162 60 / 45%);
  }
  70% {
    box-shadow: 0 0 0 6px rgb(230 162 60 / 0%);
  }
  100% {
    box-shadow: 0 0 0 0 rgb(230 162 60 / 0%);
  }
}

.record-head__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.record-alert {
  margin: 8px 16px 0;
  flex: none;
}

.record-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* 系统消息 */
.rec-sys {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: var(--el-fill-color-lighter);
  overflow: hidden;
}

.rec-sys__head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  background: transparent;
  cursor: pointer;
  text-align: left;
  color: var(--el-text-color-primary);
}

.rec-sys__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
  background: var(--el-color-info);
}

.rec-sys.is-execution_input .rec-sys__dot {
  background: var(--el-color-primary);
}

.rec-sys.is-execution_node .rec-sys__dot {
  background: var(--el-color-success);
}

.rec-sys.is-execution_output .rec-sys__dot {
  background: var(--el-color-warning);
}

.rec-sys__icon {
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

.rec-sys__title {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rec-sys__time {
  margin-left: auto;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;
}

.rec-sys__caret {
  font-size: 14px;
  color: var(--el-text-color-secondary);
  transition: transform 0.2s ease;
}

.rec-sys.is-open .rec-sys__caret {
  transform: rotate(180deg);
}

.rec-sys__panel {
  padding: 0 10px 10px;
}

.rec-sys__content {
  margin: 0;
  padding: 10px;
  max-height: 360px;
  overflow: auto;
  border-radius: 8px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  font-family: var(--el-font-family-mono);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.rec-files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

/* 人 / AI 行 */
.rec-row {
  display: flex;
}

.rec-row.is-human {
  justify-content: flex-end;
}

.rec-human {
  max-width: min(760px, 82%);
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--el-color-primary-light-9);
  border: 1px solid var(--el-color-primary-light-7);
}

.rec-human__text {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--el-text-color-primary);
}

.rec-human__time {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.rec-ai {
  max-width: min(800px, 88%);
}

.rec-ai__who {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.rec-ai__spark {
  display: inline-flex;
  color: var(--el-color-primary);
}

.rec-ai__live {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--el-color-primary);
  animation: rec-blink 1s infinite;
}

@keyframes rec-blink {
  0%,
  100% {
    opacity: 0.25;
  }
  50% {
    opacity: 1;
  }
}

.rec-ai__bubble {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  font-size: 13px;
  line-height: 1.7;
}

.rec-ai__error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--el-color-danger);
}

.rec-ai__notice {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.rec-ai__waiting {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.rec-ai__cursor {
  width: 6px;
  height: 14px;
  background: var(--el-color-primary);
  animation: rec-blink 1s infinite;
}

.rec-notice {
  align-self: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-light);
  border-radius: 999px;
  padding: 4px 12px;
}

.rec-truncated {
  align-self: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

/* 输入区 */
.record-input {
  flex: none;
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 10px 16px 12px;
}

.record-input__bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.record-input__hint {
  margin-right: auto;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>