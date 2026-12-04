/**
 * 监控时间窗单例（databus-workspace-tabs.md §4.4）。
 *
 * 总览（monitor-overview）与详情（monitor-detail）是两个独立 tab，但读者心智是
 * 「全局一个时间窗」：任意一页改时段，两页一起按新窗口重取。因此把 hours 与
 * refreshToken 提到模块级单例，pane 只读不各自持有。
 *
 * 另放「详情落地页签」：总览的失败入口要直达详情内的错误域，跨两个 pane 共享一个值；
 * 详情内「聚焦某条链路 / 节点」仍属本地筛选，不进这里，避免在总览里产生隐式筛选。
 *
 * 自动刷新也收在这里：全局只养一个 60s 定时器，由可见的监控 pane 订阅，
 * 而不是总览、详情各跑一个（否则切页时节奏不同步、请求翻倍）。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { usePersisted } from '@/views/databus/workbench/composables/usePersisted';

export interface MonitorWindowPreset {
  value: number;
  label: string;
}

/** 高频区间做成常驻分段项，低频区间走「自定义」日期范围 */
export const MONITOR_WINDOW_PRESETS: MonitorWindowPreset[] = [
  { value: 1, label: '1 小时' },
  { value: 6, label: '6 小时' },
  { value: 24, label: '24 小时' },
  { value: 168, label: '7 天' }
];

/** 自定义弹层里的常用区间：与常驻分段项不重复 */
export const MONITOR_CUSTOM_SHORTCUTS: MonitorWindowPreset[] = [
  { value: 12, label: '最近 12 小时' },
  { value: 48, label: '最近 2 天' },
  { value: 72, label: '最近 3 天' },
  { value: 336, label: '最近 14 天' },
  { value: 720, label: '最近 30 天' }
];

/** 监控详情内部页签：总览入口可指定详情落地到哪一域 */
export type MonitorDetailTab = 'flow' | 'duration' | 'error' | 'ai';

/**
 * 时间窗口选项：持久化「选项」而非「时间点」。昨天的日期今天看就是旧值，
 * 预设/快捷项必须按当前时刻重算，绝对日历区间才会原样保存。
 *  - preset：常驻分段项（1/6/24/168 小时）
 *  - shortcut：自定义弹层里的相对快捷项（12/48/72/336/720 小时）
 *  - custom：手动勾选的绝对日期区间
 */
type WindowSelection =
  | { kind: 'preset'; hours: number }
  | { kind: 'shortcut'; hours: number }
  | { kind: 'custom'; range: [string, string]; hours: number };

