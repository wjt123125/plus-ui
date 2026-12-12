/**
 * 工作区（单壳）专属类型（2026-10-17 工作区融合，workbench-unification.md）。
 * 通用壳类型在 ../../workbench/workbench.types；这里放工作区业务结构：
 * 五 kind tab 契约（grid 已废 2026-10-18；market 新增 2026-10-18）+ 统一资源树节点 + 收藏/最近访问条目。
 */
import type { ComponentSource } from '@/api/databus/component/types';
import type { DatabusChainVo } from '@/api/databus/chain/types';
import type { WorkbenchTab } from '../workbench/workbench.types';
import type { ComponentRegistryRow } from '../component/model/registry';
import type { ChainFormSuccessPayload } from '../chain/ChainFormBody.vue';

/**
 * 工作区 tab 形态（2026-10-20 管理页 tab 化扩展，databus-workspace-tabs.md §4.1）：
 * 链路画布 / 组件详情 / 组件编辑 / 代码变更 / 物料市场 / 物料管理 / 物料上架 / 物料详情 / 物料审核 / 连接器包查看
 * （组件库 grid 已废 2026-10-18；连接器包查看 2026-10-29 由弹窗 tab 化；
 *   物料管理 2026-10-30 由 MarketPane 内部 view/scope 双 ref 提为独立 tab；
 *   物料上架 2026-11-01 由管理 pane 内部弹窗提为独立 tab）
 * + 连接列表/连接对象 / 执行列表/执行记录 / 监控大盘 / 告警记录 / 告警规则列表/表单 / 设置（key 规则见 §4.1）
 */
export type WorkspaceTabKind =
  | 'canvas'
  | 'detail'
  | 'form'
  | 'changes'
  // 草稿审阅（AI 落下的 DRAFT 行：源码 / 编译产物 → 人点采纳或拒绝）
  | 'component-review'
  | 'market'
  // 物料管理（2026-10-30 由 MarketPane 内部 view/scope 双 ref 提为独立 tab，刷新可恢复现场）
  | 'market-manage'
  // 物料上架（2026-11-01 由管理 pane 内部上架弹窗提为独立 tab，全局单例；来路记 tab.publishFrom）
  | 'market-publish'
  | 'market-detail'
  | 'market-review'
  // 连接器包查看（2026-10-29 由「看包」弹窗 tab 化，审核「看得见」§2.3）
  | 'connector-package'
  | 'connection-list'
  | 'connection-form'
  | 'execution-list'
  // 执行记录详情：列表点行/终端详情打开，按记录 id 单例；
  // 正文只放结构化执行事实，提问走 AI 栏的附属会话
  | 'execution-record'
  // 定时调度（2026-12-02 由树右键弹窗改 tab）：单链路一份 cron 配置，同链路单例
  | 'schedule'
  // 告警规则表单：新增/编辑各开表单 tab
  | 'alert-rule-form'
  // 告警规则列表（全局单例，风格对齐连接管理）
  | 'alert-rule-list'
  | 'monitor-overview'
  // 监控详情（2026-12-04）：总览瘦身后，耗时/错误/AI 等深挖域收进这个全局单例 tab
  | 'monitor-detail'
  | 'alert-record'
  // 运行健康（2026-11-26）：库存脚本件启动期编译/注册状态。诊断页独立成 tab，
  // 资源树只留树头角标，不再用警示条占用导航位（导航面 ↔ 诊断面分离）
  | 'runtime-health'
  // 开放应用（2026-12-12）：外部系统接入面，应用/密钥/审计三块收在一个全局单例 tab
  | 'open-app'
  // 开放应用详情/编辑（2026-12-13 由应用列表内的弹窗提为独立 tab，同应用单例，新建用 :new）：
  // 详情内分段承载「基本信息 / 密钥」，密钥不再单独开抽屉
  | 'open-app-form'
  | 'settings'
  // 新建向导（单例 tab，顶部 filetype 分段四合一，2026-10-21 新建入口收敛）
  | 'create'
  // 试运行结果（终端行「详情」打开；tab 只存 runId，结果本体在内存 useRunConsole，刷新即失效）
  | 'preview-result'
  // 资源查看器（2026-11-30）：AI 附件「查看原图/查看文件」与文件卡缩略图共用，
  // 图片/文档同 kind，按 attachmentId 单例；文件字节由 pane 按 id 走鉴权接口取
  | 'resource-view';

