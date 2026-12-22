<template>
  <div
    ref="canvasRef"
    class="flow-canvas"
    :class="{ 'is-box-selecting': !!rightBox }"
    @mousedown="onCanvasMouseDown"
    @contextmenu.capture="onCanvasContextMenuCapture"
    @drop.prevent="onDrop"
    @dragover.prevent="onDragOver"
    @dragleave.prevent="onDragLeave"
  >
    <VueFlow
      :nodes="nodes"
      :edges="edges"
      :node-types="nodeTypes"
      :edge-types="edgeTypes"
      :default-edge-options="defaultEdgeOptions"
      :connection-line-options="{ type: ConnectionLineType.Bezier, style: {} }"
      :connection-mode="ConnectionMode.Loose"
      :nodes-draggable="!readonly"
      :nodes-connectable="!readonly"
      :elements-selectable="true"
      :connection-radius="24"
      :node-drag-threshold="6"
      fit-view-on-init
      :min-zoom="0.2"
      :max-zoom="2"
      :delete-key-code="null"
    >
      <Background :gap="20" :size="1.5" color="#cdd0d6" variant="dots" />
      <FlowViewportControls />
      <MiniMap pannable zoomable :width="140" :height="90" :node-color="miniMapNodeColor" />
      <!-- 编辑类浮层只读态不渲染：试运行/自动排列浮钮、节点拾取、右键菜单全隐藏 -->
      <FlowSidePanel
        v-if="!readonly"
        :el-preview="elPreview ?? null"
        :outline="outline ?? null"
        :show-aux="showAux ?? false"
      />
      <CmpPickerPopover v-if="!readonly" />
      <CmpContextMenu v-if="!readonly" />
    </VueFlow>
    <!-- 右键拖拽框选矩形（Vue Flow 原生框选只接受左键，右键场景自绘跟随鼠标） -->
    <div
      v-if="rightBox"
      class="flow-canvas__select-box"
      :style="{
        left: `${rightBox.left}px`,
        top: `${rightBox.top}px`,
        width: `${rightBox.width}px`,
        height: `${rightBox.height}px`
      }"
    />
  </div>
</template>

<script setup lang="ts">
import { markRaw, onBeforeUnmount, ref } from 'vue';
import {
  ConnectionLineType,
  ConnectionMode,
  MarkerType,
  VueFlow,
  useVueFlow,
  type Edge,
  type Node
} from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { MiniMap } from '@vue-flow/minimap';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/minimap/dist/style.css';
import CmpNode from '../nodes/CmpNode.vue';
import CmpEdge from '../nodes/edges/CmpEdge.vue';
import FlowViewportControls from './FlowViewportControls.vue';
import FlowSidePanel from './FlowSidePanel.vue';
import CmpPickerPopover from './CmpPickerPopover.vue';
import CmpContextMenu from './CmpContextMenu.vue';
import GatewayNode from '../nodes/GatewayNode.vue';
import JunctionNode from '../nodes/JunctionNode.vue';
import PlaceholderNode from '../nodes/PlaceholderNode.vue';
import { DND_MIME } from '../../cmp-defs';
import { useCanvasController } from '../../composables/useCanvasController';
import type { ElPreviewController } from '../../composables/useElPreview';
import type { DrawerPort } from '../../composables/useDrawerPort';
import { NODE_H, NODE_W, type CmpNodeData } from '../../composables/useElTreeModel';

defineOptions({ name: 'FlowCanvas' });

// 初始 nodes/edges 仅作为 VueFlow 首屏渲染的数据源；
// 运行时状态统一由父级 useVueFlow() 创建的 store 管理，本组件通过注入拿到同一实例
const props = defineProps<{
  nodes: Node<CmpNodeData>[];
  edges: Edge[];
  /** 只读分享态：禁节点拖拽/连线，隐藏试运行浮钮、节点拾取与右键菜单 */
  readonly?: boolean;
  /** 右上辅助工具（EL 预览 / 大纲）依赖的画布端口；由 ChainCanvasPane 透传 */
  elPreview?: ElPreviewController | null;
  outline?: DrawerPort['outline'] | null;
  showAux?: boolean;
}>();

