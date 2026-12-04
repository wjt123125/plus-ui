<!--
  standalone 监控详情页（databus-workspace-tabs.md §4.4 / §6.3）：
  /databus/standalone/monitor-detail。复用 MonitorDetailPane，与总览同壳同源。
  总览页的「查看详情 / 异常摘要」在独立窗体下跳到这里，?tab= 指定落地页签（flow/duration/error/ai）。
  返回总览不放在本页：独立窗的导航由壳统一提供（路由 meta.backTo → 左下悬浮钮），pane 保持与壳解耦。
-->
<template>
  <div class="sa-page">
    <MonitorDetailPane />
  </div>
</template>

<script setup name="DatabusStandaloneMonitorDetail" lang="ts">
import { watch } from 'vue';
import { useRoute } from 'vue-router';
import MonitorDetailPane from '@/views/databus/workspace/panel/MonitorDetailPane.vue';
import {
  focusMonitorDetailTab,
  type MonitorDetailTab
} from '@/views/databus/workspace/composables/useMonitorWindow';

const route = useRoute();

/** 只认四个已知页签，非法 query 落回详情自身默认（flow） */
const isDetailTab = (value: unknown): value is MonitorDetailTab =>
  value === 'flow' || value === 'duration' || value === 'error' || value === 'ai';

if (isDetailTab(route.query.tab)) {
  focusMonitorDetailTab(route.query.tab);
}

// 同页二次深链（路由 query 变化但组件不重建）时同步落地页签
watch(
  () => route.query.tab,
  (value) => {
    if (isDetailTab(value)) {
      focusMonitorDetailTab(value);
    }
  }
);
</script>

<style scoped>
.sa-page {
  position: absolute;
  inset: 0;
  min-width: 0;
}
</style>