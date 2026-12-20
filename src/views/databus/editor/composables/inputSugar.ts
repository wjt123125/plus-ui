/**
 * `$.input` 编辑期糖：树遍历推导每个节点的「直接前驱」与可达上游，以及保存拍平。
 *
 * 规则：
 * - 直接前驱 = 同一串行上下文里紧邻的前一个叶子节点；THEN/CHAIN/CATCH 顺序传递；
 * - 汇合点之后（WHEN/IF/SWITCH/FOR/WHILE/ITERATOR 结束后）前驱不唯一 → 禁用；
 * - 循环体首节点、循环后首节点 → 禁用；
 * - WHEN 分支起点沿用外层前驱（分叉前同一条直连前驱），分支内顺序传递；
 * - IF/SWITCH 分支起点前驱为条件件本身（条件件紧邻分支执行）。
 * 保存时把 `{{ $.input.x }}` 重写成 `{{ $.nodes.<直接前驱标识>.x }}`；无直接前驱处报错拦截保存。
 */
import type { CmpProperty } from '@/api/databus/el/types';

/** 算子类型（其余按叶子处理） */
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

export interface SugarNodeInfo {
  /** 直接前驱节点标识；null 表示此处禁用 `$.input` 糖 */
  previousTag: string | null;
  /** 可达上游节点标识（不含本节点） */
  upstream: string[];
}

interface WalkResult {
  /** 本段执行后新增的可见节点标识（不含算子自身） */
  produced: string[];
  /** 本段最后一个叶子标识（用于顺序传递）；无叶子时保持入参前驱 */
  lastTag: string | null;
}

type LeafVisitor = (node: CmpProperty, tag: string | null, prevTag: string | null) => void;

/** 节点标识：properties.tag 优先，回退 id（脚本节点 id 即数据空间名） */
export function nodeTagOf(node: CmpProperty): string | null {
  const tag = node.properties?.tag;
  if (tag && tag.trim()) return tag.trim();
  const id = node.id;
  return id && id.trim() ? id.trim() : null;
}

function walk(
  node: CmpProperty,
  prevTag: string | null,
  visible: string[],
  out: Map<string, SugarNodeInfo>,
  visitor?: LeafVisitor
): WalkResult {
  const type = node.type;
  if (!OP_TYPES.has(type)) {
    const tag = nodeTagOf(node);
    visitor?.(node, tag, prevTag);
    if (!tag) return { produced: [], lastTag: prevTag };
    if (!out.has(tag)) {
      out.set(tag, { previousTag: prevTag, upstream: [...visible] });
    }
    return { produced: [tag], lastTag: tag };
  }

  const children = node.children ?? [];
  switch (type) {
    case 'THEN':
    case 'CATCH': {
      let curPrev = prevTag;
      let curLast = prevTag;
      const produced: string[] = [];
      const vis = [...visible];
      for (const child of children) {
        const r = walk(child, curPrev, vis, out, visitor);
        produced.push(...r.produced);
        vis.push(...r.produced);
        curPrev = r.lastTag;
        curLast = r.lastTag;
      }
      return { produced, lastTag: curLast };
    }

    case 'WHEN': {
      const produced: string[] = [];
      for (const child of children) {
        // 各分支共享外层可见集与同一前驱；分支产出互不可见
        const r = walk(child, prevTag, visible, out, visitor);
        produced.push(...r.produced);
      }
      // 并行汇合后前驱不唯一
      return { produced, lastTag: null };
    }

    case 'IF':
    case 'SWITCH': {
      let condProduced: string[] = [];
      let condLast = prevTag;
      if (node.condition) {
        const cr = walk(node.condition, prevTag, visible, out, visitor);
        condProduced = cr.produced;
        condLast = cr.lastTag;
      }
      const branchVisible = [...visible, ...condProduced];
      const produced = [...condProduced];
      for (const child of children) {
        const r = walk(child, condLast, branchVisible, out, visitor);
        produced.push(...r.produced);
      }
      // 分支汇合后前驱不唯一
      return { produced, lastTag: null };
    }

    case 'FOR':
    case 'WHILE':
    case 'ITERATOR': {
      let loopProduced: string[] = [];
      if (node.condition) {
        const cr = walk(node.condition, prevTag, visible, out, visitor);
        loopProduced = cr.produced;
      }
      const bodyVisible = [...visible, ...loopProduced];
      const produced: string[] = [];
      for (const child of children) {
        // 循环体首节点禁用糖
        const r = walk(child, null, bodyVisible, out, visitor);
        produced.push(...r.produced);
      }
      // 循环条件件产出不对外可见；循环后首节点禁用糖
      return { produced, lastTag: null };
    }

    case 'AND':
    case 'OR':
    case 'NOT': {
      const produced: string[] = [];
      if (node.condition) {
        const cr = walk(node.condition, prevTag, visible, out, visitor);
        produced.push(...cr.produced);
      }
      for (const child of children) {
        const r = walk(child, prevTag, visible, out, visitor);
        produced.push(...r.produced);
      }
      return { produced, lastTag: prevTag };
    }

    default:
      return { produced: [], lastTag: prevTag };
  }
}

