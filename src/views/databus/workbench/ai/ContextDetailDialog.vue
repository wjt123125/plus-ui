<!--
  上下文详情浮层（§22.5）：点卡片后就近冒出来（带小三角），不做居中弹窗。
  文字摘录展示引文，整件资源展示名称 + #编码；文件附件在左侧用圆点标解析状态，
  就绪时那行显示文件大小，解析中/失败时改为状态文案。默认可在原地改评论（showNote=false 时
  隐藏评论，供执行记录里的运行文件等只读资源复用），
  底部主按钮的文案由父级按资源类型给出（跳转到消息 / 打开链路 / 查看组件 / 打开连接器包），
  需要下载等动作时由父级传次要按钮文案并监听 secondary 事件；
  跳转语义留在父级，浮层只负责展示与收集评论。
-->
<template>
  <el-popover
    :visible="visible"
    :virtual-ref="anchor ?? undefined"
    virtual-triggering
    :width="300"
    placement="bottom-start"
    :persistent="false"
    @update:visible="handleVisibleChange"
  >
    <div v-if="item" class="ctx-detail">
      <div class="ctx-detail__head">
        <span
          v-if="status"
          class="ctx-detail__status-dot"
          :class="`is-${status.toLowerCase()}`"
          aria-hidden="true"
        />
        <div class="ctx-detail__head-main">
          <template v-if="resource">
            <div class="ctx-detail__title">{{ item.title }}</div>
            <div v-if="code" class="ctx-detail__code">
              <span class="ctx-detail__hash" aria-hidden="true">#</span>{{ code }}
            </div>
          </template>
          <div v-else class="ctx-detail__quote">{{ headText }}</div>
          <!-- 附属信息（如运行文件的存储路径）：单行省略，悬停看全 -->
          <div v-if="item.extra" class="ctx-detail__extra" :title="item.extra">{{ item.extra }}</div>
        </div>
      </div>
      <input
        v-if="showNote"
        v-model="note"
        class="ctx-detail__note"
        type="text"
        placeholder="写一句评论（可留空）"
        @blur="saveNote"
        @keydown.enter.prevent="handleVisibleChange(false)"
      />
      <div v-if="jumpLabel || secondaryLabel" class="ctx-detail__foot">
        <button
          v-if="secondaryLabel"
          type="button"
          class="ctx-detail__secondary"
          @click="handleSecondary"
        >
          {{ secondaryLabel }}
        </button>
        <button v-if="jumpLabel" type="button" class="ctx-detail__jump" @click="handleJump">{{ jumpLabel }}</button>
      </div>
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AgentContextItem } from './contextTypes';
import { useAgentContext } from './useAgentContext';

defineOptions({ name: 'ContextDetailDialog' });

/**
 * 浮层只消费展示所需字段：AI 上下文条目（AgentContextItem）结构上完全满足，
 * 执行记录里的运行文件等非会话资源也能直接传轻量对象复用同一套冒泡。
 */
interface DetailPopoverItem {
  id: string;
  kind: 'excerpt' | 'resource';
  title: string;
  preview?: string;
  note?: string;
  payload?: Pick<NonNullable<AgentContextItem['payload']>, 'text' | 'code'>;
  /** 文件类条目只用到解析状态；size / mimeType 由调用方自行拼进 preview */
  media?: {
    status?: string;
    failReason?: string;
  };
  /** 附属信息（如运行文件的存储路径），单行省略展示；不传则不显示 */
  extra?: string;
}

const props = withDefaults(
  defineProps<{
    visible: boolean;
    item: DetailPopoverItem | null;
    /** 浮层贴着哪张卡片冒出来；由点卡片的 DOM 事件带进来 */
    anchor: HTMLElement | null;
    /** 底部跳转按钮文案；空串表示不显示。具体跳到哪由父级决定 */
    jumpLabel?: string;
    /** 底部次要按钮文案（如「下载」）；空串表示不显示，点击只发 secondary 事件 */
    secondaryLabel?: string;
    /** 是否展示评论输入框：AI 暂存条目可写评论，运行文件等只读资源传 false */
    showNote?: boolean;
  }>(),
  { jumpLabel: '', secondaryLabel: '', showNote: true }
);

const emit = defineEmits<{
  'update:visible': [value: boolean];
  /** 点了跳转：回传引文原文，父级按资源类型决定是跳消息还是打开资源 */
  jump: [text: string];
  /** 点了次要按钮（如下载）：具体动作由父级决定 */
  secondary: [];
}>();

