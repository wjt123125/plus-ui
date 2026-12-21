import type { AxiosPromise } from '@/utils/api-types';
import request from '@/utils/request';
import type {
  CmpProperty,
  DebugInputVo,
  DebugRecordsVo,
  DebugRunBo,
  ELInfo,
  PreviewRunBo,
  PreviewRunVo
} from './types';

/**
 * 画布 JSON 转 LiteFlow EL 表达式
 * @param data 画布组件树
 */
export const generateEl = (data: CmpProperty): AxiosPromise<ELInfo> => {
  return request({
    url: '/databus/el/generate',
    method: 'post',
    data
  });
};

/**
 * 试运行：画布 JSON → 生成 EL → 校验 → 按 EL 真执行（不写执行记录历史）。
 * 后端无论成败都返回 200，结果以 PreviewRunVo.executed/success/errorMessage 区分。
 */
export const previewRun = (data: PreviewRunBo): AxiosPromise<PreviewRunVo> => {
  return request({
    url: '/databus/editor/preview-run',
    method: 'post',
    data
  });
};

/**
 * 局部调试：查询可挑选的 FULL 档历史执行记录。
 */
export const listDebugRecords = (chainId: number | string): AxiosPromise<DebugRecordsVo> => {
  return request({
    url: '/databus/editor/debug-records',
    method: 'get',
    params: { chainId }
  });
};

/**
 * 局部调试：读取所选历史记录中指定节点的输入上下文快照。
 */
export const getDebugInput = (params: {
  chainId: number | string;
  recordId: number | string;
  tag: string;
}): AxiosPromise<DebugInputVo> => {
  return request({
    url: '/databus/editor/debug-input',
    method: 'get',
    params
  });
};

/**
 * 局部调试：按画布当前配置只执行选中节点或连续段，上游输入取所选 FULL 档历史记录。
 */
export const debugRun = (data: DebugRunBo): AxiosPromise<PreviewRunVo> => {
  return request({
    url: '/databus/editor/debug-run',
    method: 'post',
    data
  });
};
