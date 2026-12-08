<template>
  <div class="agent-chat__input-body">
    <div class="agent-chat__composer">
    <!-- 文件附件：图片 / 文档 / 粘贴文本在输入框上方铺成文件卡条，与正文分开 -->
    <div v-if="mediaContexts.length" class="agent-chat__files">
      <AgentFileCard
        v-for="c in mediaContexts"
        :key="c.id"
        :item="c"
        removable
        @open="(anchor) => emit('file-open', c, anchor)"
        @preview="emit('file-preview', c)"
        @retry="emit('file-retry', c)"
        @remove="emit('file-remove', c)"
      />
    </div>
    <!-- 卡片与文字同处一条行内流：卡片能挨着文字落行，不再各占一行 -->
    <AgentComposer
      ref="inputRef"
      :text="text"
      :chips="chips"
      :placeholder="placeholder"
      @update:text="emit('update:text', $event)"
      @send="emit('send')"
      @chip-open="emit('chip-open', $event)"
      @chip-remove="emit('chip-remove', $event)"
      @files="emit('files', $event)"
      @paste-text="emit('paste-text', $event)"
    />
    <div class="agent-chat__toolbar">
      <!-- 左：附件入口与上传态；右：发送 / 停止。两组分坐两端，避免误点 -->
      <div class="agent-chat__toolbar-side">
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
      </div>
      <div class="agent-chat__toolbar-side">
        <button v-if="running" type="button" class="agent-chat__send" @click="emit('stop')">
          <SvgIcon
            v-if="awaitingFirstToken"
            icon-class="lucide:loader-circle"
            class="agent-chat__spin"
          />
          <SvgIcon v-else icon-class="lucide:square" class="agent-chat__stop-icon" />
        </button>
        <button
          v-else
          type="button"
          class="agent-chat__send"
          :disabled="sendDisabled"
          :title="sendHint || undefined"
          @click="emit('send')"
        >
          <SvgIcon icon-class="lucide:send-filled" />
        </button>
      </div>
    </div>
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
  </div>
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
 * 输入卡本体复用 AgentComposer，文件卡复用 AgentFileCard。
 */
import { ref } from 'vue';
import type { AgentContextItem } from './contextTypes';
import AgentComposer, { type ComposerChip } from './AgentComposer.vue';
import AgentFileCard from './AgentFileCard.vue';

defineOptions({ name: 'AgentChatInput' });

withDefaults(
  defineProps<{
    text: string;
    chips?: ComposerChip[];
    placeholder?: string;
    running?: boolean;
    sendDisabled?: boolean;
    sendHint?: string;
    uploading?: number;
    awaitingFirstToken?: boolean;
    showAttach?: boolean;
    attachmentAccept?: string;
    mediaContexts?: AgentContextItem[];
    showDock?: boolean;
  }>(),
  {
    chips: () => [],
    placeholder: '',
    uploading: 0,
    attachmentAccept: '',
    mediaContexts: () => [],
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

const inputRef = ref<InstanceType<typeof AgentComposer>>();
const fileInputRef = ref<HTMLInputElement>();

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
/* 输入坞上层卡：白玻璃面压住下方的配置卡；聚焦只加强投影，不换底色 */
.agent-chat__composer {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  /* 上层卡高度：终端默认取两层总高（--db-bottom-stack-h），运行时两侧一起减掉露头那层；正文超出时输入卡再向下长高 */
  min-height: var(--db-bottom-pane-h, 150px);
  padding: 12px 12px 8px;
  border-radius: var(--db-r-card, 14px);
  /* 轮廓走真实 1px 描边，白色高光叠在描边内侧——两层分居内外，玻璃切割感才不会被白边吃掉 */
  border: 1px solid var(--db-rule-strong, rgba(60, 60, 67, 0.24));
  /* 与审批浮层同一套玻璃：半透明底 + 背景毛玻璃，靠 blur 和会话栏拉开层次 */
  background: var(--db-glass-bg-raised);
  backdrop-filter: var(--db-glass-filter-lg);
  -webkit-backdrop-filter: var(--db-glass-filter-lg);
  box-shadow:
    var(--db-glass-edge),
    var(--db-glass-elev);
  transition: box-shadow 0.15s;

  /* 聚焦只加强投影，玻璃面与描边不变——底下那张灰卡才是「下一层」 */
  &:focus-within {
    box-shadow:
      var(--db-glass-edge),
      var(--db-glass-elev-focus);
  }
}

/* 文件卡条：输入区与气泡共用，空间不够就往下折 */
.agent-chat__files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 输入区文件卡与下方编辑区留一档间距 */
.agent-chat__files:not(.is-bubble) {
  margin-bottom: 8px;
}

/* 输入卡底行：配置项都在下方配置卡里，这里只留附件（左）与发送/停止（右） */
.agent-chat__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
}

/* 左右分组：组内紧凑，组间由 space-between 拉开 */
.agent-chat__toolbar-side {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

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

/* 发送/停止：同尺寸同色，只换图标（↑ / ■ / 转圈），状态靠形状区分 */
.agent-chat__send {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: var(--db-r-control, 10px);
  /* Trae 实测：绿底 + 纯黑图标；不可发送时整体降透明度做「弱化」，不换另一种灰底 */
  background: var(--db-send, #0fdc78);
  color: var(--db-send-ink, #171717);
  font-size: 17px;
  cursor: pointer;
  transition:
    background-color 0.15s,
    opacity 0.15s,
    transform 0.1s;

  &:hover:not(:disabled) {
    background: var(--db-send-hover, #0dc26a);
  }

  &:active:not(:disabled) {
    transform: scale(0.94);
  }

  &:disabled {
    opacity: 0.32;
    cursor: not-allowed;
  }
}

/* 等待首字：圆环持续旋转，避免点完没反应像卡住 */
.agent-chat__spin {
  font-size: 16px;
  animation: agent-chat-spin 0.8s linear infinite;
}

@keyframes agent-chat-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 停止图标：方形用 fill 变实心，与发送的纸飞机同一套面性语言 */
.agent-chat__stop-icon {
  font-size: 14px;
  fill: currentColor;
}
</style>