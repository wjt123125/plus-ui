/**
 * 工作区单壳 tab 会话（useChainTabs + useComponentTabs 合流，2026-10-17 工作区融合）。
 * 多 kind 同容器混排，key 规则见 workbench-unification.md §2.1：
 *   canvas:{chainId}（同链单例）/ component:detail:{code}
 *   / component:form:{id}（新建临时 component:form:new）/ component:changes:{id}
 *   / component:review:{id}（草稿审阅，同 id 单例，2026-11-15 切片 5 人点生效）
 *   / market（物料市场，全局单例）/ market:manage（物料管理，全局单例，视角存 tab.marketScope）
 *   / market:publish（物料上架，全局单例，来路存 tab.publishFrom，2026-11-01 弹窗 tab 化）
 *   / market-item:{id}（物料详情，同 id 单例）
 *   / market-review:{id}（物料审核，同 id 单例，2026-10-24 审核详情弹窗 tab 化）
 *   / connector-pkg:{type}:{version}（连接器包查看，同 type+version 单例，2026-10-29 「看包」弹窗 tab 化）
 *   / open:app（开放应用，全局单例）/ open-app-form:{id}（开放应用详情，同应用单例，新建 :new，2026-12-13）
 * 会话落 localStorage：刷新恢复上次打开的 tab（无历史=空白工作台）；重复打开只聚焦。
 */
import { reactive, watch } from 'vue';
import modal from '@/plugins/modal';
import { usePersisted } from '@/views/databus/workbench/composables/usePersisted';
import { useWorkbenchTabs } from '@/views/databus/workbench/composables/useWorkbenchTabs';
import { focusMonitorDetailTab, type MonitorDetailTab } from './useMonitorWindow';
import type { ComponentRegistryRow } from '@/views/databus/component/model/registry';
import type { CreateFileType, FormPreset, MarketScope, WorkspaceTab } from '../workbench.types';
import { versionLabel } from '../market/marketDisplay';
import { DATABUS_RESOURCE_TYPE_CHAIN } from '@/constants/databus-common';

/** 新建组件 tab 的保留 key（保存成功后 adoptNewForm 转正） */
export const NEW_FORM_KEY = 'component:form:new';
/** 物料市场 tab 单例 key */
export const MARKET_TAB_KEY = 'market';
/**
 * 物料管理 tab 单例 key（2026-10-30）。不带视角后缀：三个视角共用**一个** tab，
 * 视角记在 tab.marketScope 上——裂成三个 tab 会让 tab 条膨胀，且三视角本就共享同一份 pane 数据。
 */
export const MARKET_MANAGE_KEY = 'market:manage';
/**
 * 物料上架 tab 单例 key（2026-11-01 由管理 pane 内部上架弹窗提为独立 tab）。
 * 来路记在 tab.publishFrom（market/manage），返回钮据此回跳；
 * 表单内容不落盘（刷新后重进是空表，定案边界：不做草稿）。
 */
export const MARKET_PUBLISH_KEY = 'market:publish';
/** 新建向导 tab 单例 key（四 filetype 分段共用一个 tab；tab 本身 v-show 保活即草稿保留，切段时 CreatePane 弹弃稿确认） */
export const CREATE_TAB_KEY = 'create';

/* ---- 管理页功能 tab 单例/构造 key（databus-workspace-tabs.md §4.1，2026-10-20） ---- */
export const CONNECTION_LIST_KEY = 'connection:list';
export const EXECUTION_LIST_KEY = 'execution:list';
export const MONITOR_OVERVIEW_KEY = 'monitor:overview';
/** 监控详情（全局单例；总览瘦身后四域深挖都落在这里） */
export const MONITOR_DETAIL_KEY = 'monitor:detail';
export const ALERT_RECORD_KEY = 'alert:record';
/** 告警规则列表（全局单例；表单仍按规则 id 单例） */
export const ALERT_RULE_LIST_KEY = 'alert:rule-list';
/** 运行健康：库存脚本件启动期编译/注册状态（全局单例诊断页） */
export const RUNTIME_HEALTH_KEY = 'runtime:health';
/** 开放应用（全局单例；外部系统接入的应用/密钥/审计，2026-12-12） */
export const OPEN_APP_KEY = 'open:app';
/** 开放应用详情/编辑 tab key（同应用单例；新建用 new，2026-12-13 由应用列表内弹窗/抽屉提为 tab） */
export function openAppFormKey(id?: number | string): string {
  return id == null || id === 'new' ? 'open-app-form:new' : `open-app-form:${id}`;
}
export const SETTINGS_KEY = 'settings';

