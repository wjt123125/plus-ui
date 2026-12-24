/**
 * 变量清单按需生成：扫描编排树里对节点产出字段的引用，把满足下列条件之一的字段
 * 提取成 BIND 变量建议：
 * - 被引用两处及以上；
 * - 消费节点与产出节点不在同一分支上下文（跨分支引用，如分支内产出、汇合后引用）。
 *
 * 已存在同节点+同字段的 BIND/COMPUTED 变量不重复建议。
 */
import type { CmpProperty } from '@/api/databus/el/types';
import type { ChainVariable } from '@/api/databus/chain/types';
import type { ElNode } from './useElTreeModel';
import { getDef } from '../cmp-defs';
import { nodeTagOf } from './inputSugar';
import { DATABUS_CHAIN_DEF_TYPE } from '@/constants/databus-chain';

export interface VariableSuggestion {
  /** 建议变量名（已避开现有变量重名） */
  name: string;
  /** 来源节点标识 */
  nodeId: string;
  /** 来源产出字段 */
  field: string;
  /** 声明类型（来自组件产出声明；未知时按 string） */
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  /** 被引用次数 */
  count: number;
  /** 提取原因（界面提示） */
  reason: string;
}

const OP_TYPES = new Set([
  'THEN',
  'WHEN',
  'IF',
  'SWITCH',
  'FOR',
  'WHILE',
  'ITERATOR',
  'CATCH',
  'AND',
  'OR',
  'NOT'
]);

