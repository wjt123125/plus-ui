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
          <el-button
            class="flow-tool-btn flow-aux-btn flow-aux-btn--el"
            :class="{ 'is-active': visible }"
            size="small"
            circle
            aria-label="EL 预览"
          >
            <!-- 尖括号代码图标：一眼对应生成的 EL 表达式 -->
            <el-icon aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M8.5 7 3.5 12l5 5" />
                <path d="M15.5 7l5 5-5 5" />
                <path d="M13.5 4.5 10.5 19.5" />
              </svg>
            </el-icon>
          </el-button>
        </el-tooltip>
      </span>
    </template>
    <FlowElPreview :preview="preview" />
  </el-popover>
</template>

<script setup lang="ts">
import { ref } from 'vue';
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