/** 新建向导可选的资源类型（向导 tab 顶部分段，CreatePane 按 filetype 分发表单体） */
export type CreateFileType = 'chain' | 'component' | 'directory' | 'connection';

/**
 * 物料管理 tab 的视角（2026-10-30）：已装管理（消费）/ 我的上架（作者）/ 待审核（治理）。
 * 存进 tab 字段随会话落盘，故刷新后能回到上次停留的视角（不落盘则每次回落 installed）。
 */
export type MarketScope = 'installed' | 'mine' | 'pending' | 'governance' | 'category';

/** 新建组件 tab 的预设上下文（目录右键「新建组件」携带） */
export interface FormPreset {
  group?: string;
  domain?: string | null;
  /** 归属目录 id（统一资源树目录节点右键新建组件时携带） */
  directoryId?: string | number | null;
}

/** 工作区 tab（多 kind 混排，key 规则见 workbench-unification.md §2.1） */
export interface WorkspaceTab extends WorkbenchTab {
  kind: WorkspaceTabKind;
  /** canvas：链路主键（同链单例判定） */
  chainId?: DatabusChainVo['id'];
  /** canvas：链路编码（执行终端展示用） */
  chainCode?: string;
  /** detail/form/changes：组件编码（detail 正本身份是 code，内置件亦适用）；canvas/market 为空串 */
  code: string;
  /** form/changes：组件 DB 行 id（编辑/代码变更必需；雪花 id 超 2^53，后端可能下发字符串） */
  dbId?: number | string;
  /** component-review：草稿行主键（同 id 单例；审阅页自取数，采纳/拒绝都按它收口） */
  reviewId?: number | string;
  /**
   * canvas：草稿预览链路——草稿行主键。给了就不落库：canvas 用瞬态物料渲染单节点，
   * 试运行时随请求下发 draftComponentId 由后端临时注册 FlowBus（见 useDraftPreview）
   */
  previewDraftId?: number | string;
  /** preview-result：终端运行行 id（结果本体在内存 useRunConsole，不随 tab 落盘） */
  previewRunId?: number;
  /** execution-record：执行记录主键（雪花 id 超 2^53，后端可能下发字符串，原样透传） */
  recordId?: number | string;
  /** market-manage：当前视角（pane 内切视角即回写，随会话落盘 → 刷新恢复现场） */
  marketScope?: MarketScope;
  /** market-publish：来路（返回钮回跳市场/管理 tab；随会话落盘，刷新后回跳目标不丢） */
  publishFrom?: 'market' | 'manage';
  /** market-detail：物料主键（同 id 单例；pane 自取数，不走台账。雪花 id 超 2^53，故用字符串防精度丢失） */
  marketItemId?: string;
  /** market-review：受审物料主键（同 id 单例；雪花 id 用字符串防精度丢失，口径同 marketItemId） */
  marketReviewItemId?: string;
  /**
   * connector-package：连接器类型键 + 包版本号（二元组才是包的定位身份，故不复用 code/version——
   * code 是组件编码语义且 closeByCode 按它批量关 tab，version 是 number 装不下 "1.0.0" 版本串）
   */
  connectorType?: string;
  connectorVersion?: string;
  /**
   * connector-package：连接器来源。DEV＝开发目录装载，运行期没有 zip，
   * 该 tab 改渲染目录装载信息（装载目录/时间 + 实现声明 + 运行时驱动），不提供原包下载
   */
  connectorSource?: string;
  /** changes：当前脚本版本 */
  version?: number | null;
  /** 仅新建 form tab 使用：表单初始分组/业务域/归属目录 */
  preset?: FormPreset;
  /** 仅 create 向导 tab 使用：当前分段选中的资源类型（切段由 CreatePane 承接） */
  filetype?: CreateFileType;
  /** connection-form：连接主键（新建为 'new'） */
  formId?: number | 'new';
  /** open-app-form：开放应用主键（新建为 'new'；pane 自取详情与密钥） */
  openAppId?: number | string;
  /** alert-rule-form：规则主键；空为新增（同 id 单例） */
  ruleId?: number | string;
  /** resource-view：后端附件主键（雪花 id 超 2^53，后端下发字符串，原样透传不要转 Number） */
  attachmentId?: number | string;
  /** resource-view：原始文件名（viewer 按后缀选渲染器，也是 tab 标题） */
  fileName?: string;
  /** resource-view：MIME 类型（缺失时 viewer 按后缀推断） */
  mimeType?: string;
  /** resource-view：字节数（工具栏「大小」展示用） */
  fileSize?: number;
  /** resource-view：文件来源；attachment＝AI 附件（默认），databus＝执行记录里的运行文件 */
  fileOrigin?: 'attachment' | 'databus';
  /** resource-view：运行文件主键（fileOrigin=databus 时使用；雪花 id 原样透传） */
  fileId?: number | string;
}

