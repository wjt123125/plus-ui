<template>
  <div
    ref="rootRef"
    class="databus-editor"
    :class="{
      'is-inspector-collapsed': inspectorCollapsed,
      'is-inspector-resizing': inspectorResizing,
      'is-props-collapsed': propsCollapsed,
      'is-embedded': host === 'workbench',
      'is-readonly': isReadonly,
      'is-preview': isPreview
    }"
    :style="editorStyle"
  >
    <!-- 三栏：检查器 / 画布 / 组件库（工作台内嵌时组件来源在右侧资源树，网格收成两列；
         检查器选中节点→属性，未选中→链路数据；文档动作收口到画布空白右键菜单 + 快捷键 + 右上浮钮） -->
    <div class="databus-editor__body">
      <div v-if="!isReadonly && !isPreview" class="databus-editor__inspector">
        <div class="databus-editor__inspector-inner">
          <EditorDrawer
            :port="drawerPort"
            :collapsed="inspectorCollapsed"
            :collapsible="true"
            @fold="setInspectorCollapsed(true)"
          />
        </div>
        <div
          class="databus-editor__inspector-resizer"
          :class="{ 'is-dragging': inspectorResizing }"
          title="拖拽调整宽度，双击复位"
          @pointerdown="startInspectorResize"
          @dblclick="resetInspectorWidth"
        >
          <DbResizeNeedle />
        </div>
      </div>
      <div class="databus-editor__canvas-wrap">
        <FlowCanvas
          :nodes="initial.nodes"
          :edges="initial.edges"
          :readonly="isReadonly"
          :el-preview="drawerPort.elPreview"
          :outline="drawerPort.outline"
          :show-aux="showCanvasAux"
          @select="onCanvasSelect"
          @drop-node="onDropNode"
          @node-dblclick="onNodeDblClick"
        />
        <!-- 全屏宿主身份卡：返回 + 链路名 + 脏点；workbench 宿主由 tab 承载身份 -->
        <EditorIdentityCard
          v-if="host === 'editor'"
          :chain-name="chainName"
          :dirty="dirty"
          :collapsed="inspectorCollapsed"
          @back="backToList"
        />
        <!-- 左侧检查器收起后的展开钮（两宿主通用） -->
        <button
          v-if="inspectorCollapsed && !isReadonly && !isPreview"
          type="button"
          class="databus-editor__inspector-expand"
          title="展开数据区"
          @click="setInspectorCollapsed(false)"
        >
          <el-icon><Expand /></el-icon>
        </button>
        <!-- 浮动展开钮仅全屏编辑器宿主：工作台宿主的资源树在 Pane 外，开合由工作台 header「资源」管 -->
        <button
          v-if="host === 'editor' && propsCollapsed && !isReadonly"
          type="button"
          class="databus-editor__props-expand"
          title="展开组件库"
          @click="setPropsCollapsed(false)"
        >
          <el-icon><Expand /></el-icon>
        </button>
      </div>
      <!-- 全屏编辑器宿主右列：组件库（工作台里物料区已雪藏，组件来源改为右侧资源树拖拽） -->
      <div
        v-if="host === 'editor' && !isReadonly"
        class="databus-editor__library"
        :class="{ 'is-collapsed': propsCollapsed }"
      >
        <div class="databus-editor__library-inner">
          <CmpPalette @collapse="setPropsCollapsed(true)" />
        </div>
      </div>
    </div>

    <!-- EL 生成结果 -->
    <ElResultDialog v-model:visible="resultVisible" :chain-id="chainId" :el-result="elResult" />

    <!-- 试运行：入参 JSON -->
    <PreviewInputDialog
      v-model:visible="previewVisible"
      v-model:request="previewRequest"
      :params="inputParams"
      :loading="previewRunning"
      @execute="handlePreviewExecute"
    />

    <!-- 试运行：执行结果（banner/步骤表/上下文快照在组件内，步骤标题推断由 composable 注入）。
         仅独立编辑器窗口使用：工作台宿主的结果走终端行 + 结果 tab，不再弹窗 -->
    <PreviewResultDialog
      v-if="host === 'editor'"
      v-model:visible="previewResultVisible"
      :result="previewResult"
      :resolve-step-title="stepTitle"
      :request-json="previewRequest"
      :context-source="previewContextSource"
      @reopen="reopenPreview"
    />

    <!-- 入参登记：左右双栏联动，保存后随链路持久化 -->
    <InputParamsDialog
      v-model:visible="inputParamsVisible"
      :params="inputParams"
      @save="onInputParamsSave"
    />

    <!-- 变量清单：声明式映射（链路入参 / 绑定节点产出 / 计算得出），保存后随链路持久化 -->
    <VariablesDialog
      v-model:visible="variablesVisible"
      :variables="variables"
      @save="handleVariablesSave"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useVueFlow, type Node, type Edge } from '@vue-flow/core';
