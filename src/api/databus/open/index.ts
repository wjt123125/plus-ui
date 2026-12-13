import type { PageResult } from '@/api/types';
import type { AxiosPromise } from '@/utils/api-types';
import request from '@/utils/request';
import type {
  OpenAppBo,
  OpenAppQuery,
  OpenAppVo,
  OpenAuditQuery,
  OpenAuditVo,
  OpenKeyVo
} from './types';

/**
 * 开放应用状态选项（与后端约定对齐：0 启用，1 停用）。
 */
export const OPEN_APP_STATUS_OPTIONS = [
  { value: '0', label: '启用', tone: 'success' as const },
  { value: '1', label: '停用', tone: 'info' as const }
];

/**
 * 调用范围选项（与后端 scopes 逗号拼接口径对齐）。
 */
export const OPEN_SCOPE_OPTIONS = [
  { value: 'upload', label: '上传文件' },
  { value: 'run', label: '执行链路' },
  { value: 'query', label: '查询状态' },
  { value: 'download', label: '下载结果' }
] as const;

/**
 * 分页查询应用
 * GET /databus/open-admin/apps/list（权限 databus:open:list）
 */
export function listOpenApp(query?: OpenAppQuery): AxiosPromise<PageResult<OpenAppVo>> {
  return request({
    url: '/databus/open-admin/apps/list',
    method: 'get',
    params: query
  });
}

/**
 * 查询应用详情
 * GET /databus/open-admin/apps/{id}（权限 databus:open:list）
 */
export function getOpenApp(id: number | string): AxiosPromise<OpenAppVo> {
  return request({
    url: '/databus/open-admin/apps/' + id,
    method: 'get'
  });
}

/**
 * 新增应用
 * POST /databus/open-admin/apps（权限 databus:open:add）
 */
export function addOpenApp(data: OpenAppBo) {
  return request({
    url: '/databus/open-admin/apps',
    method: 'post',
    data
  });
}

/**
 * 修改应用
 * PUT /databus/open-admin/apps（权限 databus:open:edit）
 */
export function updateOpenApp(data: OpenAppBo) {
  return request({
    url: '/databus/open-admin/apps',
    method: 'put',
    data
  });
}

/**
 * 删除应用（逻辑删除，同时吊销其所有密钥）
 * DELETE /databus/open-admin/apps/{id}（权限 databus:open:edit）
 */
export function delOpenApp(id: number | string) {
  return request({
    url: '/databus/open-admin/apps/' + id,
    method: 'delete'
  });
}

/**
 * 查询应用的密钥列表（不含明文）
 * GET /databus/open-admin/apps/{appId}/keys（权限 databus:open:list）
 */
export function listOpenKeys(appId: number | string): AxiosPromise<OpenKeyVo[]> {
  return request({
    url: `/databus/open-admin/apps/${appId}/keys`,
    method: 'get'
  });
}

/**
 * 签发新密钥；明文令牌只在本次响应返回，用途备注必填
 * POST /databus/open-admin/apps/{appId}/keys（权限 databus:open:key）
 */
export function createOpenKey(
  appId: number | string,
  params: { remark: string; expiresAt?: string }
): AxiosPromise<OpenKeyVo> {
  return request({
    url: `/databus/open-admin/apps/${appId}/keys`,
    method: 'post',
    params
  });
}

/**
 * 吊销密钥
 * POST /databus/open-admin/apps/keys/{keyId}/revoke（权限 databus:open:key）
 */
export function revokeOpenKey(keyId: number | string) {
  return request({
    url: `/databus/open-admin/apps/keys/${keyId}/revoke`,
    method: 'post'
  });
}

/**
 * 重新激活已吊销的密钥（已过期的密钥不允许激活）
 * POST /databus/open-admin/apps/keys/{keyId}/activate（权限 databus:open:key）
 */
export function activateOpenKey(keyId: number | string) {
  return request({
    url: `/databus/open-admin/apps/keys/${keyId}/activate`,
    method: 'post'
  });
}

/**
 * 删除密钥（逻辑删除，删除后不再出现在列表中）
 * DELETE /databus/open-admin/apps/keys/{keyId}（权限 databus:open:key）
 */
export function delOpenKey(keyId: number | string) {
  return request({
    url: `/databus/open-admin/apps/keys/${keyId}`,
    method: 'delete'
  });
}

/**
 * 分页查询调用审计
 * GET /databus/open-admin/apps/audits（权限 databus:open:list）
 */
export function listOpenAudit(query?: OpenAuditQuery): AxiosPromise<PageResult<OpenAuditVo>> {
  return request({
    url: '/databus/open-admin/apps/audits',
    method: 'get',
    params: query
  });
}