const { updateNote } = useAgentContext();

const note = ref('');

watch(
  () => [props.visible, props.item] as const,
  ([visible, item]) => {
    if (visible) {
      note.value = item?.note ?? '';
    }
  },
  { immediate: true }
);

/** 整件资源：展示名称 + 编码，不展示引文 */
const resource = computed(() => props.item?.kind === 'resource');
const code = computed(() => props.item?.payload?.code ?? '');

/** 只展示选中的那段；两行截断，原文再长也与用户无关 */
const quote = computed(() => {
  const payload = props.item?.payload;
  return payload?.text || props.item?.preview || props.item?.title || '';
});

/** 文件解析状态：圆点按状态变色；失败/解析中时用状态文案替代文件大小 */
const status = computed(() => props.item?.media?.status);
/** 失败取后端原因，解析中给固定文案；就绪不展示额外文案，直接显示文件大小 */
const statusTip = computed(() => {
  if (status.value === 'FAILED') {
    return props.item?.media?.failReason || '解析失败，请重试或更换文档';
  }
  return '解析中…';
});

/** 头部主文案：就绪时显示文件大小，失败/解析中显示状态文案 */
const headText = computed(() =>
  status.value && status.value !== 'READY' ? statusTip.value : quote.value
);

/**
 * 已发消息里的卡片不在暂存区，updateNote 查不到；
 * 但消息持有的是同一批对象引用，直接写回对象即可同步卡片。
 */
function saveNote(): void {
  const item = props.item;
  // 关闭评论的只读场景（如执行记录里的运行文件）既不渲染输入框，也不回写评论
  if (!item || !props.showNote) {
    return;
  }
  const next = note.value.trim();
  if (item.note === next) {
    return;
  }
  item.note = next;
  updateNote(item.id, next);
}

function handleVisibleChange(value: boolean): void {
  if (!value) {
    saveNote();
  }
  emit('update:visible', value);
}

function handleJump(): void {
  if (!props.item) {
    return;
  }
  saveNote();
  emit('jump', quote.value);
  handleVisibleChange(false);
}

function handleSecondary(): void {
  if (!props.item) {
    return;
  }
  emit('secondary');
  handleVisibleChange(false);
}
</script>

<style lang="scss" scoped>
.ctx-detail {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* 资源标题：与输入框同一套字，最多两行 */
.ctx-detail__title {
  display: -webkit-box;
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.6;
  word-break: break-word;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

/* 资源编码：等宽 + 弱化的 #，与 hover 卡同一口径 */
.ctx-detail__code {
  font-family: ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.4;
  color: var(--el-text-color-secondary);
}

.ctx-detail__hash {
  margin-right: 2px;
  color: var(--el-text-color-placeholder);
}

/* 灰色引文：像输入框里的占位提示，只露两行 */
.ctx-detail__quote {
  display: -webkit-box;
  overflow: hidden;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.7;
  word-break: break-word;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

/* 顶部一行：状态点 + 文件大小/状态文案（或资源标题）；长文本不压状态点 */
.ctx-detail__head {
  display: flex;
  gap: 6px;
  align-items: flex-start;
}

.ctx-detail__head-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

/* 状态点：颜色区分状态；失败/解析中时，右侧文案替代文件大小 */
.ctx-detail__status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--el-color-success);

  &.is-parsing {
    background: var(--el-color-warning);
  }

  &.is-failed {
    background: var(--db-red, #ff3b30);
  }
}

/* 评论沿用输入框样式：无边框，和上面的引文同一块底 */
.ctx-detail__note {
  width: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--el-text-color-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.7;

  &::placeholder {
    color: var(--el-text-color-placeholder);
  }
}

/* 附属信息（如存储路径）：单行省略，弱化到不抢主信息 */
.ctx-detail__extra {
  overflow: hidden;
  color: var(--el-text-color-placeholder);
  font-family: ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ctx-detail__foot {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

/* 次要按钮（如下载）：文字按钮，弱于主跳转按钮 */
.ctx-detail__secondary {
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
  transition: color 0.15s, background 0.15s;

  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
}

.ctx-detail__jump {
  padding: 4px 12px;
  border: 0;
  border-radius: 6px;
  background: var(--el-text-color-primary);
  color: var(--el-bg-color);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
  transition: opacity 0.15s;

  &:hover {
    opacity: 0.85;
  }
}
</style>
