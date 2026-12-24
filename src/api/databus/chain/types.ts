import type { CmpProperty } from '@/api/databus/el/types';

/**
 * 入参类型标记（与后端 ChainInputParam.type 对齐；仅存储标记，不做运行时类型校验）。
 */
export type ChainInputType = 'text' | 'number' | 'boolean' | 'object' | 'array' | 'file' | 'files';

/**
 * 链路入参登记表条目，与后端 org.dromara.databus.el.bean.ChainInputParam 对齐。
 */
export interface ChainInputParam {
  /** 入参路径（完整 JsonPath，$. 开头，如 $.vars.password） */
  path?: string;
  /** 类型标记：text/number/boolean/object/array/file/files */
  type?: ChainInputType;
  /** 默认值（仅服务人工试运行预填；真实执行不注入） */
  defaultValue?: unknown;
  /** 是否必填（执行前取不到/空字符串即拦截） */
  required?: boolean;
}

/**
 * 变量清单条目的来源：链路入参 / 绑定节点产出 / 计算变量组件产出
 */
export type ChainVariableSource = 'INPUT' | 'BIND' | 'COMPUTED';

/**
 * 变量清单条目，与后端 org.dromara.databus.el.bean.ChainVariable 对齐。
 * 声明式映射：读 $.vars.<name> 时系统按来源解析（BIND/COMPUTED 解析到来源节点产出）。
 */
export interface ChainVariable {
  /** 变量名（$.vars.<变量名>，不可重复） */
  name?: string;
  /** 类型：string / number / boolean / object / array */
  type?: 'string' | 'number' | 'boolean' | 'object' | 'array';
  /** 来源 */
  source?: ChainVariableSource;
  /** 是否必填（仅 INPUT 有意用） */
  required?: boolean;
  /** 默认值（仅 INPUT；试运行预填） */
  defaultValue?: unknown;
  /** 来源节点标识（BIND / COMPUTED） */
  nodeId?: string;
  /** 来源产出字段名（BIND / COMPUTED） */
  field?: string;
  /** 说明 */
  description?: string;
  /** 是否作为子链出参：true 时被 CHAIN 节点引用执行完回传父链 $.nodes.<节点标识>.<变量名> */
  output?: boolean;
}

/**
 * 数据总线链路视图对象，与后端 org.dromara.databus.domain.vo.DatabusChainVo 对齐。
 *
 * 三层物料模型第三层（链路实例）：发布后 EL 推 Rule-DB（lf_chain）作为执行期权威源，
 * 本表只承担业务元数据（状态/版本计数器/记录档位/画布数据）。
 */
export interface DatabusChainVo {
  /** 主键 id（编辑/发布/删除用；后端 Long 超出 JS 安全整数时序列化为字符串） */
  id?: number | string;
  /** 创建人 id（P1 看得见：非本人链路画布置只读态；系统行 create_by 为空） */
  createBy?: number | string;
  /** 链路编码（全局唯一；Rule-DB lf_chain.chain_id 用此值） */
  chainCode: string;
  /** 链路名称（用户可读） */
  chainName: string;
  /** 版本号（每次发布递增，草稿阶段恒为 1，不存历史快照） */
  version?: number;
  /** 状态（DRAFT 草稿 / ENABLED 已发布 / DISABLED 已下线） */
  status?: string;
  /** LiteFlow EL 表达式（后端从 cmpProperty 权威生成，不接受前端传入） */
  elExpression?: string;
  /** 画布 JSON（VueFlow nodes/edges 序列化，编辑器还原用） */
  canvasData?: string;
  /** 画布逻辑组件树（后端 TypeHandler 直接返回对象；编辑器据此还原 CmpProperty 树） */
  cmpProperty?: CmpProperty | null;
  /** 执行记录档位（OFF/BASIC/FULL，默认 BASIC；挂字典 databus_log_level） */
  logLevel?: string;
  /** 链路入参登记表（试运行预填 + 执行前必填校验） */
  inputParams?: ChainInputParam[];
  /** 变量清单（编辑器变量面板 + 执行期声明式绑定 + INPUT 变量必填校验） */
  variables?: ChainVariable[];
  /** 是否精选模板（0否 1是；模板恒为草稿，不可发布） */
  isTemplate?: string;
  /** 模板说明（模板库卡片展示：适用场景/前置条件） */
  templateDesc?: string;
  /** 模板排序（升序，值小在前） */
  templateSort?: number;
  /** 备注 */
  remark?: string;
  /** 创建时间 */
  createTime?: string;
  /** 更新时间 */
  updateTime?: string;
  /** 归属目录 id（null=未归组） */
  directoryId?: string | number | null;
}

