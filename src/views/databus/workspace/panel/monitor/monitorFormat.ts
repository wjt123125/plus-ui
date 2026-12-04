/**
 * 监控总览 / 详情共用格式化：空值统一输出 —，两页同口径，避免各写一份而漂移。
 */

export const formatInt = (n?: number | null) => (n === null || n === undefined ? '—' : String(n));

export const formatRate = (r?: number | string | null) =>
  r === null || r === undefined || r === '' ? '—' : `${Number(r).toFixed(2)}%`;

/** 成功率是否低于 90%（链路健康 / 失败榜标红阈值） */
export const isBadRate = (r?: number | string | null) => {
  if (r === null || r === undefined || r === '') return false;
  return Number(r) < 90;
};

export const formatDuration = (ms?: number | null) => {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(3)} s`;
};

export const formatTime = (t?: string | null) => {
  if (!t) return '-';
  return t.replace('T', ' ').slice(0, 19);
};

/** 页头新鲜度：HH:mm:ss（本地时区） */
export const formatClock = (d?: Date | null) => {
  if (!d) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export const formatHour = (t: string) => {
  if (!t) return '—';
  return t.replace('T', ' ').slice(5, 16);
};

const ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/** ECharts tooltip 是 HTML 字符串，链路/节点/错误文案进模板前必须转义 */
export const escapeHtml = (s?: string | null) => (s ?? '').replace(/[&<>"']/g, (c) => ESCAPE_MAP[c] ?? c);

export const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);