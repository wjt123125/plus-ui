import type { InjectionKey, Ref } from 'vue';

/**
 * 工作台内嵌画布：左侧检查器当前占宽（px）。
 * ChainCanvasPane 上报，工作区宿主 provide 并注入到 .wsp 内联变量：
 * 占宽写成 --ws-canvas-rail-w，另有派生的 --ws-canvas-rail-gap（占宽 > 0 时为 8px，否则 0）。
 * WorkspaceWorkPanel 的 tab 条与画布白卡顶段按「-w + -gap」让出左缘，检查器才能上顶到中栏卡片顶缘；
 * 画布白卡与同列下方的终端只消费 -gap 让出左缘，列宽由网格列承担，不读 -w。
 */
export const WORKBENCH_CANVAS_RAIL_KEY: InjectionKey<Ref<number>> = Symbol(
  'databus.workbench.canvasRailWidth'
);
