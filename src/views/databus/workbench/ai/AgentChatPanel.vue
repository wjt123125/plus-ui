<template>
  <div class="agent-chat">
    <AgentConversationStream
      ref="streamRef"
      :empty="!messages.length"
      :running="running"
      :follow-ups="showFollowUps ? followUps : []"
      :floating-card="floatingCard"
      :allow-full-access="allowFullAccess"
      :approval-mode="approvalMode"
      :draft-codes="draftCodes"
      has-dock
      @pick-suggestion="pickSuggestion"
      @floating-pick="onFloatingPick"
      @floating-submit="onFloatingSubmit"
      @floating-cancel="onFloatingCancel"
    >
      <template #welcome>
        <div class="agent-chat__welcome">
          <SvgIcon class="agent-chat__welcome-icon" icon-class="lucide:sparkle-filled" />
          <p class="agent-chat__welcome-title">DB Copilot</p>
          <p class="agent-chat__welcome-desc">
            用自然语言定位链路与组件、解释编排意图、排查脚本编译与执行问题。
          </p>
        </div>
      </template>

      <AgentMessageRow
        v-for="(m, i) in messages"
        :key="m.id"
        :message="m"
        :question="turnQuestion(i)"
        :reply="turnReply(i)"
        :last-turn="lastTurnIndex === i"
        :running="running"
        :allow-full-access="allowFullAccess"
        :approval-mode="approvalMode"
        :draft-codes="draftCodes"
        :floating-card-id="floatingCard?.card.cardId"
        :deps="messageActionDeps"
        :revert="
          revertCard?.messageId === m.id ? { preview: revertCard.preview, busy: revertBusy } : null
        "
        @pick="onCardPick"
        @submit="onCardSubmit"
        @cancel="onCardCancel"
        @open-card="onCardOpen"
        @preview-card="onCardPreview"
        @open-context="openContext"
        @preview-context="onFilePreview"
        @interact="pauseFollowing"
        @revert-confirm="confirmRevert"
        @revert-cancel="cancelRevert"
      />

    <!-- 输入区：上层玻璃输入卡（底行只留发送），下层玻璃配置卡（工作区 + 审批模式），
           两卡上下错开叠放；会话运行时配置卡不参与本轮，上卡滑下来盖住并沉到栏底；
           有待选卡片时整块收起，不给用户绕开卡片继续说话的机会 -->
      <template #input>
        <AgentChatInput
          ref="inputRef"
          v-model:text="draft"
          :chips="composerChips"
          :placeholder="inputPlaceholder"
          :running="running"
          :send-disabled="sendDisabled"
          :send-hint="attachmentHint"
          :uploading="uploading"
          :awaiting-first-token="awaitingFirstToken"
          :media-contexts="mediaContexts"
          :attachment-accept="attachmentAccept"
          show-attach
          show-dock
          @send="submit"
          @stop="stop"
          @files="onFilesPicked"
          @paste-text="onPasteText"
          @chip-open="onChipOpen"
          @chip-remove="onChipRemove"
          @file-open="openContext"
          @file-preview="onFilePreview"
          @file-retry="onAttachmentRetry"
          @file-remove="(item) => onChipRemove(`ctx:${item.id}`)"
        >
          <template #dock>
        <el-dropdown trigger="click" placement="top-start" popper-class="db-scope db-decision-popper">
          <button type="button" class="agent-chat__dock-btn" title="选择会话工作区">
            <SvgIcon icon-class="lucide:folder" />
            <span>默认工作区</span>
            <SvgIcon icon-class="lucide:chevron-down" class="agent-chat__dock-btn-caret" />
          </button>
          <template #dropdown>
            <div class="db-decision__head">选择会话工作区</div>
            <el-dropdown-menu>
              <el-dropdown-item>
                <DbDecisionOption
                  icon="lucide:folder"
                  label="默认工作区"
                  desc="新建的链路、组件与试跑都落在这里"
                  checked
                />
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>

        <!-- 操作审批模式：换档即落库，只影响链路试跑 -->
        <el-dropdown
          trigger="click"
          placement="top-end"
          popper-class="db-scope db-decision-popper"
          @command="changeApprovalMode"
        >
          <button type="button" class="agent-chat__dock-btn" title="操作审批模式（只影响链路试跑）">
            <SvgIcon :icon-class="approvalModeIcon" />
            <span>{{ approvalModeLabel }}</span>
            <SvgIcon icon-class="lucide:chevron-down" class="agent-chat__dock-btn-caret" />
          </button>
          <template #dropdown>
            <div class="db-decision__head">试跑时如何审批？</div>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="opt in approvalModeOptions"
                :key="opt.value"
                :command="opt.value"
                :disabled="opt.disabled"
                :class="{ 'is-escalation': opt.escalation }"
              >
                <DbDecisionOption
                  :icon="opt.icon"
                  :label="opt.label"
                  :desc="opt.hint"
                  :checked="approvalMode === opt.value"
                />
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>

        <!-- 大模型连接：本轮只记住选择（SnailAI 会话绑定的智能体模型固定，不随此处切换），
             选项来自连接管理里当前用户的大模型连接（type=llm） -->
        <el-dropdown
          trigger="click"
          placement="top-end"
          popper-class="db-scope db-decision-popper"
          @command="changeChatConnection"
        >
          <button type="button" class="agent-chat__dock-btn" title="选择大模型连接（仅记住选择，暂不影响对话）">
            <SvgIcon :icon-class="chatConnectionIcon" />
            <span>{{ chatConnectionLabel }}</span>
            <SvgIcon icon-class="lucide:chevron-down" class="agent-chat__dock-btn-caret" />
          </button>
          <template #dropdown>
            <div class="db-decision__head">选择大模型连接</div>
            <el-dropdown-menu v-if="chatConnections.length">
              <el-dropdown-item
                v-for="c in chatConnections"
                :key="c.connectionId"
                :command="c.connectionId"
              >
                <DbDecisionOption
                  :icon="connectionIconOf(c)"
                  :label="c.connectionName"
                  :desc="c.connectionId"
                  :checked="chatConnectionId === c.connectionId"
                />
              </el-dropdown-item>
            </el-dropdown-menu>
            <el-dropdown-menu v-else>
              <el-dropdown-item disabled>
                还没有大模型连接，请先到连接管理创建（type=llm）
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
          </template>
        </AgentChatInput>
      </template>
    </AgentConversationStream>

    <!-- 卡片详情：改评论，再决定是否跳转（消息原位 / 链路、组件、连接器包） -->
    <ContextDetailDialog
      v-model:visible="detailVisible"
      :item="detailItem"
      :anchor="detailAnchor"
      :jump-label="detailJumpLabel"
      @jump="onDetailJump"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * AI 助手对话面板（工作台侧栏薄壳）：消息流 + 输入区 + 卡片点选回执。
 *
 * 会话状态在 useAgentChat、附件暂存在 useAgentContext（按 conversationId 分桶，
 * 收起侧栏不丢，切会话各看各的）。
 * SnailAI 不可达或流断开时，错误作为 AI 消息里的 `error` 段呈现，不再是系统告警行。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { isHandledRequestError } from '@/utils/request';