import { Expand } from '@element-plus/icons-vue';
import { ElIcon, ElMessage } from 'element-plus';
import type { ChainVariable } from '@/api/databus/chain/types';
import { useUserStore } from '@/store/modules/user';
import { generateEl } from '@/api/databus/el';
import { getChain } from '@/api/databus/chain';
import type { CmpProperty } from '@/api/databus/el/types';
import CmpPalette from './components/palette/CmpPalette.vue';
import FlowCanvas from './components/canvas/FlowCanvas.vue';
import EditorIdentityCard from './components/shell/EditorIdentityCard.vue';
import EditorDrawer from './components/drawer/EditorDrawer.vue';
import ElResultDialog from './components/dialogs/ElResultDialog.vue';
import InputParamsDialog from './components/dialogs/InputParamsDialog.vue';
import VariablesDialog from './components/dialogs/VariablesDialog.vue';
import PreviewInputDialog from './components/dialogs/PreviewInputDialog.vue';
import PreviewResultDialog from './components/dialogs/PreviewResultDialog.vue';
import { type CmpNodeData } from './composables/useElTreeModel';
import { useFlowHistory } from './composables/useFlowHistory';
import { provideCanvasController } from './composables/useCanvasController';
import { provideEditorFullscreen } from './composables/useEditorFullscreen';
import { useElPreview } from './composables/useElPreview';
import { provideElTreeModel } from './composables/useElTreeModel';
import {
  nextDrawerPortUid,
  setActiveDrawerPort,
  useActiveDrawerPort,
  type DrawerPort
} from './composables/useDrawerPort';
import { useOutlineItems } from './composables/useOutlineItems';
import { useAutoLayout } from './composables/useAutoLayout';
import { useCanvasGuards } from './composables/useCanvasGuards';
import { useChainDocument } from './composables/useChainDocument';
import { CHAIN_VARIABLES_KEY } from './components/schema-form/widgets/dataSources';
import { provideEditorActions } from './composables/useEditorActions';
import { useEditorHotkeys } from './composables/useEditorHotkeys';
import DbResizeNeedle from '@/views/databus/components/DbResizeNeedle.vue';
import { usePersisted } from '@/views/databus/workbench/composables/usePersisted';
import { usePanelCollapse } from './composables/usePanelCollapse';
import { useDraftPreview } from './composables/useDraftPreview';
import { usePreviewRun, type PreviewRunPayload } from './composables/usePreviewRun';
import { useComponentOptions } from './composables/useComponentOptions';
import { useChainOptions } from './composables/useChainOptions';
import { useRunConsole } from '@/views/databus/workbench/composables/useRunConsole';
import { useWorkspaceTerminal } from '@/views/databus/workspace/composables/useWorkspaceTerminal';
import { DATABUS_CHAIN_DEF_TYPE } from '@/constants/databus-chain';
import { CHAIN_STATUS } from '@/constants/databus';
import { checkPermi } from '@/utils/permission';
import type { DatabusExecutionResult } from '@/api/databus/execution/types';
import { DATABUS_TEMPLATE_FLAG_NO } from '@/constants/databus-common';

defineOptions({ name: 'ChainCanvasPane' });

/**
 * 链路画布面板：全屏编辑器与链路工作台共用的编排容器。
 * - host='editor'：路由级全屏编辑器，支持 query.id 初始化、返回列表、链路切换器
 * - host='workbench'：工作台内嵌（v-show 保活），mount 时按 chainId 加载链路
 * 多实例共存时快捷键/全屏按 active 门闸，避免 undo/Delete 串台。
 */
const props = withDefaults(
  defineProps<{
    /** 宿主：'editor' 路由级全屏编辑器；'workbench' 链路工作台内嵌画布 */
    host?: 'editor' | 'workbench';
    /** workbench 宿主：要加载的链路主键（19 位雪花 id 保字符串）；editor 宿主忽略。
     *  命名避开 useChainDocument 的 chainId（当前编辑链路，可被切换器改） */
    loadChainId?: number | string | null;
    /** workbench 宿主：草稿预览链路（纯内存单节点，不落库）；给了就忽略 loadChainId，
     *  草稿按瞬态物料渲染，试运行时随请求下发 draftComponentId 由后端临时注册 */
    previewDraftId?: number | string | null;
    /** workbench 宿主：本 tab 是否激活（非激活实例快捷键短路） */
    active?: boolean;
    /** 只读分享态（standalone 只读页宿主）：单列画布、隐藏物料区/右抽屉/编辑动作，
     *  仅渲染已保存链路供查看（loadChainId 指定）。拖拽/连线/右键菜单一并屏蔽。 */
    readonly?: boolean;
  }>(),
  { host: 'editor', loadChainId: null, previewDraftId: null, active: true, readonly: false }
);

/** 草稿预览链路：单节点、无物料区、不落库 */
const isPreview = computed(() => props.previewDraftId != null);

const emit = defineEmits<{
  'dirty-change': [dirty: boolean];
  'open-chain': [chainId: number | string, title: string];
  'open-component': [code: string, name: string];
}>();

// ElNode 模型树是唯一数据源，画布是它的投影
const treeModel = provideElTreeModel();

// 链路文档状态（editingId/元数据/inputParams + load/save/back）见下方 useChainDocument 装配
// 初始画布：project 空树 → 仅 start 虚拟节点
const initial = treeModel.project();

// 左侧检查器（数据区）收起态：沿用原物料区持久化 key，两宿主通用
const { collapsed: inspectorCollapsed, setCollapsed: setInspectorCollapsed } =
  usePanelCollapse('databus.palette.collapsed');
