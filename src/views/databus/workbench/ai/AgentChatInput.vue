<template>
  <div class="agent-chat__input-body">
    <DbComposer
      ref="inputRef"
      :text="text"
      :cards="cards"
      :placeholder="placeholder"
      :allow-files="showAttach"
      :paste-fold="pasteFold"
      :keymap="keymap"
      :submit-disabled="sendDisabled || running"
      aria-label="输入消息"
      @update:text="emit('update:text', $event)"
      @submit="emit('send')"
      @card-open="emit('chip-open', $event)"
      @card-remove="emit('chip-remove', $event)"
      @files="emit('files', $event)"
      @paste-text="emit('paste-text', $event)"
    >
      <!-- 文件附件：图片 / 文档 / 粘贴文本在输入框上方铺成文件卡条，与正文分开 -->
      <template #card="{ card }">
        <AgentFileCard
          v-for="item in mediaFor(card.key)"
          :key="item.id"
          :item="item"
          removable
          @open="(anchor) => emit('file-open', item, anchor)"
          @preview="emit('file-preview', item)"
          @retry="emit('file-retry', item)"
          @remove="emit('file-remove', item)"
        />
      </template>

      <template #toolbar-start>
        <!-- 左：附件入口与上传态；右：发送 / 停止。两组分坐两端，避免误点 -->
        <button
          v-if="showAttach && !running"
          type="button"
          class="agent-chat__attach"
          title="添加图片或文档"
          @click="pickFiles"
        >
          <SvgIcon icon-class="lucide:plus" />
        </button>
        <span v-if="uploading > 0" class="agent-chat__uploading">上传中…</span>
      </template>

      <template #toolbar-end>
        <button
          v-if="running"
          type="button"
          class="db-composer__send"
          @click="emit('stop')"
        >
          <SvgIcon
            v-if="awaitingFirstToken"
            icon-class="lucide:loader-circle"
            class="db-composer__spin"
          />
          <SvgIcon v-else icon-class="lucide:square" class="agent-chat__stop-icon" />
        </button>
        <button
          v-else
          type="button"
          class="db-composer__send"
          :disabled="sendDisabled"
          :title="sendHint || undefined"
          @click="emit('send')"
        >
          <SvgIcon icon-class="lucide:send-filled" />
        </button>
      </template>
    </DbComposer>

    <!-- 系统文件选择器：粘贴/拖拽之外的另一条入口，两者共用同一套上传逻辑 -->
    <input
      v-if="showAttach"
      ref="fileInputRef"
      type="file"
      class="agent-chat__file-input"
      multiple
      :accept="attachmentAccept"
      @change="onFileInputChange"
    />

    <!-- 配置卡：会话级设置排一行，叠在输入卡背后，只露出底部一条 -->
    <div v-if="showDock && $slots.dock" class="agent-chat__dock" :class="{ 'is-running': running }">
      <slot name="dock" />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 会话输入区：输入卡 + 附件入口 + 发送/停止 + 可选配置卡。
 *
 * 普通会话开启附件与配置卡；执行记录只读会话关掉附件与配置卡，其余交互保持一致。
 * 输入卡本体复用通用 DbComposer：非媒体上下文映射为行内 token，
 * 图片/文档等媒体上下文映射为 block 卡片，由 AgentFileCard 渲染。
 */
import { computed, ref } from 'vue';
import DbComposer from '@/views/databus/components/composer/DbComposer.vue';
import type {
  ComposerCard,
  ComposerCardStatus,
  ComposerKeymap,
  ComposerPasteFold
} from '@/views/databus/components/composer/composerTypes';
import AgentFileCard from './AgentFileCard.vue';
import {
  isMediaContext,
  isResourceContext,
  PASTE_FOLD_MAX_CHARS,
  PASTE_FOLD_MAX_LINES,
  type AgentContextItem
} from './contextTypes';

defineOptions({ name: 'AgentChatInput' });

const props = withDefaults(
  defineProps<{
    text: string;
    contexts?: AgentContextItem[];
    placeholder?: string;
    running?: boolean;
    sendDisabled?: boolean;
    sendHint?: string;
    uploading?: number;
    awaitingFirstToken?: boolean;
    showAttach?: boolean;
    attachmentAccept?: string;
    showDock?: boolean;
  }>(),
  {
    contexts: () => [],
    placeholder: '',
    uploading: 0,
    attachmentAccept: '',
    showAttach: false,
    showDock: false
  }
);

const emit = defineEmits<{
  (e: 'update:text', text: string): void;
  (e: 'send'): void;
  (e: 'stop'): void;
  (e: 'files', files: File[]): void;
  (e: 'paste-text', text: string): void;
  (e: 'chip-open', payload: { key: string; anchor: HTMLElement }): void;
  (e: 'chip-remove', key: string): void;
  (e: 'file-open', item: AgentContextItem, anchor?: HTMLElement): void;
  (e: 'file-preview', item: AgentContextItem): void;
  (e: 'file-retry', item: AgentContextItem): void;
  (e: 'file-remove', item: AgentContextItem): void;
}>();

const inputRef = ref<InstanceType<typeof DbComposer>>();
const fileInputRef = ref<HTMLInputElement>();

const pasteFold: ComposerPasteFold = {
  maxChars: PASTE_FOLD_MAX_CHARS,
  maxLines: PASTE_FOLD_MAX_LINES
};