import {
  deleteAgentAttachment,
  getAgentApprovalMode,
  getAgentAttachment,
  getAgentAttachmentTypes,
  previewAgentRunRevert,
  retryAgentAttachment,
  updateAgentApprovalMode,
  uploadAgentAttachment
} from '@/api/databus/agent';
import type {
  AgentApprovalMode,
  AgentAttachmentTypeVo,
  AgentAttachmentVo,
  AgentCard,
  AgentCardOption,
  AgentRevertPreviewVo,
  AgentRollbackVo
} from '@/api/databus/agent/types';
import { useLucideSubset } from '../composables/useLucideSubset';
import { usePersisted } from '../composables/usePersisted';
import { listConnectionOptions } from '@/api/databus/connection';
import type { ConnectionOption } from '@/api/databus/connection/types';
import {
  useConnectorOptions,
  DEFAULT_LLM_CONNECTION_ICON
} from '@/views/databus/workspace/panel/useConnectorOptions';
import { AGENT_APPROVAL_MODE } from '@/constants/databus';
import DbDecisionOption from '@/views/databus/components/DbDecisionOption.vue';
import { DATABUS_CARD_ACTION_CANCEL, DATABUS_CARD_KIND_CHOICE, DATABUS_CARD_KIND_REF } from '@/constants/databus-common';
import AgentConversationStream from './AgentConversationStream.vue';
import AgentMessageRow from './AgentMessageRow.vue';
import AgentChatInput from './AgentChatInput.vue';
import ContextDetailDialog from './ContextDetailDialog.vue';
import type { MessageActionDeps } from './messageActions';
import { useAgentChat, type AgentChatMessage } from './useAgentChat';
import { nextContextId, useAgentContext } from './useAgentContext';
import { agentRefOf, type AgentRefItem } from './useAgentRefs';
import type { ComposerChip } from './AgentComposer.vue';
import { refMeta } from './agentRefTypes';
import { formatFileSize } from '@/views/databus/components/file-meta';
import {
  FALLBACK_ATTACHMENT_ACCEPT,
  isMediaContext,
  isResourceContext,
  MAX_ATTACHMENT_MB,
  MAX_IMAGES_PER_MESSAGE,
  type AgentAttachmentMedia,
  type AgentContextItem,
  type AgentContextSource
} from './contextTypes';

defineOptions({ name: 'AgentChatPanel' });

useLucideSubset();

/** 宿主传入的「当前草稿组件编码」：卡片播放钮据此判断，历史卡片缺 draft 字段也能露出 */
defineProps<{
  draftCodes?: string[];
}>();

const emit = defineEmits<{
  /** 回滚完成：宿主据此重建画布、关掉已删除链路的 tab；SKIP 条目已在面板侧过滤 */
  'agent-rolled-back': [items: AgentRollbackVo[]];
  /** 点引用卡：跳转由宿主承接，面板不感知工作台内部路由 */
  'ref-open': [ref: AgentRefItem];
  /** 草稿卡「▶ 试运行」：开单节点预览链路（宿主判草稿态） */
  'ref-preview': [ref: AgentRefItem];
  /** 看附件原文件：宿主在工作台开资源查看 tab（图片/文档共用） */
  'open-attachment': [item: AgentContextItem];
}>();

/**
 * 追问建议：run 结束后由后端按本轮内容生成，挂在最后一条 AI 消息上。
 * 生成失败或本轮不值得追问时为空，整行不渲染。
 */
const followUps = computed(() => {
  const last = messages.value[messages.value.length - 1];
  if (last?.role !== 'assistant') {
    return [];
  }
  return (last.followUps ?? []).filter((item) => !!item.trim());
});

const {
  conversationId,
  messages,
  running,
  draft,
  send,
  answerCard,
  stop,
  newSession,
  appendSystem,
  restore,
  retryReply,
  removeTurn,
  revertTurn
} = useAgentChat();

/** 上下文附件：划字摘录与整件资源共用一份暂存，发送时整批带出去 */
const { contexts, addContext, removeContext, clearContexts, clearBadges } = useAgentContext();

/** 输入区已有卡片时不再提示「@ 添加上下文」——它们本身就是已输入的内容 */
const inputPlaceholder = computed(() =>
  contexts.value.length ? '' : '@ 添加上下文，/ 使用命令和技能'
);

