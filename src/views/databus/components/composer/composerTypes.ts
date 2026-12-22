/** 通用输入内核的卡片模型与快捷键/折叠配置，AI 会话与局部调试共用 */

export type ComposerCardKind = 'context' | 'resource' | 'attachment' | 'node' | 'record';

export type ComposerCardPlacement = 'inline' | 'block';

export interface ComposerCard {
  /** 全局唯一 key，用来和宿主数据对齐增删 */
  key: string;
  kind: ComposerCardKind;
  /** inline：行内 token，与正文同处一条文本流；block：编辑区上方的富卡片 */
  placement: ComposerCardPlacement;
  title: string;
  /** 主标题后的灰色补充说明，渲染为「· 说明」，如用户评论摘要 */
  note?: string;
  /** 主标题后的独立徽标，渲染为小胶囊，如调试节点的数据空间名 */
  tag?: string;
  /** 是否可移除（显示 ×、退格/删除/剪切可删） */
  removable: boolean;
  /** 是否可点击打开详情；不传默认 false */
  openable?: boolean;
}

export interface ComposerCardOpenPayload {
  key: string;
  anchor: HTMLElement;
}

export type ComposerMode = 'prose' | 'json';

export type ComposerVariant = 'card' | 'embedded';

export type ComposerKey = 'Enter' | 'Mod+Enter' | 'Shift+Enter' | 'Alt+Enter';

export interface ComposerKeymap {
  /** 触发提交的按键；支持单个或多个组合 */
  submit?: ComposerKey | ComposerKey[];
}

export interface ComposerPasteFold {
  maxChars: number;
  maxLines: number;
}
