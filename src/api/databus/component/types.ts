/**
 * 物料 schema 合流选项类型，与后端 /databus/component/options 响应对齐
 * （org.dromara.databus.domain.vo.ComponentOptionsVo / ComponentOptionVo / PropSchema）。
 */

import type { ChainInputParam } from '@/api/databus/chain/types';

/** 控件类型（后端反射阶段已解析，不含 AUTO） */
export type WidgetKind =
  | 'TEXT'
  | 'TEXTAREA'
  | 'NUMBER'
  | 'BOOLEAN'
  | 'SELECT'
  | 'MULTISELECT'
  | 'PASSWORD'
  | 'CONNECTION_SELECT'
  | 'KEY_VALUE_MAP'
  | 'OBJECT_ROWS'
  | 'OBJECT'
  | 'JSON'
  /** 分段选择：候选少且互斥，渲染为分段按钮组（DbSeg） */
  | 'SEGMENTED'
  /** 自定义控件：按 ui.widgetKey 从控件注册表取组件，未注册降级文本输入 */
  | 'CUSTOM';

/** 字段表达式角色 */
export type ExprRole = 'LITERAL' | 'DATA' | 'TARGET';

/** LiteFlow 节点类型 */
export type NodeTypeKind = 'NODE' | 'BOOLEAN' | 'FOR' | 'ITERATOR' | 'SWITCH';

/** 配置区编辑器形态 */
export type EditorKind = 'form' | 'script';

/**
 * 物料来源（三态合流）：
 * - SYSTEM：纯内置件（无 DB 行，契约/治理全取 jar 注解）
 * - OVERLAY：治理覆盖行（同码 DB 行无脚本，治理取 DB、契约取内置注解）
 * - CUSTOM：库存件（同码启用有 script_body，契约/治理全量取 DB）
 */
export type ComponentSource = 'SYSTEM' | 'OVERLAY' | 'CUSTOM';

/**
 * 面板分组字典项（GET /databus/component/groups，权限 databus:editor:list）。
 * key 与 @DatabusCmp.group() 及 databus_component.group_name 对齐，后端可增删行，前端不做值白名单。
 */
export interface ComponentGroupOption {
  key: string;
  label: string;
  /** 分组色值（面板圆点 / 树目录色点） */
  color?: string | null;
  /** 显示顺序（升序） */
  sort?: number | null;
}

/**
 * 业务域字典项（GET /databus/component/domains，权限 databus:editor:list）。
 * key 与 databus_component.domain 对齐（seed 为 bpm/common/slot）。
 */
export interface ComponentDomainOption {
  key: string;
  label: string;
  color?: string | null;
  sort?: number | null;
  /** 是否兜底域（domain 为空的件归此域；全表至多一行 true） */
  isDefault?: boolean | null;
}

/** select/multiselect 候选项 */
export interface PropOption {
  label: string;
  value: string;
}

/** 条件显示规则（多条 AND；field 相对当前对象层级，支持点路径） */
export interface PropShowWhen {
  field: string;
  eq?: string | null;
  ne?: string | null;
  in?: string[] | null;
  notIn?: string[] | null;
  /** 空值条件：true=依据字段为空才显示；false=依据字段已填才显示 */
  empty?: boolean | null;
}

/**
 * 字段展示补充约定（后端 PropSchema.ui，可空）。
 * 只承载控件选型与布局，不参与取值/校验。
 */
export interface PropUi {
  /** CUSTOM 控件的注册键（如 promptEditor / schemaBuilder） */
  widgetKey?: string | null;
  /** 表单分组名；连续同组字段收进一个分组块 */
  group?: string | null;
  /** 分组内栅格列数；空＝默认 2 列 */
  columns?: number | null;
}

