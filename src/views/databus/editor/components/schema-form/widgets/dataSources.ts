/**
 * 参数框「可用数据」上下文：上一步 / 上游节点 / 变量三组，以及编辑期引用校验。
 *
 * - CmpProps 壳层根据当前树与链路变量 provide DATA_SOURCES_KEY；
 * - ChainCanvasPane provide CHAIN_VARIABLES_KEY，供面板读取变量清单；
 * - 面板外（连接表单、物料预览等）注入默认空上下文，面板相关能力自动关闭。
 */
import { inject, computed, type ComputedRef, type InjectionKey, type Ref } from 'vue';
import type { ChainVariable } from '@/api/databus/chain/types';
import { usePersisted } from '@/views/databus/workbench/composables/usePersisted';

/** 产出字段（前端展示用，来自组件定义或脚本节点自报） */
export interface DataSourceField {
  name: string;
  type?: string;
  description?: string;
}

/** 产出字段展示名：界面优先展示中文说明，没有说明再退回英文 key（存储里始终用英文 key） */
export function fieldLabel(field: DataSourceField): string {
  return field.description || field.name;
}

/** 产出字段辅助信息：有说明时列出英文 key 与类型；无说明只显示类型 */
export function fieldMeta(field: DataSourceField, fallbackType = ''): string {
  const type = field.type || fallbackType;
  if (field.description) {
    return type ? `${field.name} · ${type}` : field.name;
  }
  return type;
}

/** 可用上游节点 */
export interface DataSourceNode {
  tag: string;
  title?: string;
  outputs: DataSourceField[];
  /** 循环组件标注 */
  isLoop?: boolean;
}

export interface DataSources {
  /** 是否处于链路编排参数面板内（false 时关闭面板与校验） */
  enabled: boolean;
  /** 上一步（`$.input` 糖可用时非空；禁用边界为空） */
  previous: DataSourceNode | null;
  /** 上一步不可用原因（面板提示） */
  previousReason: string;
  /** 可达上游节点（含循环标注） */
  nodes: DataSourceNode[];
  /** 链路变量清单 */
  variables: ChainVariable[];
  /** 全链节点标识（用于区分「不存在」与「不可达」） */
  allTags: string[];
}

export const EMPTY_DATA_SOURCES: DataSources = {
  enabled: false,
  previous: null,
  previousReason: '',
  nodes: [],
  variables: [],
  allTags: []
};

/** 链路变量清单（由 ChainCanvasPane provide） */
export const CHAIN_VARIABLES_KEY: InjectionKey<Ref<ChainVariable[]>> = Symbol(
  'databus:chain-variables'
);

/** 当前参数框的可用数据（由 CmpProps provide） */
export const DATA_SOURCES_KEY: InjectionKey<ComputedRef<DataSources>> = Symbol(
  'databus:data-sources'
);

export function useDataSources(): ComputedRef<DataSources> {
  return inject(DATA_SOURCES_KEY, computed(() => EMPTY_DATA_SOURCES));
}

export function useChainVariables(): Ref<ChainVariable[]> {
  return inject(CHAIN_VARIABLES_KEY, { value: [] } as unknown as Ref<ChainVariable[]>);
}

// ────────────────────────────────────────────────────────────────
// 引用解析与编辑期校验
// ────────────────────────────────────────────────────────────────

const EXPR_SEGMENT = /\{\{[\s\S]*?\}\}/g;
/** 抽取 `$.nodes.x.y...` 路径片段（遇到非路径字符停止） */
const PATH_TOKEN = /\$\.(?:[A-Za-z_][A-Za-z0-9_]*|\[[^\]]*\])(?:\.(?:[A-Za-z_][A-Za-z0-9_]*)|\[[^\]]*\])*/g;

interface PathSegment {
  kind: 'prop' | 'index';
  name?: string;
}