const toDateStr = (ts: number) => {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const selection = usePersisted<WindowSelection>('databus.monitor.window', {
  kind: 'preset',
  hours: 24
});

/** 按持久化选项反推初始自定义区间：快捷项按 now 重算，预置项为空，绝对区间原样 */
const restoreCustomRange = (sel: WindowSelection): string[] | null => {
  if (sel.kind === 'custom') {
    return sel.range;
  }
  if (sel.kind === 'shortcut') {
    const end = Date.now();
    return [toDateStr(end - sel.hours * 3600000), toDateStr(end)];
  }
  return null;
};

const hours = ref(selection.value.hours);
/** 自定义区间（YYYY-MM-DD 两个值），为空时表示用预设区间 */
const customRange = ref<string[] | null>(restoreCustomRange(selection.value));
/** 刷新令牌：总览与详情都 watch 它，一次自增两页同步重取 */
const refreshToken = ref(0);
/** 详情落地页签：总览点「失败链路 / 失败执行」时置为 error，详情只读消费 */
const detailTab = ref<MonitorDetailTab>('flow');

/** 增刷新令牌：显式刷新 / 切时段 / 手动聚合后调用，两页共享同一次取值 */
export function bumpMonitorRefresh(): void {
  refreshToken.value += 1;
}

/** 自动刷新间隔：指标按小时汇总，60s 一跳足以覆盖告警数与当前小时部分桶 */
const AUTO_REFRESH_MS = 60000;
/**
 * 轮询令牌与手动 refreshToken 分开：轮询触发的重取走静默模式（不闪骨架），
 * 手动刷新 / 切时段仍走 loading。
 */
const autoRefreshToken = ref(0);
/** 最近一次取数完成时刻，两页页头共用同一份「更新于」 */
const lastUpdatedAt = ref<Date | null>(null);

/** 当前详情落地页签：tab 右键「新窗体 / 大屏」拼 URL 时用它带上 ?tab= */
export function currentMonitorDetailTab(): MonitorDetailTab {
  return detailTab.value;
}

/** 取数成功后调用，刷新页头新鲜度提示 */
export function markMonitorUpdated(): void {
  lastUpdatedAt.value = new Date();
}

/* ---- 自动刷新调度：全局单例定时器，pane 只订阅 ---- */
const subscribers = new Set<symbol>();
let pollTimer: number | undefined;
let visibilityBound = false;

/** 切回前台立即补一跳，避免展示暂停期间的旧数据 */
const onVisibilityChange = () => {
  if (!document.hidden && subscribers.size > 0) {
    autoRefreshToken.value += 1;
  }
  syncPolling();
};

/** 按「有可见 pane + 页面在前台」启停定时器，并同步 visibilitychange 监听 */
const syncPolling = () => {
  if (typeof document === 'undefined') {
    return;
  }
  const shouldRun = subscribers.size > 0 && !document.hidden;
  if (shouldRun && pollTimer === undefined) {
    pollTimer = window.setInterval(() => {
      autoRefreshToken.value += 1;
    }, AUTO_REFRESH_MS);
  } else if (!shouldRun && pollTimer !== undefined) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
  if (subscribers.size > 0 && !visibilityBound) {
    document.addEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = true;
  } else if (subscribers.size === 0 && visibilityBound) {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = false;
  }
};

/**
 * 监控 pane 订阅自动刷新：active 为真且页面可见时每 60s 自增 autoRefreshToken。
 * 总览与详情同时挂载时只有一个 active，因此不会双倍轮询。
 */
export function useMonitorAutoRefresh(isActive: () => boolean): void {
  const id = Symbol('monitor-pane');
  const sync = () => {
    if (isActive()) {
      subscribers.add(id);
    } else {
      subscribers.delete(id);
    }
    syncPolling();
  };
  onMounted(sync);
  watch(isActive, sync);
  onBeforeUnmount(() => {
    subscribers.delete(id);
    syncPolling();
  });
}

/** 指定详情落地页签：单例 tab 已存在时也能把视图切到目标域 */
export function focusMonitorDetailTab(tab: MonitorDetailTab): void {
  detailTab.value = tab;
}

const selectPreset = (value: number) => {
  const changed = hours.value !== value || !!customRange.value;
  customRange.value = null;
  hours.value = value;
  selection.value = { kind: 'preset', hours: value };
  if (changed) {
    bumpMonitorRefresh();
  }
};

/** 点快捷区间：按「当前时刻往前推 N 小时」算，顺手把按钮文案换成实际日期；只持久化选项 */
const applyShortcut = (h: number) => {
  const end = Date.now();
  customRange.value = [toDateStr(end - h * 3600000), toDateStr(end)];
  hours.value = h;
  selection.value = { kind: 'shortcut', hours: h };
  bumpMonitorRefresh();
};

/** 日期范围折算成小时数：起止都含当天的 24 小时 */
const handleCustomRange = (value: string[] | null) => {
  if (!value || value.length !== 2) {
    customRange.value = null;
    selection.value = { kind: 'preset', hours: hours.value };
    return;
  }
  const start = new Date(`${value[0]}T00:00:00`).getTime();
  const end = new Date(`${value[1]}T23:59:59`).getTime();
  hours.value = Math.max(24, Math.round((end - start) / 3600000));
  selection.value = { kind: 'custom', range: [value[0], value[1]], hours: hours.value };
  bumpMonitorRefresh();
};

/** 按钮文案只留 MM-DD，避免日期全量展开把分段控件撑宽、挤掉后面的按钮 */
const shortDate = (date: string) => (date ?? '').slice(5);

const customLabel = computed(() =>
  customRange.value ? `${shortDate(customRange.value[0])} ~ ${shortDate(customRange.value[1])}` : '自定义'
);

const customTitle = computed(() =>
  customRange.value ? customRange.value.join(' ~ ') : '自定义时间范围'
);

export function useMonitorWindow() {
  return {
    hours,
    customRange,
    refreshToken,
    autoRefreshToken,
    lastUpdatedAt,
    markUpdated: markMonitorUpdated,
    detailTab,
    presets: MONITOR_WINDOW_PRESETS,
    shortcuts: MONITOR_CUSTOM_SHORTCUTS,
    customLabel,
    customTitle,
    selectPreset,
    applyShortcut,
    handleCustomRange,
    bumpRefresh: bumpMonitorRefresh
  };
}