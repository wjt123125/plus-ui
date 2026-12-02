<!--
  试运行结果弹窗：仅独立编辑器窗口（host=editor，无 tab 容器）使用。
  工作台宿主的结果走「终端行摘要 + 结果 tab」，不弹窗；独立窗口没有 tab 可开，保留弹窗承载。
-->
<template>
  <el-dialog
    :model-value="visible"
    title="试运行结果"
    width="880px"
    append-to-body
    class="db-scope"
    :close-on-click-modal="false"
    @update:model-value="emit('update:visible', $event)"
  >
    <PreviewResultBody
      :result="result"
      :resolve-step-title="resolveStepTitle"
      :request-json="requestJson"
      :context-source="contextSource"
      :chat-enabled="chatEnabled"
    />
    <template #footer>
      <div class="preview-result-dialog__footer">
        <el-button @click="emit('update:visible', false)">关闭</el-button>
        <el-button type="success" @click="emit('reopen')">再跑一次</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import type { NodeStep, PreviewRunVo } from '@/api/databus/el/types';
import PreviewResultBody from './PreviewResultBody.vue';

defineProps<{
  visible: boolean;
  result: PreviewRunVo | null;
  /** 步骤标题推断依赖当前画布模型树，由 composable 注入 */
  resolveStepTitle: (row: NodeStep) => string;
  /** 本次实际发出的入参（画布宿主持有 previewRequest） */
  requestJson?: string;
  /** 步骤明细「加入会话」的来源资源 */
  contextSource?: { assetType?: string; assetId?: number | string; assetName?: string };
  /** 编辑器独立路由没有 AI 会话面板，默认不渲染「加入会话」 */
  chatEnabled?: boolean;
}>();

const emit = defineEmits<{
  'update:visible': [value: boolean];
  reopen: [];
}>();
</script>

<style scoped>
.preview-result-dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
</style>