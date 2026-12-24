<!--
  通用状态圆点（databus 通用件）。
  用小尺寸实心圆 + 淡色光环区分状态，不依赖文案；title 可提供悬浮说明。
-->
<template>
  <span class="db-status-dot" :class="`db-status-dot--${tone}`" :title="title" />
</template>

<script setup lang="ts">
defineOptions({ name: 'DbStatusDot' });

withDefaults(
  defineProps<{
    /** 语义色：绿=成功/正常，红=失败/异常，橙=警告/已下线，灰=未知/停用 */
    tone?: 'success' | 'danger' | 'warning' | 'muted';
    /** 悬浮提示（无障碍与鼠标悬停共用） */
    title?: string;
  }>(),
  { tone: 'success', title: undefined }
);
</script>

<style lang="scss" scoped>
.db-status-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;

  &--success {
    background: #12c96a;
    box-shadow: 0 0 0 1.5px rgba(18, 201, 106, 0.16);
  }

  &--danger {
    background: #ff3b30;
    box-shadow: 0 0 0 1.5px rgba(255, 59, 48, 0.16);
  }

  &--warning {
    background: #ff9f0a;
    box-shadow: 0 0 0 1.5px rgba(255, 159, 10, 0.16);
  }

  &--muted {
    background: #98989d;
    box-shadow: 0 0 0 1.5px rgba(152, 152, 157, 0.16);
  }
}
</style>
