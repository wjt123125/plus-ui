/**
 * 数据总线开放应用相关类型，与后端 org.dromara.databus.domain.{bo,vo} 的 Open* 系列对齐。
 * 应用 CRUD + 密钥签发/吊销 + 调用审计（只读）。
 */

/** 应用状态（与后端约定对齐）：0 启用，1 停用 */
export type OpenAppStatus = '0' | '1';

/** 密钥状态：0 有效，1 已吊销 */
export type OpenKeyStatus = '0' | '1';

/** 鉴权方式：API_KEY 头带令牌；HMAC 额外签名（后端预留） */
export type OpenAuthType = 'API_KEY' | 'HMAC';

/** 调用范围（scopes 逗号分隔；空表示全部） */
export type OpenScope = 'upload' | 'run' | 'query' | 'download';

/**
 * 开放应用 VO，与后端 OpenAppVo 对齐。
 */
export interface OpenAppVo {
  /** 主键 id */
  id?: number | string;
  /** 应用编码（外部系统标识，唯一） */
  appCode: string;
  /** 应用名称 */
  appName: string;
  /** 允许执行的链路编码，逗号分隔；空或 * 不限制 */
  allowedChains?: string | null;
  /** 授权范围 upload,run,query,download；空表示全部 */
  scopes?: string | null;
  /** 每密钥每分钟请求上限 */
  rateLimit?: number | null;
  /** IP 白名单，逗号分隔 */
  ipAllowlist?: string | null;
  /** 鉴权方式 */
  authType?: OpenAuthType | null;
  /** 状态 */
  status?: OpenAppStatus | null;
  /** 备注 */
  remark?: string | null;
  /** 创建时间 */
  createTime?: string;
}

/**
 * 开放应用维护入参，与后端 OpenAppBo 对齐。
 */
export interface OpenAppBo {
  id?: number | string;
  appCode: string;
  appName: string;
  allowedChains?: string | null;
  scopes?: string | null;
  rateLimit?: number | null;
  ipAllowlist?: string | null;
  authType?: OpenAuthType | null;
  status?: OpenAppStatus | null;
  remark?: string | null;
}

/**
 * 应用列表查询条件。
 */
export interface OpenAppQuery extends PageQuery {
  /** 应用编码（后端模糊匹配） */
  appCode?: string;
  /** 应用名称（后端模糊匹配） */
  appName?: string;
  /** 状态（精确匹配） */
  status?: string;
}

/**
 * 开放密钥 VO，与后端 OpenKeyVo 对齐。
 * token 仅在签发响应里出现一次，之后只有 keyPrefix。
 */
export interface OpenKeyVo {
  id: number | string;
  appId: number | string;
  /** 令牌前缀（dbk_{keyId}），用于对账 */
  keyPrefix: string;
  /** 明文令牌，仅签发响应携带 */
  token?: string;
  status: OpenKeyStatus;
  /** 过期时间，空表示长期 */
  expiresAt?: string | null;
  /** 最近使用时间 */
  lastUsedAt?: string | null;
  createTime?: string;
  /** 用途备注（签发时必填，列表用它区分是谁在用） */
  remark?: string | null;
}

/**
 * 调用审计 VO，与后端 OpenAuditVo 对齐（只读）。
 * 鉴权失败时 appId / keyId 为空。
 */
export interface OpenAuditVo {
  id: number | string;
  /** 请求 id，与响应头 X-Request-Id 同值 */
  requestId?: string | null;
  appId?: number | string | null;
  keyId?: number | string | null;
  method?: string | null;
  path?: string | null;
  /** HTTP 状态码 */
  status?: number | null;
  /** 耗时毫秒 */
  latency?: number | null;
  ip?: string | null;
  errorMsg?: string | null;
  createTime?: string;
}

/**
 * 审计列表查询条件。
 */
export interface OpenAuditQuery extends PageQuery {
  /** 应用 id */
  appId?: number | string;
  /** HTTP 方法 */
  method?: string;
  /** HTTP 状态码 */
  status?: number;
}
