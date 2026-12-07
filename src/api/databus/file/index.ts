import type { AxiosPromise } from '@/utils/api-types';
import { getToken } from '@/utils/auth';
import request from '@/utils/request';
import { saveBlob } from '@/utils/save';
import type { DatabusFileVo } from './types';

/**
 * 上传运行文件：试运行/手动执行弹窗先拿 fileId，再把 descriptor 写进入参 JSON。
 * FormData 直传：request 对 FormData 自动去掉 Content-Type；
 * repeatSubmit 关闭，否则 FormData 会被 JSON.stringify 成 "{}" 误判重复。
 * POST /databus/file/upload
 */
export function uploadDatabusFile(file: File): AxiosPromise<DatabusFileVo> {
  const data = new FormData();
  data.append('file', file);
  return request({
    url: '/databus/file/upload',
    method: 'post',
    data,
    // 失败原因由调用方（文件卡）就地展示，避免再弹一条笼统的全局红条
    silent: true,
    headers: { repeatSubmit: false }
  });
}

/**
 * 上传限额：服务端 databus.file.max-size-mb 的唯一下发口。
 * 前端选文件后先按此预检，超限文件不发请求，避免传输层断连后只剩笼统网络错误。
 * GET /databus/file/upload-limit
 */
export function getDatabusFileUploadLimit(): AxiosPromise<number> {
  return request({
    url: '/databus/file/upload-limit',
    method: 'get',
    silent: true
  });
}

/**
 * 查询文件详情（入参 JSON 里只有 fileId，需要回填文件名/大小展示）。
 * GET /databus/file/{id}
 */
export function getDatabusFile(id: number | string): AxiosPromise<DatabusFileVo> {
  return request({
    url: '/databus/file/' + id,
    method: 'get',
    silent: true
  });
}

/**
 * 文件内容地址（<img> 直连用，如执行结果里图片产物的缩略图）。
 * 对象存储私有，由后端校验归属后转发字节；img 不能带自定义头，鉴权沿用查询参数。
 * @param id 文件主键
 */
export function buildDatabusFileContentUrl(id: number | string): string {
  const clientId = import.meta.env.VITE_APP_CLIENT_ID;
  return `${import.meta.env.VITE_APP_BASE_API}/databus/file/${id}/content?Authorization=Bearer ${getToken()}&clientid=${clientId}`;
}

/**
 * 拉文件字节给资源查看器：与下载同一内容接口，只取 Blob 交给 viewer 渲染，
 * 不落盘、不弹保存框。
 * @param id 文件主键（雪花 id 是字符串，原样透传）
 */
export async function getDatabusFileBlob(id: number | string): Promise<Blob> {
  const data = await request({
    url: `/databus/file/${id}/content`,
    method: 'get',
    responseType: 'blob'
  });
  return data as unknown as Blob;
}

/**
 * 下载文件：走 axios 正常请求拿字节，再用本地下载链路落盘，
 * 避免 `<a href>` 直连时带不上鉴权头。
 * @param id 文件主键（雪花 id 是字符串，原样透传，不要转 Number）
 * @param fileName 下载文件名
 */
export async function downloadDatabusFile(
  id: number | string,
  fileName?: string
): Promise<void> {
  saveBlob(await getDatabusFileBlob(id), fileName || `file-${id}`);
}