/** 遍历整棵树：每个节点标识 → 直接前驱 + 可达上游集合 */
export function analyzeSugar(root: CmpProperty | null): Map<string, SugarNodeInfo> {
  const out = new Map<string, SugarNodeInfo>();
  if (root) walk(root, null, [], out);
  return out;
}

const EXPR_SEGMENT = /\{\{[\s\S]*?\}\}/g;
const INPUT_TOKEN = /\$\.input(?=\.|\[)/g;

/** 重写一段文本里的 `{{ }}` 片段中的 `$.input`；返回替换次数 */
function rewriteString(text: string, prevTag: string): { text: string; count: number } {
  let count = 0;
  const next = text.replace(EXPR_SEGMENT, (seg) =>
    seg.replace(INPUT_TOKEN, () => {
      count += 1;
      return `$.nodes.${prevTag}`;
    })
  );
  return { text: next, count };
}

function hasInputToken(text: string): boolean {
  let found = false;
  text.replace(EXPR_SEGMENT, (seg) => {
    INPUT_TOKEN.lastIndex = 0;
    if (INPUT_TOKEN.test(seg)) found = true;
    INPUT_TOKEN.lastIndex = 0;
    return seg;
  });
  return found;
}

function rewriteValue(value: unknown, prevTag: string, counter: { count: number }): unknown {
  if (typeof value === 'string') {
    const r = rewriteString(value, prevTag);
    counter.count += r.count;
    return r.text;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteValue(item, prevTag, counter));
  }
  if (value && typeof value === 'object') {
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      next[k] = rewriteValue(v, prevTag, counter);
    }
    return next;
  }
  return value;
}

function containsInputToken(value: unknown): boolean {
  if (typeof value === 'string') return hasInputToken(value);
  if (Array.isArray(value)) return value.some(containsInputToken);
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some(containsInputToken);
  }
  return false;
}

export interface FlattenResult {
  /** 拍平后的新树（不改动入参） */
  tree: CmpProperty;
  /** 被拍平的 `$.input` 引用数 */
  count: number;
  /** 无法拍平的问题说明（存在时调用方应拦截保存） */
  errors: string[];
}

/**
 * 保存期拍平：深拷贝树并把每个叶子 data 里的 `$.input` 改写为直接前驱节点引用。
 * 在禁用边界上使用 `$.input` 会记入 errors 并原样保留。
 */
export function flattenInputSugar(root: CmpProperty): FlattenResult {
  const tree = JSON.parse(JSON.stringify(root)) as CmpProperty;
  const info = analyzeSugar(tree);
  const errors: string[] = [];
  const counter = { count: 0 };

  const visitor: LeafVisitor = (node, tag) => {
    const raw = node.properties?.data;
    if (typeof raw !== 'string' || !raw.trim()) return;
    if (!raw.includes('$.input')) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const prevTag = tag ? info.get(tag)?.previousTag ?? null : null;
    if (!prevTag) {
      if (containsInputToken(parsed)) {
        const title = node.properties?.title?.trim() || tag || '未命名节点';
        errors.push(
          `节点「${title}」使用了 $.input，但此处没有唯一直接前驱（汇合点、循环体首节点、循环后首节点或非直连），请改选具体上游节点`
        );
      }
      return;
    }
    const next = rewriteValue(parsed, prevTag, counter);
    node.properties!.data = JSON.stringify(next);
  };

  walk(tree, null, [], new Map(), visitor);
  return { tree, count: counter.count, errors };
}