/**
 * 悬浮选择卡：待选的选择卡从消息流抽出来，整块顶替输入区。
 * <p>
 * 只认 kind=choice：它是「等用户拍板」的唯一语义，处理成浮层才能打断；
 * 历史里 presentation=inline 的旧卡片同样按 kind 判定，不受落库版本影响。
 */
const floatingCard = computed(() => {
  for (let mi = messages.value.length - 1; mi >= 0; mi -= 1) {
    const segments = messages.value[mi].segments;
    for (let si = segments.length - 1; si >= 0; si -= 1) {
      const seg = segments[si];
      if (seg.kind === 'card' && seg.status === 'pending' && seg.card.kind === DATABUS_CARD_KIND_CHOICE) {
        return seg;
      }
    }
  }
  return null;
});

/**
 * 输入区暂存分流：图片 / 文档 / 粘贴文本在输入框上方做成文件卡，
 * 其余上下文（链路、组件、日志摘录等）仍是行内 chip。
 */
const mediaContexts = computed(() => contexts.value.filter(isMediaContext));
const textContexts = computed(() => contexts.value.filter((c) => !isMediaContext(c)));

/** 行内上下文卡：序号 + 标题 + 可选评论，顺序即加入顺序；文件卡不占序号 */
const composerChips = computed<ComposerChip[]>(() =>
  textContexts.value.map((c, ci) => ({
    key: `ctx:${c.id}`,
    label: `${ci + 1}. ${c.title}`,
    // 标题和评论分开传：卡片整体仍是一个长度上限，但会优先保证评论露出开头
    note: c.note || undefined
  }))
);

/** 卡片删除：key 回查上下文暂存区 */
function onChipRemove(key: string) {
  const context = contexts.value.find((c) => `ctx:${c.id}` === key);
  if (!context) {
    return;
  }
  removeContext(context);
  // 撤回未发送的附件：尽力回收服务端台账，失败不打扰用户
  if (context.media?.attachmentId) {
    void deleteAgentAttachment(context.media.attachmentId).catch(() => undefined);
  }
}

/* ---------------- 文件附件（图片 / 文档） ---------------- */

/** 上传中的文件数：>0 时禁用发送，避免附件还没就位就把消息发出去 */
const uploading = ref(0);

/** 后端类型注册表：accept 与按类型限额都由它驱动；接口失败回落内置常量 */
const attachmentTypes = ref<AgentAttachmentTypeVo[]>([]);

const attachmentAccept = computed(() => {
  const accept = attachmentTypes.value.map((t) => t.accept).filter(Boolean).join(',');
  return accept || FALLBACK_ATTACHMENT_ACCEPT;
});

/** 按扩展名 / MIME 找注册类型；未命中返回 undefined，由调用方兜底 */
function attachmentTypeOf(file: File): AgentAttachmentTypeVo | undefined {
  if (!attachmentTypes.value.length) {
    return undefined;
  }
  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? `.${file.name.slice(dot + 1).toLowerCase()}` : '';
  return attachmentTypes.value.find((t) => {
    const parts = t.accept.split(',');
    return (!!ext && parts.includes(ext)) || (!!file.type && parts.includes(file.type));
  });
}

function maxMbOf(file: File): number {
  return attachmentTypeOf(file)?.maxSizeMb ?? MAX_ATTACHMENT_MB;
}

async function loadAttachmentTypes() {
  try {
    const { data } = await getAgentAttachmentTypes();
    attachmentTypes.value = data ?? [];
  } catch {
    // 接口不可用时保持空列表，上传校验回落到内置 accept 与 MAX_ATTACHMENT_MB
  }
}

void loadAttachmentTypes();

/** 附件没到终态就不能发：解析中要等，解析失败要先重试或移除 */
const attachmentHint = computed(() => {
  if (mediaContexts.value.some((c) => c.media?.status === 'PARSING')) {
    return '附件解析中，完成后才能发送';
  }
  if (mediaContexts.value.some((c) => c.media?.status === 'FAILED')) {
    return '附件解析失败，请重试或移除';
  }
  return '';
});
const sendDisabled = computed(
  () => uploading.value > 0 || !!attachmentHint.value || (!draft.value.trim() && !contexts.value.length)
);

/** 输入框粘贴 / 拖拽的文件统一从这里进 */
function onFilesPicked(files: File[]) {
  void uploadFiles(files);
}

/**
 * 上传成功的附件 → 上下文条目。
 * 图片走缩略图卡（正文随 SnailAI 附件发给模型），文档走解析卡（正文由后端按 id 注入）。
 */
function mediaContext(vo: AgentAttachmentVo, file: File): AgentContextItem {
  const isImage = vo.type === 'image';
  const title = vo.originalName || file.name;
  const media: AgentAttachmentMedia = {
    attachmentId: vo.id,
    resourceId: vo.resourceId,
    accessUrl: vo.accessUrl,
    mimeType: vo.mimeType ?? file.type,
    size: vo.fileSize ?? file.size,
    tokenCount: vo.tokenCount,
    status: vo.status,
    parseEngine: vo.parseEngine,
    failReason: vo.failReason
  };
  return {
    id: nextContextId(),
    kind: 'excerpt',
    type: isImage ? 'image' : 'document',
    title,
    preview: isImage ? formatFileSize(media.size) : `${formatFileSize(media.size)}${media.tokenCount ? ` · 约 ${media.tokenCount} tokens` : ''}`,
    note: '',
    media,
    fingerprint: `attachment|${vo.id}`
  };
}

/** 单条消息图片上限：已暂存的图片 + 本次待传，最多 3 张（SnailAI 硬约束） */
function imageCount(): number {
  return contexts.value.filter((c) => c.type === 'image').length;
}

