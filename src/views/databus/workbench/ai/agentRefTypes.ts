/**
 * AI 会话「引用类型」注册表：以后要支持新的可引用资源，只改这一个文件。
 *
 * 元信息（标签 / 图标 / 类型色 / 主键字段名）集中定义：输入框芯片与已发气泡的引用卡
 * 按它渲染；新消息的引用走 attachments，只有旧历史才需要靠标签与 idKey 从正文还原。
 * 这样各处不用散落「type === 'chain' ? ... : ...」。
 */
export type AgentRefType = 'chain' | 'component' | 'connector' | 'execution-record';

export interface AgentRefMeta {
  /** 芯片与旧历史引用段里显示的中文类型名，如「链路」 */
  label: string;
  /** lucide 图标名，直接传给 SvgIcon 的 icon-class */
  icon: string;
  /** 类型色 CSS 变量：芯片以 --ref-color 注入，图标着色、底色由 color-mix 派生 */
  color: string;
  /** 旧历史引用段里的主键字段名，parseRefsText 据此还原 id，如 chainId / componentId */
  idKey: string;
  /** 详情浮层底部跳转按钮文案：新增资源类型只改这里 */
  openLabel: string;
}

const REF_TYPES: Record<AgentRefType, AgentRefMeta> = {
  chain: { label: '链路', icon: 'lucide:spline', color: 'var(--db-ref-chain)', idKey: 'chainId', openLabel: '打开链路' },
  component: { label: '组件', icon: 'lucide:box', color: 'var(--db-ref-component)', idKey: 'componentId', openLabel: '查看组件' },
  connector: { label: '连接器', icon: 'lucide:plug', color: 'var(--db-ref-connector)', idKey: 'connectorId', openLabel: '打开连接器包' },
  // 执行记录：与执行记录 tab 同图标（gauge＝运行状态）；浮层按钮「查看详情」开记录详情 tab
  'execution-record': { label: '执行记录', icon: 'lucide:gauge', color: 'var(--db-ref-record)', idKey: 'recordId', openLabel: '查看详情' }
};

/** 未注册类型兜底成中性灰，漏配也不会渲染空白芯片 */
const FALLBACK: AgentRefMeta = {
  label: '引用',
  icon: 'lucide:link',
  color: 'var(--db-ink-muted, #6e6e73)',
  idKey: 'refId',
  openLabel: '打开'
};

/** type 按 string 收：上下文附件的类型允许后端先于前端扩展，未注册时走兜底 */
export function refMeta(type: string): AgentRefMeta {
  return REF_TYPES[type as AgentRefType] ?? FALLBACK;
}

/** 反查类型：刷新恢复历史时从引用段里的中文标签还原 type */
export function refTypeByLabel(label: string): AgentRefType | null {
  const hit = (Object.keys(REF_TYPES) as AgentRefType[]).find((t) => REF_TYPES[t].label === label);
  return hit ?? null;
}