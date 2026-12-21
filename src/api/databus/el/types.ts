/**
 * LiteFlow 画布组件树，与后端 org.dromara.databus.el.bean.CmpProperty 对齐。
 *
 * 叶子节点（普通组件）：{ id, type: 'NodeComponent', properties: { tag, data } }
 * 编排节点：{ type: 'THEN' | 'WHEN' | 'IF' ..., properties: { id, tag }, children: [] }
 */
export interface CmpProperty {
  id?: string;
  type: string;
  properties?: CmpProperties | null;
  condition?: CmpProperty | null;
  children?: CmpProperty[];
}

export interface CmpProperties {
  id?: string;
  tag?: string;
  data?: string;
  /** 节点标题（用户填写的业务名，留空则前端按组件类型 + cfg 实时推断默认）；
   *  前端编辑态字段，不参与 EL 生成；后端透传到 NodeStep.title */
  title?: string;
  /** 算子出口 label 自定义（按 branchIndex 存）；前端编辑态字段，
   *  序列化时写入算子 properties.outletLabels，后端往返需保留未知字段 */
  outletLabels?: string[];
}

/**
 * EL 表达式信息，与后端 org.dromara.databus.el.bean.ELInfo 对齐。
 */
export interface ELInfo {
  chainId?: string;
  elStr?: string;
}

/**
 * 试运行入参，与后端 org.dromara.databus.domain.bo.PreviewRunBo 对齐。
 */
export interface PreviewRunBo {
  /** 画布组件树（后端先转 EL、校验，再按 EL 真执行） */
  jsonEl: CmpProperty;
  /** 链路入参 JSON 字符串，解析后作为上下文文档根；默认 "{}" */
  requestJson?: string;
  /** 入参登记表（后端执行前按必填路径复核；默认值不注入） */
  inputParams?: import('@/api/databus/chain/types').ChainInputParam[];
  /** 变量清单（试运行同样按清单做声明式绑定与 INPUT 变量必填校验） */
  variables?: import('@/api/databus/chain/types').ChainVariable[];
  /** 草稿组件主键：草稿预览链路传入，后端执行前临时注册、跑完摘除 */
  draftComponentId?: number | string | null;
}

/**
 * 单节点执行步骤，与后端 DatabusExecutionResult.NodeStep 对齐。
 */
export interface NodeStep {
  /** LiteFlow nodeId（组件注册名，可重复） */
  nodeId?: string;
  nodeName?: string;
  /** 数据空间名（组件 tag） */
  tag?: string;
  /** 节点标题（画布上用户填写的业务名；未填为 null，前端再按 cfg 推断默认） */
  title?: string;
  success?: boolean;
  errorMessage?: string;
  /** 耗时毫秒 */
  timeSpent?: number;
  startTime?: string;
  endTime?: string;
  /** 组件自报的人话执行结果（未报时前端兜底显示「完成」） */
  summary?: string;
  /** 该步数据空间 $.<tag> 子树的当场 JSON 快照（条件组件为 {conditionResult}） */
  detailJson?: string;
  /** 嵌套深度：主链步骤＝0，子链步骤按层级递增（执行明细表的缩进依据）。未采集时为 null，前端按 0 处理 */
  depth?: number | null;
  /** 该步所属链的 chainCode（子链步骤标明归属；主链步骤即执行链本身） */
  ownerChain?: string;
}

/**
 * 试运行结果，与后端 org.dromara.databus.domain.vo.PreviewRunVo 对齐。
 * 无论生成/校验/执行成败，HTTP 均为 200，由 success/errorMessage 区分。
 */
export interface PreviewRunVo {
  elStr?: string;
  /** 本次执行 id（串联日志用） */
  executionId?: string;
  /** 端到端耗时（毫秒），executed=true 时有值 */
  costTime?: number | null;
  valid?: boolean;
  message?: string;
  executed?: boolean;
  success?: boolean;
  steps?: NodeStep[];
  contextJson?: string;
  errorMessage?: string;
  /** 是否局部调试运行 */
  debugMode?: boolean;
  /** 局部调试选用的历史执行记录 id */
  debugSourceRecordId?: number | string | null;
  /** 局部调试选用的历史执行记录开始时间 */
  debugSourceStartTime?: string | null;
}

/**
 * 局部调试可挑选的 FULL 档历史执行记录摘要。
 */
export interface DebugRecordItem {
  id: number | string;
  status?: string;
  triggerSource?: string;
  startTime?: string;
  duration?: number | null;
  /** 该记录节点明细行数量 */
  nodeCount?: number;
}

/**
 * 局部调试历史记录可选列表。
 */
export interface DebugRecordsVo {
  available: boolean;
  reason?: string | null;
  logLevel?: string | null;
  records: DebugRecordItem[];
}

/**
 * 局部调试输入上下文（首个选中节点执行前快照）。
 */
export interface DebugInputVo {
  available: boolean;
  reason?: string | null;
  recordId?: number | string | null;
  recordStartTime?: string | null;
  inputJson?: string | null;
}

/**
 * 局部调试请求。
 */
export interface DebugRunBo {
  chainId: number | string;
  executionRecordId?: number | string | null;
  selectedTags: string[];
  jsonEl: CmpProperty;
  variables?: import('@/api/databus/chain/types').ChainVariable[];
  inputJson?: string;
  allowRealCall?: boolean;
}
