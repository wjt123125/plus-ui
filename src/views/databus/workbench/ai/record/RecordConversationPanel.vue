<template>
  <div v-loading="loading" class="record-conv">
    <AgentConversationStream
      ref="streamRef"
      :empty="!items.length && !recordMissing && !error"
      :running="running"
      :follow-ups="followUps"
      :floating-card="floatingCard"
      @pick-suggestion="pickSuggestion"
      @floating-pick="onFloatingPick"
      @floating-submit="onFloatingSubmit"
      @floating-cancel="onFloatingCancel"
    >
      <template #welcome>
        <el-empty description="暂无记录消息" :image-size="72" />
      </template>

      <!-- 记录已清理 / 加载失败：弱化成会话内系统行，不再用告警条打断阅读 -->
      <p v-if="recordMissing" class="record-conv__system">
        <SvgIcon icon-class="lucide:archive" />
        <span>记录已清理，历史问答仍可查看</span>
      </p>
      <p v-if="error" class="record-conv__system is-error">
        <SvgIcon icon-class="lucide:circle-alert" />
        <span>{{ error }}</span>
        <button type="button" class="record-conv__retry" @click="refresh">重试</button>
      </p>

      <template v-for="item in items" :key="itemKey(item)">
        <!-- 系统消息：入参 / 节点 / 出参，同样走气泡 + 代码卡 -->
        <RecordSystemCard
          v-if="item.type === 'system'"
          :item="item"
          @open-file="onSystemFileOpen"
        />

        <!-- 人 / AI：与普通会话同一份消息行模板（只读，工具栏仅留复制） -->
        <AgentMessageRow
          v-else
          :message="item.message"
          :running="running"
          :deps="messageDeps"
          :floating-card-id="floatingCard?.card.cardId"
          @pick="onCardPick"
          @submit="onCardSubmit"
          @cancel="onCardCancel"
          @open-context="openContext"
          @preview-context="onFilePreview"
        />
      </template>

      <p v-if="truncated" class="record-conv__more">
        消息过多，仅展示最近 200 条；完整过程请到执行记录详情查看。
      </p>

      <template #input>
        <AgentChatInput
          v-model:text="text"
          :placeholder="inputPlaceholder"
          :running="running"
          :send-disabled="!canSend"
          :awaiting-first-token="awaitingFirstToken"
          :chips="composerChips"
          :media-contexts="mediaContexts"
          @send="handleSend"
          @stop="handleStop"
          @chip-open="onChipOpen"
          @chip-remove="onChipRemove"
          @file-open="openContext"
          @file-preview="onFilePreview"
          @file-remove="removeContext"
        />
      </template>
    </AgentConversationStream>

    <!-- 附件/摘录详情浮层：与 AI 会话同一个组件，点卡片先冒泡，再由按钮决定打开还是回跳 -->
    <ContextDetailDialog
      :visible="detailVisible"
      :item="detailItem"
      :anchor="detailAnchor"
      :jump-label="detailJumpLabel"
      :show-note="false"
      @update:visible="detailVisible = $event"
      @jump="onDetailJump"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * 记录会话视图（AI 助手栏内的一种会话，不是工作区 tab 正文）。
 *
 * 与普通 AI 会话共用同一套骨架：消息流（AgentConversationStream）、单条消息行
 * （AgentMessageRow）、输入区（AgentChatInput）；这里只负责数据装配与只读策略——
 * 工具栏只保留复制，重试 / 删除 / 回退一律关掉。
 * 数据加载交给 useRecordConversation（timeline + 开场建议），发送/停止/卡片回执复用 useAgentChat。
 */
import { computed, nextTick, ref, watch } from 'vue';
import type { AgentCardOption, AgentFileDescriptorVo } from '@/api/databus/agent/types';
import { DATABUS_CARD_ACTION_CANCEL, DATABUS_CARD_KIND_CHOICE } from '@/constants/databus-common';
import { fileExtFromMime, fileExtFromName, formatFileSize } from '@/views/databus/components/file-meta';
import AgentConversationStream from '../AgentConversationStream.vue';
import AgentMessageRow from '../AgentMessageRow.vue';
import AgentChatInput from '../AgentChatInput.vue';
import ContextDetailDialog from '../ContextDetailDialog.vue';
import type { ComposerChip } from '../AgentComposer.vue';
import { refMeta } from '../agentRefTypes';
import { isMediaContext, isResourceContext, type AgentContextItem } from '../contextTypes';
import { useAgentContext } from '../useAgentContext';
import { agentRefOf, type AgentRefItem } from '../useAgentRefs';
import type { MessageActionDeps } from '../messageActions';
import { useAgentChat } from '../useAgentChat';
import { useRecordConversation } from './useRecordConversation';
import type { RecordTimelineItem } from './useRecordConversation';
import RecordSystemCard from './RecordSystemCard.vue';

/** 与普通会话同一个 placeholder，不为记录会话单设机制 */
const INPUT_PLACEHOLDER = '@ 添加上下文，/ 使用命令和技能';

const MAX_FOLLOW_UPS = 3;

defineOptions({ name: 'RecordConversationPanel' });

