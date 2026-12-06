import type { AxiosPromise } from '@/utils/api-types';
import request from '@/utils/request';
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
    headers: { repeatSubmit: false }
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