async function uploadFiles(files: File[]) {
  if (!files.length) {
    return;
  }
  let slots = MAX_IMAGES_PER_MESSAGE - imageCount();
  for (const file of files) {
    // 先量大小：按注册表里的类型限额预检，超限文件不发请求，避免 Servlet 层中断连接后只剩「后端接口连接异常」
    const limitMb = maxMbOf(file);
    if (file.size > limitMb * 1024 * 1024) {
      ElMessage.warning(`「${file.name}」超过 ${limitMb}MB，未上传`);
      continue;
    }
    const registered = attachmentTypeOf(file);
    // MIME 偶发为空（老浏览器 / 拖拽），注册表未命中时再用扩展名兜一次，避免把图片当文档落盘
    const isImage = registered
      ? registered.group === 'image'
      : file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (isImage && slots <= 0) {
      ElMessage.warning(`单条消息最多 ${MAX_IMAGES_PER_MESSAGE} 张图片`);
      continue;
    }
    if (isImage) {
      slots -= 1;
    }
    uploading.value += 1;
    try {
      const { data } = await uploadAgentAttachment(file, conversationId.value || undefined);
      addContext(mediaContext(data, file));
    } catch (error) {
      if (!isHandledRequestError(error)) {
        ElMessage.error(`「${file.name}」上传失败`);
      }
    } finally {
      uploading.value -= 1;
    }
  }
}

/* ---------------- 文档异步解析：轮询状态、失败重试 ---------------- */

const POLL_INTERVAL_MS = 1500;
/** 240 次 × 1.5s = 6 分钟，盖住 Docling 的 300s 超时，避免解析还在跑就提示重试 */
const POLL_MAX_ATTEMPTS = 240;
/** 已在轮询的附件 id，避免 watch 重复拉起同一个附件 */
const pollingIds = new Set<number>();

/** 只取轮询回包里的状态字段，方便失败时用本地兜底文案覆盖 */
type AttachmentStatePatch = Pick<AgentAttachmentVo, 'status' | 'tokenCount' | 'parseEngine' | 'failReason'>;

/** 把服务端最新状态写回暂存卡；附件已被移除时自然无匹配 */
function applyAttachmentState(id: number, patch: AttachmentStatePatch) {
  for (const c of contexts.value) {
    if (c.media?.attachmentId !== id) {
      continue;
    }
    c.media = { ...c.media, ...patch };
    if (c.type === 'document') {
      c.preview = `${formatFileSize(c.media.size)}${patch.tokenCount ? ` · 约 ${patch.tokenCount} tokens` : ''}`;
    }
  }
}

function hasAttachment(id: number): boolean {
  return contexts.value.some((c) => c.media?.attachmentId === id);
}

async function pollAttachment(id: number, attempt = 0) {
  if (!hasAttachment(id)) {
    pollingIds.delete(id);
    return;
  }
  try {
    const { data } = await getAgentAttachment(id);
    applyAttachmentState(id, data);
    if (data.status === 'PARSING') {
      if (attempt + 1 >= POLL_MAX_ATTEMPTS) {
        applyAttachmentState(id, { status: 'FAILED', failReason: '解析超时，请重试' });
        pollingIds.delete(id);
        return;
      }
      window.setTimeout(() => void pollAttachment(id, attempt + 1), POLL_INTERVAL_MS);
      return;
    }
    pollingIds.delete(id);
  } catch {
    applyAttachmentState(id, { status: 'FAILED', failReason: '解析状态获取失败，请重试' });
    pollingIds.delete(id);
  }
}

function startPolling(id: number) {
  if (pollingIds.has(id)) {
    return;
  }
  pollingIds.add(id);
  void pollAttachment(id);
}

/** 上传返回 PARSING、刷新后草稿里残留 PARSING、切回会话，都靠这个 watch 续上轮询 */
watch(
  () => mediaContexts.value.map((c) => `${c.media?.attachmentId}:${c.media?.status}`).join(','),
  () => {
    for (const c of mediaContexts.value) {
      if (c.media?.status === 'PARSING') {
        startPolling(c.media.attachmentId);
      }
    }
  },
  { immediate: true }
);

async function onAttachmentRetry(item: AgentContextItem) {
  const id = item.media?.attachmentId;
  if (!id) {
    return;
  }
  try {
    const { data } = await retryAgentAttachment(id);
    applyAttachmentState(id, data);
    startPolling(id);
  } catch (error) {
    if (!isHandledRequestError(error)) {
      ElMessage.error('重试解析失败');
    }
  }
}

/**
 * 长粘贴 → 独立上下文卡：正文留在 payload，输入框只显示一行摘要。
 * 阈值判定在 AgentComposer 侧完成，这里只管建档。
 */
function onPasteText(text: string) {
  if (!text.trim()) {
    return;
  }
  const compressed = text.replace(/\s+/g, ' ').trim();
  const summary = compressed.length > 60 ? `${compressed.slice(0, 60)}…` : compressed;
  addContext({
    id: nextContextId(),
    kind: 'excerpt',
    type: 'pasted-text',
    title: summary,
    preview: summary,
    note: `${text.split('\n').length} 行 · ${text.length} 字`,
    payload: { text, fullText: text, offset: 0, length: text.length },
    fingerprint: `pasted-text|${text.length}|${text.slice(0, 40)}`
  });
}

/** 点卡片本体：统一开详情浮层（改评论 + 再决定是否跳转），锚点用卡片自身 */
function onChipOpen({ key, anchor }: { key: string; anchor: HTMLElement }) {
  const context = contexts.value.find((c) => `ctx:${c.id}` === key);
  if (context) {
    openContext(context, anchor);
  }
}

const detailVisible = ref(false);
const detailItem = ref<AgentContextItem | null>(null);
/** 浮层贴着被点的那张卡片冒出来，所以要把触发元素一起记下来 */
const detailAnchor = ref<HTMLElement | null>(null);