const LEAF_NODE_PATH = /\$\.nodes((?:\.[A-Za-z0-9_\-\u4e00-\u9fa5]+|\[\s*(['"])[^'"]+\2\s*\])+)/g;
const EXPR_SEGMENT = /\{\{[\s\S]*?\}\}/g;
const SIMPLE_NAME = /^[A-Za-z0-9_\-\u4e00-\u9fa5]+$/;

/** 从 `$.nodes...` 路径片段里解析出节点标识与字段名 */
function parseNodeRef(rest: string): { tag: string; field: string } | null {
  const segments: string[] = [];
  const re = /\.([A-Za-z0-9_\-\u4e00-\u9fa5]+)|\[\s*(['"])([^'"]+)\2\s*\]/g;
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(rest)) !== null) {
    if (m.index !== last) return null;
    segments.push(m[1] ?? m[3]);
    last = re.lastIndex;
  }
  if (last !== rest.length || segments.length < 2) return null;
  return { tag: segments[0], field: segments[1] };
}

interface LeafEntry {
  tag: string | null;
  /** 分支上下文路径（仅 WHEN/IF/SWITCH/FOR/WHILE/ITERATOR 等分叉加深） */
  branchPath: string;
  data: string;
}

/** 收集叶子及其分支上下文路径 */
function collectLeaves(
  node: CmpProperty,
  branchPath: string,
  out: LeafEntry[],
  onLeafTag: (tag: string, branchPath: string) => void,
  loopTags: Set<string>
): void {
  if (!node) return;
  if (!OP_TYPES.has(node.type)) {
    const tag = nodeTagOf(node);
    if (tag) onLeafTag(tag, branchPath);
    out.push({ tag, branchPath, data: typeof node.properties?.data === 'string' ? node.properties.data : '' });
    return;
  }
  const children = node.children ?? [];
  switch (node.type) {
    case 'THEN':
    case 'CATCH':
      children.forEach((child) => collectLeaves(child, branchPath, out, onLeafTag, loopTags));
      break;
    case 'WHEN':
    case 'IF':
    case 'SWITCH':
      if (node.condition) collectLeaves(node.condition, branchPath, out, onLeafTag, loopTags);
      children.forEach((child, i) =>
        collectLeaves(child, `${branchPath}>${node.type}${i}`, out, onLeafTag, loopTags)
      );
      break;
    case 'FOR':
    case 'WHILE':
    case 'ITERATOR': {
      // 循环条件件每轮刷新，不能提成变量
      const condTag = node.condition ? nodeTagOf(node.condition) : null;
      if (condTag) loopTags.add(condTag);
      if (node.condition) collectLeaves(node.condition, branchPath, out, onLeafTag, loopTags);
      children.forEach((child, i) =>
        collectLeaves(child, `${branchPath}>${node.type}${i}`, out, onLeafTag, loopTags)
      );
      break;
    }
    case 'AND':
    case 'OR':
    case 'NOT':
      if (node.condition) collectLeaves(node.condition, branchPath, out, onLeafTag, loopTags);
      children.forEach((child) => collectLeaves(child, branchPath, out, onLeafTag, loopTags));
      break;
    default:
      children.forEach((child) => collectLeaves(child, branchPath, out, onLeafTag, loopTags));
  }
}

function walkStrings(value: unknown, visit: (text: string) => void): void {
  if (typeof value === 'string') {
    visit(value);
  } else if (Array.isArray(value)) {
    value.forEach((item) => walkStrings(item, visit));
  } else if (value && typeof value === 'object') {
    Object.values(value as Record<string, unknown>).forEach((item) => walkStrings(item, visit));
  }
}

/** 读取节点产出声明（脚本节点读配置自报，其余读组件定义） */
function buildOutputTypeResolver(elRoot: ElNode | null | undefined): (tag: string, field: string) => string | undefined {
  const outputsByTag = new Map<string, Array<{ name: string; type?: string }>>();
  const walk = (n: ElNode | null | undefined) => {
    if (!n) return;
    if (n.type === DATABUS_CHAIN_DEF_TYPE) {
      if (n.tag) {
        try {
          const cfg = n.data ? (JSON.parse(n.data) as { outputs?: unknown }) : null;
          const outs = Array.isArray(cfg?.outputs) ? (cfg.outputs as Array<{ name?: unknown; type?: unknown }>) : [];
          outputsByTag.set(
            n.tag,
            outs
              .filter((o) => typeof o?.name === 'string' && (o.name as string).trim())
              .map((o) => ({ name: o.name as string, type: typeof o.type === 'string' ? o.type : undefined }))
          );
        } catch {
          outputsByTag.set(n.tag, []);
        }
      }
    } else {
      const code = n.componentCode;
      if (n.cmpId && code) {
        if (code === 'script' || code === 'booleanScript') {
          try {
            const cfg = n.data ? (JSON.parse(n.data) as { outputs?: unknown }) : null;
            const outs = Array.isArray(cfg?.outputs) ? (cfg.outputs as Array<{ name?: unknown; type?: unknown }>) : [];
            outputsByTag.set(
              n.cmpId,
              outs
                .filter((o) => typeof o?.name === 'string' && (o.name as string).trim())
                .map((o) => ({ name: o.name as string, type: typeof o.type === 'string' ? o.type : undefined }))
            );
          } catch {
            outputsByTag.set(n.cmpId, []);
          }
        } else {
          outputsByTag.set(
            n.cmpId,
            (getDef(code)?.outputs ?? []).map((o) => ({ name: o.name, type: o.type }))
          );
        }
      }
    }
    walk(n.condition);
    n.children?.forEach(walk);
  };
  walk(elRoot);
  return (tag, field) => outputsByTag.get(tag)?.find((o) => o.name === field)?.type;
}

function toVariableType(raw: string | undefined): VariableSuggestion['type'] {
  return raw === 'number' || raw === 'boolean' || raw === 'object' || raw === 'array' ? raw : 'string';
}

function sanitizeName(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_\-\u4e00-\u9fa5]/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || '变量';
}

/**
 * 生成 BIND 变量建议。
 *
 * @param root       当前编排树（CmpProperty）
 * @param elRoot     画布节点树（取组件产出声明/脚本自报 outputs）
 * @param variables  现有变量清单（去重与避名）
 */
export function suggestBindVariables(
  root: CmpProperty | null,
  elRoot: ElNode | null | undefined,
  variables: ChainVariable[]
): VariableSuggestion[] {
  if (!root) return [];
  const leaves: LeafEntry[] = [];
  const leafBranch = new Map<string, string>();
  const loopTags = new Set<string>();
  collectLeaves(root, '', leaves, (tag, path) => {
    if (!leafBranch.has(tag)) leafBranch.set(tag, path);
  }, loopTags);

  const stats = new Map<string, { tag: string; field: string; count: number; crossBranch: boolean }>();
  for (const leaf of leaves) {
    if (!leaf.data || !leaf.data.includes('$.nodes')) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(leaf.data);
    } catch {
      continue;
    }
    walkStrings(parsed, (text) => {
      if (!text.includes('$.nodes')) return;
      text.replace(EXPR_SEGMENT, (seg) => {
        LEAF_NODE_PATH.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = LEAF_NODE_PATH.exec(seg)) !== null) {
          const ref = parseNodeRef(m[1]);
          if (!ref) continue;
          const key = `${ref.tag}\u0000${ref.field}`;
          const producerBranch = leafBranch.get(ref.tag);
          const cross = producerBranch !== undefined && producerBranch !== leaf.branchPath;
          const cur = stats.get(key) ?? { tag: ref.tag, field: ref.field, count: 0, crossBranch: false };
          cur.count += 1;
          cur.crossBranch = cur.crossBranch || cross;
          stats.set(key, cur);
        }
        return seg;
      });
    });
  }

  const existingBound = new Set(
    (variables ?? [])
      .filter((v) => v.source !== 'INPUT' && v.nodeId && v.field)
      .map((v) => `${v.nodeId}\u0000${v.field}`)
  );
  const usedNames = new Set((variables ?? []).map((v) => v.name).filter(Boolean));
  const resolveType = buildOutputTypeResolver(elRoot);

  const candidates = Array.from(stats.values())
    .filter(
      (s) =>
        (s.count >= 2 || s.crossBranch) &&
        !loopTags.has(s.tag) &&
        !existingBound.has(`${s.tag}\u0000${s.field}`)
    )
    .toSorted((a, b) => b.count - a.count || a.tag.localeCompare(b.tag) || a.field.localeCompare(b.field));

  const suggestions: VariableSuggestion[] = [];
  for (const c of candidates) {
    let base = SIMPLE_NAME.test(c.field) ? c.field : sanitizeName(c.field);
    if (!base) base = sanitizeName(`${c.tag}_${c.field}`);
    if (usedNames.has(base)) base = sanitizeName(`${c.tag}_${c.field}`);
    let name = base;
    let n = 2;
    while (usedNames.has(name)) {
      name = `${base}_${n}`;
      n += 1;
    }
    usedNames.add(name);
    suggestions.push({
      name,
      nodeId: c.tag,
      field: c.field,
      type: toVariableType(resolveType(c.tag, c.field)),
      count: c.count,
      reason: c.count >= 2 ? `被引用 ${c.count} 处` : '跨分支引用'
    });
  }
  return suggestions;
}
