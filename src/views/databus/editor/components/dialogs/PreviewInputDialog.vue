<!--
  试运行入参：锚定右上「试运行」浮钮的冒泡卡片，不再用居中模态对话框。
  内容仍是 AI 助手式输入坞（FileInputFields flat）：附件卡在上、整份请求 JSON 在下。
  显隐只由右上试运行浮钮切换（或 ESC），失焦不自动关闭，避免写一半被丢掉。
-->
<template>
  <el-popover
    :visible="visible"
    :virtual-ref="anchor ?? undefined"
    virtual-triggering
    placement="bottom-end"
    popper-class="db-scope db-preview-pop"
    :width="520"
    :persistent="false"
  >
    <div class="pv-pop" @keydown.esc="close">
      <FileInputFields
        ref="fileFieldsRef"
        flat
        :params="params"
        :model-value="request"
        @update:model-value="emit('update:request', $event)"
      >
        <!-- 发送钮落在输入卡右下角，与 AI 会话输入框同一位置 -->
        <template #actions>
          <button
            type="button"
            class="pv-pop__send"
            :class="{ 'is-running': loading }"
            :title="loading ? '执行中' : '试运行'"
            :aria-label="loading ? '执行中' : '试运行'"
            @click="emit('execute')"
          >
            <SvgIcon
              v-if="loading"
              icon-class="lucide:loader-circle"
              class="pv-pop__spin"
            />
            <SvgIcon v-else icon-class="lucide:send-filled" />
          </button>
        </template>
      </FileInputFields>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import type { ChainInputParam } from '@/api/databus/chain/types';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import FileInputFields from '../common/FileInputFields.vue';

useLucideSubset();

const props = withDefaults(
  defineProps<{
    visible: boolean;
    request: string;
    loading: boolean;
    /** 链路入参登记表：file / files 条目渲染附件卡 */
    params?: ChainInputParam[];
  }>(),
  { params: () => [] }
);

const emit = defineEmits<{
  'update:visible': [value: boolean];
  'update:request': [value: string];
  execute: [];
}>();

const fileFieldsRef = ref<InstanceType<typeof FileInputFields>>();
const anchor = ref<HTMLElement | null>(null);

function close() {
  emit('update:visible', false);
}

/**
 * 只在打开时解析锚点并清理上一次的附件状态。
 * 不做「点外面就关」：输入到一半点到别处（画布、右侧面板）不能把内容丢掉，
 * 显隐只由右上试运行浮钮切换（以及 ESC 主动关闭）。
 */
watch(
  () => props.visible,
  async visible => {
    if (!visible) {
      return;
    }
    const triggers = Array.from(document.querySelectorAll<HTMLElement>('.flow-preview-trigger'));
    anchor.value = triggers.find(el => el.offsetParent !== null) ?? triggers[0] ?? null;
    await nextTick();
    fileFieldsRef.value?.reset();
  },
  { immediate: true }
);
</script>

<style lang="scss" scoped>
.pv-pop {
  display: flex;
  flex-direction: column;
}

/* 执行：沿用 AI 会话输入框的发送钮——绿底纯黑图标，32×32 圆角方块 */
.pv-pop__send {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--db-r-control, 10px);
  background: var(--db-send, #0fdc78);
  color: var(--db-send-ink, #171717);
  font-size: 16px;
  cursor: pointer;
  transition:
    background-color 0.15s,
    opacity 0.15s,
    transform 0.1s;

  &:hover:not(.is-running) {
    background: var(--db-send-hover, #0dc26a);
  }

  &:active:not(.is-running) {
    transform: scale(0.94);
  }

  /* 执行中：图标转圈，按钮保持绿底不降透明度；同时挡住重复提交 */
  &.is-running {
    cursor: default;
    pointer-events: none;
  }
}

.pv-pop__spin {
  animation: pv-pop-spin 0.8s linear infinite;
}

@keyframes pv-pop-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>

<style lang="scss">
/* 浮层本体 teleport 到 body，scoped 选择器落不到，用 popper-class 限定 */
.db-preview-pop.el-popover.el-popper {
  padding: 14px;
  border: 1px solid var(--db-rule, rgba(60, 60, 67, 0.12));
  border-radius: var(--db-r-card, 14px) 6px var(--db-r-card, 14px) var(--db-r-card, 14px);
  background: var(--db-bg-solid, #fff);
  box-shadow: var(--db-shadow-md, 0 8px 24px rgba(0, 0, 0, 0.12));
}

/* 箭头交给 Element Plus 的 arrow 中间件定位：始终对准「试运行」浮钮中心，
   只把尺寸/圆角/描边调软，颜色与卡片完全同源，避免三角像另装上去的零件 */
.db-preview-pop .el-popper__arrow,
.db-preview-pop .el-popper__arrow::before {
  width: 8px;
  height: 8px;
}

/* 覆盖 .el-popper.is-light 自带的描边/底色：与卡片同色同描边才连成一体 */
.db-preview-pop.el-popper.is-light .el-popper__arrow::before {
  border-color: var(--db-rule, rgba(60, 60, 67, 0.12));
  background: var(--db-bg-solid, #fff);
}

/* 8px 的箭头比默认 10px 小，位置随之收 1px，保持露出的高度不变 */
.db-preview-pop.el-popper[data-popper-placement^='bottom'] > .el-popper__arrow {
  top: -4px;
}

.db-preview-pop.el-popper[data-popper-placement^='top'] > .el-popper__arrow {
  bottom: -4px;
}

.db-preview-pop.el-popper[data-popper-placement^='bottom'] > .el-popper__arrow::before {
  border-top-left-radius: 4px;
}

.db-preview-pop.el-popper[data-popper-placement^='top'] > .el-popper__arrow::before {
  border-bottom-right-radius: 4px;
}
</style>