/** 点卡片看评论与引文；浮层就近弹出，不做居中弹窗 */
function openContext(item: AgentContextItem, anchor?: HTMLElement) {
  detailItem.value = item;
  detailAnchor.value = anchor ?? null;
  detailVisible.value = true;
}

/**
 * 浮层对应的条目是否还存在（暂存区或已发消息里）：
 * 卡片被删（输入区叉号、清空暂存、删除整轮消息）后浮层必须跟着收，
 * 否则会挂在一张已经不存在的卡上继续允许改评论。
 */
const detailItemExists = computed(() => {
  const id = detailItem.value?.id;
  if (!id) {
    return false;
  }
  if (contexts.value.some((c) => c.id === id)) {
    return true;
  }
  return messages.value.some((m) => (m.contexts ?? []).some((c) => c.id === id));
});

watch(detailItemExists, (exists) => {
  if (!exists) {
    detailVisible.value = false;
    detailItem.value = null;
  }
});

/**
 * 详情浮层底部按钮：
 * - 整件资源按类型给「打开链路 / 查看组件 / 打开连接器包 / 查看详情（执行记录）」；
 * - 图片/文档给了附件 id 才给「查看原图 / 查看文件」；
 * - 文字摘录只有带来源锚点时才给「跳转到消息」。
 */
const detailJumpLabel = computed(() => {
  const item = detailItem.value;
  if (!item) {
    return '';
  }
  if (isResourceContext(item)) {
    return refMeta(item.type).openLabel;
  }
  if (canOpenAttachment(item)) {
    return item.type === 'image' ? '查看原图' : '查看文件';
  }
  return item.source?.anchor ? '跳转到消息' : '';
});

/** 浮层跳转：资源交宿主打开，附件交宿主开资源查看 tab，摘录回原处并闪选中的那段文字 */
function onDetailJump(text: string): void {
  const item = detailItem.value;
  if (!item) {
    return;
  }
  if (isResourceContext(item)) {
    openRef(agentRefOf(item));
    return;
  }
  if (canOpenAttachment(item)) {
    openAttachment(item);
    return;
  }
  if (item.source) {
    revealContext(item.source, text);
  }
}

/** 只有落盘的图片/文档才有原文件可看；粘贴文本没有物理文件 */
function canOpenAttachment(item: AgentContextItem): boolean {
  return (item.type === 'image' || item.type === 'document') && !!item.media?.attachmentId;
}

/** 文件卡缩略图与详情浮层「查看原图」共用同一个出口 */
function onFilePreview(item: AgentContextItem): void {
  openAttachment(item);
}

function openAttachment(item: AgentContextItem): void {
  if (!canOpenAttachment(item)) {
    return;
  }
  emit('open-attachment', item);
}

/** 「去看来处」交给全局选区浮层：它知道怎么按 anchor 定位、滚动并只闪选中那一段 */
function revealContext(source: AgentContextSource, text: string) {
  window.dispatchEvent(new CustomEvent('databus:context:reveal', { detail: { ...source, text } }));
}

/** 点资源引用卡：交给宿主按资源类型决定跳转目标 */
function openRef(item: AgentRefItem) {
  emit('ref-open', item);
}

/**
 * 同一消息的附件按「资源 / 文件 / 摘录」分流由 AgentMessageRow 内部完成；
 * 面板只负责上下文详情的打开与跳转。
 */

/** ref 卡只做跳转，不回执；缺资源信息就当普通链接忽略 */
function onCardOpen(card: AgentCard) {
  const resource = card.resource;
  if (!resource) {
    return;
  }
  emit('ref-open', {
    type: resource.type,
    id: resource.id,
    code: resource.code,
    name: resource.name || card.title
  });
}

/** 草稿卡「▶」：与「详情」同一资源载荷，宿主按草稿态开预览链路 */
function onCardPreview(card: AgentCard) {
  const resource = card.resource;
  if (!resource) {
    return;
  }
  emit('ref-preview', {
    type: resource.type,
    id: resource.id,
    code: resource.code,
    name: resource.name || card.title
  });
}

/** 把某一类段落拼成纯文本（用户气泡、系统行、空态判断都只要这一种；卡片 / 工具阶段不算文字） */
function segmentText(message: AgentChatMessage, kind: 'text' | 'thinking' | 'notice'): string {
  return message.segments
    .filter((s) => s.kind === kind)
    .map((s) => (s.kind === 'text' || s.kind === 'thinking' || s.kind === 'notice' ? s.text : ''))
    .join('');
}

/** 是否已有正文（附件 / 卡片 / 思考不算）：只用于判断「首 token 前」的转圈 */
function hasText(message: AgentChatMessage): boolean {
  return message.segments.some((s) => s.kind === 'text' && s.text.length > 0);
}

/* ---------------- 消息工具栏：按轮定位 ---------------- */

/** 同一轮的回复：提问后紧跟的 AI 消息 */
function turnReply(index: number): AgentChatMessage | undefined {
  const next = messages.value[index + 1];
  return next?.role === 'assistant' ? next : undefined;
}

/** 同一轮的提问：AI 消息前紧邻的用户消息 */
function turnQuestion(index: number): AgentChatMessage | undefined {
  const prev = messages.value[index - 1];
  return prev?.role === 'user' ? prev : undefined;
}

/** 按消息 id 找它所属这一轮的提问：用户消息本身即锚点，AI 消息向前找一位 */
function questionById(messageId: string): AgentChatMessage | undefined {
  const index = messages.value.findIndex((m) => m.id === messageId);
  if (index < 0) {
    return undefined;
  }
  const message = messages.value[index];
  if (message.role === 'user') {
    return message;
  }
  return turnQuestion(index);
}