/**
 * 复制链路入参：副本名称与编码在创建那一刻确认（编码为副本终身身份，之后不可改）。
 * 与后端 org.dromara.databus.domain.bo.ChainCopyBo 对齐。
 */
export interface ChainCopyBo {
  /** 副本链路名称（必填，≤100 字） */
  chainName: string;
  /** 副本链路编码（必填，字母/数字/中划线/下划线，全局唯一） */
  chainCode: string;
}

/**
 * 复制建议值（复制弹窗预填，可改写），与后端 CopySuggestionVo 对齐。
 */
export interface CopySuggestionVo {
  /** 建议名称：源名称 + 「副本」 */
  chainName: string;
  /** 建议编码：源编码 _2/_3 递增查重的首个未占用值 */
  chainCode: string;
}

/**
 * 「设为精选模板」入参，与后端 org.dromara.databus.domain.bo.TemplateMarkBo 对齐。
 * 仅服务模板标记端点，与通用链路保存隔离。
 */
export interface TemplateMarkBo {
  /** 模板说明（必填，≤500 字；适用场景/前置条件/能学到什么） */
  templateDesc: string;
  /** 模板排序（升序，值小在前；空值后端按 0 落库） */
  templateSort?: number;
}

/**
 * 新增/修改链路入参，与后端 org.dromara.databus.domain.bo.DatabusChainBo 对齐。
 * 提交画布组件树对象，EL 由后端 ExpressGenerator 生成。
 */
export interface DatabusChainBo {
  /** 主键 id（新增为空，编辑必填；与 Vo.id 同规约） */
  id?: number | string;
  /** 链路编码 */
  chainCode: string;
  /** 链路名称 */
  chainName: string;
  /** 画布 JSON（VueFlow nodes/edges 序列化串） */
  canvasData?: string;
  /** 画布逻辑组件树（后端据此生成 EL；编辑器保存时提交） */
  cmpProperty?: CmpProperty | null;
  /** 执行记录档位（OFF/BASIC/FULL） */
  logLevel?: string;
  /** 链路入参登记表 */
  inputParams?: ChainInputParam[];
  /** 变量清单（名字/类型/来源/绑定源/必填） */
  variables?: ChainVariable[];
  /** 备注 */
  remark?: string;
  /** 归属目录 id（仅新建生效：工作台树右键新建直挂；null=未归组。
   *  编辑时不更新此字段——归属变更走 move-chain 端点） */
  directoryId?: string | number | null;
}

/**
 * 链路列表分页查询参数，与后端 list 端点支持的过滤字段对齐。
 */
export interface DatabusChainQuery extends PageQuery {
  /** 链路编码（后端模糊匹配） */
  chainCode?: string;
  /** 链路名称（后端模糊匹配） */
  chainName?: string;
  /** 状态（DRAFT 草稿 / ENABLED 已发布 / DISABLED 已下线，精确匹配） */
  status?: string;
  /** 是否精选模板（0我的链路 1精选模板，双 tab 必传其一；不传则不过滤） */
  isTemplate?: string;
  /** 归属目录 id 精确过滤（工作台链树按目录拉链路用；「未归组」语义由前端拉全量自行分组） */
  directoryId?: string | number;
  /** 只看自己创建的（资源树按人隔离传 true，后端叠加 create_by 过滤，超管豁免） */
  onlyMine?: boolean;
}