const emit = defineEmits<{
  (e: 'select', id: string | null): void;
  (e: 'drop-node', payload: { type: string; x: number; y: number }): void;
  (e: 'node-dblclick', node: Node<CmpNodeData>): void;
}>();

// 节点类型注册：业务节点 cmp 与 gateway/junction/placeholder 三种结构节点平级
const nodeTypes = markRaw({
  cmp: CmpNode,
  gateway: GatewayNode,
  junction: JunctionNode,
  placeholder: PlaceholderNode
});
const edgeTypes = markRaw({ cmp: CmpEdge });

const defaultEdgeOptions = {
  type: 'cmp',
  markerEnd: MarkerType.ArrowClosed,
  style: { strokeWidth: 1.5 }
};

const {
  screenToFlowCoordinate,
  addEdges,
  getIntersectingNodes,
  setNodes,
  onNodeClick,
  onNodeDoubleClick,
  onEdgeClick,
  onPaneClick,
  onConnect
} = useVueFlow();

// 拖拽过程中的落点高亮（边 + 圆圈 / 占位符槽位高亮），与 insertNodeAt 共用 resolveDropTarget
const ctrl = useCanvasController();

// onConnect 直接添加，去重交给 VueFlow 默认 connectionExists（同 source+sourceHandle+target+targetHandle 才拒）
onConnect((connection) => {
  addEdges([{ ...connection, ...defaultEdgeOptions }]);
});

function miniMapNodeColor(node: Node) {
  return (node.data as CmpNodeData | undefined)?.color ?? '#c0c4cc';
}

function onDragOver(event: DragEvent) {
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy';
  }
  // 把指针 flow 坐标按 NODE_W/NODE_H 减半，得到新节点左上角，交给统一落点裁决。
  // 与 onDrop 坐标换算一致，保证拖拽时高亮的目标（边/占位符），与松手后 insertNodeAt 实际生效的目标是同一个。
  const position = screenToFlowCoordinate({ x: event.clientX, y: event.clientY });
  ctrl.setDragOverTarget(position.x - NODE_W / 2, position.y - NODE_H / 2);
}

function onDragLeave() {
  ctrl.clearDragOverTarget();
}

function onDrop(event: DragEvent) {
  ctrl.clearDragOverTarget();
  const type = event.dataTransfer?.getData(DND_MIME);
  if (!type) {
    return;
  }
  const position = screenToFlowCoordinate({ x: event.clientX, y: event.clientY });
  // 与 onDragOver 一致：减 NODE_W/2、NODE_H/2 得到新节点左上角，交给 insertNodeAt 命中检测
  emit('drop-node', { type, x: position.x - NODE_W / 2, y: position.y - NODE_H / 2 });
}

onNodeClick(({ node }) => emit('select', node.id));
// 双击节点：当前仅 CHAIN 引用节点消费（打开子链路画布），其他节点忽略
onNodeDoubleClick(({ node }) => emit('node-dblclick', node as Node<CmpNodeData>));
onEdgeClick(({ edge }) => emit('select', edge.id));
onPaneClick(() => emit('select', null));

// ── 右键拖拽框选 ──────────────────────────────────────────────
// Vue Flow 内置框选在 Pane 层写死 event.button === 0，右键拖拽无法直接复用；
// 这里在画布根节点拦截右键按下：位移超过阈值才进入框选（并抑制跟随的 contextmenu），
// 原地右键不移动仍走原有右键菜单。选中结果写回 Vue Flow 节点 selected 态，与原生框选一致。
const canvasRef = ref<HTMLElement | null>(null);
const rightBox = ref<{ left: number; top: number; width: number; height: number } | null>(null);
const DRAG_SELECT_THRESHOLD = 4;

interface RightDragState {
  startX: number;
  startY: number;
  canvasLeft: number;
  canvasTop: number;
  moved: boolean;
  additive: boolean;
}

let rightDrag: RightDragState | null = null;
let suppressContextMenuUntil = 0;