interface ParsedPath {
  root: string;
  segments: PathSegment[];
}

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*/;
/** 路径标识符规则，与后端 DatabusIdentifier 保持一致 */
const IDENTIFIER_RULE = '只允许字母、数字、下划线，且不能以数字开头（不支持中文和特殊字符）';
const VARS_PATH_PREFIX = /^\$\.vars\.[A-Za-z_][A-Za-z0-9_]*/;
const NODES_PATH_PREFIX = /^\$\.nodes\.[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*/;

/** 解析 `$.nodes.root.a[0]['b']`；不合法返回 null */
function parsePath(path: string): ParsedPath | null {
  if (!path.startsWith('$.')) return null;
  const rest = path.slice(2);
  const rootMatch = NAME_RE.exec(rest);
  if (!rootMatch) return null;
  const root = rootMatch[0];
  let i = root.length;
  const segments: PathSegment[] = [];
  while (i < rest.length) {
    const ch = rest[i];
    if (ch === '.') {
      if (rest[i + 1] === '.') return null;
      const m = NAME_RE.exec(rest.slice(i + 1));
      if (!m) return null;
      segments.push({ kind: 'prop', name: m[0] });
      i += 1 + m[0].length;
    } else if (ch === '[') {
      const close = rest.indexOf(']', i + 1);
      if (close < 0) return null;
      const inner = rest.slice(i + 1, close).trim();
      if (!inner) return null;
      if (/^-?\d+$/.test(inner)) {
        segments.push({ kind: 'index', name: inner });
      } else if (inner.startsWith("'") && inner.endsWith("'") && inner.length >= 2) {
        const quote = inner[0];
        const body = inner.slice(1, -1);
        // 引号内部不能再出现引号或逗号（联合写法不开放）
        if (body.includes(quote) || body.includes(',') || body.includes(':')) return null;
        if (!body.trim()) return null;
        segments.push({ kind: 'prop', name: body });
      } else {
        // 过滤 ?(...)、通配 *、切片、逗号联合一律拒绝
        return null;
      }
      i = close + 1;
    } else {
      return null;
    }
  }
  return { root, segments };
}

function propSegments(segments: PathSegment[]): string[] {
  return segments.filter((s) => s.kind === 'prop').map((s) => s.name as string);
}

function fieldExists(node: DataSourceNode, field: string): boolean {
  if (!node.outputs.length) return true; // 未声明字段时不拦
  return node.outputs.some((o) => o.name === field);
}

/** 编辑期校验一个引用路径，返回错误消息列表 */
function validateReferencePath(path: string, ds: DataSources): string[] {
  if (!ds.enabled) return [];
  const parsed = parsePath(path);
  if (!parsed) {
    return [`引用语法不合规：${path}（点路径标识符${IDENTIFIER_RULE}；外部 JSON 数据 key 请用 ['名字'] 写法；不开放过滤/通配/递归下降/切片/联合）`];
  }
  const props = propSegments(parsed.segments);
  const root = parsed.root;

  if (root === 'input') {
    if (!ds.previous) {
      return [`此处不能用 $.input：${ds.previousReason || '没有唯一直接前驱'}`];
    }
    if (!props.length) return [`$.input 缺少字段名：${path}`];
    if (!fieldExists(ds.previous, props[0])) {
      return [`节点「${ds.previous.tag}」未声明的产出字段「${props[0]}」`];
    }
    return [];
  }

  if (root === 'nodes') {
    if (!NODES_PATH_PREFIX.test(path)) {
      return [`节点路径必须写成 $.nodes.<节点标识>.<字段>，标识符${IDENTIFIER_RULE}（${path}）`];
    }
    const [tag, field] = props;
    if (!tag || !field) return [`引用缺少节点标识或产出字段：${path}`];
    const node = ds.nodes.find((n) => n.tag === tag);
    if (node) {
      if (!fieldExists(node, field)) {
        return [`节点「${tag}」未声明的产出字段「${field}」`];
      }
      return [];
    }
    if (ds.allTags.includes(tag)) {
      return [`节点「${tag}」不可达（下游、并行分支或循环体外）`];
    }
    return [`节点「${tag}」不存在`];
  }

  if (root === 'vars') {
    if (!VARS_PATH_PREFIX.test(path)) {
      return [`变量路径必须写成 $.vars.<变量名>，变量名${IDENTIFIER_RULE}（${path}）`];
    }
    const name = props[0];
    if (!name) return [`$.vars 缺少变量名：${path}`];
    if (!ds.variables.some((v) => v.name === name)) {
      return [`变量「${name}」不存在`];
    }
    return [];
  }

  return [`引用根区不合法「${root}」：只允许 $.nodes.*、$.vars.*、$.input.*`];
}

/** 校验整个参数值（`{{ }}` 内的路径片段）；返回去重后的错误消息 */
export function validateValueReferences(value: string, ds: DataSources): string[] {
  if (!ds.enabled || !value || !value.includes('$.')) return [];
  const errors: string[] = [];
  value.replace(EXPR_SEGMENT, (seg) => {
    const inner = seg.slice(2, -2);
    PATH_TOKEN.lastIndex = 0;
    const tokens = inner.match(PATH_TOKEN) ?? [];
    for (const token of tokens) {
      errors.push(...validateReferencePath(token, ds));
    }
    return seg;
  });
  return Array.from(new Set(errors));
}

/** 手打路径引导：`{{ }}` 之外出现 `$.` 视为手打路径 */
export function hasRawPath(value: string): boolean {
  if (!value || !value.includes('$.')) return false;
  const stripped = value.replace(EXPR_SEGMENT, '');
  return /\$\.[A-Za-z_]/.test(stripped);
}

/**
 * 引用标签显示方式：desc=中文说明（默认），path=原始路径。
 * 模块级单例，所有参数框共用；偏好落 localStorage（databus.expr.label-mode）。
 */
export type RefLabelMode = 'desc' | 'path';

const labelMode = usePersisted<RefLabelMode>('databus.expr.label-mode', 'desc');

export function useRefLabelMode(): Ref<RefLabelMode> {
  return labelMode;
}

export interface ReferenceChip {
  start: number;
  end: number;
  /** 标签文字：说明模式优先字段说明，路径模式为表达式路径简写（input.字段 / nodes.节点.字段 / vars.变量） */
  label: string;
  /** 悬停提示：展示另一种写法（说明模式给原始路径，路径模式给中文说明） */
  tip: string;
  kind: 'input' | 'node' | 'var' | 'expr';
}

/** 取路径首个字段名与剩余子路径：`.result.items[0]` 或 `['x'].y` */
function splitFirstField(rest: string): { field: string; suffix: string } {
  const dot = /^\.([^.\s[\]]+)/.exec(rest);
  if (dot) return { field: dot[1], suffix: rest.slice(dot[0].length) };
  if (rest.startsWith('[')) {
    const close = rest.indexOf(']');
    if (close > 0) {
      const inner = rest.slice(1, close).trim().replace(/^['"]|['"]$/g, '');
      return { field: inner, suffix: rest.slice(close + 1) };
    }
  }
  return { field: '', suffix: rest };
}

/** 把参数值里的 `{{ ... }}` 引用切成标签（删标签时整体删除对应片段） */
export function parseReferenceChips(
  value: string,
  ds: DataSources = EMPTY_DATA_SOURCES,
  mode: RefLabelMode = 'desc'
): ReferenceChip[] {
  if (!value) return [];
  const chips: ReferenceChip[] = [];

  // 节点名表：标题优先，重名时补节点标识区分
  const nodeByTag = new Map<string, DataSourceNode>();
  const titleCounts = new Map<string, number>();
  for (const n of [ds.previous, ...ds.nodes]) {
    if (!n || nodeByTag.has(n.tag)) continue;
    nodeByTag.set(n.tag, n);
    const title = n.title?.trim() || n.tag;
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
  }

  /** 节点类引用（上一步 / 上游节点）按当前模式生成标签 */
  const nodeChip = (
    start: number,
    end: number,
    kind: 'input' | 'node',
    fallbackTag: string,
    field: string,
    suffix: string,
    full: string
  ): ReferenceChip => {
    const node = kind === 'input' ? ds.previous : nodeByTag.get(fallbackTag);
    const rawTitle = node?.title?.trim() || node?.tag || fallbackTag;
    const displayName =
      kind === 'input'
        ? '上一步'
        : (titleCounts.get(rawTitle) ?? 0) > 1
          ? `${rawTitle}（${node?.tag ?? fallbackTag}）`
          : rawTitle;
    const desc = node?.outputs.find((o) => o.name === field)?.description?.trim() ?? '';
    const pathLabel =
      kind === 'input'
        ? `input.${field}${suffix}`
        : `nodes.${node?.tag ?? fallbackTag}.${field}${suffix}`;
    // 说明只描述整个字段；引用深入到子字段时说明不再适用，退成「节点名.子字段路径」
    const zhLabel = !desc
      ? `${displayName}.${field}${suffix}`
      : suffix
        ? `${displayName}${suffix}`
        : desc;
    if (mode === 'path') {
      const zhTip = desc
        ? suffix
          ? `${displayName}${suffix}`
          : `${displayName} · ${desc}`
        : zhLabel;
      return { start, end, kind, label: pathLabel, tip: zhTip !== pathLabel ? zhTip : full };
    }
    return { start, end, kind, label: zhLabel, tip: full };
  };

  const re = /\{\{[\s\S]*?\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    const full = m[0];
    const start = m.index;
    const end = m.index + full.length;
    const inner = full.slice(2, -2).trim();
    const seg = '(?:\\.[^.\\s]+|\\[[^\\]]+\\])';

    if (new RegExp(`^\\$\\.input${seg}+$`).test(inner)) {
      const { field, suffix } = splitFirstField(inner.slice('$.input'.length));
      chips.push(nodeChip(start, end, 'input', '上一步', field, suffix, full));
    } else if (new RegExp(`^\\$\\.nodes\\.[^.\\s]+${seg}+$`).test(inner)) {
      const after = inner.slice('$.nodes.'.length);
      const tagMatch = /^[^.\s[]+/.exec(after);
      const tag = tagMatch ? tagMatch[0] : after;
      const { field, suffix } = splitFirstField(after.slice(tag.length));
      chips.push(nodeChip(start, end, 'node', tag, field, suffix, full));
    } else if (new RegExp(`^\\$\\.vars${seg}$`).test(inner)) {
      const { field } = splitFirstField(inner.slice('$.vars'.length));
      const name = field || inner.slice('$.vars'.length).replace(/^\./, '');
      const desc = ds.variables.find((v) => v.name === name)?.description?.trim() ?? '';
      const pathLabel = `vars.${name}`;
      if (mode === 'path') {
        const zhTip = desc ? `${name} · ${desc}` : pathLabel;
        chips.push({
          start,
          end,
          kind: 'var',
          label: pathLabel,
          tip: zhTip !== pathLabel ? zhTip : full
        });
      } else {
        chips.push({ start, end, kind: 'var', label: desc || pathLabel, tip: full });
      }
    } else {
      chips.push({ start, end, kind: 'expr', label: inner, tip: full });
    }
  }
  return chips;
}
