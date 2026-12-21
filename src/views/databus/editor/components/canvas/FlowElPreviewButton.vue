<!-- 画布右上辅助工具：EL 预览（按需弹出，打开时才请求生成） -->
<template>
  <el-popover
    v-model:visible="visible"
    placement="bottom-end"
    :width="460"
    :show-arrow="false"
    trigger="click"
    popper-class="db-popper databus-canvas-popper"
    @show="onShow"
    @hide="onHide"
  >
    <template #reference>
      <span class="flow-side-panel__slot">
        <el-tooltip content="EL 预览" placement="bottom" :disabled="visible">
          <el-button class="flow-tool-btn" size="small" circle>
            <el-icon><Document /></el-icon>
          </el-button>
        </el-tooltip>
      </span>
    </template>
    <FlowElPreview :preview="preview" />
  </el-popover>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { Document } from '@element-plus/icons-vue';
import { ElButton, ElIcon, ElPopover, ElTooltip } from 'element-plus';
import FlowElPreview from '../panels/FlowElPreview.vue';
import type { ElPreviewController } from '../../composables/useElPreview';

defineOptions({ name: 'FlowElPreviewButton' });

const props = defineProps<{ preview: ElPreviewController }>();

const visible = ref(false);

function onShow() {
  props.preview.active.value = true;
  void props.preview.refresh();
}

function onHide() {
  props.preview.active.value = false;
}
</script>
