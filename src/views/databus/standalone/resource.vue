<!--
  standalone 资源查看器页（databus-workspace-tabs.md §6.3 写法 1 子路由）：/databus/standalone/resource/:id。
  工作台资源 tab 右键「新窗体」打开的就是这里：裸页只有查看器，不带 tab 条与资源树。
  身份全部走 URL：:id 是附件主键，fileName/mimeType/size 走 query（只在工具栏展示/选渲染器，缺失也能按 id 拉到内容）。
  key 绑定 :id：URL 变化时强制重建 pane（护栏④：变参不在原实例上抹残留）；雪花 id 用字符串防精度丢失。
-->
<template>
  <div class="sa-page">
    <ResourceViewerPane
      :key="attachmentId"
      :attachment-id="attachmentId"
      :file-name="fileName"
      :mime-type="mimeType"
      :file-size="fileSize"
    />
  </div>
</template>

<script setup name="DatabusStandaloneResource" lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import ResourceViewerPane from '@/views/databus/workspace/panel/ResourceViewerPane.vue';

const route = useRoute();

/** query 取值：vue-router 的 query 值是 string | string[] | null，只收非空字符串 */
function queryText(key: string): string | undefined {
  const v = route.query[key];
  return typeof v === 'string' && v ? v : undefined;
}

/** 附件主键（路由 :id）。雪花 id 超出 JS 安全整数，必须原样保留字符串：
 *  转 Number 会丢精度，后端 selectById 查不到，直接报「附件不存在」 */
const attachmentId = computed(() => {
  const raw = route.params.id;
  return typeof raw === 'string' && raw ? raw : undefined;
});

const fileName = computed(() => queryText('fileName'));
const mimeType = computed(() => queryText('mimeType'));

const fileSize = computed(() => {
  const n = Number(queryText('size'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
});
</script>

<style scoped>
.sa-page {
  position: absolute;
  inset: 0;
  min-width: 0;
}
</style>