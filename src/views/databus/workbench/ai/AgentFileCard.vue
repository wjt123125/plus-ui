<!--
  文件附件卡（图片 / 文档 / 粘贴文本）：对齐 Trae 的块状文件卡。
  左侧图标块（图片用缩略图，文档用系统彩色文件类型图标），右侧两行「文件名 + 类型 · 大小」；
  点卡片本体打开详情（评论编辑留在详情浮层），hover 露出删除按钮。
  删除只给输入区用：已发消息里的卡片不传 removable，附件随消息一起归档。
-->
<template>
  <div class="file-card" :title="item.title">
    <button
      type="button"
      class="file-card__body"
      @click="emit('open', $event.currentTarget as HTMLElement)"
    >
      <span class="file-card__tile">
        <img v-if="showThumb" class="file-card__thumb" :src="thumb" alt="" @error="thumbFailed = true" />
        <SvgIcon v-else class="file-card__glyph" :icon-class="glyphIcon" />
      </span>
      <span class="file-card__text">
        <span class="file-card__name">
          <span class="file-card__stem">{{ fileName }}</span>
          <span v-if="fileExt" class="file-card__ext">.{{ fileExt }}</span>
        </span>
        <span class="file-card__meta">{{ meta }}</span>
      </span>
    </button>
    <button
      v-if="removable"
      type="button"
      class="file-card__remove"
      aria-label="移除"
      @click.stop="emit('remove')"
    >
      <SvgIcon icon-class="lucide:x" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { attachmentExt, attachmentMetaText, type AgentContextItem } from './contextTypes';
import './fileIcons';

defineOptions({ name: 'AgentFileCard' });

const props = defineProps<{
  item: AgentContextItem;
  /** 输入区暂存件可删除；已发消息里的卡片不传 */
  removable?: boolean;
}>();

const emit = defineEmits<{
  /** 带上触发元素，详情浮层贴在这张卡片旁边 */
  open: [anchor: HTMLElement];
  remove: [];
}>();

/**
 * 图标取 vscode-icons（VS Code 官方彩色文件类型图标，见 fileIcons.ts），按扩展名匹配；
 * 图标 body 自带品牌色，不需要再按类型着色。未登记的走通用文件。
 */
const EXT_ICONS: Record<string, string> = {
  PDF: 'vscode-icons:file-type-pdf2',
  DOC: 'vscode-icons:file-type-word',
  DOCX: 'vscode-icons:file-type-word',
  RTF: 'vscode-icons:file-type-word',
  WPS: 'vscode-icons:file-type-word',
  XLS: 'vscode-icons:file-type-excel',
  XLSX: 'vscode-icons:file-type-excel',
  CSV: 'vscode-icons:file-type-csv',
  PPT: 'vscode-icons:file-type-powerpoint',
  PPTX: 'vscode-icons:file-type-powerpoint',
  MD: 'vscode-icons:file-type-markdown',
  MARKDOWN: 'vscode-icons:file-type-markdown',
  TXT: 'vscode-icons:file-type-text',
  LOG: 'vscode-icons:file-type-text',
  HTML: 'vscode-icons:file-type-html',
  HTM: 'vscode-icons:file-type-html',
  JSON: 'vscode-icons:file-type-json',
  JS: 'vscode-icons:file-type-js',
  MJS: 'vscode-icons:file-type-js',
  CJS: 'vscode-icons:file-type-js',
  TS: 'vscode-icons:file-type-typescript',
  TSX: 'vscode-icons:file-type-typescript',
  XML: 'vscode-icons:file-type-xml',
  YML: 'vscode-icons:file-type-yaml',
  YAML: 'vscode-icons:file-type-yaml',
  MP3: 'vscode-icons:file-type-audio',
  WAV: 'vscode-icons:file-type-audio',
  MP4: 'vscode-icons:file-type-video',
  MOV: 'vscode-icons:file-type-video'
};

const ext = computed(() => attachmentExt(props.item));
const meta = computed(() => attachmentMetaText(props.item));

/** 文件名拆成「主干 + 后缀」：只截主干，`.pdf` 这类后缀始终保留 */
const nameParts = computed(() => {
  const name = props.item.title ?? '';
  const dot = name.lastIndexOf('.');
  // 没有后缀、或点后一长串（视为名字里自带的点）时整段当主干
  if (dot <= 0 || dot === name.length - 1 || name.length - dot > 9) {
    return { stem: name, extension: '' };
  }
  return { stem: name.slice(0, dot), extension: name.slice(dot + 1) };
});
const fileName = computed(() => nameParts.value.stem);
const fileExt = computed(() => nameParts.value.extension);
const thumb = computed(() => (props.item.type === 'image' ? props.item.media?.accessUrl ?? '' : ''));
/** 刷新后恢复的图片卡可能拿到已过期的地址：加载失败就退回文件类型图标，不留破图 */
const thumbFailed = ref(false);
watch(thumb, () => {
  thumbFailed.value = false;
});
const showThumb = computed(() => !!thumb.value && !thumbFailed.value);
const glyphIcon = computed(() => {
  if (props.item.type === 'image') {
    return 'vscode-icons:file-type-image';
  }
  return EXT_ICONS[ext.value] ?? 'vscode-icons:default-file';
});
</script>

<style lang="scss" scoped>
.file-card {
  position: relative;
  display: inline-flex;
  /* 短名也撑到 180，长名到 280 截断 */
  min-width: 180px;
  max-width: 280px;
  border-radius: 6px;
  /* 描边挂在外层容器上，才会和 min-width 撑出的整卡宽度对齐 */
  border: 1px solid var(--db-rule);
  /* 向 Trae 靠拢：靠浅灰填充分层，不靠深色描边，卡面不再发硬 */
  background: var(--db-bg-sunken, #f4f4f5);
  transition: background-color 0.15s;

  &:hover {
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }
}

.file-card__body {
  display: flex;
  align-items: center;
  /* 铺满外层卡：不铺满时 min-width 多出来的部分会露在外面，描边就贴不上 */
  flex: 1 1 auto;
  gap: 10px;
  min-width: 0;
  padding: 10px 12px;
  border: 0;
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

/* 图标：直接用 vscode-icons 的彩色文件类型图标，body 自带品牌色，不再垫色块/着色 */
.file-card__tile {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
}

.file-card__thumb {
  width: 100%;
  height: 100%;
  border-radius: 6px;
  object-fit: cover;
}

.file-card__glyph {
  width: 30px;
  height: 30px;
}

.file-card__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.file-card__name {
  display: flex;
  min-width: 0;
  color: var(--db-ink, #18181b);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.25;
  white-space: nowrap;
}

/* 只截主干，后缀固定挂在末尾不省略 */
.file-card__stem {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-card__ext {
  flex: none;
}

.file-card__meta {
  overflow: hidden;
  color: var(--db-ink-muted, #71717a);
  font-size: 11px;
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* 删除钮与截图一致：黑色圆底 + 白色叉，浮在右上角，静止隐藏、hover 才出现 */
.file-card__remove {
  position: absolute;
  top: -6px;
  right: -6px;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 14px;
  height: 14px;
  aspect-ratio: 1 / 1;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: #18181b;
  color: #fff;
  line-height: 0;
  opacity: 0;
  cursor: pointer;
  transition:
    opacity 0.15s,
    background-color 0.15s;

  :deep(svg) {
    display: block;
    width: 8px;
    height: 8px;
    stroke-width: 2.4px;
  }

  &:hover {
    background: #000;
  }
}

.file-card:hover .file-card__remove,
.file-card__remove:focus-visible {
  opacity: 1;
}
</style>