/**
 * 发布引导清单条目（闭包内自有未上架物料），与后端 ChainPublishResultVo.GuideItemVo 对齐。
 */
export interface ChainPublishGuideItem {
  /** 物料类型：CHAIN＝闭包子链 / COMPONENT＝闭包组件 */
  resourceType: 'CHAIN' | 'COMPONENT';
  /** 源资源 id（链路主键 / 组件 DB 行 id；Long 超出 JS 安全整数时序列化为字符串，直接回传批量提审） */
  sourceId: string | number;
  /** 名称（引导弹窗清单展示） */
  name: string;
}

/**
 * 链路发布结果，与后端 org.dromara.databus.domain.vo.ChainPublishResultVo 对齐。
 * 发布引导（decisions §十四-6）：闭包内未上架的自有物料进 guideItems，前端弹窗确认后整批提审；
 * 他人未上架组件不阻塞发布，仅以编码提示。
 */
export interface ChainPublishResultVo {
  guideItems?: ChainPublishGuideItem[];
  /** 闭包内引用的他人未上架组件编码（仅提示，不影响发布与运行） */
  otherUnlistedComponents?: string[];
}

/**
 * 链路定时调度配置入参，与后端 org.dromara.databus.domain.bo.DatabusChainScheduleBo 对齐。
 * 保存与预览共用：保存时 chainId 由路径提供，预览只取 cronExpression + timezone。
 */
export interface ChainScheduleBo {
  /** Cron 表达式（Spring 6 段，秒在前；5 段自动补秒） */
  cronExpression: string;
  /** Cron 解释时区（空值按 Asia/Shanghai 处理） */
  timezone?: string;
  /** 启停（1启用 0停用） */
  enabled?: string;
  /** 调度入参 JSON（按链路最新 inputParams 定义校验必填） */
  inputParams?: string;
  /** 备注 */
  remark?: string;
}

/**
 * 链路定时调度配置视图对象，与后端 org.dromara.databus.domain.vo.DatabusChainScheduleVo 对齐。
 * 时间为 UTC 墙钟（后端统一 utc_timestamp），展示时只做字符串替换不做时区换算。
 */
export interface ChainScheduleVo {
  /** 主键 id */
  id?: number | string;
  /** 链路 id */
  chainId?: number | string;
  /** 链路编码 */
  chainCode?: string;
  /** Cron 表达式 */
  cronExpression?: string;
  /** Cron 解释时区 */
  timezone?: string;
  /** 启停（1启用 0停用） */
  enabled?: string;
  /** 错过策略（本期只支持 SKIP） */
  misfirePolicy?: string;
  /** 调度入参 JSON */
  inputParams?: string;
  /** 下次计划触发时间（UTC 墙钟） */
  nextFireTime?: string;
  /** 上次计划触发时间（UTC 墙钟） */
  lastFireTime?: string;
  /** 上次实际开始执行时间（UTC 墙钟） */
  lastStartTime?: string;
  /** 上次执行记录 id（OFF 档为空） */
  lastRecordId?: number | string | null;
  /** 上次触发结果（RUNNING/SUCCESS/FAILED/SKIPPED_*） */
  lastResult?: string;
  /** 版本号（保存时乐观锁） */
  version?: number;
  /** 备注 */
  remark?: string;
  /** 创建时间 */
  createTime?: string;
  /** 更新时间 */
  updateTime?: string;
}

/**
 * 链路管理页顶部统计块，与后端 org.dromara.databus.domain.vo.ChainStatsVo 对齐。
 * 分页 list 无法前端聚合准确计数，故后端补轻量统计接口。
 */
export interface ChainStatsVo {
  /** 总链路数 */
  total?: number;
  /** 待发布草稿数（status=DRAFT） */
  draft?: number;
  /** 运行中已发布数（status=ENABLED） */
  published?: number;
  /** 已下线数（status=DISABLED） */
  offline?: number;
}
