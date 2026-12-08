<template>
  <div
    class="agent-chat__row"
    :class="[`is-${message.role}`, { 'has-revert-card': !!revert }]"
  >
    <!-- 系统行：错误提示、画布更新被丢弃等结论性提示 -->
    <div v-if="message.role === 'system'" class="agent-chat__system" :class="{ 'is-error': isErrorNotice }">
      <span class="agent-chat__system-text">
        <SvgIcon v-if="isErrorNotice" class="agent-chat__system-icon" icon-class="lucide:circle-alert" />
        <span class="agent-chat__system-body">{{ noticeText }}</span>
      </span>
    </div>

    <!-- 用户消息：原样纯文本，不解析 Markdown -->
    <div v-else-if="message.role === 'user'" class="agent-chat__col agent-chat__col--user">
      <div
        class="agent-chat__bubble"
        data-context-type="chat"
        :data-context-anchor="`msg-${message.id}`"
      >
        <!-- 整件资源引用：芯片形态与输入区一致，点击交给宿主跳转资源 -->
        <div v-if="attachments.resources.length" class="agent-chat__refs is-bubble">
          <span
            v-for="c in attachments.resources"
            :key="c.id"
            class="agent-chat__ref"
            :style="{ '--ref-color': refMeta(c.type).color }"
            @mouseenter="onChipHoverEnter(c, $event)"
            @mouseleave="chipHover.leave"
            @click="openResourceDetail(c, $event)"
          >
            <SvgIcon class="agent-chat__ref-icon" :icon-class="refMeta(c.type).icon" />
            <span class="agent-chat__ref-name">{{ c.title }}</span>
            <span v-if="c.note" class="agent-chat__ref-note">· {{ c.note }}</span>
          </span>
        </div>
        <!-- 文件附件：图片 / 文档 / 粘贴文本按块状文件卡排在正文上方，不占上下文序号 -->
        <div v-if="attachments.files.length" class="agent-chat__files is-bubble">
          <AgentFileCard
            v-for="c in attachments.files"
            :key="c.id"
            :item="c"
            @open="(anchor) => emit('open-context', c, anchor)"
            @preview="emit('preview-context', c)"
          />
        </div>
        <!-- 上下文卡与正文同处一行内流：像 span 一样挨着文字，不单独占一行 -->
        <p v-if="text || attachments.excerpts.length" class="agent-chat__text">
          <AgentContextCard
            v-for="(c, ci) in attachments.excerpts"
            :key="c.id"
            :item="c"
            :index="ci + 1"
            class="agent-chat__ctx-inline"
            @open="(anchor) => emit('open-context', c, anchor)"
          />
          <span v-if="text">{{ text }}</span>
        </p>
      </div>
      <MessageActionBar
        v-if="deps"
        :message="message"
        :question="message"
        :reply="reply"
        :last-turn="lastTurn"
        :running="running"
        :deps="deps"
      />
      <!-- 回退影响清单：预检发现有跳过 / 引用时在提问下方就地确认，确认后才落库 -->
      <RevertImpactCard
        v-if="revert"
        class="agent-chat__revert"
        :preview="revert.preview"
        :busy="revert.busy"
        @cancel="emit('revert-cancel')"
        @confirm="emit('revert-confirm')"
      />
    </div>

    <!-- AI 消息：上方是身份行，正文按段渲染。text 段走 Markdown，thinking 折叠，notice 独立成块 -->
    <div v-else class="agent-chat__col">
      <div class="agent-chat__who" :class="{ 'is-streaming': message.status === 'streaming' }">
        <span class="agent-chat__who-spark">
          <SvgIcon class="agent-chat__who-icon" icon-class="lucide:sparkle-filled" />
        </span>
        <span>DB Copilot</span>
        <span v-if="message.status === 'streaming'" class="agent-chat__who-live" aria-hidden="true" />
      </div>
      <div
        class="agent-chat__bubble"
        data-context-type="chat"
        :data-context-anchor="`msg-${message.id}`"
      >
        <template v-for="(seg, i) in message.segments" :key="i">
          <!-- 正文开始后思考就收起：展开的是过程，不是结果 -->
          <ThinkingBlock
            v-if="seg.kind === 'thinking'"
            :text="seg.text"
            :streaming="isLiveThinking(i)"
            @toggle="emit('interact')"
          />
          <!-- 当前阶段：一条可变状态行，进行中白光胶囊，结束后收成一句，可展开看明细 -->
          <AgentStageLine v-else-if="seg.kind === 'stage'" :stage="seg" @toggle="emit('interact')" />
          <!-- 错误：红图标 + 红文案；编号挂在图标上（hover 显示、点击复制），不占第二行 -->
          <div v-else-if="seg.kind === 'error'" class="agent-chat__error">
            <p class="agent-chat__error-text">
              <el-tooltip
                v-if="seg.error.referenceId"
                :content="t('ai.error.referenceCopy', { ref: seg.error.referenceId })"
                placement="top"
                :show-after="200"
              >
                <button
                  type="button"
                  class="agent-chat__error-icon"
                  :aria-label="t('ai.error.reference', { ref: seg.error.referenceId })"
                  @click="copyErrorRef(seg.error)"
                >
                  <SvgIcon icon-class="lucide:circle-alert" />
                </button>
              </el-tooltip>
              <SvgIcon v-else class="agent-chat__error-icon is-static" icon-class="lucide:circle-alert" />
              <span>{{ seg.error.message }}</span>
            </p>
          </div>
          <p v-else-if="seg.kind === 'notice'" class="agent-chat__notice">{{ seg.text }}</p>
          <component
            :is="cardViewOf(seg.card.kind)"
            v-else-if="seg.kind === 'card' && seg.card.cardId !== floatingCardId"
            :card="seg.card"
            :status="seg.status"
            :picked="seg.picked"
            :card-text="seg.cardText"
            :allow-full-access="allowFullAccess"
            :approval-mode="approvalMode"
            :draft-codes="draftCodes"
            @pick="(option, scope) => emit('pick', seg.card.cardId, option, scope)"
            @submit="(actions, text, label) => emit('submit', seg.card.cardId, actions, text, label)"
            @cancel="emit('cancel', seg.card.cardId)"
            @open="emit('open-card', seg.card)"
            @preview="emit('preview-card', seg.card)"
          />
          <MarkdownBlock v-else-if="seg.kind === 'text'" :text="seg.text" />
        </template>
        <!-- 还没吐字时用光标 + 状态词表示「在跑」，避免用户误判为卡死 -->
        <p v-if="message.status === 'streaming' && !hasText" class="agent-chat__text">
          <span class="agent-chat__cursor" />
          <span class="agent-chat__waiting">正在生成</span>
        </p>
      </div>
      <!-- 流式中先不给工具栏：这一条还在写，重试/复制都没有确定的对象 -->
      <MessageActionBar
        v-if="deps && message.status !== 'streaming'"
        :message="message"
        :question="question"
        :reply="message"
        :last-turn="lastTurn"
        :running="running"
        :deps="deps"
      />
    </div>
    <ResourceHoverBubble :controller="chipHover" />
  </div>
