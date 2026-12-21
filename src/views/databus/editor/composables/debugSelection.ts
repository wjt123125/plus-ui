import type { Node } from '@vue-flow/core';
import type { CmpNodeData } from './useElTreeModel';

/**
 * 画布选中节点是否可作为局部调试目标：
 * 只允许普通业务组件叶子（NodeComponent），起止虚拟节点、算子/网关、条件组件、
 * 占位/汇合点、子链引用节点都不允许局部调试。
 */
export function isDebuggableCanvasNode(node: Node<CmpNodeData>): boolean {
  if (node.type !== 'cmp') {
    return false;
  }
  const data = node.data as CmpNodeData | undefined;
  if (!data || !data.cmpId) {
    return false;
  }
  if (data.virtual || data.operator || data.isCondition || data.junctionOf || data.placeholderOf) {
    return false;
  }
  if (data.defType === 'CHAIN' || data.defType === 'condition') {
    return false;
  }
  return true;
}

export interface DebugSelectedNode {
  tag: string;
  title?: string;
}

export function toDebugSelectedNode(node: Node<CmpNodeData>): DebugSelectedNode | null {
  if (!isDebuggableCanvasNode(node)) {
    return null;
  }
  const data = node.data as CmpNodeData;
  return {
    tag: data.cmpId,
    title: (data.title as string | undefined) || data.label || data.cmpId
  };
}
