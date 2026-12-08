<template>
  <div class="agent-chat">
    <div ref="bodyRef" class="agent-chat__body">
      <!-- 空态：欢迎块由宿主决定（普通会话是产品介绍，记录会话是空提示） -->
      <slot v-if="empty" name="welcome" />

      <slot />

      <!-- 追问建议：贴在最后一条回答末尾，点一下直接发送；内容由宿主决定，空则不渲染 -->
      <div v-if="followUps?.length" class="agent-chat__followups">
        <button
          v-for="s in followUps"
          :key="s"
          type="button"
          class="agent-chat__pill"
          @click="emit('pick-suggestion', s)"
        >
          <span class="agent-chat__pill-text">{{ s }}</span>
          <span class="agent-chat__pill-arrow">↗</span>
        </button>
      </div>
    </div>

    <!-- 悬浮选择卡：待选的选择卡整块顶替输入区，选完/取消后才把输入框还回来 -->
    <div v-if="floatingCard" class="agent-chat__ask">
      <component
        :is="cardViewOf(floatingCard.card.kind)"
        :card="floatingCard.card"
        :status="floatingCard.status"
        :picked="floatingCard.picked"
        :card-text="floatingCard.cardText"
        :allow-full-access="allowFullAccess"
        :approval-mode="approvalMode"
        :draft-codes="draftCodes"
        auto-focus
        @pick="(option, scope) => emit('floating-pick', option, scope)"
        @submit="(actions, text, label) => emit('floating-submit', actions, text, label)"
        @cancel="emit('floating-cancel')"
      />
    </div>

    <!-- 输入区：上层玻璃输入卡，下层玻璃配置卡；有待选卡片时整块收起 -->
    <div
      v-else
      class="agent-chat__input"
      :class="{ 'is-running': running, 'has-dock': hasDock }"
    >
      <!--
        「回到最新」：只有用户自己上滑（或主动折叠内容）暂停跟随时才出现。
        浮在输入区上方，出现/消失不改变消息区高度，避免它自己又触发一次滚动。
      -->
      <Transition name="agent-chat-latest">
        <button
          v-if="!following"
          type="button"
          class="agent-chat__latest"
          :class="{ 'is-fresh': hasNew, 'is-flowing': running }"
          @click="toLatest(!running)"
        >
          <span class="agent-chat__latest-arrow" aria-hidden="true">
            <span class="agent-chat__latest-queue">
              <SvgIcon icon-class="lucide:arrow-down" />
              <SvgIcon icon-class="lucide:arrow-down" />
              <SvgIcon icon-class="lucide:arrow-down" />
            </span>
          </span>
          <span class="agent-chat__latest-text">{{ hasNew ? '有新内容，回到最新' : '回到最新' }}</span>
        </button>
      </Transition>
      <slot name="input" />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 会话消息流骨架：滚动贴底、空态、追问建议、待选卡片浮层、输入区容器。
 *
 * 消息行本身由宿主放进默认插槽（两边共用 AgentMessageRow），
 * 输入区由宿主放进 input 插槽（两边共用 AgentChatInput），这里只统一外层行为。
 */
import { ref } from 'vue';
import type { AgentCardOption } from '@/api/databus/agent/types';
import type { AgentSegment } from './useAgentChat';
import { cardViewOf } from './agentCardRegistry';
import { useStickToBottom } from '@/hooks/scroll/useStickToBottom';

defineOptions({ name: 'AgentConversationStream' });

type AgentCardSegment = Extract<AgentSegment, { kind: 'card' }>;

const props = defineProps<{
  /** 无任何内容时展示欢迎插槽 */
  empty?: boolean;
  running?: boolean;
  /** 已由宿主判定该显示的追问建议 */
  followUps?: string[];
  /** 需要整块顶替输入区的待选卡片 */
  floatingCard?: AgentCardSegment | null;
  allowFullAccess?: boolean;
  approvalMode?: string;
  draftCodes?: string[];
  /** 输入区下方是否还有配置卡（决定底部留白） */
  hasDock?: boolean;
}>();

const emit = defineEmits<{
  (e: 'pick-suggestion', text: string): void;
  (e: 'floating-pick', option: AgentCardOption, scope?: string): void;
  (e: 'floating-submit', actions: string[], text: string | undefined, label: string): void;
  (e: 'floating-cancel'): void;
}>();

const bodyRef = ref<HTMLElement>();
const { following, hasNew, toLatest, pause } = useStickToBottom(bodyRef);

defineExpose({ toLatest, pause });
</script>

<style scoped lang="scss">
.agent-chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--db-bg-elevated);
}

.agent-chat__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;

  /*
   * 滚动行为全部交给 useStickToBottom：
   * - scroll-behavior 必须是 auto，平滑动画会被流式批次反复重定向，只会更抖；
   * - overflow-anchor 保持 auto：暂停跟随时由浏览器锚定保住阅读位置（思考块收起也不会跳）；
   * - scrollbar-gutter 预留滚动条宽度，首次出现滚动条时正文不会因重排而抖一下。
   */
  scroll-behavior: auto;
  overflow-anchor: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-thumb {
    border-radius: 3px;
    background: rgba(60, 60, 67, 0.16);
  }

  &::-webkit-scrollbar-thumb:hover {
    background: rgba(60, 60, 67, 0.3);
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }
}

