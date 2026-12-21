<!-- 画布右上工具组：运行 / 自动排列 / EL 预览 / 大纲。
     统一使用同款 el-button circle 圆钮、8px 间距、底部 tooltip；
     EL 预览与大纲仅在可编辑且画布有真实节点时出现，只读/草稿预览/空画布隐藏。 -->
<template>
  <Panel position="top-right" class="flow-side-panel">
    <div class="flow-side-panel__body">
      <div class="flow-side-panel__buttons">
        <FlowPreviewButton />
        <FlowLayoutButton />
        <template v-if="showAux && elPreview">
          <FlowElPreviewButton :preview="elPreview" />
        </template>
        <template v-if="showAux && outline">
          <FlowOutlineButton :outline="outline" />
        </template>
      </div>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { Panel } from '@vue-flow/core';
import FlowLayoutButton from './FlowLayoutButton.vue';
import FlowPreviewButton from './FlowPreviewButton.vue';
import FlowElPreviewButton from './FlowElPreviewButton.vue';
import FlowOutlineButton from './FlowOutlineButton.vue';
import type { ElPreviewController } from '../../composables/useElPreview';
import type { DrawerPort } from '../../composables/useDrawerPort';

defineOptions({ name: 'FlowSidePanel' });

withDefaults(
  defineProps<{
    elPreview?: ElPreviewController | null;
    outline?: DrawerPort['outline'] | null;
    /** 是否显示 EL 预览 / 大纲（非只读、非草稿预览、画布有真实节点） */
    showAux?: boolean;
  }>(),
  { elPreview: null, outline: null, showAux: false }
);
</script>

<style scoped>
.flow-side-panel__body {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

/* 横向工具组；Element Plus 全局 .el-button + .el-button { margin-left: 12px }
   在 flex 容器里会把第二颗圆钮顶偏，必须归零，间距统一交给 gap */
.flow-side-panel__buttons {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.flow-side-panel__buttons :deep(.el-button + .el-button) {
  margin-left: 0;
}

.flow-side-panel__buttons :deep(.flow-side-panel__slot) {
  display: inline-flex;
}
</style>

<style>
/* 画布工具条弹层：接入 db-popper 令牌，固定高度滚动 */
.databus-canvas-popper.el-popover.el-popper {
  padding: 0;
  overflow: hidden;
  border-radius: var(--db-r-control, 10px) !important;
  box-shadow: var(--db-shadow-md) !important;
}

.databus-canvas-popper .flow-el-preview {
  height: 320px;
}

.databus-canvas-popper .flow-outline {
  max-height: 320px;
  overflow-y: auto;
}
</style>
