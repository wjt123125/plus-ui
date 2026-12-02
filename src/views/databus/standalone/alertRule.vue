<!--
  standalone 告警规则页（databus-workspace-tabs.md §6.3 写法 1 子路由）：/databus/standalone/alert-rule。
  复用 AlertRulePane 的 embedded 模式：列表↔表单在本窗体内部切换，不依赖工作台 tab 容器。
-->
<template>
  <div class="sa-page">
    <AlertRulePane embedded />
  </div>
</template>

<script setup name="DatabusStandaloneAlertRule" lang="ts">
import AlertRulePane from '@/views/databus/workspace/panel/AlertRulePane.vue';
</script>

<style scoped>
.sa-page {
  position: absolute;
  inset: 0;
  min-width: 0;
}
</style>