</template>

<script setup lang="ts">
/**
 * 单条消息行（系统 / 用户 / AI）。
 *
 * 只负责「把一条 AgentChatMessage 画出来」，不持有会话状态：
 * 卡片回执、回退、打开资源都以事件抛给宿主，普通 AI 会话与执行记录会话共用这一份模板。
 */
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage } from 'element-plus';
import type { AgentCard, AgentCardOption, AgentErrorInfo, AgentRevertPreviewVo } from '@/api/databus/agent/types';
import { cardViewOf } from './agentCardRegistry';
import AgentContextCard from './AgentContextCard.vue';
import AgentFileCard from './AgentFileCard.vue';
import MessageActionBar from './MessageActionBar.vue';
import ThinkingBlock from './ThinkingBlock.vue';
import AgentStageLine from './AgentStageLine.vue';
import RevertImpactCard from './RevertImpactCard.vue';
import ResourceHoverBubble from './ResourceHoverBubble.vue';
import { useResourceHover } from './useResourceHover';
import type { HoverResourceAction } from './useResourceActions';
import MarkdownBlock from './MarkdownBlock.vue';
import { refMeta } from './agentRefTypes';
import { isMediaContext, isResourceContext, type AgentContextItem } from './contextTypes';
import { textOf, type AgentChatMessage } from './useAgentChat';
import type { MessageActionDeps } from './messageActions';

