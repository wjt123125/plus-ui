<!-- 运行浮钮：右上浮层唯一的主操作（IDE 化去顶栏后，保存走 Ctrl+S/右键菜单，不设按钮） -->
<template>
  <el-tooltip
    :content="runTooltip"
    placement="bottom"
    :disabled="act.previewVisible.value"
  >
    <el-button
      class="flow-tool-btn flow-preview-trigger"
      type="success"
      size="small"
      circle
      :loading="act.previewRunning.value"
      @click="act.preview()"
    >
      <el-icon><VideoPlay /></el-icon>
    </el-button>
  </el-tooltip>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useVueFlow } from '@vue-flow/core';
import { VideoPlay } from '@element-plus/icons-vue';
import { useEditorActions } from '../../composables/useEditorActions';
import { isDebuggableCanvasNode } from '../../composables/debugSelection';

defineOptions({ name: 'FlowPreviewButton' });

const act = useEditorActions();
const { getNodes } = useVueFlow();

/** 运行入口与图标不变，只按画布选中状态提示本次会跑整链还是调试选中节点 */
const runTooltip = computed(() => {
  const selected = getNodes.value.filter((n) => n.selected);
  if (!selected.length) {
    return '运行整链';
  }
  if (selected.some((n) => !isDebuggableCanvasNode(n))) {
    return '已选中网关/容器等节点：局部调试仅支持普通节点或连续段';
  }
  if (selected.length === 1) {
    return '调试选中节点';
  }
  return `调试选中 ${selected.length} 个节点`;
});
</script>
