import request from '@/utils/request';
import { AxiosPromise } from '@/utils/api-types';
import { DATABUS_MARKET_RESOURCE_TYPE_CONNECTOR } from '@/constants/databus-market';
import {
  DatabusMarketCategoryVo,
  MarketCategoryForm,
  MarketCategoryMergeForm,
  MarketInstallForm,
  DatabusMarketInstallVo,
  DatabusMarketItemVo,
  MarketPreviewVo,
  MarketPublishBatchForm,
  MarketPublishForm,
  MarketQuery,
  MarketReviewDetailVo,
  MarketReviewForm,
  ReviewScan
} from './types';

/**
 * 物料市场 API（组件 / 链路市场）。
 * 分三组：浏览（只读）/ 消费（安装侧）/ 供给（上架侧），见设计正本 §十一。
 * `/databus/market/*` 为新建层，databus_market_item / databus_market_category / databus_install 三表承载。
 */

/* ---------------- 浏览（只读） ---------------- */

/** 市场物料列表（类型 / 分类 / 搜索 / 分页；回填当前用户是否已装） */
export function listMarketItems(params: MarketQuery): AxiosPromise<{ rows: DatabusMarketItemVo[]; total: number }> {
  return request({
    url: '/databus/market/items',
    method: 'get',
    params
  });
}

/** 分类树（多级平表，前端组树） */
export function listMarketCategories(): AxiosPromise<DatabusMarketCategoryVo[]> {
  return request({
    url: '/databus/market/categories',
    method: 'get'
  });
}

/* ---------------- 分类治理（物料管理 tab「物料分类」视角） ---------------- */

/** 新增分类 */
export function addMarketCategory(data: MarketCategoryForm): AxiosPromise<string | number> {
  return request({
    url: '/databus/market/categories',
    method: 'post',
    data
  });
}

/** 改名 / 排序（适用类型创建后不再变更） */
export function updateMarketCategory(id: string | number, data: MarketCategoryForm): AxiosPromise<void> {
  return request({
    url: '/databus/market/categories/' + id,
    method: 'put',
    data
  });
}

/** 删除分类（仅限没有物料挂在它下面的分类） */
export function delMarketCategory(id: string | number): AxiosPromise<void> {
  return request({
    url: '/databus/market/categories/' + id,
    method: 'delete'
  });
}

/** 合并分类：物料整批迁到目标分类（目标为空＝未分类）后删源分类 */
export function mergeMarketCategory(id: string | number, data: MarketCategoryMergeForm): AxiosPromise<void> {
  return request({
    url: '/databus/market/categories/' + id + '/merge',
    method: 'post',
    data
  });
}

/** 物料详情 */
export function getMarketItem(id: string | number): AxiosPromise<DatabusMarketItemVo> {
  return request({
    url: '/databus/market/items/' + id,
    method: 'get'
  });
}

/* ---------------- 消费（安装侧） ---------------- */

/** 安装＝fork（落快照 + 进我目录 + 记 installedFrom） */
export function installMarketItem(id: string | number, data: MarketInstallForm): AxiosPromise<DatabusMarketInstallVo> {
  return request({
    url: `/databus/market/items/${id}/install`,
    method: 'post',
    data
  });
}

/** 卸载（删我的副本，返回被引用软提示） */
export function uninstallMarketItem(resourceId: string | number): AxiosPromise<void> {
  return request({
    url: '/databus/market/install/' + resourceId,
    method: 'delete'
  });
}

/** 我的已装列表（管理页数据源；树引用叶子第三数据源） */
export function listInstalled(): AxiosPromise<DatabusMarketInstallVo[]> {
  return request({
    url: '/databus/market/installed',
    method: 'get'
  });
}

/** 引用叶子目录归属移动（引用挂树：只更新 install.directory_id，不动源组件） */
export function moveInstallDirectory(id: string | number, directoryId: string | number | null): AxiosPromise<void> {
  return request({
    url: `/databus/market/install/${id}/directory`,
    method: 'put',
    data: { directoryId: directoryId ?? null }
  });
}

/** 我的上架列表（作者视角治理视图，含各状态） */
export function listMyMarketItems(): AxiosPromise<DatabusMarketItemVo[]> {
  return request({
    url: '/databus/market/mine',
    method: 'get'
  });
}

/** 待审核列表（治理者视角，仅 PENDING；权限 databus:market:review） */
export function listPendingMarketItems(): AxiosPromise<DatabusMarketItemVo[]> {
  return request({
    url: '/databus/market/pending',
    method: 'get'
  });
}

/** 审核详情（decisions §十四-7 嵌套审核：主体 item + 闭包依赖状态树 + P1 内容预览；权限 databus:market:review） */
export function getMarketReviewDetail(id: string | number): AxiosPromise<MarketReviewDetailVo> {
  return request({
    url: `/databus/market/items/${id}/review-detail`,
    method: 'get'
  });
}

/** 实现预览（2026-10-24 装前可看）：组件＝脚本与契约、链路＝节点清单；仅 ONLINE 物料返回 */
export function getMarketPreview(id: string | number): AxiosPromise<MarketPreviewVo> {
  return request({
    url: `/databus/market/items/${id}/preview`,
    method: 'get'
  });
}

/* ---------------- 供给（上架侧） ---------------- */

/** 提交上架（进待审）；data＝新物料行 id，供前端定位并高亮刚提交的项 */
export function publishMarket(data: MarketPublishForm): AxiosPromise<number> {
  return request({
    url: '/databus/market/publish',
    method: 'post',
    data
  });
}

/** 连接器包上架（上传即提交）：zip 与上架元数据一起提交，落包 + 建 def + 建市场物料进待审；data＝新物料行 id */
export function publishConnector(
  file: File,
  meta: Omit<MarketPublishForm, 'resourceType' | 'sourceId'>
): AxiosPromise<number> {
  const data = new FormData();
  data.append('file', file);
  // meta 走 JSON 分片（后端 @RequestPart），sourceId 由服务端落包后回填
  data.append('meta', new Blob([JSON.stringify({ resourceType: DATABUS_MARKET_RESOURCE_TYPE_CONNECTOR, ...meta })], { type: 'application/json' }), 'meta.json');
  return request({
    url: '/databus/market/publish/connector',
    method: 'post',
    data
  });
}

/** 上架预检（只读，不写库不改状态）：返回扫描结论与命中明细 */
export function precheckMarket(data: MarketPublishForm): AxiosPromise<ReviewScan> {
  return request({
    url: '/databus/market/publish/precheck',
    method: 'post',
    data
  });
}

/** 批量提审（decisions §十四-6 发布引导确认后整批提交；整批 all-or-nothing，任一项校验失败整批回滚） */
export function publishMarketBatch(data: MarketPublishBatchForm): AxiosPromise<void> {
  return request({
    url: '/databus/market/publish/batch',
    method: 'post',
    data
  });
}

/** 下架 */
export function unpublishMarketItem(id: string | number): AxiosPromise<void> {
  return request({
    url: `/databus/market/items/${id}/unpublish`,
    method: 'post'
  });
}

/** 审核（通过 / 驳回；后期 AI 介入） */
export function reviewMarketItem(id: string | number, data: MarketReviewForm): AxiosPromise<void> {
  return request({
    url: `/databus/market/items/${id}/review`,
    method: 'post',
    data
  });
}

/** 删市场原件（作者主权；与卸载是两个不同操作） */
export function delMarketItem(id: string | number): AxiosPromise<void> {
  return request({
    url: '/databus/market/items/' + id,
    method: 'delete'
  });
}