const props = defineProps<{
  /** 当前激活的会话 id（宿主只在记录会话时挂载本组件） */
  conversationId: string;
}>();

const emit = defineEmits<{
  (e: 'open-file', file: AgentFileDescriptorVo): void;
  /** 链路 / 组件 / 连接器引用卡：由宿主决定打开哪个 tab，与普通会话同一个出口 */
  (e: 'ref-open', item: AgentRefItem): void;
  /** 会话附件（图片 / 文档）：交宿主在资源查看里打开，不再新开浏览器标签页 */
  (e: 'open-attachment', item: AgentContextItem): void;
}>();

/** 发送/停止/卡片回执与普通会话共用同一套会话桶与落库链路 */
const { answerCardIn, sendIn, stopIn } = useAgentChat();

const { loading, error, running, suggestions, items, truncated, recordMissing, refresh } =
  useRecordConversation(computed(() => props.conversationId));

const text = ref('');
const streamRef = ref<{ toLatest: (smooth?: boolean) => void }>();

const inputPlaceholder = INPUT_PLACEHOLDER;

/** 只读会话：工具栏只留复制；改写类动作全部关掉，回调保留空实现以免破坏注册表契约 */
const messageDeps: MessageActionDeps = {
  canRetry: false,
  canRemove: false,
  canRevert: false,
  canMore: false,
  retryReply: async () => undefined,
  removeTurn: async () => undefined,
  revertTurn: async () => []
};

/**
 * 上下文暂存与 AI 会话共用一份（按会话 id 分桶）：
 * 在记录正文里划字「加入会话」后，摘录会作为 chip 出现在输入区并随追问一起发出。
 */
const { contexts, removeContext, clearContexts } = useAgentContext();
/** 只带上下文、不写正文也能发（纯附件追问） */
const canSend = computed(() => (!!text.value.trim() || contexts.value.length > 0) && !running.value);
const mediaContexts = computed(() => contexts.value.filter(isMediaContext));
const composerChips = computed<ComposerChip[]>(() =>
  contexts.value
    .filter((c) => !isMediaContext(c))
    .map((c, ci) => ({ key: `ctx:${c.id}`, label: `${ci + 1}. ${c.title}`, note: c.note || undefined }))
);

/** 点输入区的上下文 chip：与 AI 会话一致，就地冒详情浮层 */
function onChipOpen({ key, anchor }: { key: string; anchor: HTMLElement }) {
  const context = contexts.value.find((c) => `ctx:${c.id}` === key);
  if (context) {
    openContext(context, anchor);
  }
}

function onChipRemove(key: string) {
  const context = contexts.value.find((c) => `ctx:${c.id}` === key);
  if (context) {
    removeContext(context);
  }
}

/** 详情浮层：点卡片先冒泡，再由底部按钮决定打开文件还是回跳原文 */
const detailVisible = ref(false);
const detailItem = ref<AgentContextItem | null>(null);
const detailAnchor = ref<HTMLElement | null>(null);
/** 执行记录里的运行文件不是会话上下文：用轻量条目复用同一套浮层，跳转时回传原始描述符 */
const detailRecordFile = ref<AgentFileDescriptorVo | null>(null);

function openContext(item: AgentContextItem, anchor?: HTMLElement) {
  detailRecordFile.value = null;
  detailItem.value = item;
  detailAnchor.value = anchor ?? null;
  detailVisible.value = true;
}

/** 系统卡里的文件：带锚点时先冒泡看大小/类型，不带锚点（缩略图）直接打开 */
function onSystemFileOpen(file: AgentFileDescriptorVo, anchor?: HTMLElement) {
  if (!anchor) {
    emit('open-file', file);
    return;
  }
  const image = !!file.mimeType?.startsWith('image/');
  detailRecordFile.value = file;
  detailItem.value = {
    id: `rec-file:${file.fileKey}`,
    kind: 'excerpt',
    type: image ? 'image' : 'document',
    title: file.fileName || file.fileKey,
    preview: [
      fileExtFromName(file.fileName) || fileExtFromMime(file.mimeType),
      file.fileSize ? formatFileSize(file.fileSize) : ''
    ]
      .filter(Boolean)
      .join(' · '),
    fingerprint: `rec-file|${file.fileKey}`
  };
  detailAnchor.value = anchor;
  detailVisible.value = true;
}

const detailJumpLabel = computed(() => {
  const item = detailItem.value;
  if (!item) {
    return '';
  }
  if (detailRecordFile.value) {
    return item.type === 'image' ? '查看原图' : '查看文件';
  }
  if (isResourceContext(item)) {
    return refMeta(item.type).openLabel;
  }
  if ((item.type === 'image' || item.type === 'document') && item.media?.attachmentId) {
    return item.type === 'image' ? '查看原图' : '查看文件';
  }
  return item.source?.anchor ? '跳转到消息' : '';
});