/** 物料配置字段 schema */
export interface PropSchema {
  /** 字段名 */
  name: string;
  /** 展示名 */
  label?: string | null;
  /** 说明文案（表单项下方小灰字） */
  description?: string | null;
  /**
   * 说明呈现方式（连接表单专用）：INLINE=常显在字段下方；留空=收进 ⓘ 提示。
   * 组件参数表单不设此字段，行为与原先一致（直接显示 description）。
   */
  help?: string | null;
  /** 最终控件 */
  widget: WidgetKind;
  /** 是否必填（前端表单拦截） */
  required?: boolean;
  /** 表达式角色 */
  exprRole?: ExprRole;
  /** 占位提示 */
  placeholder?: string | null;
  /** 数值单位后缀（展示用，渲染在数值输入框右侧；如「毫秒」「行」） */
  unit?: string | null;
  /** 排序；0 表示未显式声明（顺序以 fields 数组为准） */
  order?: number;
  /** select/multiselect 候选 */
  options?: PropOption[] | null;
  /** 条件显示 */
  showWhen?: PropShowWhen[] | null;
  /** OBJECT 分组 / OBJECT_ROWS 元素字段 */
  fields?: PropSchema[] | null;
  /** KEY_VALUE_MAP 键/值控件 */
  keyWidget?: WidgetKind | null;
  valueWidget?: WidgetKind | null;
  /** KEY_VALUE_MAP 值的表达式角色 */
  valueExprRole?: ExprRole | null;
  /**
   * 需要的连接器能力族（仅 widget=CONNECTION_SELECT 时有值，后端 PropSchema.connectorFamily）。
   * 存的是**族**不是具体 type：`jdbc` 覆盖 jdbc-postgresql / jdbc-oracle …，`bpmHttp` 是单成员族。
   * ConnectionSelect 据此过滤连接下拉；为空表示不过滤（该字段不挑连接器）。
   */
  connectorFamily?: string | null;
  /** 展示补充约定（自定义控件键/分组/栅格列数） */
  ui?: PropUi | null;
}

/** 组件产出声明（会给出的字段：名字 / 五种类型之一 / 说明） */
export interface OutSchema {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  description?: string | null;
}

/** schema 体 */
export interface ComponentSchemaBody {
  fields: PropSchema[];
  /** 产出字段声明（节点会写到 $.nodes.<节点标识>.<字段> 的字段；老数据可能为空） */
  outputs?: OutSchema[] | null;
}

/** /options 单项物料 */
export interface ComponentOption {
  code: string;
  name: string;
  shortName?: string | null;
  group?: string | null;
  /** 业务域（后端派生后取值 bpm/common/slot/null；仅 business 组下发，null=未指派） */
  domain?: string | null;
  icon?: string | null;
  color?: string | null;
  description?: string | null;
  nodeType?: NodeTypeKind | null;
  editor?: EditorKind | null;
  source: ComponentSource;
  sort?: number | null;
  /** 配置 JSON 示例（JSON 高级模式占位提示，后端物料注解 dataExample 下发） */
  dataExample?: string | null;
  schema?: ComponentSchemaBody | null;
  /** 编目标签（自定义行治理列；内置件不下发） */
  tags?: string[] | null;
  /** 是否废弃（废弃件老链路可见、面板置灰） */
  deprecated?: boolean | null;
  /** 废弃提示文案 */
  deprecateNote?: string | null;
}

/** /options 响应包络 */
export interface ComponentOptionsResp {
  /** schema 契约版本 */
  schemaVersion: number;
  components: ComponentOption[];
}

/**
 * databus_component 表列分类（旧五分类，台账表 category 列）。
 * 注意：编辑器物料面板分组以 /options 的 group 字段为准（七组），与此列不同。
 */
export type ComponentCategory = 'PROTOCOL' | 'DATA' | 'FLOW_CONTROL' | 'AI' | 'PLATFORM';

