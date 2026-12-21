<!--
  分栏拖拽针梭示意线：两头细、中间稍粗的实色薄荷绿针形。
  绝对定位在宿主热区正中；默认透明，由宿主在 hover / 拖拽时切换 opacity。
-->
<template>
  <svg class="db-resize-needle" viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="M5 0C5.6 22 10 42 10 50C10 58 5.6 78 5 100C4.4 78 0 58 0 50C0 42 4.4 22 5 0Z" />
  </svg>
</template>

<script setup lang="ts">
defineOptions({ name: 'DbResizeNeedle' });
</script>

<style scoped lang="scss">
.db-resize-needle {
  position: absolute;
  top: 8px;
  left: 50%;
  width: 2px;
  height: calc(100% - 16px);
  fill: var(--db-mint);
  opacity: 0;
  pointer-events: none;
  transform: translateX(-50%);
  transition: opacity var(--db-dur-fast) var(--db-ease);
}
</style>