defineOptions({ name: 'AgentMessageRow' });

const props = defineProps<{
  message: AgentChatMessage;
  /** 同一轮的提问（AI 行用） */
  question?: AgentChatMessage;
  /** 同一轮的回复（用户行用） */
  reply?: AgentChatMessage;
  lastTurn?: boolean;
  running?: boolean;
  allowFullAccess?: boolean;
  approvalMode?: string;
  draftCodes?: string[];
  /** 已被浮层接管的卡片 id：消息流里不再重复渲染 */
  floatingCardId?: string;
  /** 消息工具栏依赖；不传则不渲染工具栏 */
  deps?: MessageActionDeps;
  /** 回退确认卡（仅普通 AI 会话使用） */
  revert?: { preview: AgentRevertPreviewVo; busy?: boolean } | null;
}>();

const emit = defineEmits<{
  (e: 'pick', cardId: string, option: AgentCardOption, scope?: string): void;
  (e: 'submit', cardId: string, actions: string[], text: string | undefined, label: string): void;
  (e: 'cancel', cardId: string): void;
  (e: 'open-card', card: AgentCard): void;
  (e: 'preview-card', card: AgentCard): void;
  (e: 'open-context', item: AgentContextItem, anchor?: HTMLElement): void;
  (e: 'preview-context', item: AgentContextItem): void;
  /** 用户主动展开/收起过程块：暂停自动跟随 */
  (e: 'interact'): void;
  (e: 'revert-confirm'): void;
  (e: 'revert-cancel'): void;
}>();

const { t } = useI18n();

/** 历史附件按「资源 / 文件 / 摘录」分流，文件卡不参与上下文序号 */
const attachments = computed(() => {
  const list = props.message.contexts ?? [];
  return {
    resources: list.filter(isResourceContext),
    files: list.filter((c) => !isResourceContext(c) && isMediaContext(c)),
    excerpts: list.filter((c) => !isResourceContext(c) && !isMediaContext(c))
  };
});

const text = computed(() => textOf(props.message));
const hasText = computed(() => text.value.length > 0);
const noticeText = computed(() =>
  props.message.segments
    .filter((s) => s.kind === 'notice')
    .map((s) => (s.kind === 'notice' ? s.text : ''))
    .join('')
);
const isErrorNotice = computed(() =>
  props.message.segments.some((s) => s.kind === 'notice' && s.eventCode === 'error')
);

/** 思考块只有「最后一个 segment 仍是思考」时才在扫光 */
function isLiveThinking(index: number): boolean {
  return props.message.status === 'streaming' && !hasText.value && index === props.message.segments.length - 1;
}

/** 错误图标点击：复制参考编号，供用户发给支持人员 */
async function copyErrorRef(error: AgentErrorInfo): Promise<void> {
  if (!error.referenceId) {
    return;
  }
  try {
    await navigator.clipboard.writeText(error.referenceId);
    ElMessage.success(t('ai.error.copied'));
  } catch {
    ElMessage.warning(t('ai.error.copyFailed'));
  }
}

/* ---------------- 历史消息里的资源芯片：hover 操作卡 ---------------- */

const chipHover = useResourceHover();

/** 资源类型 → 复制按钮文案；未注册类型只说「编码」，不编造中文名 */
const RESOURCE_CODE_LABEL: Record<string, string> = {
  chain: '链路码',
  component: '组件码',
  connector: '连接器码'
};

/** 历史附件 → hover 资源；只有整件资源芯片可操作，文字摘录不挂 */
function chipResourceOf(item: AgentContextItem): HoverResourceAction {
  return {
    type: item.type,
    id: item.payload?.id,
    code: item.payload?.code,
    name: item.title,
    codeLabel: RESOURCE_CODE_LABEL[item.type] ?? '编码',
    connectorType: item.payload?.connectorType,
    connectorVersion: item.payload?.connectorVersion
  };
}

function onChipHoverEnter(item: AgentContextItem, event: MouseEvent): void {
  chipHover.enter(chipResourceOf(item), event);
}

function openResourceDetail(item: AgentContextItem, event: MouseEvent): void {
  chipHover.close();
  emit('open-context', item, event.currentTarget as HTMLElement);
}
</script>