/** AI 会话保留 Enter 与 Ctrl/Cmd+Enter 发送；Shift/Alt+Enter 仍换行 */
const keymap: ComposerKeymap = { submit: ['Enter', 'Mod+Enter'] };

/** 图片 / 文档 / 粘贴文本在输入框上方做成文件卡，其余上下文（链路、组件、日志摘录等）是行内卡 */
const mediaContexts = computed(() => props.contexts.filter(isMediaContext));

/** 附件解析状态归一为内核卡片状态；图片与粘贴文本无状态即视为就绪 */
function attachmentStatusOf(item: AgentContextItem): ComposerCardStatus {
  if (item.media?.status === 'PARSING') {
    return 'parsing';
  }
  if (item.media?.status === 'FAILED') {
    return 'failed';
  }
  return 'ready';
}

/** 行内卡序号只按非媒体上下文计算，附件卡不占序号 */
const cards = computed<ComposerCard[]>(() => {
  const list: ComposerCard[] = [];
  props.contexts
    .filter((c) => !isMediaContext(c))
    .forEach((c, ci) => {
      list.push({
        key: `ctx:${c.id}`,
        kind: isResourceContext(c) ? 'resource' : 'context',
        placement: 'inline',
        title: `${ci + 1}. ${c.title}`,
        note: c.note || undefined,
        removable: true,
        openable: true
      });
    });
  mediaContexts.value.forEach((c) => {
    const status = attachmentStatusOf(c);
    list.push({
      key: `ctx:${c.id}`,
      kind: 'attachment',
      placement: 'block',
      title: c.title,
      removable: true,
      status,
      retryable: status === 'failed' && !!c.media?.attachmentId
    });
  });
  return list;
});

const mediaByKey = computed(
  () => new Map<string, AgentContextItem>(mediaContexts.value.map((c) => [`ctx:${c.id}`, c]))
);

/** 供 block 卡片插槽按 card.key 取回上下文（找不到时返回空数组，不渲染） */
function mediaFor(key: string): AgentContextItem[] {
  const item = mediaByKey.value.get(key);
  return item ? [item] : [];
}

function focus(): void {
  inputRef.value?.focus();
}

function pickFiles(): void {
  fileInputRef.value?.click();
}

function onFileInputChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (files.length) {
    emit('files', files);
  }
}

defineExpose({ focus });
</script>

<style scoped lang="scss">
/* 附件入口：与发送钮同高的低调按钮，hover 才显底色 */
.agent-chat__attach {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: var(--db-r-control, 10px);
  background: transparent;
  color: var(--db-ink, #1c1c1e);
  font-size: 18px;
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;

  &:hover {
    /* 只加深底色，图标保持同一档亮黑，避免 hover 时又回到墨黑 */
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }
}

/* 上传中的轻提示：只占行内一小段，不改变输入卡高度 */
.agent-chat__uploading {
  font-size: var(--db-fs-sm, 12px);
  color: var(--db-ink-muted, #6e6e73);
}

/* 系统文件选择器只做跳板，不参与布局 */
.agent-chat__file-input {
  display: none;
}

/* 配置卡：与输入卡同宽同圆角，叠在它正下方，上沿被输入卡盖住，只露出底部一条（34px）；
   输入卡 z-index 更高并向下投影，两层看起来就是上下错开的一对卡；
   会话运行时这张卡不参与本轮，上卡滑下来把这一条整段盖掉，卡片同步淡出 */
.agent-chat__dock {
  position: absolute;
  right: 12px;
  bottom: 8px;
  left: 12px;
  z-index: 0;
  display: flex;
  align-items: flex-end;
  justify-content: flex-start;
  gap: 8px;
  height: 42px;
  padding: 0 12px 4px;
  border-radius: 0 0 var(--db-r-card, 14px) var(--db-r-card, 14px);
  /* 真实 1px 描边在外、白光在内，浅色背景上轮廓也立得住 */
  border: 1px solid var(--db-rule-strong, rgba(60, 60, 67, 0.24));
  border-top: 0;
  /* 与上层同一套玻璃：底色比下沉面再深一档，掺透明 + 毛玻璃，坐实「下一层」 */
  background: var(--db-glass-bg-under);
  backdrop-filter: var(--db-glass-filter-lg);
  -webkit-backdrop-filter: var(--db-glass-filter-lg);
  box-shadow:
    var(--db-glass-edge),
    var(--db-glass-elev-under);
  /* 运行时被上层卡滑下来遮盖：同步下沉淡出，让「盖牌」有先后的层次感 */
  transition:
    opacity 0.16s ease,
    transform 0.22s cubic-bezier(0.4, 0, 0.2, 1);
}

/* 运行中收起配置卡：连交互一并关掉，等停下后再恢复 */
.agent-chat__dock.is-running {
  opacity: 0;
  transform: translateY(10px);
  pointer-events: none;
}

/* 下拉触发器按内容取宽，不参与拉伸，避免文字被挤成 0 宽（槽内容由宿主给 scope，需 :deep 穿透） */
.agent-chat__dock > :deep(.el-dropdown) {
  flex: none;
}

/* 停止图标：方形用 fill 变实心，与发送的纸飞机同一套面性语言 */
.agent-chat__stop-icon {
  font-size: 14px;
  fill: currentColor;
}
</style>