// 检查器宽度：拖拽调整 + 记忆（默认 300，最小 240，最大 560）
const INSPECTOR_DEFAULT_WIDTH = 300;
const INSPECTOR_MIN_WIDTH = 240;
const INSPECTOR_MAX_WIDTH = 560;
const inspectorWidth = usePersisted('databus.inspector.width', INSPECTOR_DEFAULT_WIDTH);
inspectorWidth.value = Math.min(
  Math.max(Number(inspectorWidth.value) || INSPECTOR_DEFAULT_WIDTH, INSPECTOR_MIN_WIDTH),
  INSPECTOR_MAX_WIDTH
);
/** 拖拽中的实时宽度（拖拽结束才写回持久化值，避免每帧写 localStorage） */
const inspectorLiveWidth = ref<number | null>(null);
const inspectorResizing = ref(false);
const editorStyle = computed(() => {
  if (inspectorCollapsed.value) return {};
  const width = inspectorLiveWidth.value ?? inspectorWidth.value;
  return { '--inspector-w': `${width}px` };
});
let inspectorResizeStartX = 0;
let inspectorResizeStartWidth = 0;

function startInspectorResize(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  event.preventDefault();
  inspectorResizeStartX = event.clientX;
  inspectorResizeStartWidth = inspectorLiveWidth.value ?? inspectorWidth.value;
  inspectorLiveWidth.value = inspectorResizeStartWidth;
  inspectorResizing.value = true;
  (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
  window.addEventListener('pointermove', onInspectorResizeMove);
  window.addEventListener('pointerup', onInspectorResizeUp);
  window.addEventListener('pointercancel', onInspectorResizeUp);
}

function onInspectorResizeMove(event: PointerEvent) {
  if (!inspectorResizing.value) return;
  const maxByWindow = Math.max(
    INSPECTOR_MIN_WIDTH,
    Math.floor(window.innerWidth * 0.45)
  );
  const next = Math.min(
    Math.max(inspectorResizeStartWidth + (event.clientX - inspectorResizeStartX), INSPECTOR_MIN_WIDTH),
    Math.min(INSPECTOR_MAX_WIDTH, maxByWindow)
  );
  inspectorLiveWidth.value = next;
}

function onInspectorResizeUp() {
  if (!inspectorResizing.value) return;
  inspectorResizing.value = false;
  if (inspectorLiveWidth.value != null) {
    inspectorWidth.value = inspectorLiveWidth.value;
  }
  inspectorLiveWidth.value = null;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
  window.removeEventListener('pointermove', onInspectorResizeMove);
  window.removeEventListener('pointerup', onInspectorResizeUp);
  window.removeEventListener('pointercancel', onInspectorResizeUp);
}

function resetInspectorWidth() {
  inspectorWidth.value = INSPECTOR_DEFAULT_WIDTH;
  inspectorLiveWidth.value = null;
}

onBeforeUnmount(() => {
  if (inspectorResizing.value) {
    onInspectorResizeUp();
  }
});
// 全屏编辑器宿主右侧组件库收起态（工作台宿主的资源树开合由工作台 header 管）
const { collapsed: drawerCollapsedRef, setCollapsed: setPropsCollapsed } =
  usePanelCollapse('databus.drawer.collapsed');
const propsCollapsed = props.host === 'editor' ? drawerCollapsedRef : computed(() => false);

// 编辑器整体全屏（浮层/物料/画布/属性区一同进入），供画布控制条按钮 inject 调用
const rootRef = ref<HTMLElement | null>(null);
provideEditorFullscreen(rootRef);

// 在父组件创建 Vue Flow store 实例并注入子树，FlowCanvas 通过 useVueFlow() 拿到同一实例
const { getNodes, getEdges, setNodes, setEdges, fitView, vueFlowRef, onNodeDragStop } = useVueFlow();

// ELK 自动排列：提升到顶层，供 canvasController（结构变更后）调用
const { autoLayout: runAutoLayout } = useAutoLayout(treeModel);

/**
 * 视口是否已在「真实尺寸」下自适应过。
 * 工作台用 v-show 保活，非激活 tab 是 display:none（容器 0×0），此时加载链路触发的
 * fitView 会按 0 尺寸算出无效视口，切回来就看到画布内容贴在左上角（像是没排过版）。
 * 隐藏态那次不计入，等该 tab 第一次被激活、容器有尺寸时补一次 fitView。
 */
let viewportSettled = false;
function settleViewportOnce() {
  if (viewportSettled) {
    return;
  }
  const host = vueFlowRef.value;
  if (!host || !host.clientWidth || !host.clientHeight || !getNodes.value.length) {
    return; // 还没尺寸或链路还没进画布，等下一次激活/加载
  }
  viewportSettled = true;
  fitView({ padding: 0.2 });
}

// 撤销/重做历史栈：数据源切换到 ElNode 树快照
const { undo, redo, canUndo, canRedo, push, reset } = useFlowHistory(
  { treeModel, getNodes, setNodes, setEdges },
  { onRestored: () => runAutoLayout({ fitView: false }) }
);

// 实时 EL 预览：直接从模型树序列化 CmpProperty，结构变更由控制器 commit 回调触发。
// 实例经抽屉名片透传给右侧 FlowElPreview（工作台抽屉在 Pane 外，不再走 provide/inject）
const elPreview = useElPreview(treeModel);

// 画布操作控制器：改树→重投影→入栈→EL 预览刷新
const ctrl = provideCanvasController({
  treeModel,
  // 每次真实编辑都立刻置脏：不能只靠 watch(canUndo)，保存后 canUndo 一直是 true，
  // 之后再改永远不会跳回 false→true，脏圆点就再也不亮（AI 覆盖判定会误判成「画布干净」）
  pushHistory: () => {
    dirty.value = true;
    push();
  },
  onCommit: () => elPreview.schedule(),
  autoLayout: runAutoLayout
});

// 节点拖拽结束：回写坐标到模型树缓存（跨重投影保留位置）
onNodeDragStop(({ node }) => {
  treeModel.cachePosition(node.id, node.position.x, node.position.y);
});

const saving = ref(false);
const resultVisible = ref(false);
const elResult = ref('');

const selectedNode = computed<Node<CmpNodeData> | null>(() => {
  if (!ctrl.selectedId.value) return null;
  return (
    (getNodes.value.find((n) => n.id === ctrl.selectedId.value) as Node<CmpNodeData> | undefined) ??
    null
  );
});

// selectedId 可能是 node id 或 edge id：node 找不到时再试 edges
const selectedEdge = computed<Edge | null>(() => {
  if (!ctrl.selectedId.value || selectedNode.value) return null;
  return (getEdges.value.find((e) => e.id === ctrl.selectedId.value) as Edge | undefined) ?? null;
});

/** 画布选中/点空白：同步选中态，并自动展开左侧检查器（仅手动收起才保持关闭） */
function onCanvasSelect(id: string | null) {
  ctrl.select(id);
  setInspectorCollapsed(false);
}

/** CmpProps 改参：重投影 + 入栈 + EL 预览刷新 */
function onPropsChange() {
  ctrl.commit();
}

function onDropNode(payload: { type: string; x: number; y: number }) {
  ctrl.insertNodeAt(payload.type, payload.x, payload.y);
}

// 双击节点 → 下钻：
// - CHAIN 引用卡 → 打开子链路画布
//   - workbench 宿主：emit open-chain 由工作台新开 tab（同链单例，不影响当前未保存画布）
//   - editor 宿主：新浏览器窗口打开（与 ChainSelect.openable 同口径，独立窗口隔离）
//   子链 chainCode 存在节点 cmpId（projectChain 写入），从共享链路选项缓存里解析出 id/名称。
// - 业务组件卡 → 打开组件详情 tab（defType 即组件编码，物料/内置件通吃）
//   仅 workbench 宿主支持（工作台台账以 code 为正身开 detail tab）；editor 独立窗口降级提示。
const chainOpts = useChainOptions(() => ({ pageNum: 1, pageSize: 1000, isTemplate: DATABUS_TEMPLATE_FLAG_NO }));
const router = useRouter();

async function onNodeDblClick(node: Node<CmpNodeData>) {
  // 只读分享态：不允许下钻导航（跳子链/开详情 tab 都属编辑流导航）
  if (isReadonly.value) return;
  const data = node.data;
  if (!data) return;
  // 双击业务组件卡 → 打开组件详情（排除虚拟节点/操作符/连线锚点/占位符）
  if (data.defType !== DATABUS_CHAIN_DEF_TYPE) {
    if (!data.defType || data.virtual || data.operator || data.junctionOf || data.placeholderOf) return;
    if (props.host === 'workbench') {
      emit('open-component', data.defType, data.label || data.defType);
    } else {
      ElMessage.info('组件详情请前往工作台查看');
    }
    return;
  }
  const code = data.cmpId;
  if (!code) {
    ElMessage.warning('该子流程未选择引用的链路');
    return;
  }
  const rows = await chainOpts.ensure();
  const target = rows.find((c) => c.chainCode === code);
  if (!target || !target.id) {
    ElMessage.warning(`子流程「${code}」不存在或不可打开`);
    return;
  }
  const title = target.chainName || code;
  if (props.host === 'workbench') {
    emit('open-chain', target.id, title);
  } else {
    const editorRoute = router
      .getRoutes()
      .find((r) => r.path.endsWith('/editor') && r.path.includes('databus'));
    if (!editorRoute) {
      ElMessage.error('未找到编辑器路由，请确认编辑器隐藏菜单已加载');
      return;
    }
    const href = router.resolve({ path: editorRoute.path, query: { id: String(target.id) } }).href;
    window.open(href, `databus_chain_${code}`);
  }
}

// ── 右侧抽屉名片（DrawerPort）────────────────────────────────────────────
// 全屏编辑器：Pane 内 EditorDrawer 直传；工作台：watch(active) 上报工作台级单例。
// treeModel/controller 随名片携带，供抽屉内属性子组件经 DrawerPortBridge 桥接 inject。
const outlineItems = useOutlineItems(treeModel);

/** 抽屉名片携带的变量清单（useChainDocument 在下方初始化，这里先占位再同步） */
const portVariables = ref<ChainVariable[]>([]);

const drawerPort: DrawerPort = {
  uid: nextDrawerPortUid(),
  treeModel,
  variables: portVariables,
  controller: ctrl,
  selectedNode,
  selectedEdge,
  deleteNode: (id) => ctrl.requestDeleteNode(id),
  commit: onPropsChange,
  elPreview,
  outline: {
    items: outlineItems,
    selectedId: ctrl.selectedId,
    locate: (id) => ctrl.revealNode(id)
  }
};

// 其他入口引起的选中（如拖入新节点自动选中）同样自动展开检查器
watch(
  [drawerPort.selectedNode, drawerPort.selectedEdge],
  ([node, edge]) => {
    if (node || edge) setInspectorCollapsed(false);
  },
  { flush: 'post' }
);

if (props.host === 'workbench') {
  // 激活画布递名片（immediate：v-for 中仅激活 Pane 上报）；切走停 EL 后台刷新省请求。
  // 切 tab 时新激活 Pane 立即覆盖名片；卸载时若名片仍指向自己（全部关光）才清空。
  watch(
    () => props.active,
    (active) => {
      if (active) {
        setActiveDrawerPort(drawerPort);
        // 从 display:none 切回来才拿到真实尺寸：隐藏态没算成的视口在这里补一次。
        // 双层 rAF：先等 v-show 后的 ResizeObserver 完成尺寸测量，再 fitView
        nextTick(() => requestAnimationFrame(() => requestAnimationFrame(settleViewportOnce)));
      } else {
        elPreview.active.value = false;
      }
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    if (useActiveDrawerPort().value === drawerPort) setActiveDrawerPort(null);
  });
}

// 保存链路 / 生成 EL / 试运行共用的画布前置校验与清空（逻辑下沉 composable）
const { resetCanvas, ensureCanvasHasNodes, ensureDataSpacesValid } = useCanvasGuards({
  treeModel,
  getNodes,
  setNodes,
  setEdges,
  select: (id) => ctrl.select(id)
});

// 链路文档：编辑态标识/业务元数据/入参登记表 + 加载/保存/返回/路由初始化
const {
  editingId,
  chainId,
  chainName,
  chainStatus,
  chainOwner,
  chainSaving,
  loadedUpdateTime,
  inputParams,
  inputParamsVisible,
  onInputParamsSave,
  variables,
  variablesVisible,
  onVariablesSave,
  loadChainToEditor,
  saveChain,
  backToList,
  redirectToChainList,
  initFromRoute
} = useChainDocument({
  treeModel,
  getNodes,
  getEdges,
  setNodes,
  setEdges,
  select: (id) => ctrl.select(id),
  autoLayout: () => ctrl.autoLayout(),
  resetHistory: reset,
  ensureCanvasHasNodes,
  ensureDataSpacesValid
});

// 参数框「可用数据 - 变量」组消费链路变量清单
provide(CHAIN_VARIABLES_KEY, variables);
watch(variables, (list) => { portVariables.value = list; }, { immediate: true });

// 画布右上辅助工具（EL 预览 / 大纲）：仅编辑态且画布有真实节点时露出
const showCanvasAux = computed(
  () => !isReadonly.value && !isPreview.value && drawerPort.outline.items.value.length > 0
);

/**
 * 变量清单保存：改名联动重写全树引用（画布参数、出参声明、表达式内路径片段），
 * 有引用被改写时统一走 commit 重投影 + 入栈 + EL 预览刷新。
 */
function handleVariablesSave(
  list: ChainVariable[],
  renames: Array<{ from: string; to: string }> = []
) {
  onVariablesSave(list);
  if (renames.length === 0) return;
  const updated = treeModel.renameVariables(renames);
  if (updated > 0) {
    ElMessage.success(`变量已改名，联动更新了 ${updated} 处引用`);
    ctrl.commit();
  }
}

// 只读态（只读分享态：单列画布，不渲染物料区/右抽屉，编辑动作与快捷键全部短路）：
// （decisions §十四-7 扩展）并入「非本人链路只读」——审核者从审核详情打开
// 他人链路仅查看，硬拦截在后端 updateByBo owner 校验；系统行（create_by 空）不置只读
const isReadonly = computed(
  () => props.readonly === true || (chainOwner.value != null && chainOwner.value !== useUserStore().userId)
);

/**
 * 已发布链路 → 运行走正式执行（跑已发布版本、落执行记录）；
 * 未发布 / 无执行权限 / 独立编辑器窗口 → 仍跑当前画布、不落库。
 * 用户只看到同一个「运行」入口，模式判断只收在这一处，界面不体现。
 */
const publishedChainId = computed<number | string | null>(() => {
  if (props.host !== 'workbench' || isPreview.value || isReadonly.value) return null;
  if (chainStatus.value !== CHAIN_STATUS.ENABLED) return null;
  if (!checkPermi(['databus:execution:execute'])) return null;
  return editingId.value;
});

// ── tab 脏圆点信号（上报工作台 tab 壳，editor 宿主无人接听、无副作用） ──
// 不用 useFlowHistory.isDirty()：它是普通函数非响应式，且语义是「防抖窗口内
// 未入栈改动」（commit 会推进基线）。这里用独立 ref：canUndo 响应式且只在
// 真实编辑（commit 入栈）后变 true；加载换链/保存成功时归零。
const dirty = ref(false);
watch(canUndo, (v) => {
  if (v) dirty.value = true;
});
// 换链/首次加载（editingId 变化即 loadChainToEditor 完成赋值）归零
watch(editingId, () => {
  dirty.value = false;
});
watch(dirty, (v) => {
  // 预览链路不落库，不点亮 tab 脏点
  emit('dirty-change', isPreview.value ? false : v);
});

/** 保存链路（包装）：成功后脏圆点归零，失败保持脏（提醒未保存） */
async function handleSaveChain() {
  if (isPreview.value) {
    ElMessage.info('预览链路不落库，无法保存');
    return;
  }
  try {
    await saveChain();
    dirty.value = false;
  } catch {
    // 请求异常已在 axios 拦截器统一提示，此处仅保持脏态
  }
}

async function saveAsEl() {
  if (!ensureCanvasHasNodes()) return;
  if (!ensureDataSpacesValid()) return;

  // 直接从模型树序列化，不读画布 nodes/edges
  const cmpProperty = treeModel.toCmpProperty();
  if (!cmpProperty) {
    ElMessage.warning('画布上还没有真实组件');
    return;
  }

  saving.value = true;
  try {
    const { data } = await generateEl(cmpProperty);
    elResult.value = data.elStr ?? '';
    resultVisible.value = true;
  } finally {
    saving.value = false;
  }
}

// 试运行：入参/结果/步骤抽屉三态 + 必填拦截 + 步骤标题推断（逻辑下沉 composable）
// 工作台宿主把结果交给终端（行摘要 + 结果 tab）；独立编辑器窗口保留结果弹窗（无终端）
const runConsole = useRunConsole();
const { switchTab } = useWorkspaceTerminal();
/** 预览链路的运行标识（终端行与结果 tab 标题/编码） */
const previewRunTitle = ref('');
const previewRunCode = ref('');

/** 步骤明细「加入会话」的来源资源：编辑态取当前链路；草稿预览没有链路主键时留空 */
const previewContextSource = computed(() =>
  chainId.value == null
    ? undefined
    : { assetType: 'chain', assetId: chainId.value, assetName: chainName.value || undefined }
);

function onPreviewResult(payload: PreviewRunPayload) {
  const steps = payload.result.steps ?? [];
  const costMs = steps.reduce((sum, s) => sum + (s.timeSpent ?? 0), 0);
  runConsole.appendPreview({
    title: previewRunTitle.value || chainName.value || '运行',
    code: previewRunCode.value || chainId.value || '',
    chainId: editingId.value ?? undefined,
    level: payload.result.success ? 'success' : 'error',
    text: payload.result.success ? '' : payload.result.errorMessage || payload.result.message || '运行失败',
    costMs: costMs || null,
    result: payload.result,
    titleByTag: payload.titleByTag,
    requestJson: payload.requestJson
  });
  // 终端可能已开在别的流（watch 只在 open 由 false→true 时切）
  switchTab('run');
}

/** 正式执行结果：落一条链路运行记录到终端（行尾可跳执行详情） */
function onChainResult(result: DatabusExecutionResult) {
  runConsole.appendChain({
    code: chainId.value || result.chainId || '',
    level: result.success ? 'success' : 'error',
    text: result.success ? '' : result.message || '执行失败',
    costMs: result.costTime ?? null,
    recordId: result.recordId ?? null
  });
  switchTab('run');
}

const {
  previewVisible,
  previewRunning,
  previewRequest,
  previewResultVisible,
  previewResult,
  openPreview,
  runPreview,
  reopenPreview,
  stepTitle
} = usePreviewRun({
  treeModel,
  inputParams,
  variables,
  ensureCanvasHasNodes,
  ensureDataSpacesValid,
  draftComponentId: computed(() => props.previewDraftId),
  publishedChainId,
  onChainResult,
  onResult: props.host === 'workbench' ? onPreviewResult : undefined
});

// 冒泡是 teleport 到 body 的：工作台切走 tab 时 v-show 只隐藏画布，浮层会留在当前页面。
// 切走即收起（重新点试运行会按登记表重建入参），避免跨 tab 残留。
watch(
  () => props.active,
  (active) => {
    if (!active) previewVisible.value = false;
  }
);

/**
 * 画布与服务端版本对齐（补漏推送）：AI 落完草稿如果推送没到（SSE 断线、多标签同 token 顶号），
 * 画布会停在旧结构，本地试运行就会拿旧树跑出假失败。
 * 只在无未保存改动时按 updateTime 重拉，有本地改动一律不覆盖。
 */
async function syncIfStale() {
  const id = editingId.value;
  if (isPreview.value || isReadonly.value || id == null || dirty.value) {
    return;
  }
  try {
    const { data } = await getChain(id);
    const serverTime = data.updateTime ?? null;
    if (serverTime && serverTime !== loadedUpdateTime.value) {
      await loadChainToEditor(id);
      ElMessage.info('画布已同步为最新草稿');
    }
  } catch {
    // 版本检查失败不阻断试运行：按当前画布结构继续
  }
}

/** 发布/下线在资源树完成，常驻画布的状态会滞后；运行前补查一次，避免刚发布却仍走试运行 */
async function refreshChainStatusIfStale() {
  const id = editingId.value;
  if (id == null || isPreview.value || chainStatus.value === CHAIN_STATUS.ENABLED) {
    return;
  }
  try {
    const { data } = await getChain(id);
    chainStatus.value = data.status ?? chainStatus.value;
  } catch {
    // 状态补查失败不阻断运行：按本地状态继续
  }
}

/** 运行前先对齐版本，避免拿漏推送的旧结构跑出假失败；已发布链路跑库里的版本，无需对齐画布 */
async function handlePreviewExecute() {
  await refreshChainStatusIfStale();
  if (publishedChainId.value == null) {
    await syncIfStale();
  }
  await runPreview();
}

// 切回这条链的 tab 时补一次版本对齐（推送漏掉的更新在这里兜底）
watch(
  () => props.active,
  (active) => {
    if (active) {
      void syncIfStale();
    }
  }
);

// 文档动作注入：画布空白右键菜单/右上浮层 inject（IDE 化后顶栏已删，命令统一收口于此）
// 只读分享态给空壳：CmpContextMenu/FlowSidePanel 已被 FlowCanvas readonly 隐藏，空壳仅兜底
// 意外消费方（双击/快捷键等不走此表），保证不触发保存/试运行/生成 EL。
if (isReadonly.value) {
  provideEditorActions({
    canUndo: ref(false),
    canRedo: ref(false),
    undo: () => {},
    redo: () => {},
    reset: () => {},
    save: () => {},
    preview: () => {},
    openInputParams: () => {},
    openVariables: () => {},
    saveAsEl: () => {},
    chainSaving: ref(false),
    previewRunning: ref(false),
    previewVisible: ref(false)
  });
} else {
  provideEditorActions({
    canUndo,
    canRedo,
    undo,
    redo,
    reset: resetCanvas,
    save: handleSaveChain,
    preview: openPreview,
    openInputParams: () => {
      inputParamsVisible.value = true;
    },
    openVariables: () => {
      variablesVisible.value = true;
    },
    saveAsEl,
    chainSaving,
    previewRunning,
    previewVisible
  });
}

// 键盘快捷键：动作注入，window 绑定/解绑在 composable 内自理。
// workbench 多 canvas tab 共存时，非激活实例短路（undo/Delete 不串台）；只读态恒短路
useEditorHotkeys(
  {
    deselect: () => ctrl.deselect(),
    requestDeleteNode: () => ctrl.requestDeleteNode(),
    undo,
    redo,
    selectAll: () => ctrl.selectAll(),
    copy: () => ctrl.copy(),
    paste: () => ctrl.paste(),
    saveChain: handleSaveChain,
    saveAsEl
  },
  () => props.active && !isReadonly.value
);

/**
 * AI 画布重画（§3.8 全量重画）：loadFromCmpProperty → project() → controller.reproject() → revealNode。
 *
 * 只重建内存里的模型树与画布，不写库、不调 resetHistory（AI 改动靠服务端快照回滚，不指望 Ctrl+Z）。
 * §12.4 的脏画布判定与确认弹窗由宿主（工作区）在做，这里只管拿到允许后重画。
 */
function applyAgentCanvas(payload: {
  cmpProperty?: CmpProperty | null;
  updateTime?: string | null;
  revealNodeId?: string | null;
}) {
  treeModel.loadFromCmpProperty(payload.cmpProperty ?? null);
  treeModel.project();
  ctrl.reproject();
  // 服务端刚落完草稿，画布与库一致 → 清掉脏标记（watch(dirty) 会同步给宿主 tab）
  dirty.value = false;
  // 记下这次推送对应的库版本，后续切 tab/试运行据此判断是否又漏了推送
  loadedUpdateTime.value = payload.updateTime ?? null;
  elPreview.schedule();
  nextTick(() => {
    ctrl.autoLayout();
    if (payload.revealNodeId) {
      ctrl.revealNode(payload.revealNodeId);
    }
  });
}

/** 按服务端最新结构重建画布（「回到 AI 动手前」回滚成功后调用，回滚只认服务端快照） */
async function reloadFromServer() {
  const id = editingId.value ?? props.loadChainId;
  if (id == null) {
    return;
  }
  await loadChainToEditor(id);
  viewportSettled = true;
}

defineExpose({ applyAgentCanvas, reloadFromServer });

// 草稿预览链路：拉草稿 → 注瞬态物料 → 铺单节点树（不落库）；
// 草稿登记过的试运行入参一并写进编辑器状态，试运行弹窗就能预填默认值
const draftPreview = useDraftPreview({
  treeModel,
  reproject: () => ctrl.reproject(),
  autoLayout: () => ctrl.autoLayout(),
  applyInputParams: onInputParamsSave
});
onBeforeUnmount(() => draftPreview.dispose());

onMounted(() => {
  // 预拉物料（唯一数据源）：成功后重投影一次，把加载瞬间渲染为「未注册」的业务卡刷新成真物料
  void useComponentOptions()
    .ensureOptions()
    .then(() => ctrl.reproject());
  // 建立历史基线，保证撤销菜单初始禁用且首次编辑可撤销
  nextTick(reset);
  if (props.host === 'editor') {
    // 从链路列表「编排」跳入：query.id 指定已保存链路；无 id 直访（实验模式已废弃）立即送走
    if (!initFromRoute()) {
      redirectToChainList();
    }
  } else if (props.previewDraftId != null) {
    // 工作台宿主·草稿预览：单节点、纯内存；加载完落运行标识（终端行/结果 tab 用）
    void draftPreview.load(props.previewDraftId).then((info) => {
      if (!info) {
        return;
      }
      previewRunTitle.value = `预览 · ${info.name}`;
      previewRunCode.value = info.code;
      chainName.value = previewRunTitle.value;
      if (props.active && vueFlowRef.value?.clientWidth) {
        viewportSettled = true;
      }
    });
  } else if (props.loadChainId != null) {
    // 工作台宿主：v-show 保活 mount 一次即加载；同链单例保证 loadChainId 不再变化
    void loadChainToEditor(props.loadChainId).finally(() => {
      // 加载完时可见 → autoLayout 自带的那次 fitView 是有效视口，标记已定；
      // 隐藏 → 那次按 0 尺寸算的作废，留给激活时补（见 settleViewportOnce）
      if (props.active && vueFlowRef.value?.clientWidth) {
        viewportSettled = true;
      }
    });
  }
});
</script>

<style scoped>
/* 尺寸只定义一次：--inspector-size / --library-size 是常量；
   --inspector-w / --library-w 是网格实际列宽，折叠时置 0。
   单行网格：检查器（左）/ 画布（中）/ 组件库（右，仅全屏编辑器宿主）。 */
.databus-editor {
  --inspector-size: 300px;
  --library-size: 248px;
  --inspector-w: var(--inspector-size);
  --library-w: var(--library-size);

  display: grid;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: var(--inspector-w) minmax(0, 1fr) var(--library-w);

  /* 跟随 plus-ui 满高页面惯例（workflow 设计器/AI 聊天页同值） */
  height: calc(100vh - 123px);
  background-color: var(--el-bg-color);

  transition: grid-template-columns 0.2s ease;
}

/* 工作台内嵌宿主：高度交给工作台 tab 面板容器；组件来源在右侧资源树，
   网格只留检查器/画布两列（身份卡仅 editor 宿主渲染） */
.databus-editor.is-embedded {
  height: 100%;
  grid-template-columns: var(--inspector-w) minmax(0, 1fr);
}

/* 草稿预览链路：单节点不落库，检查器与组件库都不渲染，网格收成单列画布 */
.databus-editor.is-preview {
  grid-template-columns: minmax(0, 1fr);
}

.databus-editor.is-preview .databus-editor__canvas-wrap {
  grid-column: 1;
}

/* 只读分享态宿主：检查器/组件库都不渲染，网格收成单列画布，画布占第一轨道 */
.databus-editor.is-readonly {
  grid-template-columns: minmax(0, 1fr);
}

.databus-editor.is-readonly .databus-editor__canvas-wrap {
  grid-column: 1;
}

/* 检查器收起：列宽归零，画布外扩 */
.databus-editor.is-inspector-collapsed {
  --inspector-w: 0px;
}

/* 拖拽调整宽度期间关闭列宽过渡，避免宽度追不上指针 */
.databus-editor.is-inspector-resizing {
  transition: none;
}

/* 全屏编辑器右侧组件库折叠：只改列宽变量 */
.databus-editor.is-props-collapsed {
  --library-w: 0px;
}

/* 全屏态脱离 RuoYi 外壳后需撑满整个屏幕（否则底部露出 123px 空带）；
   UA 样式表对 :fullscreen 元素默认黑底，显式跟随页面背景色 */
.databus-editor:fullscreen {
  height: 100%;
  background-color: var(--el-bg-color);
}

/* body 容器让位：检查器 / 画布 / 组件库直接成为网格条目 */
.databus-editor__body {
  display: contents;
}

/* 左列：检查器（选中节点→属性，未选中→链路数据；替代原物料区） */
.databus-editor__inspector {
  position: relative;
  grid-column: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--db-surface, #fff);
  border-right: 1px solid var(--el-border-color-lighter);
  transition: border-right-color 0.2s ease;
}

/* 右缘拖拽热区：hover/拖拽时亮一条薄荷绿针线（与工作台 Splitter 同语言） */
.databus-editor__inspector-resizer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 5;
  width: 7px;
  cursor: col-resize;
  touch-action: none;
}

