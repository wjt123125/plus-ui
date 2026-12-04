/**
 * 监控图表皮肤（Apple 风格）：从容器继承 --db-* 令牌，明暗主题自动跟随，不写死颜色。
 * ECharts 画布读不到 CSS 变量，只能把令牌解析成实际值再喂给配置。
 */
import * as echarts from 'echarts';

const cssVar = (el: HTMLElement, name: string, fallback: string) => {
  const value = getComputedStyle(el).getPropertyValue(name).trim();
  return value || fallback;
};

export const chartSkin = (el: HTMLElement) => ({
  ink: cssVar(el, '--db-ink', '#1c1c1e'),
  inkMuted: cssVar(el, '--db-ink-muted', '#6e6e73'),
  rule: cssVar(el, '--db-rule', 'rgba(60, 60, 67, 0.12)'),
  surface: cssVar(el, '--db-bg-solid', '#ffffff')
});

export type ChartSkin = ReturnType<typeof chartSkin>;

/** 坐标轴：干掉轴线和刻度，只留极浅分隔线 */
export const axisSkin = (skin: ChartSkin, withSplitLine = true) => ({
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: { color: skin.inkMuted, fontSize: 11 },
  splitLine: withSplitLine ? { lineStyle: { color: skin.rule, width: 1 } } : { show: false }
});

/** 提示框：白卡片 + 12px 圆角 + 柔和投影 */
export const tooltipSkin = (skin: ChartSkin) => ({
  backgroundColor: skin.surface,
  borderWidth: 0,
  borderRadius: 12,
  padding: [10, 12],
  textStyle: { color: skin.ink, fontSize: 12 },
  extraCssText: 'box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12); border-radius: 12px;'
});

/** 图例：小圆点 + 11px 弱化文字，不要默认的方形图标 */
export const legendSkin = (skin: ChartSkin) => ({
  icon: 'circle',
  itemWidth: 8,
  itemHeight: 8,
  itemGap: 16,
  top: 0,
  right: 0,
  textStyle: { color: skin.inkMuted, fontSize: 11 }
});

/** 图表主曲线色固定取 --db-ink-muted（#6e6e73）：ECharts 画布读不到 CSS 变量，只能写定值 */
export const CHART_LINE = '#6E6E73';
export const CHART_LINE_RGB = '110, 110, 115';

/** 面积渐变：顶部有色 → 底部透明 */
export const areaFill = (rgb: string, alpha = 0.18) =>
  new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: `rgba(${rgb}, ${alpha})` },
    { offset: 1, color: `rgba(${rgb}, 0)` }
  ]);