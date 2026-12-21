/**
 * 检查器「名片」端口。
 *
 * ChainCanvasPane 把本 Pane 的 treeModel / controller / elPreview / outline / variables
 * 组装成 DrawerPort 交给画布左侧的检查器（EditorDrawer）消费；
 * 属性子组件经 DrawerPortBridge 按名片重新 provide inject key，不直接依赖外层组件树。
 *
 * - 大纲的「点项居中定位」由 Pane 闭包持有自身 vue-flow 实例实现，检查器不碰画布引擎。
 * - port.uid 每个 Pane 自增，切换画布时强制桥接子树重建，避免 inject 指向旧 Pane。
 */
import type { Ref } from 'vue';
import type { Edge, Node } from '@vue-flow/core';
import type { CmpNodeData, ElTreeModel } from './useElTreeModel';
import type { CanvasController } from './useCanvasController';
import type { ElPreviewController } from './useElPreview';
import type { OutlineItem } from './useOutlineItems';
import type { ChainVariable } from '@/api/databus/chain/types';

export interface DrawerOutlinePort {
  items: Ref<OutlineItem[]>;
  /** 当前选中 id（node/edge 统一），用于大纲高亮 */
  selectedId: Ref<string | null>;
  /** 点击大纲项：选中并在画布居中（Pane 内闭包，持有自身 vue-flow 实例） */
  locate: (id: string) => void;
}

export interface DrawerPort {
  /** Pane 内唯一序号：切换画布时强制桥接子树重建，inject 到新画布的实例 */
  uid: number;
  /** 供检查器内属性子组件（cmp-props/*）桥接 inject */
  treeModel: ElTreeModel;
  /** 当前链路的变量清单（属性面板变量组 / 数据面板消费） */
  variables: Ref<ChainVariable[]>;
  /** 供 EdgeProps / 属性子组件桥接 inject（视图操作已收口在控制器，不直透 vue-flow） */
  controller: CanvasController;
  selectedNode: Ref<Node<CmpNodeData> | null>;
  selectedEdge: Ref<Edge | null>;
  /** 删除选中/指定节点（CmpProps 删除钮） */
  deleteNode: (id: string) => void;
  /** 属性表单改参：重投影 + 入栈 + EL 预览刷新 */
  commit: () => void;
  elPreview: ElPreviewController;
  outline: DrawerOutlinePort;
}

/** 名片序号：每个 Pane 组 port 时取一个，模块级自增（刷新页面归零无副作用） */
let portSeq = 0;
export function nextDrawerPortUid(): number {
  portSeq += 1;
  return portSeq;
}