<style scoped lang="scss">
.agent-chat__row {
  display: flex;
  margin-bottom: 12px;
  /* 长会话只渲染视口附近的行，滚动更稳；估高与普通一轮接近，避免滚动条跳动 */
  content-visibility: auto;
  contain-intrinsic-size: auto 140px;

  &.is-user {
    justify-content: flex-end;
  }

  &.is-assistant {
    justify-content: flex-start;
  }
}

/* AI 侧不加底色，靠身份行和位置区分；用户气泡与输入框同一种灰，视觉上是「我说的话」 */
.agent-chat__col {
  min-width: 0;
  max-width: 100%;
}

/* AI 列占满整行：卡片、代码块要和正文同一宽度，不能按内容长短忽宽忽窄 */
.agent-chat__row.is-assistant .agent-chat__col {
  flex: 1 1 auto;
}

/* 用户列：气泡与工具条竖直排布并右对齐，工具条落在气泡下方而不是气泡内 */
.agent-chat__col--user {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  max-width: 86%;
}

/* 回退确认卡要占满整行：临时放开用户列的宽度限制，气泡仍靠右、卡片铺满 */
.agent-chat__row.is-user.has-revert-card .agent-chat__col--user {
  width: 100%;
  max-width: 100%;
}

.agent-chat__revert {
  align-self: stretch;
  width: 100%;
  margin-top: 8px;
}

/* 消息工具栏：整行悬停或键盘聚焦才出现，平时不抢注意力 */
.agent-chat__row .msg-actions {
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--db-dur-fast, 0.14s) var(--db-ease, ease);
}

.agent-chat__row:hover .msg-actions,
.agent-chat__row:focus-within .msg-actions {
  opacity: 1;
  pointer-events: auto;
}

