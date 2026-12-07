<!--
  通用文件卡：左侧图标块（图片用缩略图，其余用彩色文件类型图标），右侧「文件名 + 类型 · 大小」。
  纯展示组件，不带上传/下载逻辑：运行文件入参与会话附件卡都复用它，
  点击、预览、移除、重试都通过 emits 交回宿主决定。
-->
<template>
  <div class="file-card">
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
          :src="thumbUrl"
          alt=""
          @click.stop="emit('preview', $event.currentTarget as HTMLElement)"
          @error="thumbFailed = true"
        />
        <SvgIcon v-else class="file-card__glyph" :icon-class="glyphIcon" />
      </span>
      <span class="file-card__text">
        <span class="file-card__name">
          <span class="file-card__stem">{{ stem }}</span>
          <span v-if="nameExt" class="file-card__ext">.{{ nameExt }}</span>
        </span>
        <span class="file-card__meta">
          <span v-if="parsing" class="file-card__skeleton" aria-label="解析中" />
          <span v-else class="file-card__meta-text" :class="{ 'file-card__meta-text--failed': failed }">
            {{ failed ? (failedText ?? '解析失败') : metaText }}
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
import { fileGlyphIcon, formatFileSize } from './file-meta';

defineOptions({ name: 'DbFileCard' });

const props = defineProps<{
  /** 文件名：展示时拆成「主干 + 后缀」，只截主干 */
  name: string;
  /** 字节数，用于第二行「类型 · 大小」 */
  size?: number;
  /** 扩展名（大写），决定左侧彩色图标；与 name 里的后缀分开传，兼容无后缀的展示名 */
  ext?: string;
  /** MIME，图片优先走图片图标 */
  mimeType?: string;
  /** 覆盖第二行文案（如粘贴文本的行数/字数说明）；不传按「类型 · 大小」拼 */
  meta?: string;
  /** 图片缩略图地址；为空时显示文件类型图标 */
  thumbUrl?: string;
  /** PARSING / READY / FAILED；只有文档会经历解析态 */
  status?: string;
  /** 失败态文案：上传失败等宿主自定义原因；不传按「解析失败」 */
  failedText?: string;
  /** 是否显示右上角移除按钮与失败重试按钮 */
  removable?: boolean;
}>();

const emit = defineEmits<{
  /** 带上触发元素，宿主可据此把详情浮层贴在卡片旁边 */
  open: [anchor: HTMLElement];
  /** 点缩略图看原图 */
  preview: [anchor?: HTMLElement];
  remove: [];
  /** 解析失败后重试 */
  retry: [];
}>();

const parsing = computed(() => props.status === 'PARSING');
const failed = computed(() => props.status === 'FAILED');

/** 文件名拆成「主干 + 后缀」：只截主干，`.pdf` 这类后缀始终保留 */
const nameParts = computed(() => {
  const name = props.name ?? '';
  const dot = name.lastIndexOf('.');
  // 没有后缀、或点后一长串（视为名字里自带的点）时整段当主干
  if (dot <= 0 || dot === name.length - 1 || name.length - dot > 9) {
    return { stem: name, extension: '' };
  }
  return { stem: name.slice(0, dot), extension: name.slice(dot + 1) };
});
const stem = computed(() => nameParts.value.stem);
const nameExt = computed(() => nameParts.value.extension);

const metaText = computed(
  () => props.meta ?? [props.ext, formatFileSize(props.size)].filter(Boolean).join(' · ')
);

/** 缩略图加载失败就退回文件类型图标，不留破图 */
const thumbFailed = ref(false);
watch(
  () => props.thumbUrl,
  () => {
    thumbFailed.value = false;
  }
);
const showThumb = computed(() => !!props.thumbUrl && !thumbFailed.value);
const glyphIcon = computed(() => fileGlyphIcon(props.ext, props.mimeType));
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
  /* 靠浅灰填充分层，不靠深色描边，卡面不发硬 */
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

/* 图标：直接用 vscode-icons 的彩色文件类型图标，body 自带品牌色 */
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

/* 删除钮：黑色圆底 + 白色叉，浮在右上角，静止隐藏、hover 才出现 */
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