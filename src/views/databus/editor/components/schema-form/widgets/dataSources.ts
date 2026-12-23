/**
 * 参数框「可用数据」上下文：上一步 / 上游节点 / 变量三组，以及编辑期引用校验。
 *
 * - CmpProps 壳层根据当前树与链路变量 provide DATA_SOURCES_KEY；
 * - ChainCanvasPane provide CHAIN_VARIABLES_KEY，供面板读取变量清单；
 * - 面板外（连接表单、物料预览等）注入默认空上下文，面板相关能力自动关闭。
 */
import { inject, computed, type ComputedRef, type InjectionKey, type Ref } from 'vue';
import type { ChainVariable } from '@/api/databus/chain/types';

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
const PATH_TOKEN = /\$\.(?:[A-Za-z0-9_\-\u4e00-\u9fa5]+)(?:\.[A-Za-z0-9_\-\u4e00-\u9fa5]+|\[[^\]]*\])*/g;

interface PathSegment {
  kind: 'prop' | 'index';
  name?: string;
}

interface ParsedPath {
  root: string;
  segments: PathSegment[];
}

const NAME_RE = /^[A-Za-z0-9_\-\u4e00-\u9fa5]+/;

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
      } else if (
        (inner.startsWith("'") && inner.endsWith("'") && inner.length >= 2) ||
        (inner.startsWith('"') && inner.endsWith('"') && inner.length >= 2)
      ) {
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
    return [`引用语法不合规：${path}（只开放属性、数组下标和括号名字，不开放过滤/通配/递归下降/切片/联合）`];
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
  return /\$\.(?:nodes|vars|input|[A-Za-z0-9_\-\u4e00-\u9fa5])/.test(stripped);
}

export interface ReferenceChip {
  start: number;
  end: number;
  /** 展示标签（上一步.字段 / 节点.字段 / 变量.名） */
  label: string;
  kind: 'input' | 'node' | 'var' | 'expr';
}

/** 把参数值里的 `{{ ... }}` 引用切成标签（删标签时整体删除对应片段） */
export function parseReferenceChips(value: string): ReferenceChip[] {
  if (!value) return [];
  const chips: ReferenceChip[] = [];
  const re = /\{\{[\s\S]*?\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    const full = m[0];
    const inner = full.slice(2, -2).trim();
    let label = inner;
    let kind: ReferenceChip['kind'] = 'expr';
    const seg = '(?:\\.[^.\\s]+|\\[[^\\]]+\\])';
    if (new RegExp(`^\\$\\.input${seg}+$`).test(inner)) {
      label = `上一步${inner.slice('$.input'.length)}`;
      kind = 'input';
    } else if (new RegExp(`^\\$\\.nodes\\.[^.\\s]+${seg}+$`).test(inner)) {
      label = inner.slice('$.nodes.'.length);
      kind = 'node';
    } else if (new RegExp(`^\\$\\.vars${seg}$`).test(inner)) {
      label = `变量.${inner.slice('$.vars'.length).replace(/^\./, '')}`;
      kind = 'var';
    }
    chips.push({ start: m.index, end: m.index + full.length, label, kind });
  }
  return chips;
}