.agent-chat__waiting {
  margin-left: 8px;
  font-size: var(--db-fs-xs, 11px);
  color: var(--db-ink-muted, #6e6e73);
  animation: agent-waiting-pulse 1.4s ease-in-out infinite;
}

@keyframes agent-waiting-pulse {
  0%,
  100% {
    opacity: 0.45;
  }

  50% {
    opacity: 1;
  }
}

/* 身份行：小胶囊托住图标和名字，比纯文字更有「发言人」感 */
.agent-chat__who {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  padding: 3px 9px 3px 7px;
  border-radius: 7px;
  background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  font-size: var(--db-fs-sm, 12px);
  font-weight: 500;
  line-height: 1.6;
  color: var(--db-ink-muted, #6e6e73);
}

/* 星芒外层：动画落在本组件自己的元素上，避免子组件根节点选择器不命中 */
.agent-chat__who-spark {
  position: relative;
  flex: none;
  display: inline-flex;
  transform-origin: 50% 50%;
}

/* 软光晕：径向渐变自然衰减，边界柔和 */
.agent-chat__who-spark::before {
  content: '';
  position: absolute;
  inset: -7px;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(120, 120, 128, 0.26) 0%,
    rgba(120, 120, 128, 0.1) 38%,
    rgba(120, 120, 128, 0) 72%
  );
  opacity: 0;
  transform: scale(0.75);
  pointer-events: none;
  will-change: opacity, transform;
}

.agent-chat__who-icon {
  flex: none;
  font-size: var(--db-fs-md, 13px);
  color: var(--db-blue, #007aff);
}

/* 回复中：胶囊底色微渐变，不加描边 */
.agent-chat__who.is-streaming {
  background: linear-gradient(180deg, rgba(120, 120, 128, 0.07), rgba(120, 120, 128, 0.02));
}

.agent-chat__who.is-streaming .agent-chat__who-spark {
  animation: agent-spark-breathe 1.6s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

.agent-chat__who.is-streaming .agent-chat__who-spark::before {
  animation: agent-spark-halo 1.6s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

/* 缓慢扫过的微光：覆盖整枚胶囊（星芒 + 文字），背景按胶囊圆角裁切 */
.agent-chat__who.is-streaming::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(
    100deg,
    rgba(255, 255, 255, 0) 38%,
    rgba(255, 255, 255, 0.85) 50%,
    rgba(255, 255, 255, 0) 62%
  );
  background-size: 240% 100%;
  background-position: 135% 0;
  mix-blend-mode: screen;
  opacity: 0;
  pointer-events: none;
  animation: agent-who-sweep 3.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

/* 常驻可见的状态点：即使系统关闭动效，也能看出这条正在回复 */
.agent-chat__who-live {
  flex: none;
  width: 5px;
  height: 5px;
  margin-left: 3px;
  border-radius: 50%;
  background: var(--db-accent, #1c1c1e);
  box-shadow: 0 0 6px color-mix(in srgb, var(--db-accent) 45%, transparent);
  animation: agent-live-dot 1.6s ease-in-out infinite;
}

/* 只让透明度起伏，不缩放，避免小圆点抖动出颗粒感 */
@keyframes agent-live-dot {
  0%,
  100% {
    opacity: 0.55;
  }

  50% {
    opacity: 1;
  }
}

/* 轻微呼吸（1 → 1.12），实心小图标不会被拉出像素感 */
@keyframes agent-spark-breathe {
  0%,
  100% {
    opacity: 0.9;
    transform: scale(1);
  }

  50% {
    opacity: 1;
    transform: scale(1.12);
  }
}

@keyframes agent-spark-halo {
  0%,
  100% {
    opacity: 0.25;
    transform: scale(0.8);
  }

  50% {
    opacity: 0.75;
    transform: scale(1.15);
  }
}

/* 3.2s 一轮：前段静默，随后一道微光自右向左扫过整枚胶囊，扫完再静默 */
@keyframes agent-who-sweep {
  0%,
  50% {
    opacity: 0;
    background-position: 135% 0;
  }

  58% {
    opacity: 0.85;
  }

  82% {
    opacity: 0;
    background-position: -45% 0;
  }

  100% {
    opacity: 0;
    background-position: -45% 0;
  }
}

/* 说明：状态指示是“正在回复”的唯一反馈，这里不做 prefers-reduced-motion 关闭，
   否则系统开启“减少动画”时会完全看不到运行状态（仅剩一颗静态蓝点）。 */

.agent-chat__bubble {
  max-width: 86%;
  font-size: 13px;
  line-height: 1.75;
  word-break: break-word;
  color: var(--db-ink, #1c1c1e);

  /* AI 正文占满可用宽度：表格、代码块在窄侧栏里才有横向空间 */
  .agent-chat__col & {
    max-width: 100%;
  }

  .is-user & {
    padding: 9px 12px;
    border-radius: 12px;
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }
}

/* 段内提示（工具事件、能力限制）：比正文更轻，靠色阶和字号区分 */
.agent-chat__notice {
  margin: 0 0 8px;
  font-size: var(--db-fs-xs, 11px);
  line-height: 1.6;
  color: var(--db-ink-muted, #6e6e73);
}

/* 错误段：红图标 + 红文案，行内排版；编号挂在图标上，不占第二行 */
.agent-chat__error {
  margin: 0 0 8px;
}

.agent-chat__error-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.75;
  color: var(--db-red, #ff3b30);
  word-break: break-word;
}

/* 图标与文字同为 13px、同一颜色；盒子高度对齐首行行高，内部居中 */
.agent-chat__error-icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 1.75em;
  margin-right: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 13px;
  vertical-align: top;
  cursor: pointer;
}

/* 悬停底色单独画一个圆，避免 18×行高 的盒子被拉成椭圆 */
.agent-chat__error-icon::before {
  content: '';
  position: absolute;
  inset: 0;
  width: 18px;
  height: 18px;
  margin: auto;
  border-radius: 50%;
  background: transparent;
  transition: background-color 0.15s;
  pointer-events: none;
}

.agent-chat__error-icon:hover::before,
.agent-chat__error-icon:focus-visible::before {
  background: rgba(255, 59, 48, 0.12);
}

.agent-chat__error-icon:focus-visible {
  outline: none;
}

.agent-chat__error-icon.is-static {
  cursor: default;
}

.agent-chat__error-icon.is-static:hover::before {
  background: transparent;
}

.agent-chat__text {
  margin: 0;
  white-space: pre-wrap;
}

/* 流式光标：在当前气泡末尾闪一条竖线 */
.agent-chat__cursor {
  display: inline-block;
  width: 2px;
  height: 13px;
  margin-left: 2px;
  vertical-align: -2px;
  background: var(--el-color-primary);
  animation: agent-cursor-blink 1s steps(1) infinite;
}

@keyframes agent-cursor-blink {
  50% {
    opacity: 0;
  }
}

/* 系统行：左侧细引导线 + 文案，宽度随内容，不做整行填充 */
.agent-chat__system {
  max-width: 100%;
  margin: 8px 0;
  font-size: var(--db-fs-sm, 12px);
  line-height: 1.65;
  color: var(--db-ink-muted, #6e6e73);

  &.is-error {
    color: var(--db-red, #ff3b30);
  }
}

.agent-chat__system-text {
  display: inline-flex;
  align-items: flex-start;
  gap: 6px;
  max-width: 100%;
  padding: 1px 0 1px 10px;
  border-left: 2px solid var(--db-rule, rgba(60, 60, 67, 0.12));
}

.agent-chat__system.is-error .agent-chat__system-text {
  border-left-color: var(--db-red, #ff3b30);
}

.agent-chat__system-icon {
  flex: none;
  margin-top: 2px;
  font-size: 12px;
}

.agent-chat__system-body {
  min-width: 0;
  word-break: break-word;
}

/* 已发消息：卡片与正文同行，靠右外边距和文字隔开，而不是让卡片独占一行 */
.agent-chat__ctx-inline {
  margin-right: 4px;
}

/* 引用卡条：已发气泡里换行铺开，多了往下折，不占横向滚动 */
.agent-chat__refs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* 间距只加在「有正文跟在后面」时，纯引用消息里的卡片才在气泡中垂直居中 */
.agent-chat__refs.is-bubble + .agent-chat__text {
  margin-top: 6px;
}

/* 文件卡条：输入区与气泡共用，空间不够就往下折 */
.agent-chat__files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 气泡里文件卡贴住正文，不再额外占一行 */
.agent-chat__files.is-bubble {
  margin-bottom: 6px;
}

/* 资源芯片与文件卡相邻时补一档间距 */
.agent-chat__refs + .agent-chat__files {
  margin-top: 6px;
}

/* 已发气泡里去掉描边、底色更淡，让正文占主导 */
.agent-chat__refs.is-bubble .agent-chat__ref {
  padding: 0 8px;
  background: color-mix(in srgb, var(--ref-color, var(--db-ink-muted, #6e6e73)) 6%, transparent);
  box-shadow: none;
}

.agent-chat__ref {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  max-width: 190px;
  height: 24px;
  padding: 0 2px 0 8px;
  border-radius: 6px;
  /* 底色与描边都从类型色派生：只有图标与极淡 tint 着色，正文保持中性 */
  background: color-mix(in srgb, var(--ref-color, var(--db-ink-muted, #6e6e73)) 8%, transparent);
  box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--ref-color, var(--db-ink-muted, #6e6e73)) 24%, transparent);
  font-size: 12px;
  line-height: 1;
  color: var(--db-ink-secondary, #3a3a3c);
  cursor: pointer;
  transition:
    background 0.15s,
    box-shadow 0.15s;

  &:hover {
    background: color-mix(in srgb, var(--ref-color, var(--db-ink-muted, #6e6e73)) 14%, transparent);
    box-shadow: inset 0 0 0 0.5px
      color-mix(in srgb, var(--ref-color, var(--db-ink-muted, #6e6e73)) 34%, transparent);
  }
}

/* 气泡里的卡片更淡，hover 同样只往上加一档，不引入描边抢戏 */
.agent-chat__refs.is-bubble .agent-chat__ref:hover {
  background: color-mix(in srgb, var(--ref-color, var(--db-ink-muted, #6e6e73)) 12%, transparent);
  box-shadow: inset 0 0 0 0.5px
    color-mix(in srgb, var(--ref-color, var(--db-ink-muted, #6e6e73)) 30%, transparent);
}

.agent-chat__ref-icon {
  flex: none;
  color: var(--ref-color, var(--db-ink-muted, #6e6e73));
}

.agent-chat__ref-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 资源卡的评论：与标题同一行，标题先让位，评论始终露出开头 */
.agent-chat__ref-note {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 72px;
  overflow: hidden;
  color: var(--db-ink-muted, #6e6e73);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>