export function canvasKey(chainId: WorkspaceTab['chainId']): string {
  return `canvas:${chainId}`;
}
/** 草稿预览链路 key：与真链路画布分开命名，避免与同编码正式链路抢 tab */
export function previewCanvasKey(draftId: number | string): string {
  return `canvas:preview:${draftId}`;
}
/** 试运行结果 tab key（同一 run 单例） */
export function previewResultKey(runId: number): string {
  return `preview-result:${runId}`;
}
/** 执行记录详情 tab key（同记录单例，雪花 id 用字符串防精度丢失） */
export function executionRecordKey(recordId: number | string): string {
  return `execution:record:${recordId}`;
}
export function detailKey(code: string): string {
  return `component:detail:${code}`;
}
export function formKey(id?: number): string {
  return id == null ? NEW_FORM_KEY : `component:form:${id}`;
}
export function changesKey(id: number): string {
  return `component:changes:${id}`;
}
/** 组件草稿审阅 tab key（同 id 单例；AI 落下的 DRAFT 行在这里由人拍板，2026-11-15 切片 5） */
export function componentReviewKey(id: number | string): string {
  return `component:review:${id}`;
}
export function marketItemKey(itemId: number | string): string {
  return `market-item:${itemId}`;
}
/** 物料审核 tab key（同 id 单例；审核详情弹窗 tab 化 2026-10-24） */
export function marketReviewKey(itemId: number | string): string {
  return `market-review:${itemId}`;
}
/** 连接器包查看 tab key（同 type+version 单例；「看包」弹窗 tab 化 2026-10-29） */
export function connectorPackageKey(type: string, version: string): string {
  return `connector-pkg:${type}:${version}`;
}
export function connectionFormKey(id: number | 'new'): string {
  return id === 'new' ? 'connection:form:new' : `connection:form:${id}`;
}
/** 定时调度 tab key（同链路单例，2026-12-02 由树右键弹窗改 tab） */
export function scheduleKey(chainId: number | string): string {
  return `schedule:${chainId}`;
}
/** 告警规则表单 tab key（同规则单例；新增用 new） */
export function alertRuleFormKey(ruleId?: number | string): string {
  return ruleId == null || ruleId === '' ? 'alert-rule-form:new' : `alert-rule-form:${ruleId}`;
}
/** 资源查看 tab key（同来源同文件单例，图片/文档共用）；雪花 id 是字符串，拼 key 前不要转 Number */
export function resourceViewKey(id: number | string, origin: 'attachment' | 'databus' = 'attachment'): string {
  return origin === 'databus' ? `databus-file:${id}` : `resource:${id}`;
}