/** 最后一条非系统消息的下标：重试只对这一轮开放，模板逐条问一次即可 */
const lastTurnIndex = computed(() => {
  for (let i = messages.value.length - 1; i >= 0; i -= 1) {
    if (messages.value[i].role !== 'system') {
      return i;
    }
  }
  return -1;
});

/** 已发送但本轮还没吐字：按钮显示转圈，首个 token 到达后换成停止方块 */
const awaitingFirstToken = computed(() => {
  if (!running.value) {
    return false;
  }
  const last = messages.value[messages.value.length - 1];
  return last?.role === 'assistant' && last.status === 'streaming' && !hasText(last);
});

/** 消息流骨架：滚动贴底、回到最新都由它内部维护，面板只转发调用 */
const streamRef = ref<{ toLatest: (smooth?: boolean) => void; pause: () => void }>();
const toLatest = (smooth = false) => streamRef.value?.toLatest(smooth);
const pauseFollowing = () => streamRef.value?.pause();
/** 输入框实例：contenteditable 只对外暴露 focus，宿主发完消息后把光标交回去 */
const inputRef = ref<{ focus: () => void }>();

/** 卡片顶替输入区会改变消息区高度：始终贴到最新，别让待选卡把最后一条回答顶出视野 */
watch(floatingCard, (card) => {
  if (card) {
    toLatest();
  }
});

/** 把上下文整批带出去；只选附件不打字也允许发 */
function sendWithContexts(text: string) {
  const picked = [...contexts.value];
  draft.value = '';
  clearContexts();
  void send(text.trim(), picked);
}

/** 拆分按钮的作用域：本次执行不切档，另两档先改会话审批再放行 */
type CardPickScope = 'once' | 'session-auto' | 'session-full';

/**
 * 卡片点选：回执随下一条消息发给后端。
 * 带作用域时先把会话审批切成对应档位，切档失败就不放行，避免界面承诺与实际生效不一致。
 */
async function onCardPick(cardId: string, option: AgentCardOption, scope?: CardPickScope) {
  if (running.value) {
    return;
  }
  if (scope === 'session-auto' || scope === 'session-full') {
    const mode: AgentApprovalMode = scope === 'session-auto' ? AGENT_APPROVAL_MODE.AUTO : AGENT_APPROVAL_MODE.FULL;
    await changeApprovalMode(mode);
    if (approvalMode.value !== mode) {
      return;
    }
  }
  await answerCard(cardId, [option.key], option.label);
  // 点卡是对新回复的显式索取：即便之前在看历史，也回到最新
  toLatest();
}

/**
 * 多选 / 自由输入提交：选项集合与文字一起回传，文字可为空。
 *
 * @param cardId  卡片 id
 * @param actions 选中的动作键
 * @param text    自由输入内容
 * @param label   用户气泡文案
 */
async function onCardSubmit(cardId: string, actions: string[], text: string | undefined, label: string) {
  if (running.value) {
    return;
  }
  await answerCard(cardId, actions, label, text);
  toLatest();
}

/** 取消这张卡：回执一个保留动作，后端据此让模型停手，不替用户做选择 */
async function onCardCancel(cardId: string) {
  if (running.value) {
    return;
  }
  await answerCard(cardId, [DATABUS_CARD_ACTION_CANCEL], '取消这次选择');
  toLatest();
}

/** 悬浮卡片的点选：卡片已被抽出消息流，这里按当前浮层定位 cardId 再复用原处理 */
function onFloatingPick(option: AgentCardOption, scope?: CardPickScope) {
  const seg = floatingCard.value;
  if (seg) {
    void onCardPick(seg.card.cardId, option, scope);
  }
}

/** 悬浮卡片的提交：多选 / 自由输入合并发送 */
function onFloatingSubmit(actions: string[], text: string | undefined, label: string) {
  const seg = floatingCard.value;
  if (seg) {
    void onCardSubmit(seg.card.cardId, actions, text, label);
  }
}

/** 悬浮卡片的取消：整块卡放弃，输入区随即还回来 */
function onFloatingCancel() {
  const seg = floatingCard.value;
  if (seg) {
    void onCardCancel(seg.card.cardId);
  }
}

/** 只在「最后一条是已结束的 AI 回答且有建议」时展示：跑的过程中和用户刚说完都不打扰 */
const showFollowUps = computed(() => {
  if (running.value || !followUps.value.length) {
    return false;
  }
  const last = messages.value[messages.value.length - 1];
  if (last?.role !== 'assistant' || last.status === 'streaming') {
    return false;
  }
  // 还有待点的卡时先让用户点卡，别把注意力引到输入框；ref 卡只是入口，不算待办
  return !last.segments.some((s) => s.kind === 'card' && s.status === 'pending' && s.card.kind !== DATABUS_CARD_KIND_REF);
});

/** 点建议直接发送，和 Trae 一致；流式中忽略 */
function pickSuggestion(text: string) {
  if (running.value || attachmentHint.value || !text.trim()) {
    return;
  }
  sendWithContexts(text);
  // 发出去就是要看最新，显式恢复跟随（与上滑暂停区分开）
  toLatest();
  // 点完建议把光标交回输入框，接着打字不用再点一次
  void nextTick(() => inputRef.value?.focus());
}

function submit() {
  if (running.value || sendDisabled.value) {
    return;
  }
  sendWithContexts(draft.value);
  toLatest();
}

// 贴底只由 useStickToBottom 负责（按「内容长高」和「用户意图」分别处理）。
// 不要在消息更新时写 scrollTop：那会和用户上滑抢控制权。

