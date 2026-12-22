<!--
  工作区底部终端（运行 / 构建双小 tab，Trae terminal 范式）：
  与两侧 console 的独立卡片不同，这里把两种流收进同一卡片，头部小 tab 切换展示哪一条。
  「运行」内含链路执行与画布试运行两类行（按 source 分派），不再单独占一个 tab。
  终端是中栏灰色托底上的白色浮岛卡片：画布 tab 激活时由画布右列承载，与画布同宽；
  其余 tab 落在中栏底部。宿主决定挂载位置，本组件只管卡片本身。
  两条 console（RunConsole / CompileConsole）以 bare 模式渲染日志体，头部（tab 条 + 清空/收起）
  由本容器统一提供；自动弹出仍由各自 append 驱动（见 useWorkspaceTerminal）。
-->
<template>
  <section
    v-if="open"
    ref="rootRef"
    class="ws-term"
    :class="{ 'is-resizing': dragging }"
    aria-label="终端"
  >
    <!-- 顶边拖拽条：向上拖高终端，双击回到与输入卡齐平的默认高度 -->
    <div
      class="ws-term__resizer"
      role="separator"
      aria-orientation="horizontal"
      aria-label="拖拽调整终端高度，双击复位，方向键微调"
      :aria-valuenow="height == null ? undefined : height - (running ? DOCK_PROTRUDE : 0)"
      :aria-valuemin="MIN_HEIGHT"
      tabindex="0"
      @pointerdown="onResizeStart"
      @pointermove="onResizeMove"
      @pointerup="onResizeEnd"
      @pointercancel="onResizeEnd"
      @lostpointercapture="onResizeEnd"
      @dblclick="resetHeight"
      @keydown="onResizeKey"
    >
      <span class="ws-term__resizer-grip" />
      <span v-if="dragging" class="ws-term__resize-tip db-num">{{ liveHeight }}px</span>
    </div>

    <header class="ws-term__head">
      <!-- 终端流分段：统一走 DbSeg（与资源树、数据面板同一套胶囊轨道 + 滑动滑块），错误角标走 #item 插槽 -->
      <DbSeg
        class="db-seg--compact ws-term__seg"
        :options="termOptions"
        :model-value="tab"
        aria-label="终端流"
        @change="onTabChange"
      >
        <template #item="{ option }">
          {{ option.label }}
          <i v-if="option.badge" class="ws-term__badge">{{ option.badge }}</i>
        </template>
      </DbSeg>
      <span class="ws-term__spacer" />
      <el-tooltip content="清空" placement="top" :show-after="300">
        <button type="button" class="ws-term__btn" @click="clearActive">
          <SvgIcon icon-class="lucide:trash" />
        </button>
      </el-tooltip>
      <el-tooltip content="收起终端" placement="top" :show-after="300">
        <button type="button" class="ws-term__btn" @click="close">
          <SvgIcon icon-class="lucide:x" />
        </button>
      </el-tooltip>
    </header>

    <div class="ws-term__body db-scroll">
      <RunConsole v-show="tab === 'run'" @view-record="onViewRecord" @view-preview="onViewPreview" />
      <CompileConsole v-show="tab === 'compile'" bare />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import RunConsole from '@/views/databus/workbench/components/RunConsole.vue';
import CompileConsole from '@/views/databus/workbench/components/CompileConsole.vue';
import DbSeg, { type DbSegOption } from './DbSeg.vue';
import { useWorkspaceTerminal } from '../composables/useWorkspaceTerminal';
import { useAgentChat } from '@/views/databus/workbench/ai/useAgentChat';

defineOptions({ name: 'WorkbenchTerminal' });

/** 运行日志行「详情 ↗」上抛宿主：由工作台打开该条执行记录的详情 tab */
const emit = defineEmits<{
  (e: 'view-record', recordId: number | string, title?: string): void;
  (e: 'view-preview', runId: number, title?: string): void;
}>();

const { open, tab, height, run, comp, switchTab, close, clearActive } = useWorkspaceTerminal();
/** 会话运行状态：运行时左侧输入卡收起一层，终端也同步减掉配置卡露头的高度 */
const { running } = useAgentChat();

