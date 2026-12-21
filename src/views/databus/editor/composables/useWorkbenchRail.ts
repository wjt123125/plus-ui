import type { InjectionKey, Ref } from 'vue';

/**
 * 工作台内嵌画布：左侧检查器当前占宽（px）。
 * ChainCanvasPane 上报，WorkspaceWorkPanel 据此让出 tab 条左缘，
 * 检查器才能上顶到中栏卡片顶缘，与右侧资源树头/高度对齐。
 */
export const WORKBENCH_CANVAS_RAIL_KEY: InjectionKey<Ref<number>> = Symbol(
  'databus.workbench.canvasRailWidth'
);