// 画布/草稿推送不在这里回显：它们由工作台按四分支处理（弹窗确认、重画、开 tab），
// 而 payload.message 是推送中心用的短文案（「画布已更新：xxx」），
// 既与 AI 正文重复、又会在用户选择「丢弃」时显示成假的「已更新」，且只能排在回复之后。
// 只有真正需要让用户知道的结果（如丢弃画布更新、错误）才由操作方 appendSystem。

// 刷新后只问一句后端有没有还在跑的 run：旧 SSE 无法续接，这里只提示、不重放、也不停别的标签页
onMounted(() => {
  void restore();
  void loadChatConnections();
  void loadConnectorOptions();
});

/* ---------------- 消息工具栏动作（删除 / 重试 / 回退） ---------------- */

/**
 * 回退成功后把这一轮提问原样放回输入框：
 * 正文回填、上下文卡（含整件资源）回到暂存区。已有输入不覆盖，避免冲掉用户正在写的字。
 */
function restorePrompt(question: AgentChatMessage) {
  const text = segmentText(question, 'text');
  if (text && !draft.value.trim()) {
    draft.value = text;
  }
  question.contexts?.forEach((item) => addContext(item));
  void nextTick(() => inputRef.value?.focus());
}

/* ---------------- 回退：先预检出卡告知影响，确认后才执行 ---------------- */

/** 待确认的回退：挂在被点的提问下方，不落库、不进 AgentCard 协议 */
const revertCard = ref<{ messageId: string; preview: AgentRevertPreviewVo } | null>(null);
const revertBusy = ref(false);

/** 真正执行回退：落库、截断消息、回填提问，并把可执行的结果抛给宿主 */
async function applyRevert(messageId: string): Promise<AgentRollbackVo[]> {
  const question = questionById(messageId);
  revertBusy.value = true;
  try {
    const items = await revertTurn(messageId);
    if (question) {
      restorePrompt(question);
    }
    if (!items.length) {
      appendSystem('这一轮没有可回退的改动。', 'agent:revert');
      return items;
    }
    // 撤回是默认能力，SKIP 只剩「已归属他人 / 被回退范围外链路引用」两类，不让宿主去动它们
    const applied = items.filter((item) => item.action !== 'SKIP');
    if (applied.length) {
      ElMessage.success('已回退到本轮对话发起前');
    } else {
      appendSystem('本轮改动均无法撤回（资源已归属他人，或被回退范围外的链路引用）。', 'agent:revert');
    }
    emit('agent-rolled-back', applied);
    return items;
  } finally {
    revertBusy.value = false;
  }
}

/** 确认影响清单后执行；请求类错误拦截器已提示过，这里只兜底本地异常 */
async function confirmRevert() {
  const pending = revertCard.value;
  if (!pending || revertBusy.value) {
    return;
  }
  revertCard.value = null;
  try {
    await applyRevert(pending.messageId);
  } catch (error) {
    if (!isHandledRequestError(error)) {
      ElMessage.error(error instanceof Error ? error.message : '回退失败');
    }
  }
}

function cancelRevert() {
  revertCard.value = null;
}

/**
 * 注入给工具栏的能力实现。
 * 具体有哪些按钮由 messageActions.ts 注册，这里只补「需要面板上下文」的部分：
 * 二次确认、系统行提示与回滚结果抛给宿主重建画布。
 */
const messageActionDeps: MessageActionDeps = {
  retryReply: (messageId) => retryReply(messageId),
  // 确认已在消息工具栏的就地气泡完成（MessageActionBar），这里只执行
  removeTurn,
  async revertTurn(messageId) {
    const runId = questionById(messageId)?.runId;
    if (!runId) {
      return [];
    }
    // 预检只读：先算清哪些撤销、哪些跳过、哪些引用受影响，再把清单摊给用户
    const { data } = await previewAgentRunRevert(runId);
    const preview = data ?? { revert: [], skip: [], affected: [] };
    if (!preview.revert.length && !preview.skip.length) {
      appendSystem('这一轮没有可回退的改动。', 'agent:revert');
      return [];
    }
    // 撤回不静默执行：只要有可撤项就出卡告知，用户确认后才真正落库
    revertCard.value = { messageId, preview };
    return [];
  }
};

/* ---------------- 操作审批模式（会话级，只影响链路试跑） ---------------- */

/**
 * 四档照抄 Trae：手动 / 自动 / 完全访问 / 自定义。
 * 「完全访问」是否可选由部署开关决定（allowFullAccess），关闭时该档置灰；
 * 「自定义」本阶段未开放，固定置灰。模式落库在会话上，切换后立即生效。
 */
const approvalMode = ref<AgentApprovalMode>(AGENT_APPROVAL_MODE.MANUAL);
const allowFullAccess = ref(false);

const approvalModeOptions = computed<
  {
    value: AgentApprovalMode | 'CUSTOM';
    label: string;
    disabled: boolean;
    hint: string;
    /** 菜单行图标；'CUSTOM' 只是占位，不会真正下发 */
    icon: string;
    /** 权限升级项：整行染橙提示风险 */
    escalation?: boolean;
  }[]
>(() => [
  {
    value: AGENT_APPROVAL_MODE.MANUAL,
    label: '手动审批',
    disabled: false,
    hint: '每次试跑前先征求确认',
    icon: 'lucide:hand'
  },
  {
    value: AGENT_APPROVAL_MODE.AUTO,
    label: '自动审批',
    disabled: false,
    hint: '纯只读的链路直接跑，含写或外部调用仍要确认',
    icon: 'lucide:repeat-2'
  },
  {
    value: AGENT_APPROVAL_MODE.FULL,
    label: '完全访问',
    disabled: !allowFullAccess.value,
    hint: allowFullAccess.value ? '所有试跑不再询问' : '当前部署未开放完全访问',
    icon: 'lucide:shield-check',
    escalation: true
  },
  { value: 'CUSTOM', label: '自定义', disabled: true, hint: '暂未开放', icon: 'lucide:settings' }
]);