/* —— 顶边拖拽调高 ——
   与左右分栏 Splitter 同一套契约：pointer capture 接管整段拖拽，move 只记目标高度、
   rAF 每帧最多写一次 inline height，松手才提交一次响应式值（不经过 Vue 重渲染）。
   高度存在容器 composable 里，终端收起再打开仍保留用户调过的尺寸。 */
const rootRef = ref<HTMLElement>();
const dragging = ref(false);
/** 拖拽中的实时高度：只驱动浮标与 aria，不参与渲染 */
const liveHeight = ref(0);
const MIN_HEIGHT = 96;
/** 与令牌 --db-bottom-dock-protrude 一致：运行时输入卡收起的就是这一段 */
const DOCK_PROTRUDE = 34;

/** 实际渲染高度 = 记住的高度 - 运行中收起的那一层；未拖过时回落到 CSS 令牌 */
function displayHeight(): string | null {
  const shrink = running.value ? DOCK_PROTRUDE : 0;
  if (height.value == null) {
    return running.value
      ? `calc(var(--db-bottom-stack-h, 184px) - ${DOCK_PROTRUDE}px)`
      : null;
  }
  return `${height.value - shrink}px`;
}

/** 直接写 DOM：不绑定 :style，避免拖拽期间的响应式渲染把逐帧写入的 inline height 覆盖掉 */
function applyDisplayHeight() {
  const el = rootRef.value;
  if (!el) {
    return;
  }
  const next = displayHeight();
  if (next == null) {
    el.style.removeProperty('height');
  } else {
    el.style.height = next;
  }
}

watch(
  [height, running],
  () => {
    if (!dragging.value) {
      applyDisplayHeight();
    }
  },
  { flush: 'post' }
);

/** 上限留给上方画布/面板：至少保留 168px，避免把画布挤没。
 *  画布 tab 下终端嵌在画布右列网格里，按整个画布容器算可用高度；其余 tab 按中栏容器算 */
function clampHeight(next: number): number {
  const el = rootRef.value;
  const host = el?.closest<HTMLElement>('.databus-editor') ?? el?.parentElement;
  const max = host ? Math.max(MIN_HEIGHT, host.clientHeight - 168) : Number.MAX_SAFE_INTEGER;
  return Math.round(Math.min(max, Math.max(MIN_HEIGHT, next)));
}

let startY = 0;
let startHeight = 0;
let pendingHeight = 0;
let appliedHeight = 0;
let rafId = 0;

function applyHeight() {
  rafId = 0;
  if (pendingHeight === appliedHeight || !rootRef.value) {
    return;
  }
  appliedHeight = pendingHeight;
  liveHeight.value = pendingHeight;
  rootRef.value.style.height = `${pendingHeight}px`;
}

function onResizeStart(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) {
    return;
  }
  const el = rootRef.value;
  if (!el) {
    return;
  }
  event.preventDefault();
  startY = event.clientY;
  startHeight = el.offsetHeight;
  pendingHeight = appliedHeight = startHeight;
  liveHeight.value = startHeight;
  dragging.value = true;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  document.body.style.cursor = 'row-resize';
  document.body.style.userSelect = 'none';
}

function onResizeMove(event: PointerEvent) {
  if (!dragging.value) {
    return;
  }
  // 底边固定在栏底：往上拖（clientY 变小）就是变高
  pendingHeight = clampHeight(startHeight - (event.clientY - startY));
  if (!rafId) {
    rafId = requestAnimationFrame(applyHeight);
  }
}

function onResizeEnd(event: PointerEvent) {
  if (!dragging.value) {
    return;
  }
  const host = event.currentTarget as HTMLElement;
  if (host.hasPointerCapture?.(event.pointerId)) {
    host.releasePointerCapture(event.pointerId);
  }
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (rootRef.value && pendingHeight !== appliedHeight) {
    rootRef.value.style.height = `${pendingHeight}px`;
  }
  // 存的是「未收起」的高度：运行时拖拽得到的只是显示高度，补回被收起的那一层
  height.value = pendingHeight + (running.value ? DOCK_PROTRUDE : 0);
  dragging.value = false;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
}

/** 双击复位：交还给 CSS 令牌；运行时令牌会自动减去收起层，两侧依旧齐平 */
function resetHeight() {
  height.value = null;
}

