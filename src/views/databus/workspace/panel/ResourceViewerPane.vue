<!--
  资源查看器 tab（2026-11-30）：AI 附件「查看原图 / 查看文件」与文件卡缩略图共用。
  图片与文档同 kind（resource-view），按来源 + 主键单例打开（AI 附件 attachmentId / 运行文件 fileId），tab 只存身份不存文件本体。
  文件字节由本组件用 axios 拉（带标准 Authorization 头），再以 File 交给 viewer：
  viewer 自己按 URL fetch 时不带业务鉴权头，取不到受保护的字节。
  按需装配 preset-lite（图片/文本）+ preset-office（PDF/Office），不引 full 包，避免首屏拖大。
-->
<template>
  <div class="resource-view">
    <el-empty v-if="!sourceId" description="缺少文件信息，无法查看" :image-size="80" />
    <div v-else-if="loading" class="resource-view__loading">文件加载中…</div>
    <FileViewer
      v-else-if="file"
      :key="`${sourceId}-${viewerOptions.theme}`"
      class="resource-view__viewer"
      :file="file"
      :name="file.name"
      :type="fileExt"
      :size="fileSize ?? file.size"
      :options="viewerOptions"
      @error="loadError = $event"
    />
    <el-empty v-else :image-size="80" :description="loadError || '文件加载失败'" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useDark } from '@vueuse/core';
import { FileViewer, type FileViewerOptions } from '@file-viewer/vue3';
import { fileViewerPresetLite } from '@file-viewer/preset-lite';
import { fileViewerPresetOffice } from '@file-viewer/preset-office';
import '@file-viewer/vue3/dist/file-viewer3.css';
import { getAgentAttachmentBlob } from '@/api/databus/agent';
import { getDatabusFileBlob } from '@/api/databus/file';

defineOptions({ name: 'ResourceViewerPane' });

const props = defineProps<{
  /** 文件来源：attachment＝AI 附件（默认），databus＝执行记录里的运行文件 */
  fileOrigin?: 'attachment' | 'databus';
  /** 后端附件主键；同附件只开一个 tab，换附件换 tab。雪花 id 是字符串，别转 Number */
  attachmentId?: number | string;
  /** 运行文件主键（fileOrigin=databus 时使用），同样原样透传 */
  fileId?: number | string;
  /** 原始文件名：viewer 按后缀选渲染器，也是工具栏展示名 */
  fileName?: string;
  /** MIME 类型（文件名缺后缀时用来补扩展名） */
  mimeType?: string;
  /** 字节数（工具栏大小展示用，缺省取 File 实际大小） */
  fileSize?: number;
}>();

/** 两种来源共用一个 viewer，只是字节接口不同 */
const sourceId = computed(() => (props.fileOrigin === 'databus' ? props.fileId : props.attachmentId));

const file = ref<File>();
const loading = ref(false);
const loadError = ref('');

/** 文件名没后缀时（如「粘贴的图片」）用 MIME 补一个，viewer 靠后缀选渲染器 */
const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/zip': 'zip'
};

function resolveFileName(id: number | string): string {
  const name = props.fileName?.trim();
  if (name && /\.[a-z0-9]{1,8}$/i.test(name)) return name;
  const ext = (props.mimeType && MIME_EXT[props.mimeType]) || '';
  const fallback = props.fileOrigin === 'databus' ? `file-${id}` : `attachment-${id}`;
  return `${name || fallback}${ext ? `.${ext}` : ''}`;
}

/** viewer 的 type 要扩展名而不是 MIME，交给它显式覆盖自动识别 */
const fileExt = computed(() => /\.([a-z0-9]+)$/i.exec(file.value?.name ?? '')?.[1].toLowerCase());

/**
 * 拉字节 → 包 File → 交给 viewer。
 * 后端异常时全局处理器仍返回 HTTP 200 + JSON，responseType=blob 会把它当文件收下，
 * 这里识别出来还原成可读错误，避免 viewer 去解码一段 JSON。
 */
watch(
  () => [props.fileOrigin, sourceId.value] as const,
  async ([origin, id]) => {
    file.value = undefined;
    loadError.value = '';
    if (!id) return;
    loading.value = true;
    try {
      const blob = origin === 'databus' ? await getDatabusFileBlob(id) : await getAgentAttachmentBlob(id);
      if (blob.type.includes('application/json')) {
        const text = await blob.text();
        let msg = origin === 'databus' ? '文件读取失败' : '附件读取失败';
        try {
          msg = JSON.parse(text)?.msg || msg;
        } catch {
          // 不是 JSON 就保留默认文案
        }
        throw new Error(msg);
      }
      file.value = new File([blob], resolveFileName(id), {
        type: props.mimeType || blob.type || 'application/octet-stream'
      });
    } catch (e) {
      loadError.value = e instanceof Error ? e.message : String(e);
    } finally {
      loading.value = false;
    }
  },
  { immediate: true }
);

// 主题跟随全局暗黑开关：与布局设置抽屉/SettingsPane 同 storageKey（html 上挂 dark class 的那套），
// viewer 自身默认 'system'，不显式传会按操作系统偏好走，系统是深色时打开就是黑底
const isDark = useDark({
  storageKey: 'useDarkKey',
  valueDark: 'dark',
  valueLight: 'light'
});

/** 按需装配：lite 覆盖图片/文本，office 覆盖 PDF/Word/Excel/PPT */
const viewerOptions = computed<FileViewerOptions>(() => ({
  locale: 'zh-CN',
  preset: [fileViewerPresetLite, fileViewerPresetOffice],
  theme: isDark.value ? 'dark' : 'light'
}));
</script>

<style lang="scss" scoped>
.resource-view {
  position: relative;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--el-bg-color);
}

.resource-view__viewer {
  width: 100%;
  height: 100%;
}

.resource-view__loading {
  display: grid;
  place-items: center;
  height: 100%;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
</style>