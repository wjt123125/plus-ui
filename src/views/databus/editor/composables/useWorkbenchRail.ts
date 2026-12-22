import type { InjectionKey, Ref } from 'vue';

/**
 * 工作台内嵌画布：左侧检查器当前占宽（px）。
 * ChainCanvasPane 上报，工作区宿主 provide 并注入到 .wsp 内联变量，
 * WorkspaceWorkPanel 的 tab 条与画布白卡顶段据此让出左缘，
 * 检查器才能上顶到中栏卡片顶缘；画布右列的终端由网格列自然对齐，不再消费该变量。
 */
export const WORKBENCH_CANVAS_RAIL_KEY: InjectionKey<Ref<number>> = Symbol(
  'databus.workbench.canvasRailWidth'
);