/* 针梭示意线用共享 DbResizeNeedle，这里只管 hover / 拖拽显隐 */
.databus-editor__inspector-resizer:hover :deep(.db-resize-needle),
.databus-editor__inspector-resizer.is-dragging :deep(.db-resize-needle) {
  opacity: 0.55;
}

.databus-editor__inspector-resizer.is-dragging :deep(.db-resize-needle) {
  opacity: 1;
}

/* 收起时热区不生效（整列已宽 0） */
.databus-editor.is-inspector-collapsed .databus-editor__inspector-resizer {
  pointer-events: none;
}

/* 轨道收 0 时隐掉竖边，避免画布左缘残留一根线 */
.databus-editor.is-inspector-collapsed .databus-editor__inspector {
  border-right-color: transparent;
}

.databus-editor__inspector-inner {
  width: 100%;
  height: 100%;
}

.databus-editor__canvas-wrap {
  position: relative;
  grid-column: 2;
  min-width: 0;
  min-height: 0;
}

/* 右列：全屏编辑器组件库（工作台里物料区雪藏，组件来源改为资源树拖拽） */
.databus-editor__library {
  grid-column: 3;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border-left: 1px solid var(--el-border-color-lighter);
  transition: border-left-color 0.2s ease;
}

.databus-editor__library.is-collapsed {
  border-left-color: transparent;
}