/** 组件元信息行（/databus/component/list、/{id}），与 DatabusComponentVo 对齐 */
export interface DatabusComponentVo {
  /** 主键 id（自定义件新增为空） */
  id?: number;
  /** 组件编码（链路 cmp_property 节点 "id" 引用此值，唯一） */
  componentCode: string;
  /** 组件名称【治理】 */
  componentName: string;
  /** 物料网格短名【治理】 */
  shortName?: string | null;
  /** 表列分类（PROTOCOL/DATA/FLOW_CONTROL/AI/PLATFORM）【治理】 */
  category: string;
  /** 物料面板七组（flow/sequence/branch/loop/other/subflow/business）【治理】 */
  groupName?: string | null;
  /** 业务叶子业务域（bpm/common；仅 business 组使用）【治理】 */
  domain?: string | null;
  /** 归属目录 id（null=未归组；databus_directory 统一资源树，2026-10-17 增）【治理】 */
  directoryId?: number | null;
  /** 图标（svg 名或 Iconify 名，如 ph:pencil-simple）【治理】 */
  icon?: string | null;
  /** 面板色值（如 #409eff）【治理】 */
  color?: string | null;
  /** 面板排序（升序，缺省 100）【治理】 */
  sort?: number | null;
  /** 一句话描述【治理】 */
  description?: string | null;
  /** 编目标签【治理】 */
  tags?: string[] | null;
  /** LiteFlow 节点类型（NODE/BOOLEAN/FOR/ITERATOR/SWITCH）【契约缓存】 */
  nodeType?: NodeTypeKind | null;
  /** 配置形态（form/script）【契约缓存】 */
  editor?: EditorKind | null;
  /**
   * 参数 schema 体（契约缓存列，新形态只装 {"fields":[...]}）。
   * 空/坏 JSON 时 /options 降级为无 schema，编辑器回退 JSON 高级模式。
   */
  paramSchema?: string | null;
  /** 配置 JSON 示例【契约缓存】 */
  dataExample?: string | null;
  /**
   * 试运行入参登记表（AI 落草稿时登记；预览链路据此预填入参，真实执行不注入默认值）。
   * 仅草稿预览链路会用到，已生效组件留空即可。
   */
  inputParams?: ChainInputParam[] | null;
  /** 输入 Schema（预留，连线校验用）【契约缓存】 */
  inputSchema?: string | null;
  /** 输出 Schema（预留，连线校验用）【契约缓存】 */
  outputSchema?: string | null;
  /** 脚本语言（脚本宿主，当前固定 java；空＝无脚本工件）【工件】 */
  scriptLang?: string | null;
  /** 脚本正文（完整 Java 类源码；空＝治理覆盖行或纯内置）【工件】 */
  scriptBody?: string | null;
  /** 脚本版本（已保存版本号，无脚本为空）【工件】 */
  version?: number | null;
  /** 启停状态（DRAFT 草稿 / ENABLED 启用 / DISABLED 停用） */
  status: string;
  /** 废弃标记（0 正常 1 废弃；废弃≠停用） */
  deprecated?: string | null;
  /** 废弃提示文案 */
  deprecateNote?: string | null;
  /** 归属类型（SYSTEM 官方件只读；USER 用户自建） */
  ownerType?: string | null;
  /** 文档链接 */
  docUrl?: string | null;
  /** 备注 */
  remark?: string | null;
  /** 创建时间 */
  createTime?: string;
  /** 创建人（资源树按人隔离：自建件客户端按 createBy 过滤） */
  createBy?: number;
}

/** 新增/修改入参（scriptLang/scriptBody/version 为工件列，第一步 form 不可写不传） */
export type DatabusComponentForm = Omit<
  DatabusComponentVo,
  'createTime' | 'scriptLang' | 'scriptBody' | 'version'
>;

/** 列表分页查询参数（后端 DatabusComponentBo 支持的过滤字段） */
export interface DatabusComponentQuery extends PageQuery {
  componentCode?: string;
  componentName?: string;
  category?: string;
  status?: string;
}

// ------------------------------------------------------------------
// 脚本宿主（javax.pro 完整 Java 源码：保存即编译/热更/版本/回滚）
// ------------------------------------------------------------------

/** 编译诊断条目（与后端 ScriptDiagnostic record 对齐） */
export interface ScriptDiagnostic {
  /** 级别：ERROR/WARNING/MANDATORY_WARNING/NOTE/OTHER */
  kind: string;
  /** 源码行号（1 起；未知 -1） */
  line: number;
  /** 源码列号（1 起；未知 -1） */
  column: number;
  message: string;
}

/** 保存脚本入参（POST /databus/component/script） */
export interface ScriptSaveBo {
  id: number;
  /** 缺省 java */
  scriptLang?: string;
  /** 完整 Java 类源码 */
  scriptBody: string;
}

/** 回滚入参（POST /databus/component/script/rollback） */
export interface ScriptRollbackBo {
  id: number | string;
  versionNo: number;
}

/** 脚本保存/回滚结果（编译失败同样 200 返回，success=false 带诊断） */
export interface ScriptSaveResult {
  success: boolean;
  /** 失败总述 */
  message?: string | null;
  /** 行列诊断 */
  diagnostics?: ScriptDiagnostic[] | null;
  componentId?: number;
  version?: number;
  scriptLang?: string | null;
  nodeType?: NodeTypeKind | null;
  editor?: EditorKind | null;
  paramSchema?: string | null;
  dataExample?: string | null;
  fieldCount?: number;
}

/** 版本历史行（GET /script/{id}/versions，版本号倒序，含正文） */
export interface ScriptVersion {
  id: number;
  componentId: number;
  versionNo: number;
  scriptLang?: string | null;
  scriptBody: string;
  remark?: string | null;
  createBy?: number | null;
  createTime?: string;
}

/** 库存脚本件运行时注册健康项（GET /script/runtime） */
export interface ScriptRuntime {
  componentId: number;
  componentCode: string;
  version?: number | null;
  healthy: boolean;
  error?: string | null;
  registeredAt?: string;
  failedAt?: string;
}

// ------------------------------------------------------------------
// 草稿审阅（AI 落下的 DRAFT 行：源码 / 编译产物 → 人点采纳或拒绝）
// 试运行不在这里：会话卡片「▶」开画布预览链路，走 /databus/editor/preview-run
// ------------------------------------------------------------------
