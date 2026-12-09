<!--
  执行记录详情 tab。
  与试运行结果同版式：正文列 720px，记录是「看」的界面；聊天走右侧 AI 栏，不在本 pane 内嵌输入。
-->
<template>
  <div
    class="execution-record-pane"
    data-context-type="execution-record"
    :data-context-anchor="`execution-record-${recordId}`"
  >
    <div class="execution-record-pane__scroll">
      <div class="db-pane-inner">
        <ExecutionRecordBody
          :record-id="recordId"
          :active="active"
          :refresh-token="refreshToken"
          :chat-enabled="chatEnabled"
          @rerun="(result: DatabusExecutionResult) => emit('rerun', result)"
          @open-file="(file: DatabusExecutionFileVo) => emit('open-file', file)"
          @ask-ai="(id: number | string, title?: string) => emit('ask-ai', id, title)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DatabusExecutionFileVo, DatabusExecutionResult } from '@/api/databus/execution/types';
import ExecutionRecordBody from './ExecutionRecordBody.vue';

defineOptions({ name: 'ExecutionRecordPane' });

withDefaults(
  defineProps<{
    /** 执行记录主键（雪花 id 可能为字符串） */
    recordId: number | string;
    /** 当前 tab 是否激活：控制进行中记录的轮询与实时耗时 */
    active?: boolean;
    /** 宿主自增的重载令牌 */
    refreshToken?: number;
    /** 是否显示「问 AI / 加入会话」；独立页无 AI 栏时关掉 */
    chatEnabled?: boolean;
  }>(),
  { active: false, refreshToken: 0, chatEnabled: true }
);

const emit = defineEmits<{
  (e: 'rerun', result: DatabusExecutionResult): void;
  (e: 'open-file', file: DatabusExecutionFileVo): void;
  (e: 'ask-ai', recordId: number | string, title?: string): void;
}>();
</script>

<style scoped>
.execution-record-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.execution-record-pane__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

/* 与试运行结果同宽：信息列不被拉散 */
.execution-record-pane :deep(.db-pane-inner) {
  max-width: 720px;
}
</style>