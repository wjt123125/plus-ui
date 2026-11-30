/**
 * 会话上下文附件（§22）：前后端共用的数据契约 + 类型名注册表。
 *
 * 附件单独走 attachments 字段，不拼进正文；新增一种可引用物只在这里补一条中文名。
 * 展示按 kind 分流：resource＝整件资源引用卡，excerpt＝带序号的文字上下文卡；
 * 同一 kind 内不再按 type 换外观。
 */
export type AgentContextKind = 'excerpt' | 'resource';

/** 来源锚点：告诉模型这段文字是从哪条链路/哪个节点/哪条记录里取的 */
export interface AgentContextSource {
  assetType?: string;
  assetId?: number | string;
  assetName?: string;
  nodeName?: string;
  recordId?: number | string;
  /** 容器上的稳定锚点，用于「去看来处」定位与角标重算 */
  anchor?: string;
  offset?: number;
  length?: number;
  capturedAt?: string;
}

/** excerpt 带原文，resource 只带主键与编码 */
export interface AgentContextPayload {
  text?: string;
  fullText?: string;
  offset?: number;
  length?: number;
  truncated?: boolean;
  id?: number | string;
  code?: string;
  /** 连接器跳转所需：type 是定义类型，version 是包版本（二者才是连接器包的定位身份） */
  connectorType?: string;
  connectorVersion?: string;
}

/** 文件类附件的媒体信息：与后端 databus_agent_attachment 台账对齐 */
export interface AgentAttachmentMedia {
  /** 后端附件 id，回放时按它取解析正文 */
  attachmentId: number;
  /** SnailAI 资源 id（图片），发消息时随对话附件带给模型 */
  resourceId?: string;
  /** 图片访问地址，用于缩略图 */
  accessUrl?: string;
  mimeType?: string;
  size?: number;
  tokenCount?: number;
  /** PARSING / READY / FAILED */
  status?: string;
  /** 文档解析引擎：DOCLING 远程解析 / LOCAL 本地降级 */
  parseEngine?: string;
  /** 解析失败原因，仅 status=FAILED 时有值 */
  failReason?: string;
}

export interface AgentContextItem {
  /** 前端 UUID：暂存去重与详情弹窗回查都认它 */
  id: string;
  /** excerpt = 划字来的；resource = 整件资源 */
  kind: AgentContextKind;
  /** provider 键，如 terminal-run / compile-error / chain / component */
  type: string;
  title: string;
  preview?: string;
  note?: string;
  payload?: AgentContextPayload;
  source?: AgentContextSource;
  /** 文件类附件的媒体信息；上下文卡片（链路/组件/日志等）为空 */
  media?: AgentAttachmentMedia;
  /** 去重键：`type|anchor|offset|length` 或 `type|id` */
  fingerprint: string;
}

/** 本批接入的可引用类型；type 字段仍按 string 收，便于后端先于前端扩展 */
type AgentContextType =
  | 'terminal-run'
  | 'preview-run'
  | 'preview-result'
  | 'compile-error'
  | 'chain'
  | 'component'
  | 'connector'
  | 'chat'
  | 'image'
  | 'document'
  | 'pasted-text';

export interface AgentContextMeta {
  /** 卡片/气泡上的中文类型名 */
  label: string;
}

const CONTEXT_TYPES: Record<AgentContextType, AgentContextMeta> = {
  'terminal-run': { label: '运行日志' },
  'preview-run': { label: '试跑结果' },
  'preview-result': { label: '试跑结果明细' },
  'compile-error': { label: '编译报错' },
  chain: { label: '链路' },
  component: { label: '组件' },
  connector: { label: '连接器' },
  chat: { label: '会话消息' },
  image: { label: '图片' },
  document: { label: '文档' },
  'pasted-text': { label: '粘贴文本' }
};

/** 长文本粘贴折叠阈值：与后端 databus.agent.attachment 默认值保持一致 */
export const PASTE_FOLD_MAX_CHARS = 2000;
export const PASTE_FOLD_MAX_LINES = 50;

/** 单条消息图片上限，与 SnailAI 的 3 张一致 */
export const MAX_IMAGES_PER_MESSAGE = 3;

/** 单个附件大小上限（MB），作为后端类型接口不可用时的兜底值 */
export const MAX_ATTACHMENT_MB = 10;

/** 兜底 accept：类型接口不可用时仍能选到常用文件 */
export const FALLBACK_ATTACHMENT_ACCEPT =
  'image/jpeg,image/png,image/webp,.pdf,.docx,.xlsx,.txt,.md,.csv,.html,.json';

/** 未注册类型兜底成中性名，漏配也不会渲染空白卡片 */
const FALLBACK: AgentContextMeta = { label: '上下文' };

export function contextMeta(type: string): AgentContextMeta {
  return CONTEXT_TYPES[type as AgentContextType] ?? FALLBACK;
}

/**
 * 整件资源引用（链路 / 组件 / 连接器）：输入区与消息里按「引用卡」渲染，点击跳转资源；
 * 其余 kind 都是文字摘录，按带序号的上下文卡渲染。
 */
export function isResourceContext(item: AgentContextItem): boolean {
  return item.kind === 'resource';
}

/** 文件类附件（图片 / 文档 / 粘贴文本）：消息里按文件卡片渲染 */
export function isMediaContext(item: AgentContextItem): boolean {
  return item.type === 'image' || item.type === 'document' || item.type === 'pasted-text';
}

/** 字节数转可读大小：文件卡与上传提示共用，空值不显示 */
export function formatFileSize(bytes?: number): string {
  if (!bytes) {
    return '';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 文件卡左上角徽标：文档取扩展名，图片取格式名，粘贴文本固定 TXT */
export function attachmentExt(item: AgentContextItem): string {
  if (item.type === 'pasted-text') {
    return 'TXT';
  }
  const fromName = /\.([a-z0-9]+)$/i.exec(item.title);
  if (fromName) {
    return fromName[1].toUpperCase().slice(0, 4);
  }
  const sub = item.media?.mimeType?.split('/')[1];
  return sub ? sub.toUpperCase().slice(0, 4) : 'FILE';
}

/** 文件卡第二行「类型 · 大小」；粘贴文本没有物理文件，改用行数 / 字数说明 */
export function attachmentMetaText(item: AgentContextItem): string {
  if (item.type === 'pasted-text') {
    return item.note || '粘贴文本';
  }
  return [attachmentExt(item), formatFileSize(item.media?.size)].filter(Boolean).join(' · ');
}