export function useWorkspaceTabs() {
  const wb = useWorkbenchTabs<WorkspaceTab>();

  /* ---- 统一刷新令牌：tab key → 自增计数，pane 侧 watch 到变化即重新取数 ----
   * 只放内存，**不挂到 tab 对象上**：tab 整体落 localStorage，挂上去会让每次刷新都写盘并污染恢复数据。
   * 令牌只在 tab 已存在时自增（不存在时 no-op），关闭时清理，避免 key 复用残留旧令牌。 */
  const refreshTokens = reactive<Record<string, number>>({});

  /** 让指定 tab 重新取数；tab 不存在返回 false（调用方无需先判断是否已打开） */
  function refresh(key: string): boolean {
    if (!wb.tabs.value.some((t) => t.key === key)) {
      return false;
    }
    refreshTokens[key] = (refreshTokens[key] ?? 0) + 1;
    return true;
  }

  /** 批量刷新某类 tab（可再按 tab 过滤），返回实际刷新条数 */
  function refreshByKind(kind: WorkspaceTab['kind'], match?: (t: WorkspaceTab) => boolean): number {
    let count = 0;
    for (const t of wb.tabs.value) {
      if (t.kind === kind && (!match || match(t)) && refresh(t.key)) {
        count += 1;
      }
    }
    return count;
  }

  /** 关闭 tab 并清理其令牌 */
  function close(key: string): void {
    delete refreshTokens[key];
    wb.close(key);
  }

  /** 批量关 tab 后清理孤儿令牌（closeKeys / closeByCode 直接改 tabs 数组，绕过了 close） */
  function pruneTokens(): void {
    const alive = new Set(wb.tabs.value.map((t) => t.key));
    Object.keys(refreshTokens).forEach((key) => {
      if (!alive.has(key)) {
        delete refreshTokens[key];
      }
    });
  }

  /* ---- 会话持久化：刷新恢复上次打开的 tab；手动清空后刷新=空白工作台 ---- */

  /** 落盘快照：tab 列表 + 激活 key（空数组即空白工作台，同样落盘，保证清空后刷新不复现） */
  const store = usePersisted<{ tabs: WorkspaceTab[]; activeKey: string }>('databus.ws.tabs', {
    tabs: [],
    activeKey: ''
  });

  // 进页面先恢复上次会话；dirty 不还原（草稿体不落盘，标脏会与实际内容不符）
  // 兼容旧会话：已下线的 tab kind（组件库 grid、大模型管理 model/model-list）恢复时剔除，
  // 避免残留指向已删 panel 的空 tab 把渲染层带崩。
  const LEGACY_TAB_KINDS = new Set([
    'grid',
    'model',
    'model-list',
    'ai-model',
    'ai-model-list',
    // 手动执行已收口到画布运行（发布即执行），旧会话里残留的 manual-exec tab 恢复时剔除
    'manual-exec'
  ]);
  const restoredTabs = (Array.isArray(store.value.tabs) ? store.value.tabs : [])
    .filter((t) => !LEGACY_TAB_KINDS.has(t.kind as string))
    // 持久化数据里可能残留没带 recordId 的记录 tab（旧版点记录直接进 AI 栏），恢复时丢弃；
    // 带 recordId 的记录详情 tab 正常保留
    .filter((t) => !(t.kind === 'execution-record' && t.recordId == null))
    .map((t) => ({ ...t, dirty: false }));
  wb.tabs.value = restoredTabs;
  wb.activeKey.value = restoredTabs.some((t) => t.key === store.value.activeKey)
    ? store.value.activeKey
    : (restoredTabs[restoredTabs.length - 1]?.key ?? '');

  // 任何会话变动（开/关/聚焦/转正）即落盘
  watch(
    [wb.tabs, wb.activeKey],
    () => {
      store.value = { tabs: wb.tabs.value, activeKey: wb.activeKey.value };
    },
    { deep: true }
  );

  /** 打开（或聚焦）链路画布 tab（同链单例，已开时刷新标题） */
  function openCanvas(chainId: NonNullable<WorkspaceTab['chainId']>, title: string): string {
    const key = canvasKey(chainId);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.title = title; // 链路可能已改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'canvas',
      chainId,
      code: '',
      title,
      dirty: false
    });
  }

  /**
   * 打开/聚焦草稿预览链路 tab（kind canvas，同草稿单例）。
   * 纯内存单节点：previewDraftId 驱动 pane 拉草稿、注瞬态物料，不落库、不参与脏标记。
   */
  function openPreviewCanvas(draftId: number | string, name: string): string {
    const key = previewCanvasKey(draftId);
    const title = `预览 · ${name}`;
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.title = title; // 草稿可能已被改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'canvas',
      title,
      code: '',
      previewDraftId: draftId,
      dirty: false
    });
  }

  /** 关闭某草稿的预览 tab（采纳/拒绝后调用：草稿身份已变，预览不再有意义） */
  function closePreviewCanvas(draftId: number | string): void {
    const key = previewCanvasKey(draftId);
    const remain = wb.tabs.value.filter((t) => t.key !== key);
    if (remain.length === wb.tabs.value.length) {
      return;
    }
    wb.tabs.value = remain;
    if (wb.activeKey.value === key) {
      wb.activeKey.value = remain[remain.length - 1]?.key ?? '';
    }
  }

  /** 打开/聚焦试运行结果 tab（同 run 单例；结果本体在内存，pane 按 runId 取） */
  function openPreviewResult(runId: number, title: string): string {
    return wb.open({
      key: previewResultKey(runId),
      kind: 'preview-result',
      title,
      code: '',
      previewRunId: runId,
      dirty: false
    });
  }

  /** 打开/聚焦执行记录详情 tab（同记录单例；标题已知时顺手刷新，未知则用兜底标题） */
  function openExecutionRecord(recordId: number | string, title?: string): string {
    const key = executionRecordKey(recordId);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed && title) {
      existed.title = title;
    }
    return wb.open({
      key,
      kind: 'execution-record',
      title: existed?.title || title || '执行记录',
      code: '',
      recordId,
      dirty: false
    });
  }

  /** 仅当画布 tab 已打开时刷新标题（重命名场景）；未打开不新建 tab */
  function refreshTitleIfOpen(chainId: NonNullable<WorkspaceTab['chainId']>, title: string): void {
    const tab = wb.tabs.value.find((t) => t.chainId != null && String(t.chainId) === String(chainId));
    if (tab) {
      tab.title = title;
    }
  }

  /** 打开/聚焦组件详情 tab（正本身份是 code，内置/自建通吃） */
  function openDetail(row: Pick<ComponentRegistryRow, 'code' | 'name'>): string {
    return wb.open({
      key: detailKey(row.code),
      kind: 'detail',
      title: row.name,
      code: row.code,
      dirty: false
    });
  }

  /** 打开/聚焦物料市场 tab（全局单例，非独立路由页） */
  function openMarket(): string {
    return wb.open({
      key: MARKET_TAB_KEY,
      kind: 'market',
      title: '物料市场',
      code: '',
      dirty: false
    });
  }

  /**
   * 打开/聚焦物料管理 tab（全局单例，2026-10-30 由 MarketPane 内部 view/scope 双 ref 提为独立 tab）。
   * 带 scope ＝「聚焦并切视角」（市场卡片「已上架」/ 空态「去上架」走这条）；
   * 不带则沿用 tab 上已落盘的视角（刷新后 pane 从 tab.marketScope 恢复现场）。
   */
  function openMarketManage(scope?: MarketScope): string {
    const existed = wb.tabs.value.find((t) => t.key === MARKET_MANAGE_KEY);
    // wb.open 对已存在 tab 只刷 title，故 scope 须就地写回，否则「已上架」入口点了没反应
    if (existed && scope) {
      existed.marketScope = scope;
    }
    return wb.open({
      key: MARKET_MANAGE_KEY,
      kind: 'market-manage',
      title: '物料管理',
      code: '',
      marketScope: scope ?? existed?.marketScope ?? 'installed',
      dirty: false
    });
  }

  /** pane 内切视角 → 回写 tab 字段（usePersisted 的 deep watch 自动落盘） */
  function setMarketScope(scope: MarketScope): void {
    const tab = wb.tabs.value.find((t) => t.key === MARKET_MANAGE_KEY);
    if (tab) {
      tab.marketScope = scope;
    }
  }

  /**
   * 打开/聚焦物料上架 tab（全局单例，2026-11-01 由管理 pane 内部弹窗提为独立 tab）。
   * 带 from ＝记录来路（返回钮回跳市场/管理）；不带则沿用 tab 上已落盘的来路。
   * 已开时只聚焦+改来路，表单内容保活（v-show 壳不销毁 pane），提交后原地不动。
   */
  function openMarketPublish(from?: WorkspaceTab['publishFrom']): string {
    const existed = wb.tabs.value.find((t) => t.key === MARKET_PUBLISH_KEY);
    // wb.open 对已存在 tab 只刷 title，故 from 须就地写回（口径同 openMarketManage 的 scope）
    if (existed && from) {
      existed.publishFrom = from;
    }
    return wb.open({
      key: MARKET_PUBLISH_KEY,
      kind: 'market-publish',
      title: '上架物料',
      code: '',
      publishFrom: from ?? existed?.publishFrom ?? 'manage',
      dirty: false
    });
  }

  /** 打开/聚焦物料详情 tab（同 id 单例；pane 自取数，不走台账） */
  function openMarketDetail(itemId: number | string, title: string): string {
    const id = String(itemId); // 雪花 id 超 2^53，勿转 Number（会丢精度）
    const key = marketItemKey(id);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.title = title; // 物料可能已改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'market-detail',
      title,
      code: '',
      marketItemId: id,
      dirty: false
    });
  }

  /** 打开/聚焦物料审核 tab（kind market-review，同 id 单例；pane 自取数不走台账） */
  function openMarketReview(itemId: number | string, title: string): string {
    const id = String(itemId); // 雪花 id 超 2^53，勿转 Number（会丢精度）
    const key = marketReviewKey(id);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.title = title; // 物料可能已改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'market-review',
      title,
      code: '',
      marketReviewItemId: id,
      dirty: false
    });
  }

  /**
   * 打开/聚焦连接器包查看 tab（kind connector-package，同 type+version 单例）。
   * 身份是二元组：同一连接器的不同版本各占一个 tab，标题带版本以免 tab 条上分不清。
   * pane 自取数（inspectConnectorPackage），刷新后单独恢复该 tab 也能渲染。
   * source 透传给 pane：DEV 行没有 zip（装载目录里跑的是 target/classes），pane 据此切到目录装载视图。
   */
  function openConnectorPackage(type: string, version: string, source?: string): string {
    const key = connectorPackageKey(type, version);
    return wb.open({
      key,
      kind: 'connector-package',
      title: `${type} · ${versionLabel(version)}`,
      code: '',
      connectorType: type,
      connectorVersion: version,
      connectorSource: source,
      dirty: false
    });
  }

  /** 打开/聚焦组件编辑 tab（id 空=新建临时 tab） */
  function openForm(
    id: number | undefined,
    row?: Pick<ComponentRegistryRow, 'code' | 'name'>,
    preset?: FormPreset
  ): string {
    const key = formKey(id);
    // 新建 tab 是单例：换目录再次「新建组件」时只替换预设，脏草稿由 FormPane 自行决定保留
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.preset = preset;
    }
    return wb.open({
      key,
      kind: 'form',
      title: row?.name ?? '新组件',
      code: row?.code ?? '',
      dbId: id,
      dirty: false,
      preset
    });
  }

  /** 打开/聚焦新建向导 tab（全局单例：再点只聚焦，草稿不丢；不传 filetype 时保持当前分段，新开默认链路） */
  function openCreate(filetype?: CreateFileType, preset?: FormPreset): string {
    const existed = wb.tabs.value.find((t) => t.key === CREATE_TAB_KEY);
    if (existed) {
      if (filetype && filetype !== existed.filetype) {
        existed.filetype = filetype;
      }
      if (preset !== undefined) {
        existed.preset = preset;
      }
    }
    return wb.open({
      key: CREATE_TAB_KEY,
      kind: 'create',
      title: '新建',
      code: '',
      filetype: filetype ?? existed?.filetype ?? DATABUS_RESOURCE_TYPE_CHAIN,
      dirty: false,
      preset
    });
  }

  /** 打开/聚焦代码变更 tab（仅自建件；无 DB 行拒绝） */
  function openChanges(row: ComponentRegistryRow): string | null {
    if (row.db?.id == null) {
      return null;
    }
    return wb.open({
      key: changesKey(row.db.id),
      kind: 'changes',
      title: row.name,
      code: row.code,
      dbId: row.db.id,
      version: row.db.version ?? null,
      dirty: false
    });
  }

  /**
   * 打开/聚焦草稿审阅 tab（kind component-review，同 id 单例）。
   * 只认草稿行：pane 自取数（不经台账），采纳/拒绝后由宿主关 tab 并刷台账。
   */
  function openComponentReview(id: number | string, name: string): string {
    const key = componentReviewKey(id);
    const title = `审阅 · ${name}`;
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.title = title; // 草稿可能已被改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'component-review',
      title,
      code: '',
      reviewId: id,
      dirty: false
    });
  }

  /** 打开/聚焦连接列表 tab（全局单例） */
  function openConnectionList(): string {
    return wb.open({
      key: CONNECTION_LIST_KEY,
      kind: 'connection-list',
      title: '连接管理',
      code: '',
      dirty: false
    });
  }

  /** 打开/聚焦连接对象 tab（id='new' 即新建；编辑态聚焦时顺手刷新标题） */
  function openConnectionForm(id: number | 'new', title?: string): string {
    const key = connectionFormKey(id);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed && title) {
      existed.title = title; // 连接可能已改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'connection-form',
      title: title ?? (id === 'new' ? '新建连接' : '编辑连接'),
      code: '',
      formId: id,
      dirty: false
    });
  }

  /** 打开/聚焦执行记录列表 tab（全局单例） */
  function openExecutionList(): string {
    return wb.open({
      key: EXECUTION_LIST_KEY,
      kind: 'execution-list',
      title: '执行记录',
      code: '',
      dirty: false
    });
  }

  /**
   * 打开/聚焦定时调度 tab（kind schedule，同链路单例）。
   * tab 只存 chainId，链路名称/状态由 pane 自取——刷新恢复后也能独立渲染。
   */
  function openSchedule(chainId: number | string, title?: string): string {
    const key = scheduleKey(chainId);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed && title) {
      existed.title = title; // 链路可能已改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'schedule',
      title: title ?? '定时调度',
      code: '',
      chainId,
      dirty: false
    });
  }

  /**
   * 打开/聚焦告警规则表单 tab（kind alert-rule-form，同规则单例）。
   * 不带 id＝新增（alert-rule-form:new）；编辑态聚焦时顺手刷新标题。pane 自取详情回显。
   */
  function openAlertRuleForm(ruleId?: number | string, title?: string): string {
    const key = alertRuleFormKey(ruleId);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed && title) {
      existed.title = title;
    }
    return wb.open({
      key,
      kind: 'alert-rule-form',
      title: title ?? (ruleId == null ? '新增告警规则' : '编辑告警规则'),
      code: '',
      ruleId,
      dirty: false
    });
  }

  /**
   * 打开/聚焦告警规则列表 tab（kind alert-rule-list，全局单例）。
   * 新增/编辑仍走 openAlertRuleForm 开表单 tab；列表靠 refreshToken 回读。
   */
  function openAlertRules(): string {
    return wb.open({
      key: ALERT_RULE_LIST_KEY,
      kind: 'alert-rule-list',
      title: '告警规则',
      code: '',
      dirty: false
    });
  }

  /** 打开/聚焦监控大盘 tab（全局单例） */
  function openMonitorOverview(): string {
    return wb.open({
      key: MONITOR_OVERVIEW_KEY,
      kind: 'monitor-overview',
      title: '监控大盘',
      code: '',
      dirty: false
    });
  }

  /** 打开/聚焦监控详情 tab（全局单例；initialTab 指定落地页签，时间窗由 useMonitorWindow 与总览共享） */
  function openMonitorDetail(initialTab: MonitorDetailTab = 'flow'): string {
    focusMonitorDetailTab(initialTab);
    return wb.open({
      key: MONITOR_DETAIL_KEY,
      kind: 'monitor-detail',
      title: '监控详情',
      code: '',
      dirty: false
    });
  }

  /** 打开/聚焦告警记录 tab（全局单例；规则列表已独立成 alert-rule-list tab） */
  function openAlertRecord(): string {
    return wb.open({
      key: ALERT_RECORD_KEY,
      kind: 'alert-record',
      title: '告警记录',
      code: '',
      dirty: false
    });
  }

  /** 打开/聚焦运行健康 tab（全局单例；库存脚本件启动期失败件的诊断页） */
  function openRuntimeHealth(): string {
    return wb.open({
      key: RUNTIME_HEALTH_KEY,
      kind: 'runtime-health',
      title: '运行健康',
      code: '',
      dirty: false
    });
  }

  /** 打开/聚焦开放应用 tab（全局单例；外部系统接入面：应用 + 密钥 + 审计） */
  function openOpenApp(): string {
    return wb.open({
      key: OPEN_APP_KEY,
      kind: 'open-app',
      title: '开放应用',
      code: '',
      dirty: false
    });
  }

  /** 打开/聚焦开放应用详情 tab（id='new' 即新建；编辑态聚焦时顺手刷新标题） */
  function openOpenAppForm(id: number | string, title?: string): string {
    const key = openAppFormKey(id);
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed && title) {
      existed.title = title; // 应用可能已改名，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'open-app-form',
      title: title ?? (id === 'new' ? '新建应用' : '应用详情'),
      code: '',
      openAppId: id,
      dirty: false
    });
  }

  /** 打开/聚焦设置 tab（全局单例；左导航三组配置） */
  function openSettings(): string {
    return wb.open({
      key: SETTINGS_KEY,
      kind: 'settings',
      title: '设置',
      code: '',
      dirty: false
    });
  }

  /**
   * 打开/聚焦附件资源查看 tab（kind resource-view，同附件单例）。
   * tab 只存身份（附件 id + 文件名/MIME/大小），文件本体由 pane 按 id 走鉴权接口拉；
   * 刷新恢复后重新取，附件已删则 pane 显示失效占位。
   */
  function openResourceView(target: {
    attachmentId: number | string;
    fileName: string;
    mimeType?: string;
    size?: number;
  }): string {
    const key = resourceViewKey(target.attachmentId);
    const title = target.fileName || `附件 ${target.attachmentId}`;
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.title = title; // 文件名可能带版本变化，聚焦时顺手刷新
    }
    return wb.open({
      key,
      kind: 'resource-view',
      title,
      code: '',
      attachmentId: target.attachmentId,
      fileName: target.fileName,
      mimeType: target.mimeType,
      fileSize: target.size,
      dirty: false
    });
  }

  /**
   * 预览执行记录里的运行文件：与附件共用 resource-view，只换字节来源；
   * key 带 databus 前缀，避免和同 id 的 AI 附件串成同一个 tab。
   */
  function openDatabusFileView(target: {
    fileId: number | string;
    fileName: string;
    mimeType?: string;
    size?: number;
  }): string {
    const key = resourceViewKey(target.fileId, 'databus');
    const title = target.fileName || `文件 ${target.fileId}`;
    const existed = wb.tabs.value.find((t) => t.key === key);
    if (existed) {
      existed.title = title;
    }
    return wb.open({
      key,
      kind: 'resource-view',
      title,
      code: '',
      fileOrigin: 'databus',
      fileId: target.fileId,
      fileName: target.fileName,
      mimeType: target.mimeType,
      fileSize: target.size,
      dirty: false
    });
  }

  /** 关闭同组件的全部 tab（删除组件后调用） */
  function closeByCode(code: string): void {
    const remain = wb.tabs.value.filter((t) => t.code !== code);
    // 必须落回 tabs：只算 remain 不赋值，tab 不会被真正移除
    wb.tabs.value = remain;
    if (!remain.some((t) => t.key === wb.activeKey.value)) {
      wb.activeKey.value = remain[remain.length - 1]?.key ?? '';
    }
    pruneTokens();
  }

  /**
   * 关闭族统一收口（右键菜单「关闭其他/左侧/右侧/全部」）：批量关 tab 前，对待关脏 tab
   * 一次性确认（1 条用单数文案，N 条合并），取消则整批不关，避免逐条弹窗。
   * 落地后激活 key 若被关则锚定右键那条（focusKey 仍在会话中）否则回退末位。
   */
  async function closeKeys(keys: string[], focusKey: string): Promise<void> {
    const target = new Set(keys);
    const dirty = wb.tabs.value.filter((t) => target.has(t.key) && t.dirty);
    if (dirty.length > 0) {
      const msg =
        dirty.length === 1
          ? `「${dirty[0].title}」有未保存的改动，确认放弃并关闭？`
          : `${dirty.length} 个标签有未保存的改动，确认全部放弃并关闭？`;
      try {
        await modal.confirm(msg, { customClass: 'db-scope' });
      } catch {
        return; // 用户取消，整批不关
      }
    }
    const remain = wb.tabs.value.filter((t) => !target.has(t.key));
    wb.tabs.value = remain;
    pruneTokens();
    if (target.has(wb.activeKey.value)) {
      wb.activeKey.value = remain.some((t) => t.key === focusKey)
        ? focusKey
        : (remain[remain.length - 1]?.key ?? '');
    }
  }

  /** 关闭其他（保留右键那条并聚焦） */
  function closeOthers(key: string): Promise<void> {
    return closeKeys(
      wb.tabs.value.filter((t) => t.key !== key).map((t) => t.key),
      key
    );
  }

  /** 关闭左侧（保留右键那条及其右侧） */
  function closeLeft(key: string): Promise<void> {
    const idx = wb.tabs.value.findIndex((t) => t.key === key);
    if (idx <= 0) {
      return Promise.resolve();
    }
    return closeKeys(
      wb.tabs.value.slice(0, idx).map((t) => t.key),
      key
    );
  }

  /** 关闭右侧（保留右键那条及其左侧） */
  function closeRight(key: string): Promise<void> {
    const idx = wb.tabs.value.findIndex((t) => t.key === key);
    if (idx === -1 || idx >= wb.tabs.value.length - 1) {
      return Promise.resolve();
    }
    return closeKeys(
      wb.tabs.value.slice(idx + 1).map((t) => t.key),
      key
    );
  }

  /** 关闭全部（回到空白工作台） */
  function closeAll(): Promise<void> {
    return closeKeys(
      wb.tabs.value.map((t) => t.key),
      ''
    );
  }

  /** 新组件保存成功：component:form:new 临时 tab 转正为 component:form:{id} */
  function adoptNewForm(code: string, id: number, name: string): void {
    const idx = wb.tabs.value.findIndex((t) => t.key === NEW_FORM_KEY);
    if (idx === -1) {
      return;
    }
    wb.tabs.value[idx] = {
      key: formKey(id),
      kind: 'form',
      title: name,
      code,
      dbId: id,
      dirty: false
    };
    wb.activeKey.value = formKey(id);
  }

  return {
    ...wb,
    refreshTokens,
    refresh,
    refreshByKind,
    close,
    pruneTokens,
    openCanvas,
    openPreviewCanvas,
    closePreviewCanvas,
    openPreviewResult,
    openExecutionRecord,
    refreshTitleIfOpen,
    openDetail,
    openMarket,
    openMarketManage,
    setMarketScope,
    openMarketPublish,
    openMarketDetail,
    openMarketReview,
    openConnectorPackage,
    openForm,
    openCreate,
    openChanges,
    openComponentReview,
    openConnectionList,
    openConnectionForm,
    openExecutionList,
    openSchedule,
    openAlertRuleForm,
    openAlertRules,
    openMonitorOverview,
    openMonitorDetail,
    openAlertRecord,
    openRuntimeHealth,
    openOpenApp,
    openOpenAppForm,
    openSettings,
    openResourceView,
    openDatabusFileView,
    closeByCode,
    closeOthers,
    closeLeft,
    closeRight,
    closeAll,
    adoptNewForm
  };
}
