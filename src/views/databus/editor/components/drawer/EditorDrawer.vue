<!--
  画布左侧检查器：顶部固定「组件 | 链路」双入口，内容与选中态解耦。
  - 点节点/连线 → 组件页显示选中项；
  - 点画布空白 → 只取消选中，不自动切到链路（组件页停在未选中空态）；
  - 链路只能由用户主动点 tab 进入，进入后点空白保持当前内容。
  EL 预览与大纲已移到画布右上工具条按需弹出；资源树在工作台右侧栏。 -->
<template>
  <div class="editor-drawer" :class="{ 'is-collapsed': collapsed }">
    <div class="editor-drawer__tabs" role="tablist" aria-label="检查器视图">
      <DbSeg
        class="db-seg--compact editor-drawer__seg"
        :options="inspectorOptions"
        :model-value="activeTab"
        @change="onTabChange"
      />
      <span class="editor-drawer__head-actions">
        <el-button
          v-if="collapsible"
          class="editor-drawer__fold"
          text
          size="small"
          :icon="Fold"
          title="收起数据区"
          aria-label="收起数据区"
          @click="emit('fold')"
        />
      </span>
    </div>
    <div class="editor-drawer__body">
      <!-- 桥接子树：属性组件仍 inject treeModel/canvasController；key 随画布切换重建 -->
      <DrawerPortBridge :key="port.uid" :port="port">
        <DataContextPanel v-if="activeTab === 'data'" :selected-id="selectedNode?.id ?? null" />
        <CmpProps
          v-else-if="selectedNode"
          :node="selectedNode"
          :collapsible="false"
          @delete="port.deleteNode($event)"
          @data-change="port.commit()"
        />
        <EdgeProps v-else-if="selectedEdge" :edge="selectedEdge" />
        <div v-else class="editor-drawer__neutral">
          <el-empty :image-size="56" description="未选中节点或连线" />
        </div>
      </DrawerPortBridge>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElEmpty } from 'element-plus';
import { Fold } from '@element-plus/icons-vue';
import type { Edge, Node } from '@vue-flow/core';
import DrawerPortBridge from './DrawerPortBridge.vue';
import DbSeg, { type DbSegOption } from '@/views/databus/workspace/components/DbSeg.vue';
import CmpProps from '../panels/CmpProps.vue';
import DataContextPanel from '../panels/DataContextPanel.vue';
import EdgeProps from '../panels/EdgeProps.vue';
import type { CmpNodeData } from '../../composables/useElTreeModel';
import type { DrawerPort } from '../../composables/useDrawerPort';

defineOptions({ name: 'EditorDrawer' });

const props = withDefaults(
  defineProps<{
    /** 当前画布的名片 */
    port: DrawerPort;
    collapsed?: boolean;
    /** 是否在标题栏显示收起检查器按钮 */
    collapsible?: boolean;
  }>(),
  { collapsed: false, collapsible: false }
);

const emit = defineEmits<{ fold: [] }>();

// port 内字段多为 Ref，模板经普通对象访问不会自动解包，统一在这里显式解包
const selectedNode = computed<Node<CmpNodeData> | null>(() => props.port.selectedNode.value);
const selectedEdge = computed<Edge | null>(() => props.port.selectedEdge.value);

/** 检查器视图：props=选中项属性，data=链路数据；只能由用户点 tab 切到 data，点空白不自动切 */
type InspectorTab = 'props' | 'data';
const activeTab = ref<InspectorTab>('props');
/** 检查器分段项：统一走全局 DbSeg（databus 唯一分段控件） */
const inspectorOptions: DbSegOption[] = [
  { label: '组件', value: 'props' },
  { label: '链路', value: 'data' }
];

function onTabChange(value: string | number) {
  activeTab.value = value as InspectorTab;
}

// 选中项变化（点节点/连线、拖入自动选中、大纲定位等）回到组件页；
// 只看 id 而不是对象引用，避免属性编辑重投影时误切走用户正在看的链路页。
watch(
  () => [selectedNode.value?.id ?? null, selectedEdge.value?.id ?? null] as const,
  ([nodeId, edgeId], prev) => {
    if (!nodeId && !edgeId) {
      return;
    }
    if (prev && prev[0] === nodeId && prev[1] === edgeId) {
      return;
    }
    activeTab.value = 'props';
  }
);
</script>

<style scoped>
.editor-drawer {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background-color: var(--db-surface, var(--el-bg-color));
  border-radius: var(--db-r-card);
}

.editor-drawer.is-collapsed {
  border-radius: 0;
}

.editor-drawer__tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  /* 34px：与右侧资源树 tab 条、工作台 header、AI 栏头齐成一条水平线 */
  height: 34px;
  padding: 0 8px 0 12px;
}

/* 分段外观由全局 .db-seg / .db-seg__item 提供（DbSeg），紧凑尺寸走 .db-seg--compact */
.editor-drawer__head-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.editor-drawer__neutral {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 24px 0 32px;
}

/* 滚动条按需出现：平时隐藏，hover 数据区时才显示；内容不足一屏不占位 */
.editor-drawer__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.editor-drawer__body:hover {
  scrollbar-color: rgba(60, 60, 67, 0.18) transparent;
}

.editor-drawer__body::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.editor-drawer__body::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: transparent;
}

.editor-drawer__body:hover::-webkit-scrollbar-thumb {
  background: rgba(60, 60, 67, 0.18);
}

.editor-drawer__body::-webkit-scrollbar-track {
  background: transparent;
}
</style>
