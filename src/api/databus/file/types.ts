/**
 * 运行文件信息，与后端 org.dromara.databus.domain.vo.DatabusFileVo 对齐。
 * descriptor 可直接写入链路入参 JSON：{"$file":"<id>"}。
 */
export interface DatabusFileVo {
  /** 文件主键（Long 超出 JS 安全整数时后端序列化为字符串） */
  id?: number | string;
  /** 原始文件名 */
  fileName?: string;
  /** MIME 类型 */
  mimeType?: string;
  /** 文件大小（字节） */
  fileSize?: number | string;
  /** 内容 sha256 */
  sha256?: string;
  /** 来源：UPLOAD / AGENT / EXECUTION / EXTERNAL */
  source?: string;
  /** 状态：READY / QUARANTINED / DELETED */
  status?: string;
  /** 回收时间 */
  expireTime?: string;
  /** 上下文引用描述符 {"$file":"<id>"} */
  descriptor?: { $file: string };
}