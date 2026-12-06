<!--
  会话附件卡：把 AgentContextItem 映射成通用文件卡（DbFileCard）。
  这里只负责取附件元信息与鉴权缩略图地址，外观与交互统一交给 DbFileCard，
  运行文件入参（FileInputFields）复用同一张卡，两处显示保持一致。
-->
<template>
  <DbFileCard
    :name="item.title"
    :size="item.media?.size"
    :ext="ext"
    :mime-type="item.media?.mimeType"
    :meta="meta"
    :thumb-url="thumb"
    :status="status"
    :removable="removable"
    @open="emit('open', $event)"
    @preview="emit('preview')"
    @remove="emit('remove')"
    @retry="emit('retry')"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { buildAgentAttachmentContentUrl } from '@/api/databus/agent';
import DbFileCard from '@/views/databus/components/DbFileCard.vue';
import { attachmentExt, type AgentContextItem } from './contextTypes';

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
const ext = computed(() => attachmentExt(props.item));
/** 粘贴文本没有物理文件，第二行改用它自己的说明 */
const meta = computed(() =>
  props.item.type === 'pasted-text' ? props.item.note || '粘贴文本' : undefined
);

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
</script>