const approvalModeLabel = computed(
  () => approvalModeOptions.value.find((o) => o.value === approvalMode.value)?.label ?? '手动审批'
);

/** 触发钮跟着当前档位换图标，一眼看出是「手动拦 / 自动放 / 完全访问」哪一档 */
const approvalModeIcon = computed(
  () =>
    approvalModeOptions.value.find((o) => o.value === approvalMode.value)?.icon ?? 'lucide:hand'
);

/* ---------------- 会话大模型连接（本轮只记住选择，不切 SnailAI 智能体） ---------------- */

/** 选择的连接标识（databus_connection.connection_id）；仅本地持久化，暂不参与实际调用 */
const chatConnectionId = usePersisted<string>('databus.agent.chatConnectionId', '');
const chatConnections = ref<ConnectionOption[]>([]);

/** 连接行图标：与连接管理同一套解析（连接器品牌图标 → 供应商识别 → 通用兜底） */
const { loadConnectorOptions, connectionIconOf } = useConnectorOptions();

const chatConnectionLabel = computed(
  () =>
    chatConnections.value.find((c) => c.connectionId === chatConnectionId.value)?.connectionName ??
    '大模型连接'
);

/** 触发钮图标跟随当前选择，未选或未加载时退回通用图标 */
const chatConnectionIcon = computed(() => {
  const selected = chatConnections.value.find((c) => c.connectionId === chatConnectionId.value);
  return selected ? connectionIconOf(selected) : DEFAULT_LLM_CONNECTION_ICON;
});

const changeChatConnection = (id: string) => {
  chatConnectionId.value = id;
  ElMessage.success(`已记住大模型连接：${chatConnectionLabel.value}`);
};

/** 拉当前用户的大模型连接；失败静默，只留「大模型连接」占位 */
async function loadChatConnections() {
  try {
    const res = await listConnectionOptions();
    chatConnections.value = (res.data ?? []).filter(
      (c) => c.connectorFamily === 'llm' || c.connectorType === 'llm'
    );
  } catch {
    chatConnections.value = [];
  }
}

/** 读会话当前模式；无会话或读取失败都按「手动审批」展示，不打断对话 */
async function loadApprovalMode(id: string) {
  if (!id) {
    approvalMode.value = AGENT_APPROVAL_MODE.MANUAL;
    allowFullAccess.value = false;
    return;
  }
  try {
    const { data } = await getAgentApprovalMode(id);
    approvalMode.value = data?.mode ?? AGENT_APPROVAL_MODE.MANUAL;
    allowFullAccess.value = Boolean(data?.allowFullAccess);
  } catch {
    approvalMode.value = AGENT_APPROVAL_MODE.MANUAL;
  }
}

/** 切换模式：先落库再改本地，失败回读服务端状态，避免界面与真实生效值不一致 */
async function changeApprovalMode(mode: string) {
  if (!conversationId.value) {
    ElMessage.info('还没有对话记录，审批模式会在开始对话后生效。');
    return;
  }
  if (mode === approvalMode.value) {
    return;
  }
  const previous = approvalMode.value;
  approvalMode.value = mode as AgentApprovalMode;
  try {
    await updateAgentApprovalMode(conversationId.value, mode as AgentApprovalMode);
    ElMessage.success(`已切换为${approvalModeLabel.value}`);
  } catch {
    approvalMode.value = previous;
    ElMessage.error('审批模式切换失败，已恢复原模式');
  }
}

// 会话切换（新开会话/切换历史会话）时重新拉取该会话的模式
watch(
  conversationId,
  (id) => {
    void loadApprovalMode(id);
    // 角标绑的是上一会话的 DOM 选区，切走后不能留在新会话上
    clearBadges();
    // 换会话后回到最新：DOM 元素没变，滚动状态得手动归位
    void nextTick(() => toLatest());
  },
  { immediate: true }
);

defineExpose({ newSession });
</script>

<style lang="scss" scoped>
.agent-chat {
  /* 引用类型色：新增类型在 agentRefTypes.ts 注册，这里补一个同名变量即可 */
  --db-ref-chain: #5457d6;
  --db-ref-component: #0f8f6f;
  --db-ref-connector: #a371f7;
  --db-ref-record: #4f8ef7;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}


/* 空态：沿用 AiAssistantRail 原欢迎块尺寸 */
.agent-chat__welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  padding: 48px 8px 0;
}

.agent-chat__welcome-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* 全局 border-box 下 .svg-icon 的 width:1em 会被 padding 吃掉，图形只剩几个像素 */
  box-sizing: content-box;
  font-size: 30px;
  padding: 14px;
  border-radius: var(--db-r-card, 14px);
  color: var(--db-blue, #007aff);
  background: var(--db-accent-soft, rgba(120, 120, 128, 0.12));
}

.agent-chat__welcome-title {
  margin: 6px 0 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--db-ink, #1c1c1e);
}

.agent-chat__welcome-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--db-ink-muted, #6e6e73);
}


/* 配置卡按钮：工作区与审批模式共用一套低调文字钮，hover 才显底色 */
.agent-chat__dock-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--db-ink, #1c1c1e);
  font-size: var(--db-fs-sm, 12px);
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;

  > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &:hover {
    /* 与上传钮、发送钮统一：hover 只加深底色，文字保持亮黑 */
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }

  .svg-icon {
    width: 14px;
    height: 14px;
    flex: none;
  }
}

/* 下拉展开箭头：比主图标再小一号，暗示可展开 */
.agent-chat__dock-btn .agent-chat__dock-btn-caret {
  width: 12px;
  height: 12px;
  margin-left: -2px;
  opacity: 0.7;
}

</style>