function onDetailJump(text: string) {
  const file = detailRecordFile.value;
  if (file) {
    emit('open-file', file);
    return;
  }
  const item = detailItem.value;
  if (!item) {
    return;
  }
  if (isResourceContext(item)) {
    emit('ref-open', agentRefOf(item));
    return;
  }
  if (item.media?.attachmentId) {
    emit('open-attachment', item);
    return;
  }
  if (item.source) {
    // 与 AI 会话同一个出口：选区浮层负责定位、滚动并只闪选中的那段
    window.dispatchEvent(new CustomEvent('databus:context:reveal', { detail: { ...item.source, text } }));
  }
}

/** 文件卡缩略图：与 AI 会话一样直接看原图，不再多一次冒泡 */
function onFilePreview(item: AgentContextItem) {
  if (item.media?.attachmentId) {
    emit('open-attachment', item);
  }
}

/** 建议问题：回答的追问优先，没有回答时用开场建议；运行中一律收起 */
const followUps = computed(() => {
  if (running.value) {
    return [];
  }
  const last = items.value[items.value.length - 1];
  if (last?.type === 'chat' && last.message.role === 'assistant' && last.message.status !== 'streaming') {
    const list = last.message.followUps?.length ? last.message.followUps : suggestions.value;
    return list.slice(0, MAX_FOLLOW_UPS);
  }
  // 用户已经开口但还没回答时不抢注意力
  return items.value.some((it) => it.type === 'chat') ? [] : suggestions.value.slice(0, MAX_FOLLOW_UPS);
});

/** 待选的选择卡：与普通会话一致，从消息流抽出来整块顶替输入区 */
const floatingCard = computed(() => {
  for (let mi = items.value.length - 1; mi >= 0; mi -= 1) {
    const item = items.value[mi];
    if (item.type !== 'chat') {
      continue;
    }
    const segments = item.message.segments;
    for (let si = segments.length - 1; si >= 0; si -= 1) {
      const seg = segments[si];
      if (seg.kind === 'card' && seg.status === 'pending' && seg.card.kind === DATABUS_CARD_KIND_CHOICE) {
        return seg;
      }
    }
  }
  return null;
});

/** 运行中且还没吐字：输入区按钮显示转圈，提示这次是「等首字」而不是卡住 */
const awaitingFirstToken = computed(() => {
  if (!running.value) {
    return false;
  }
  const last = items.value[items.value.length - 1];
  return (
    last?.type === 'chat' &&
    last.message.role === 'assistant' &&
    !last.message.segments.some((seg) => seg.kind === 'text' && !!seg.text)
  );
});

function itemKey(item: RecordTimelineItem): string {
  return item.type === 'system' ? item.id : item.message.id;
}

/** 新消息进来或刷新完成时贴底：记录会话默认看最新 */
function toLatest() {
  void nextTick(() => streamRef.value?.toLatest());
}

watch(
  () => items.value.length,
  () => toLatest()
);
watch(loading, (value) => {
  if (!value) {
    toLatest();
  }
});

async function sendContent(content: string) {
  const value = content.trim();
  if ((!value && !contexts.value.length) || running.value) {
    return;
  }
  const pending = contexts.value.slice();
  text.value = '';
  clearContexts();
  toLatest();
  await sendIn(props.conversationId, value, pending.length ? pending : undefined);
}

function handleSend() {
  void sendContent(text.value);
}

/** 点建议直接发出去，与普通会话一致 */
function pickSuggestion(content: string) {
  void sendContent(content);
}

async function handleStop() {
  await stopIn(props.conversationId);
}

async function onCardPick(cardId: string, option: AgentCardOption) {
  if (running.value) {
    return;
  }
  await answerCardIn(props.conversationId, cardId, [option.key], option.label);
  toLatest();
}

async function onCardSubmit(
  cardId: string,
  actions: string[],
  value: string | undefined,
  label: string
) {
  if (running.value) {
    return;
  }
  await answerCardIn(props.conversationId, cardId, actions, label, value);
  toLatest();
}

async function onCardCancel(cardId: string) {
  if (running.value) {
    return;
  }
  await answerCardIn(props.conversationId, cardId, [DATABUS_CARD_ACTION_CANCEL], '取消这次选择');
  toLatest();
}

/* 浮层卡片：事件只带选项，卡片 id 从当前浮层取 */
function onFloatingPick(option: AgentCardOption) {
  const cardId = floatingCard.value?.card.cardId;
  if (cardId) {
    void onCardPick(cardId, option);
  }
}

function onFloatingSubmit(actions: string[], value: string | undefined, label: string) {
  const card = floatingCard.value;
  if (card) {
    void onCardSubmit(card.card.cardId, actions, value, label);
  }
}

function onFloatingCancel() {
  const cardId = floatingCard.value?.card.cardId;
  if (cardId) {
    void onCardCancel(cardId);
  }
}
</script>

<style scoped lang="scss">
.record-conv {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--db-bg-elevated);
}

.record-conv__system {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin: 0;
  color: var(--db-text-secondary);
  font-size: 11px;
  line-height: 1.6;

  &.is-error {
    color: var(--el-color-danger);
  }
}

.record-conv__retry {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-color-primary);
  font-size: 11px;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.record-conv__more {
  margin: 0;
  color: var(--db-text-secondary);
  font-size: 11px;
  text-align: center;
}
</style>