/** 键盘微调：↑ 变高、↓ 变矮，Shift 加速 */
function onResizeKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
    return;
  }
  event.preventDefault();
  const step = event.shiftKey ? 64 : 16;
  const current = rootRef.value?.offsetHeight ?? 0;
  const next = clampHeight(current + (event.key === 'ArrowUp' ? step : -step));
  height.value = next + (running.value ? DOCK_PROTRUDE : 0);
}

/** 段选项：错误角标并进选项，切段时滑块与角标一起跟手 */
const termOptions = computed<DbSegOption[]>(() => [
  { label: '运行', value: 'run', badge: run.errorCount.value || '' },
  { label: '构建', value: 'compile', badge: comp.errorCount.value || '' }
]);

onMounted(() => {
  // 首帧就带上记住的高度 / 运行态收起量（watch 不是 immediate，挂载时补一次）
  applyDisplayHeight();
});

function onTabChange(value: string | number) {
  switchTab(value === 'compile' ? 'compile' : 'run');
}

function onViewRecord(recordId: number | string, title?: string) {
  emit('view-record', recordId, title);
}

function onViewPreview(runId: number, title?: string) {
  emit('view-preview', runId, title);
}

useLucideSubset();
</script>

<style lang="scss" scoped>
.ws-term {
  position: relative;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  /* 默认与左侧两层输入卡总高齐平（上层卡 + 配置卡露头）；拖拽后由 inline height 接管 */
  height: var(--db-bottom-stack-h, 184px);
  /* 运行/停止时与会话卡同步收放，顶边始终对齐；宽度由宿主布局决定（画布右列或中栏），
     拖拽期间关掉高度过渡，避免卡身追指针 */
  transition: height 0.22s cubic-bezier(0.4, 0, 0.2, 1);
  /* 宿主是灰色托底：默认四周留 8px；画布右列宿主用 --ws-term-margin 把横向间距收成 0，与画布左右对齐 */
  margin: var(--ws-term-margin, 8px);
  border-radius: var(--db-r-card);
  background: var(--db-surface, #fff);
  box-shadow: var(--db-shadow-sm), inset 0 0 0 0.5px var(--db-rule);
  overflow: hidden;
}

/* 拖拽时高度由指针逐帧写，过渡会让卡身高滞后 */
.ws-term.is-resizing {
  transition: none;
}

/* 顶边拖拽条：热区压在卡头上沿，默认隐形，hover / 拖拽才亮一条抓手 */
.ws-term__resizer {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 8px;
  cursor: row-resize;
  touch-action: none;
  outline-offset: -2px;
}

.ws-term__resizer-grip {
  width: 36px;
  height: 3px;
  border-radius: 2px;
  background: var(--db-ink-muted, #6e6e73);
  opacity: 0;
  transition: opacity 0.15s ease;
}

.ws-term__resizer:hover .ws-term__resizer-grip,
.ws-term__resizer:focus-visible .ws-term__resizer-grip,
.ws-term.is-resizing .ws-term__resizer-grip {
  opacity: 0.38;
}

/* 拖拽高度浮标：贴在抓住手下方，等宽数字不抖 */
.ws-term__resize-tip {
  position: absolute;
  top: 12px;
  left: 50%;
  padding: 3px 8px;
  border-radius: var(--db-r-pill);
  background: var(--db-ink);
  color: var(--db-bg-solid);
  font-size: var(--db-fs-xs);
  line-height: 1.4;
  white-space: nowrap;
  transform: translateX(-50%);
  pointer-events: none;
}

.ws-term__head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 6px 0 8px;
}
/* 终端头部分段：紧凑版 DbSeg，文案与错误角标之间留 3px（覆盖 compact 的 gap:0） */
.ws-term__seg {
  :deep(.db-seg__item) {
    gap: 3px;
  }
}

/* 错误角标：上标式纯红数字，不占背景块，避免和文字抢注意力 */
.ws-term__badge {
  font-size: 10px;
  font-style: normal;
  font-weight: 600;
  line-height: 1;
  color: var(--el-color-danger, #f56c6c);
  transform: translateY(-5px);
}
.ws-term__spacer {
  flex: 1;
}
.ws-term__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 14px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;

  &:hover {
    background: var(--el-fill-color-light, #f5f7fa);
    color: var(--el-color-primary);
  }
}
.ws-term__body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