/** 连接表单保存回报（新增时后端不回填主键，宿主据 isNew 关对象 tab 并刷新连接列表） */
export interface ConnectionSaved {
  connectionName: string;
  isNew: boolean;
}

/** 开放应用保存回报（新增时后端不回填主键，宿主据 isNew 关对象 tab 并刷新应用列表） */
export interface OpenAppSaved {
  appCode: string;
  appName: string;
  isNew: boolean;
}

/** 编辑面板保存/脚本发布后的回报载荷（新增时 id 由宿主按 code 从刷新后的台账解析） */
export interface ComponentSaved {
  id?: number;
  code: string;
  name: string;
  version?: number | null;
}

/**
 * 新建向导保存回报（CreatePane 按当前 filetype 回填对应槽，宿主据此派发刷新/跳转，2026-10-21 新建入口收敛）：
 * 保存成功后向导 tab 保留并复位为空表，宿主可继续派生后续动作（如打开画布）。
 */
export interface CreateSavedPayload {
  filetype: CreateFileType;
  /** chain 槽：新建链路回报（宿主据 id 直接打开画布 tab） */
  chain?: ChainFormSuccessPayload;
  /** component 槽：组件保存回报（宿主按 code 刷台账/树） */
  component?: ComponentSaved;
  /** directory 槽：目录新建回报（宿主刷资源树） */
  directory?: boolean;
  /** connection 槽：连接保存回报（宿主刷连接列表） */
  connection?: ConnectionSaved;
}

/** 资源生命周期轴（行尾色点）：草稿 / 已发布 / 已下线 */
export type ResourceLifecycle = 'draft' | 'published' | 'offline';

/** 资源装饰轴（字母码，可与生命周期并存、可多个）：异常 / 会话脏 / 废弃 */
export type ResourceMark = 'error' | 'modified' | 'deprecated';

/**
 * 工作台入口命令（tab 条「+」下拉与零 tab 空态卡共用，清单见 launcherEntries.ts）。
 * 只收「会真正开 tab」的入口：最近访问 / 收藏 / 系统组件是资源树常驻节，
 * 揭右抽屉即可定位，不作为入口重复投放。
 */
export type LauncherCommand =
  | 'new'
  | 'market'
  // 物料管理（2026-11-01 补入口：审核人/上传人从空态卡与「+」菜单一键进管理 tab）
  | 'market-manage'
  // 管理页入口（§8 步骤8「同步补 launcher 卡」，开对应功能 tab，先立后破防功能失踪）
  | 'admin-connection'
  | 'admin-execution'
  | 'admin-monitor'
  | 'admin-alert'
  // 告警规则列表（管理区入口）
  | 'admin-rule'
  // 运行健康（2026-11-26）：库存脚本件启动期失败件的诊断入口
  | 'admin-health'
  // 开放应用（2026-12-12）：外部系统接入面（应用/密钥/审计）
  | 'admin-open-app'
  | 'admin-settings';

/** 工作面板 tab 右键菜单命令（WorkspaceWorkPanel 派发；关闭族语义由 useWorkspaceTabs 承接，独立窗由宿主承接，§6.4） */
export type TabMenuCommand =
  | 'close'
  | 'close-others'
  | 'close-left'
  | 'close-right'
  | 'close-all'
  // 独立窗口（§6.4）：脱离壳打开 standalone，不走 tab 菜单
  | 'open-new';

