/**
 * ECharts 宿主：统一处理「隐藏容器不 init / 可见时重建 / 容器宽度变化 resize / 卸载 dispose」。
 * 工作台 tab 是 v-show 保活，隐藏时容器 0×0，ECharts init 会得到崩图，所以必须等可见再渲染。
 */
import { nextTick, onBeforeUnmount, onMounted, type Ref } from 'vue';
import * as echarts from 'echarts';

export function useMonitorChart(
  elRef: Ref<HTMLDivElement | undefined>,
  buildOption: () => echarts.EChartsOption | null,
  isActive: () => boolean
) {
  let instance: echarts.ECharts | undefined;
  let observer: ResizeObserver | undefined;

  const resize = () => instance?.resize();

  const render = async () => {
    await nextTick();
    if (!isActive()) {
      instance?.dispose();
      instance = undefined;
      return;
    }
    const el = elRef.value;
    if (!el || el.clientWidth === 0 || el.clientHeight === 0) {
      return;
    }
    const option = buildOption();
    if (!option) {
      instance?.clear();
      return;
    }
    if (instance && instance.getDom() !== el) {
      instance.dispose();
      instance = undefined;
    }
    if (!instance) {
      instance = echarts.init(el);
    }
    instance.setOption(option, true);
    instance.resize();
  };

  onMounted(() => {
    void render();
    window.addEventListener('resize', resize);
    if (elRef.value) {
      observer = new ResizeObserver(resize);
      observer.observe(elRef.value);
    }
  });

  onBeforeUnmount(() => {
    window.removeEventListener('resize', resize);
    observer?.disconnect();
    instance?.dispose();
    instance = undefined;
  });

  return { render };
}