function onCanvasMouseDown(event: MouseEvent) {
  if (event.button !== 2 || props.readonly) return;
  const target = event.target as HTMLElement | null;
  // 浮层/控件/输入元素上的右键保持原有交互，不在画布上拉框选
  if (
    target?.closest(
      '.vue-flow__panel, .vue-flow__controls, .vue-flow__minimap, .cmp-ctx-menu, .cmp-ctx-menu-mask, .el-popper, .el-popover, button, input, textarea, select, a, [contenteditable="true"]'
    )
  ) {
    return;
  }
  const host = canvasRef.value;
  if (!host) return;
  const rect = host.getBoundingClientRect();
  rightDrag = {
    startX: event.clientX,
    startY: event.clientY,
    canvasLeft: rect.left,
    canvasTop: rect.top,
    moved: false,
    additive: event.shiftKey || event.ctrlKey || event.metaKey
  };
  ctrl.closeMenu();
  window.addEventListener('mousemove', onRightDragMove);
  window.addEventListener('mouseup', onRightDragEnd);
}

function onRightDragMove(event: MouseEvent) {
  if (!rightDrag) return;
  const dx = event.clientX - rightDrag.startX;
  const dy = event.clientY - rightDrag.startY;
  if (!rightDrag.moved && Math.hypot(dx, dy) < DRAG_SELECT_THRESHOLD) return;
  rightDrag.moved = true;
  event.preventDefault();
  rightBox.value = {
    left: Math.min(rightDrag.startX, event.clientX) - rightDrag.canvasLeft,
    top: Math.min(rightDrag.startY, event.clientY) - rightDrag.canvasTop,
    width: Math.abs(dx),
    height: Math.abs(dy)
  };
}

function onRightDragEnd(event: MouseEvent) {
  window.removeEventListener('mousemove', onRightDragMove);
  window.removeEventListener('mouseup', onRightDragEnd);
  const drag = rightDrag;
  rightDrag = null;
  rightBox.value = null;
  if (!drag?.moved) return;

  // Windows 下右键 contextmenu 在 mouseup 之后触发，这里吞掉本次菜单；
  // 短暂延后复位，避免拖拽结束未派发 contextmenu 时误伤下一次原地右键
  suppressContextMenuUntil = Date.now() + 300;

  const x1 = Math.min(drag.startX, event.clientX);
  const y1 = Math.min(drag.startY, event.clientY);
  const x2 = Math.max(drag.startX, event.clientX);
  const y2 = Math.max(drag.startY, event.clientY);
  const topLeft = screenToFlowCoordinate({ x: x1, y: y1 });
  const bottomRight = screenToFlowCoordinate({ x: x2, y: y2 });
  const hitNodes = getIntersectingNodes({
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y
  });
  const hitIds = new Set(hitNodes.map((node) => node.id));
  setNodes((nodes) =>
    nodes.map((node) => ({
      ...node,
      selected: hitIds.has(node.id) || (drag.additive && !!node.selected)
    }))
  );
}

function onCanvasContextMenuCapture(event: MouseEvent) {
  if (rightDrag?.moved || Date.now() < suppressContextMenuUntil) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onRightDragMove);
  window.removeEventListener('mouseup', onRightDragEnd);
});
</script>

<style scoped>
.flow-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 0;
}

/* 选中消歧：未选中边的重连圆点不可点击（避免多线共端点时抓错线）；
   选中边圆点可抓，视觉用 VueFlow 默认（透明不可见，hover 边端点附近能抓） */
.flow-canvas :deep(.vue-flow__edge:not(.selected) .vue-flow__edgeupdater) {
  opacity: 0;
  pointer-events: none;
}

.flow-canvas.is-box-selecting {
  cursor: crosshair;
  user-select: none;
}

/* 与 Vue Flow 原生 .vue-flow__selection 保持同一视觉规格（左键/Shift 框选即用该类） */
.flow-canvas__select-box {
  position: absolute;
  z-index: 6;
  border: 1px dotted rgba(0, 89, 220, 0.8);
  background: rgba(0, 89, 220, 0.08);
  pointer-events: none;
}
</style>