/* 悬浮选择卡：待选时整块顶替输入区，白底大圆角 + 大投影，不做成消息流里的一段 */
.agent-chat__ask {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
  max-height: 100%;
  margin: 0 12px 12px;
  padding: 14px 14px 12px;
  overflow-y: auto;
  border-radius: 16px;
  background: var(--db-bg-solid, #fff);
  box-shadow:
    0 14px 36px rgba(0, 0, 0, 0.14),
    0 2px 8px rgba(0, 0, 0, 0.06);
  animation: agent-chat-ask-in 0.18s ease-out;
}

/* 卡片自带外边距，浮层里由容器控制留白 */
.agent-chat__ask :deep(.agent-card) {
  margin: 0;
}

@keyframes agent-chat-ask-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.agent-chat__input {
  position: relative;
  flex-shrink: 0;
  /* 左右 12px 是两张卡共用的缩进；没有配置卡时不预留底部露头 */
  padding: 8px 12px;
  /* 运行时上卡滑下去盖住配置卡：底衬一起收掉 34px，输入卡像牌一样落到栏底 */
  transition: padding-bottom 0.22s cubic-bezier(0.4, 0, 0.2, 1);
}

/* 有配置卡：底部 8px 外边距 + 34px 给下层露头 */
.agent-chat__input.has-dock {
  padding-bottom: 42px;
}

/* 运行中：只留单层输入卡，沉到栏底（配置卡不参与本轮，不再占位） */
.agent-chat__input.has-dock.is-running {
  padding-bottom: 8px;
}

/* 「回到最新」：浮在输入区上沿，不参与消息区布局，出现/消失不会再次触发滚动 */
.agent-chat__latest {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 6px);
  z-index: 1;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 3px 10px 3px 3px;
  /* 与选区评论气泡（.ctx-bubble / .ctx-act）同一套：白底 + 1px 浅边 + 柔和大投影 */
  border: 1px solid var(--el-border-color-lighter, #ebeef5);
  border-radius: 999px;
  background: var(--el-bg-color-overlay, #fff);
  box-shadow: var(--el-box-shadow-light, 0 6px 24px rgba(0, 0, 0, 0.12));
  line-height: 1;
  white-space: nowrap;
  color: var(--el-text-color-primary, #303133);
  cursor: pointer;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;

  &:hover {
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16);
  }
}

/* 左端黑圆：与评论输入框那个对勾按钮同一种墨色；圆形裁切让箭头端点自然被“吃掉” */
.agent-chat__latest-arrow {
  position: relative;
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--el-text-color-primary, #303133);
  color: #fff;
  overflow: hidden;
  transition: background-color 0.15s;
}

/*
 * 三条相同箭头首尾相接成一条带子，每轮只下移一个「箭头高 + 间距」，
 * 复位瞬间图案与起点完全重合，所以接缝看不出来，视觉上是一直在往下排队。
 * 默认停在居中位置：流式结束后箭头就静静待着，不空转。
 */
.agent-chat__latest-queue {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  width: 100%;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  transform: translateY(6.5px);
}

.agent-chat__latest-queue :deep(svg) {
  display: block;
  flex: none;
  width: 13px;
  height: 13px;
}

/* 只有真的还在出字时才流动 */
.agent-chat__latest.is-flowing .agent-chat__latest-queue {
  animation: agent-chat-latest-queue 1.2s linear infinite;
}

@keyframes agent-chat-latest-queue {
  from {
    transform: translateY(-12px);
  }

  to {
    transform: translateY(7px);
  }
}

.agent-chat__latest-text {
  font-size: 12px;
  color: var(--el-text-color-regular, #606266);
  transition: color 0.15s;
}

.agent-chat__latest:hover .agent-chat__latest-arrow {
  background: #1f1f1f;
}

.agent-chat__latest:hover .agent-chat__latest-text {
  color: var(--el-text-color-primary, #303133);
}

/* 有新内容：文字压成纯黑并加重，与默认的次级灰字拉开一档 */
.agent-chat__latest.is-fresh .agent-chat__latest-text {
  color: var(--el-text-color-primary, #303133);
  font-weight: 500;
}

/* 浮层进出：只做透明度和 4px 位移，绝对定位不参与布局，不会触发二次滚动 */
.agent-chat-latest-enter-active,
.agent-chat-latest-leave-active {
  transition:
    opacity 0.14s ease,
    transform 0.14s ease;
}

.agent-chat-latest-enter-from,
.agent-chat-latest-leave-to {
  opacity: 0;
  transform: translate(-50%, 4px);
}

@media (prefers-reduced-motion: reduce) {
  .agent-chat-latest-enter-active,
  .agent-chat-latest-leave-active {
    transition: none;
  }
}

/* 建议 pill：贴在最后一条回答下方，点一下直接发下一句 */
.agent-chat__followups {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 2px 0 6px;
}

.agent-chat__pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 5px 10px;
  border: 0;
  border-radius: 999px;
  background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
  color: var(--db-ink-secondary, #3a3a3c);
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;

  &:hover {
    background: rgba(120, 120, 128, 0.16);
    color: var(--db-ink, #1c1c1e);
  }
}

.agent-chat__pill-text {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.agent-chat__pill-arrow {
  flex: none;
  font-size: 11px;
  opacity: 0.45;
}
</style>