.databus-editor__library-inner {
  width: var(--library-size);
  height: 100%;
  overflow: hidden auto;
}

.databus-editor__library :deep(.cmp-palette) {
  width: var(--library-size);
  height: 100%;
}

/* 收起后画布右上角展开钮：与画布浮层控件同语言（26×26 白底卡片）。
   位于最右缘（right:12），自动排列圆钮在其左侧（FlowSidePanel margin-right:46 让位），
   top:14 对齐圆钮中线（15 + 24/2 - 26/2） */
/* 检查器收起后画布左上角的展开按钮：与画布浮层控件同语言（26×26、白底卡片） */
.databus-editor__inspector-expand {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background-color: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
  transition: color 0.15s, border-color 0.15s;
}

.databus-editor__inspector-expand:hover {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary-light-5);
}

/* 全屏编辑器组件库收起时，右上工具组左移让出展开钮（12 + 26 + 8） */
.databus-editor.is-props-collapsed:not(.is-embedded) :deep(.flow-side-panel.vue-flow__panel) {
  margin-right: 46px;
}

.databus-editor__props-expand {
  position: absolute;
  top: 14px;
  right: 12px;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background-color: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
  transition: color 0.15s, border-color 0.15s;
}

.databus-editor__props-expand:hover {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary-light-5);
}

</style>