/** 最近访问条目（跨类型；localStorage，零后端） */
export interface RecentResource {
  type: 'chain' | 'component';
  /** chain=链路主键；component=组件编码（对齐 detail 正本身份） */
  refId: string | number;
  title: string;
  /** 组件图标（链路无，前端按类型兜底） */
  icon?: string;
  time: number;
}

/**
 * 统一资源树节点形态（右抽屉树 tab）：
 * 收藏根 / 最近根 / 目录 / 未归组 / 系统根 / 系统分组
 * + 叶子：链路 / 自建组件 / 系统组件 / 收藏条目 / 市场引用叶子
 * —— 精选模板节已撤（2026-10-18 树瘦身，design §十二）：模板退役，探索诉求改由物料市场承担。
 * market-ref：SHARED 安装组件的引用叶子（§十二-7 引用挂树）——open 走源组件详情，
 *   挪动只改 install.directory_id（不动源组件行），卸载走市场 install 记录删除；
 *   行尾 S 字母由本形态派生（装饰随 type，不另立来源轴）。
 */
export type ResourceNodeType =
  | 'favorite-root'
  | 'recent-root'
  | 'directory'
  | 'ungrouped'
  | 'system-root'
  | 'system-group'
  | 'chain'
  | 'component'
  | 'system-leaf'
  | 'market-ref'
  | 'favorite'
  | 'recent';

/** 统一资源树节点 */
export interface ResourceTreeNode {
  /** 行 id：dir:{id} / chain:{id} / cmp:{code} / sys:{code} / fav:{type}:{id} 等 */
  id: string;
  type: ResourceNodeType;
  label: string;
  /** 目录主键（directory/ungrouped 有效；ungrouped 为 null） */
  directoryId: string | number | null;
  children: ResourceTreeNode[];

  /* —— 链路 —— */
  chainId?: DatabusChainVo['id'];
  chainCode?: string;
  status?: string;

  /** 生命周期轴（行尾色点；容器取后代最差者，叶子按自身语义） */
  lifecycle?: ResourceLifecycle;
  /** 装饰轴（字母码，可并存；容器不挂，仅叶子） */
  marks?: ResourceMark[];

  /* —— 组件（自建/系统）—— */
  /** 组件 DB 行 id（自建件/官方脚本件有值，纯内置件为 null）；收藏/移动主键，故与资源 id 同宽 */
  dbId?: string | number | null;
  componentCode?: string;
  icon?: string;
  color?: string;
  source?: ComponentSource;
  disabled?: boolean;
  /** 台账合流行（组件右键编辑/删除/启停要读它；宿主据此派发） */
  row?: ComponentRegistryRow;

  /* —— 市场引用叶子（market-ref，§十二-7 引用挂树）—— */
  /** 安装记录主键（挪动/卸载通道） */
  installId?: string | number;

  /** 是否已收藏（叶子星标回显） */
  favorited?: boolean;
  /** 下辖叶子数徽标（目录/虚拟根；0 不渲染） */
  badge?: number;
  /** 悬停提示补充文案 */
  tip?: string;
}

/** 统一资源树右键菜单命令（两条旧菜单合并） */
export type ResourceMenuCommand =
  // 打开
  | 'open'
  // 链路
  | 'edit-chain'
  | 'copy-chain'
  | 'publish-chain'
  | 'offline-chain'
  | 'schedule-chain'
  | 'delete-chain'
  // 组件
  | 'view-component'
  | 'edit-component'
  | 'changes-component'
  | 'toggle-component'
  | 'delete-component'
  // 分享（链路/组件共用，复制只读分享链接）
  | 'share-link'
  // 加入 AI 会话（引用卡：链路/组件/系统组件/市场模板共用）
  | 'add-to-agent'
  // 目录
  | 'add-chain'
  | 'add-component'
  | 'add-child'
  | 'rename'
  | 'remove-directory'
  // 归属移动（链路/组件/市场引用通用）
  | 'move'
  // 收藏
  | 'favorite-add'
  | 'favorite-remove'
  // 市场引用叶子卸载（删 install 记录，不动源组件）
  | 'uninstall';

/** 右键菜单浮层状态（坐标已做视口夹取） */
export interface ResourceMenuState {
  visible: boolean;
  x: number;
  y: number;
  node: ResourceTreeNode | null;
}
