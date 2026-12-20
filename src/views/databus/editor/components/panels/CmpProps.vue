<!--
  属性面板薄壳：直接读写 ElNode 模型树，不回写画布 data。
  只负责 header/不可编辑提示与五个编辑分支的装配；形态判据在 usePropsContext，
  条件槽与 SWITCH case 动作各自 provide，分支组件内聚在 cmp-props/ 目录。
-->
<template>
  <div class="cmp-props">
    <div v-if="!node" class="cmp-props__empty">
      <el-empty description="选中画布节点后配置参数" :image-size="80" />
    </div>

    <template v-else>
      <div class="cmp-props__header">
        <span class="cmp-props__title">
          <span class="cmp-props__dot" :style="{ backgroundColor: node.data.color }" />
          <span class="cmp-props__name">{{ ctx.headerLabel.value }}</span>
        </span>
        <span class="cmp-props__actions">
          <el-tag v-if="node.data.virtual" size="small" type="info">虚拟节点</el-tag>
          <el-tag v-else-if="ctx.isJunction.value" size="small" type="info">汇合点</el-tag>
          <el-tag v-else-if="ctx.isPlaceholder.value" size="small" type="info">空槽</el-tag>
          <el-tag v-else-if="node.data.operator" size="small" type="warning">算子</el-tag>
          <el-button
            v-if="!ctx.isJunction.value && !ctx.isPlaceholder.value"
            class="cmp-props__delete"
            text
            size="small"
            :icon="Delete"
            title="删除节点"
            aria-label="删除节点"
            @click="emit('delete', node.id)"
          />
          <el-button
            v-if="collapsible"
            class="cmp-props__fold"
            text
            size="small"
            :icon="Fold"
            title="收起数据区"
            aria-label="收起数据区"
            @click="emit('fold')"
          />
        </span>
      </div>

      <NodeTitleField v-if="ctx.canEditTitle.value" @data-change="emit('data-change')" />

      <el-alert
        v-if="node.data.virtual"
        :title="ctx.virtualHint.value"
        type="info"
        :closable="false"
        show-icon
      />

      <!-- junction/placeholder 不可编辑 -->
      <div v-else-if="ctx.isJunction.value || ctx.isPlaceholder.value" class="cmp-props__hint-box">
        <span v-if="ctx.isJunction.value">汇合锚点是分支结构自动产生的虚拟节点，不可单独编辑。</span>
        <span v-else>拖入业务组件可替换此空槽。</span>
      </div>

      <!-- 条件菱形未挂条件件：选择对应条件组件（SWITCH 兼管 case 分支名） -->
      <ConditionGateFields
        v-else-if="showConditionGate"
        @data-change="emit('data-change')"
      />

      <!-- 普通算子网关：SWITCH case / 布尔操作数导航 / CHAIN 引用 / tag -->
      <OperatorGateFields
        v-else-if="node.data.operator && !ctx.isConditionLeaf.value"
        @data-change="emit('data-change')"
      />

      <!-- switchRoute 手写表单（cases.target 吃画布 case 名，schema 表单无法表达） -->
      <SwitchRouteFields
        v-else-if="ctx.isSwitchRouteLeaf.value"
        @data-change="emit('data-change')"
      />

      <!-- 其他业务组件 / 已挂载的条件件 / AI 推理：数据空间 + schema 表单/JSON 双模 -->
      <SchemaLeafFields v-else-if="!ctx.isScriptLeaf.value" @data-change="emit('data-change')" />

      <!-- 脚本节点（script/booleanScript）：数据空间 + language + 脚本文本 -->
      <ScriptLeafFields v-else @data-change="emit('data-change')" />

    </template>

    <ReplaceConditionDialog />
  </div>
</template>

<script setup lang="ts">
import { computed, provide } from 'vue';
import type { Node } from '@vue-flow/core';
import { ElAlert, ElButton, ElEmpty, ElTag } from 'element-plus';
import { Delete, Fold } from '@element-plus/icons-vue';
import type { CmpNodeData } from '../../composables/useElTreeModel';
import ConditionGateFields from './cmp-props/ConditionGateFields.vue';
import NodeTitleField from './cmp-props/NodeTitleField.vue';
import OperatorGateFields from './cmp-props/OperatorGateFields.vue';
import ReplaceConditionDialog from './cmp-props/ReplaceConditionDialog.vue';
import SchemaLeafFields from './cmp-props/SchemaLeafFields.vue';
import ScriptLeafFields from './cmp-props/ScriptLeafFields.vue';
import SwitchRouteFields from './cmp-props/SwitchRouteFields.vue';
import { UPSTREAM_TAGS_KEY } from '@/views/databus/editor/components/schema-form/widgets/upstreamTags';
import { DATA_SOURCES_KEY } from '@/views/databus/editor/components/schema-form/widgets/dataSources';
import {
  createConditionSlotActions,
  provideConditionSlotActions
} from './cmp-props/useConditionSlot';
import {
  createPropsContext,
  providePropsContext
} from './cmp-props/usePropsContext';
import { createSwitchCasesActions, provideSwitchCasesActions } from './cmp-props/useSwitchCases';

