/**
 * 记录会话的数据接入层（只服务「绑定执行记录」的会话）。
 *
 * 与普通会话的 run 历史加载器并列：这里只调 timeline 接口，输出统一的消息项，
 * 再由 RecordConversationPanel 交给同一套消息渲染原子块。两个加载器互不合并，
 * 但都归一化成「系统项 / 人 / AI」三种展示项。
 *
 * 刷新语义：timeline 只重建系统消息与已落库问答；本页刚发出、还没进 timeline 的
 * 问答留在 useAgentChat 的会话桶里，按 runId 去重后追加，刷新不会覆盖。
 */
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import {
  getRecordConversationSuggestions,
  getRecordConversationTimeline
} from '@/api/databus/agent';
import type {
  AgentConversationTimelineVo,
  AgentFileDescriptorVo,
  AgentTimelineMessageVo
} from '@/api/databus/agent/types';
import type { AgentChatMessage, AgentSegment } from '../useAgentChat';
import { useAgentChat } from '../useAgentChat';

/** 会话桶与元信息都在 useAgentChat 的模块级单例里，这里只取需要的入口 */
const { rememberSession, sessionMessages, sessionRunning } = useAgentChat();

/**
 * 开场建议按会话缓存：同一段记录会话反复切换不重复请求模型。
 * 只放内存，刷新页面重新生成即可（同一执行记录的建议稳定）。
 */
const suggestionCache = new Map<string, string[]>();

/** 记录会话里的一条系统消息（入参 / 节点 / 出参） */
export interface RecordSystemItem {
  type: 'system';
  /** 稳定 id：exec:{recordId} / exec:{recordId}:node:{nodeId} */
  id: string;
  sourceType?: string;
  sourceId?: string;
  title?: string;
  text?: string;
  files?: AgentFileDescriptorVo[];
}

/** 记录会话里的一条问答（人 / AI）：直接复用普通会话的消息模型 */
export interface RecordChatItem {
  type: 'chat';
  message: AgentChatMessage;
}

export type RecordTimelineItem = RecordSystemItem | RecordChatItem;

/** 时间线里人/AI 消息的正文转成统一段结构（记录没有思考过程，只有正文） */
function chatSegments(content?: string): AgentSegment[] {
  return content ? [{ kind: 'text', text: content }] : [];
}

/** 时间线消息 → 展示项；系统消息保留来源、文件与折叠态 */
function timelineItem(m: AgentTimelineMessageVo): RecordTimelineItem {
  if (m.role === 'SYSTEM') {
    return {
      type: 'system',
      id: m.id,
      sourceType: m.sourceType,
      sourceId: m.sourceId,
      title: m.title,
      text: m.content,
      files: m.files
    };
  }
  return {
    type: 'chat',
    message: {
      id: m.id,
      role: m.role === 'HUMAN' ? 'user' : 'assistant',
      segments: chatSegments(m.content),
      status: 'done'
    }
  };
}

export function useRecordConversation(conversationId: Ref<string> | ComputedRef<string>) {
  const timeline = ref<AgentConversationTimelineVo | null>(null);
  const loading = ref(false);
  const error = ref('');
  /** 开场建议：由后端按执行结果生成，未配置 AI 时为空 */
  const suggestions = ref<string[]>([]);

  let loadSeq = 0;

  async function load() {
    const id = conversationId.value;
    if (!id) {
      return;
    }
    const seq = ++loadSeq;
    error.value = '';
    loading.value = true;
    try {
      const { data } = await getRecordConversationTimeline(id);
      if (seq !== loadSeq) {
        return;
      }
      timeline.value = data ?? null;
      // 时间线响应带回了标题与绑定信息：补进会话元信息，历史栏/头部即可直接使用
      rememberSession({
        conversationId: id,
        conversationType: data?.conversationType ?? 'RECORD',
        bindType: data?.bindType,
        bindId: data?.bindId,
        title: data?.title
      });
    } catch {
      if (seq === loadSeq) {
        error.value = '记录时间线加载失败，请稍后重试';
      }
    } finally {
      if (seq === loadSeq) {
        loading.value = false;
      }
    }
  }

  /** 开场建议是锦上添花：失败静默，不影响时间线 */
  async function loadSuggestions(id: string) {
    if (suggestionCache.has(id)) {
      suggestions.value = suggestionCache.get(id) ?? [];
      return;
    }
    try {
      const { data } = await getRecordConversationSuggestions(id);
      const list = (data ?? []).filter((item) => !!item && !!item.trim());
      suggestionCache.set(id, list);
      if (id === conversationId.value) {
        suggestions.value = list;
      }
    } catch {
      // 建议可由 AI 在下一轮回答后补充，这里不打扰用户
    }
  }

  /** 手动刷新：只重建时间线，页面内刚产生的问答由合并逻辑保留 */
  function refresh() {
    return load();
  }

  // 切会话即换数据源；惰性刷新只发生在打开/切换，不轮询
  watch(
    conversationId,
    (id, old) => {
      if (id === old) {
        return;
      }
      timeline.value = null;
      suggestions.value = id ? suggestionCache.get(id) ?? [] : [];
      if (id) {
        void load();
        void loadSuggestions(id);
      }
    },
    { immediate: true }
  );

  const running = computed(() => !!timeline.value?.running || sessionRunning(conversationId.value));

  /** 统一展示项：timeline 打底，本页新问答按 runId 去重后追加 */
  const items = computed<RecordTimelineItem[]>(() => {
    const id = conversationId.value;
    const result: RecordTimelineItem[] = [];
    const knownRuns = new Set<string>();
    for (const m of timeline.value?.messages ?? []) {
      if (m.runId) {
        knownRuns.add(m.runId);
      }
      result.push(timelineItem(m));
    }
    if (!id) {
      return result;
    }
    for (const m of sessionMessages(id) as AgentChatMessage[]) {
      if (m.role === 'system' || (m.runId && knownRuns.has(m.runId))) {
        continue;
      }
      result.push({ type: 'chat', message: m });
    }
    return result;
  });

  return {
    loading,
    error,
    running,
    suggestions,
    items,
    truncated: computed(() => !!timeline.value?.truncated),
    recordMissing: computed(() => !!timeline.value?.recordMissing),
    refresh
  };
}