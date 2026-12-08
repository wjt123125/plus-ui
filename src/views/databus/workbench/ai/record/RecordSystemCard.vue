<template>
  <div class="rec-sys">
    <div class="rec-sys__who">
      <SvgIcon class="rec-sys__who-icon" icon-class="lucide:waypoints" />
      <span>DB System</span>
    </div>
    <button
      type="button"
      class="rec-sys__op"
      :class="{ 'is-open': !collapsed }"
      :aria-expanded="!collapsed"
      @click="collapsed = !collapsed"
    >
      <span class="rec-sys__op-text">{{ item.title || '执行记录' }}</span>
      <span class="rec-sys__chev" />
    </button>
    <!-- 正文声明为可划字上下文容器：全局选区浮层据此弹「加入会话」，
         anchor 让摘录卡片的「跳转到消息」能回到这一条系统消息 -->
    <div
      v-show="!collapsed"
      class="rec-sys__body"
      data-context-type="chat"
      :data-context-anchor="`sys-${item.id}`"
    >
      <MarkdownBlock v-if="body.markdown" :text="body.markdown" />
      <p v-else-if="body.raw" class="rec-sys__plain">{{ body.raw }}</p>
      <p v-if="body.error" class="rec-sys__error">
        <SvgIcon icon-class="lucide:circle-alert" />
        <span>{{ body.error }}</span>
      </p>
      <div v-if="item.files?.length" class="rec-sys__files">
        <DbFileCard
          v-for="file in item.files"
          :key="file.fileKey"
          :name="file.fileName || file.fileKey"
          :size="file.fileSize"
          :ext="fileExtFromName(file.fileName) || fileExtFromMime(file.mimeType)"
          :mime-type="file.mimeType"
          :thumb-url="thumbOf(file)"
          @open="(anchor) => emit('open-file', file, anchor)"
          @preview="emit('open-file', file)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 记录会话里的系统消息：入参 / 节点 / 出参。
 *
 * 视觉与 AI 消息同源：身份行是 DB Copilot 同款胶囊，正文直接排在消息流上（不再套卡片），
 * 折叠交互沿用思考块的边框箭头。JSON 交给 MarkdownBlock 渲染成代码卡，文件统一走 DbFileCard。
 */
import { computed, ref } from 'vue';
import type { AgentFileDescriptorVo } from '@/api/databus/agent/types';
import { buildAgentAttachmentContentUrl } from '@/api/databus/agent';
import { buildDatabusFileContentUrl } from '@/api/databus/file';
import DbFileCard from '@/views/databus/components/DbFileCard.vue';
import { fileExtFromMime, fileExtFromName } from '@/views/databus/components/file-meta';
import MarkdownBlock from '../MarkdownBlock.vue';
import type { RecordSystemItem } from './useRecordConversation';

defineOptions({ name: 'RecordSystemCard' });

const props = defineProps<{ item: RecordSystemItem }>();

const emit = defineEmits<{
  /** 不带 anchor 表示直接打开（图片缩略图）；带 anchor 时宿主先弹详情浮层再决定是否打开 */
  (e: 'open-file', file: AgentFileDescriptorVo, anchor?: HTMLElement): void;
}>();

/** 操作内容默认展开，点操作标签可收起，只看标题行 */
const collapsed = ref(false);

/**
 * 后端出参可能是「JSON + \n[错误] 原因」：
 * 拆开分别渲染，JSON 走代码卡（预格式化），错误单独一行红色提示。
 * JSON 解析失败时退回原文，宁可显示原文也不吞掉数据。
 */
const body = computed(() => {
  const text = props.item.text ?? '';
  const marker = '\n[错误] ';
  const idx = text.lastIndexOf(marker);
  const raw = idx >= 0 ? text.slice(0, idx) : text;
  const error = idx >= 0 ? text.slice(idx + marker.length) : '';
  let markdown = '';
  if (raw.trim()) {
    try {
      markdown = '```json\n' + JSON.stringify(JSON.parse(raw), null, 2) + '\n```';
    } catch {
      markdown = '';
    }
  }
  return { raw, error, markdown };
});

function thumbOf(file: AgentFileDescriptorVo): string | undefined {
  if (!file.mimeType?.startsWith('image/')) {
    return undefined;
  }
  if (file.fileId) {
    return buildDatabusFileContentUrl(file.fileId);
  }
  if (file.attachmentId) {
    return buildAgentAttachmentContentUrl(file.attachmentId);
  }
  return undefined;
}
</script>

<style scoped lang="scss">
/* 与 .agent-chat__row 同一档行距，系统项和 AI 消息混排时节奏一致 */
.rec-sys {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 100%;
  margin-bottom: 12px;
}

/* 身份行：与 AI 的 DB Copilot 同款胶囊（灰底 + 13px 彩色图标 + 12px 灰字），
   只换图标图形，角色靠图标区分而不是靠加粗放大 */
.rec-sys__who {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  padding: 3px 9px 3px 7px;
  border-radius: 7px;
  background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  color: var(--db-ink-muted, #6e6e73);
  font-size: var(--db-fs-sm, 12px);
  font-weight: 500;
  line-height: 1.6;
}

.rec-sys__who-icon {
  flex: none;
  font-size: var(--db-fs-md, 13px);
  color: var(--db-blue, #007aff);
}

/* 操作行：纯文字 + 箭头，和普通正文同一套字号与灰度 */
.rec-sys__op {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 260px;
  margin-bottom: 6px;
  padding: 2px 6px 2px 0;
  border: 0;
  border-radius: 6px;
  background: none;
  font-family: inherit;
  font-size: var(--db-fs-sm, 12px);
  font-weight: 500;
  line-height: 1.6;
  color: var(--db-ink-muted, #6e6e73);
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s ease;
}

.rec-sys__op:hover {
  color: var(--db-ink-secondary, #3a3a3c);
}

.rec-sys__op-text {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 折叠箭头：与思考块同款边框箭头，收起朝下、展开朝上 */
.rec-sys__chev {
  flex: none;
  width: 6px;
  height: 6px;
  margin-left: 1px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: rotate(45deg) translateY(-1px);
  transition: transform 0.15s;
}

.rec-sys__op.is-open .rec-sys__chev {
  transform: rotate(-135deg) translateY(-1px);
}

/* 正文与 AI 输出同层：不套卡片边框，直接排在消息流底色上 */
.rec-sys__body {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  color: var(--db-ink, #1c1c1e);
  font-size: 13px;
  line-height: 1.75;
  word-break: break-word;
}

.rec-sys__plain {
  margin: 0;
  color: var(--db-ink, #1c1c1e);
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-wrap;
  word-break: break-word;
}

.rec-sys__error {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  margin: 8px 0 0;
  color: var(--db-red, #ff3b30);
  font-size: 13px;
  line-height: 1.75;
  word-break: break-word;

  .svg-icon {
    flex: none;
    margin-top: 2px;
  }
}

.rec-sys__files {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}
</style>