const props = defineProps<{
  node: Node<CmpNodeData> | null;
  /** 是否在标题栏显示收起检查器按钮（工作台/全屏编辑器左侧检查器用） */
  collapsible?: boolean;
}>();

const emit = defineEmits<{
  (e: 'delete', id: string): void;
  (e: 'data-change'): void;
  (e: 'fold'): void;
}>();

// ── 面板上下文与共享动作：壳里各建一次，子分支组件 inject ──
const ctx = createPropsContext(computed(() => props.node));
providePropsContext(ctx);
// schema 通用控件（Prompt 变量插入）需要的上游数据空间名
provide(UPSTREAM_TAGS_KEY, ctx.upstreamTags);
// 参数框「可用数据」：上一步 / 可达上游节点 / 变量清单
provide(DATA_SOURCES_KEY, ctx.dataSources);

const notifyDataChange = () => emit('data-change');
const conditionSlot = createConditionSlotActions(ctx, notifyDataChange);
provideConditionSlotActions(conditionSlot);
provideSwitchCasesActions(createSwitchCasesActions(ctx, notifyDataChange));

/** 条件菱形且当前算子有候选条件件、但还没挂条件件 → 走条件件选择分支 */
const showConditionGate = computed(
  () =>
    !!props.node?.data.isCondition &&
    conditionSlot.condPickDefs.value.length > 0 &&
    !ctx.hasCondition.value
);
</script>

<style scoped>
.cmp-props {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 0 14px 16px;
  overflow-y: auto;
  background: var(--el-bg-color);
}

.cmp-props__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 24px 0;
}

/* 吸顶标题栏：长表单滚动时保持当前节点可见 */
.cmp-props__header {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 -14px 14px;
  padding: 12px 14px 10px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.cmp-props__title {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
  font-size: var(--db-fs-md, 13px);
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.cmp-props__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cmp-props__actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

/* 删除按钮：默认隐藏，hover 标题栏才出现；出现时常显红色 */
.cmp-props__delete {
  padding: 4px;
  color: var(--el-color-danger);
  opacity: 0;
  transition: opacity 0.12s ease, background-color 0.12s ease;
}

.cmp-props__header:hover .cmp-props__delete,
.cmp-props__delete:focus-visible {
  opacity: 1;
}

.cmp-props__delete:hover {
  color: var(--el-color-danger);
  background: var(--el-color-danger-light-9);
}

.cmp-props__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--el-fill-color-light);
}

.cmp-props__hint-box {
  padding: 10px 12px;
  border-radius: var(--db-r-tag, 7px);
  background: var(--el-fill-color-lighter);
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.6;
}

/* 表单排版统一：标签收小加粗、控件圆角、间距收紧，避免默认样式松散 */
.cmp-props :deep(.el-form-item) {
  margin-bottom: 14px;
}

.cmp-props :deep(.el-form-item__label) {
  margin-bottom: 4px !important;
  padding: 0;
  font-size: var(--db-fs-sm, 12px);
  font-weight: 600;
  line-height: 18px;
  color: var(--el-text-color-regular);
}

.cmp-props :deep(.el-form-item__error) {
  padding-top: 2px;
  font-size: 11px;
}

.cmp-props :deep(.el-input__wrapper),
.cmp-props :deep(.el-textarea__inner),
.cmp-props :deep(.el-select__wrapper) {
  border-radius: var(--el-border-radius-base, 10px);
}

.cmp-props :deep(.el-input-group__append) {
  border-radius: 0 var(--el-border-radius-base, 10px) var(--el-border-radius-base, 10px) 0;
}

.cmp-props :deep(.el-radio-group) {
  gap: 14px;
}

.cmp-props :deep(.el-radio) {
  height: 22px;
  font-size: 12px;
}

.cmp-props :deep(.el-alert) {
  border-radius: var(--db-r-tag, 7px);
}
</style>
