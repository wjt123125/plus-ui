<!--
  文件附件卡（图片 / 文档 / 粘贴文本）：对齐 Trae 的块状文件卡。
  左侧图标块（图片用缩略图，文档用系统彩色文件类型图标），右侧两行「文件名 + 类型 · 大小」；
  点卡片本体打开详情（评论编辑留在详情浮层），点图片缩略图交给宿主开工作台资源查看 tab；hover 露出删除按钮。
  删除只给输入区用：已发消息里的卡片不传 removable，附件随消息一起归档。
-->
<template>
  <div class="file-card" :title="cardTitle">
    <button
      type="button"
      class="file-card__body"
      @click="emit('open', $event.currentTarget as HTMLElement)"
    >
      <span
        class="file-card__tile"
        :class="{ 'file-card__tile--zoom': showThumb, 'file-card__tile--parsing': parsing }"
      >
        <img
          v-if="showThumb"
          class="file-card__thumb"
          :src="thumb"
          alt=""
          @click.stop="emit('preview')"
          @error="thumbFailed = true"
        />
        <SvgIcon v-else class="file-card__glyph" :icon-class="glyphIcon" />
      </span>
      <span class="file-card__text">
        <span class="file-card__name">
          <span class="file-card__stem">{{ fileName }}</span>
          <span v-if="fileExt" class="file-card__ext">.{{ fileExt }}</span>
        </span>
        <span class="file-card__meta">
          <span v-if="parsing" class="file-card__skeleton" aria-label="解析中" />
          <span v-else class="file-card__meta-text" :class="{ 'file-card__meta-text--failed': failed }">
            {{ failed ? '解析失败' : meta }}
          </span>
        </span>
      </span>
    </button>
    <button
      v-if="failed && removable"
      type="button"
      class="file-card__retry"
      title="重试"
      aria-label="重试"
      @click.stop="emit('retry')"
    >
      <SvgIcon icon-class="lucide:rotate-ccw" />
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
import { buildAgentAttachmentContentUrl } from '@/api/databus/agent';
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
  /** 点缩略图看原图：由宿主在工作台开资源查看 tab */
  preview: [];
  remove: [];
  /** 解析失败后重试：只给输入区暂存件，已发消息不重试 */
  retry: [];
}>();

/** 解析状态：只有文档会经历 PARSING → READY / FAILED，图片与粘贴文本直接 READY */
const status = computed(() => props.item.media?.status);
const parsing = computed(() => status.value === 'PARSING');
const failed = computed(() => status.value === 'FAILED');
const failReason = computed(() => props.item.media?.failReason ?? '');
const cardTitle = computed(() =>
  failed.value ? `${props.item.title}\n${failReason.value || '解析失败，可点击重试'}` : props.item.title
);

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
/**
 * 缩略图走后端鉴权接口，不直连对象存储：桶是私有的，签名地址 120 秒就过期，
 * 刷新回放后只有附件 id 可靠。
 */
const thumb = computed(() => {
  if (props.item.type !== 'image') {
    return '';
  }
  const id = props.item.media?.attachmentId;
  return id ? buildAgentAttachmentContentUrl(id) : '';
});
/** 刷新后恢复的图片卡可能已无权读取：加载失败就退回文件类型图标，不留破图 */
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

/* 图片缩略图按 40px 见方展示，比图标块略大，缩略图才看得清 */
.file-card__tile--zoom {
  width: 40px;
  height: 40px;
  cursor: zoom-in;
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
  display: flex;
  min-height: 14px;
  align-items: center;
  overflow: hidden;
  color: var(--db-ink-muted, #71717a);
  font-size: 11px;
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.file-card__meta-text {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 失败态：文字与重试图标同一警示色，别和正常 meta 的灰色混在一起 */
.file-card__meta-text--failed {
  color: var(--db-red, #ff3b30);
}

/* 解析中骨架：一条流动的灰条，比「解析中…」更像占位而不抢注意力 */
.file-card__skeleton {
  display: inline-block;
  width: 72px;
  height: 8px;
  border-radius: 3px;
  background: linear-gradient(
    90deg,
    rgba(120, 120, 128, 0.14) 25%,
    rgba(120, 120, 128, 0.28) 37%,
    rgba(120, 120, 128, 0.14) 63%
  );
  background-size: 400% 100%;
  animation: file-card-shimmer 1.2s ease-in-out infinite;
}

.file-card__tile--parsing {
  animation: file-card-pulse 1.4s ease-in-out infinite;
}

@keyframes file-card-shimmer {
  from {
    background-position: 100% 50%;
  }

  to {
    background-position: 0 50%;
  }
}

@keyframes file-card-pulse {
  50% {
    opacity: 0.45;
  }
}

/* 重试：失败态常驻图标钮，hover 走原生 title 提示，不跟删除钮抢右上角 */
.file-card__retry {
  position: absolute;
  right: 8px;
  bottom: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--db-ink-muted, #6e6e73);
  line-height: 0;
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;

  :deep(svg) {
    display: block;
    width: 13px;
    height: 13px;
  }

  &:hover {
    background: var(--db-accent-soft, rgba(120, 120, 128, 0.12));
    color: var(--db-ink, #1c1c1e);
  }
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