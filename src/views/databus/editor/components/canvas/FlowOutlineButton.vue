<!-- 画布右上辅助工具：大纲（按需弹出，点击条目定位并关闭） -->
<template>
  <el-popover
    v-model:visible="visible"
    placement="bottom-end"
    :width="280"
    :show-arrow="false"
    trigger="click"
    popper-class="db-popper databus-canvas-popper"
  >
    <template #reference>
      <span class="flow-side-panel__slot">
        <el-tooltip content="大纲" placement="bottom" :disabled="visible">
          <el-button class="flow-tool-btn" size="small" circle>
            <el-icon><List /></el-icon>
          </el-button>
        </el-tooltip>
      </span>
    </template>
    <FlowOutline :items="items" :selected-id="selectedId" @locate="onLocate" />
  </el-popover>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { List } from '@element-plus/icons-vue';
import { ElButton, ElIcon, ElPopover, ElTooltip } from 'element-plus';
import FlowOutline from '../panels/FlowOutline.vue';
import type { DrawerPort } from '../../composables/useDrawerPort';

defineOptions({ name: 'FlowOutlineButton' });

const props = defineProps<{ outline: DrawerPort['outline'] }>();

const visible = ref(false);
const items = computed(() => props.outline.items.value);
const selectedId = computed(() => props.outline.selectedId.value);

function onLocate(id: string) {
  props.outline.locate(id);
  visible.value = false;
}
</script>
