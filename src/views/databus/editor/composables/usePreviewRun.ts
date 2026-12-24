import { computed, ref } from 'vue';
import type { Ref } from 'vue';
import { ElMessage } from 'element-plus';
import { previewRun as previewRunApi } from '@/api/databus/el';
import type { NodeStep, PreviewRunVo } from '@/api/databus/el/types';
import type { ChainInputParam, ChainVariable } from '@/api/databus/chain/types';
import { executeChain } from '@/api/databus/execution';
import type { DatabusExecutionResult } from '@/api/databus/execution/types';
import { buildDefaultsJson, getPathValue } from '../input-params';
import { getDef } from '../cmp-defs';
import { DATABUS_CHAIN_DEF_TYPE } from '@/constants/databus-chain';
import type { ElNode, ElTreeModel } from './useElTreeModel';
import { flattenInputSugar } from './inputSugar';

/**
 * 运行入口：按当前画布生成 EL → 校验 → 执行。
 * - 链路未发布：走试运行，结果只回前端、不写执行记录历史；
 * - 链路已发布：走正式执行，按链路档位落一条执行记录。
 * 两种模式对用户是同一个按钮，不额外区分；分支只在这里按链路状态收一处。
 */
export interface PreviewRunPayload {
  result: PreviewRunVo;
  /** 步骤标题快照（tag → 组件名），供结果 tab 脱离画布模型树独立渲染 */
  titleByTag: Record<string, string>;
  /** 本次实际发出的入参文本：结果页要回答「我给了它什么」，出参之外必须有入参 */
  requestJson: string;
}

export interface PreviewRunStore {
  treeModel: ElTreeModel;
  inputParams: Ref<ChainInputParam[]>;
  /** 变量清单（试运行按清单做声明式绑定与 INPUT 必填校验） */
  variables?: Ref<ChainVariable[]>;
  ensureCanvasHasNodes: () => boolean;
  ensureDataSpacesValid: () => boolean;
  /** 草稿预览链路：草稿行主键，随请求下发（后端临时注册、跑完摘除） */
  draftComponentId?: Ref<number | string | null>;
  /** 已发布链路 id：有值时走正式执行（落记录），为空时走画布试运行 */
  publishedChainId?: Ref<number | string | null>;
  /** 正式执行结果落点（宿主写入运行终端/结果 tab） */
  onChainResult?: (result: DatabusExecutionResult) => void;
  /** 结果落点：工作台宿主交终端 + 结果 tab；不传则保留结果弹窗（独立编辑器窗口无终端） */
  onResult?: (payload: PreviewRunPayload) => void;
}

export function usePreviewRun(store: PreviewRunStore) {
  const {
    treeModel,
    inputParams,
    variables,
    ensureCanvasHasNodes,
    ensureDataSpacesValid,
    draftComponentId,
    publishedChainId,
    onChainResult,
    onResult
  } = store;

  const previewVisible = ref(false);
  const previewRunning = ref(false);
  const previewRequest = ref('{}');
  const previewResultVisible = ref(false);
  const previewResult = ref<PreviewRunVo | null>(null);

  /** 打开试运行入参浮层：画布非空且数据空间名合法 */
  function openPreview() {
    // 冒泡贴着浮钮：再点一次浮钮就是收起，不重算默认值覆盖用户已改的入参
    if (previewVisible.value) {
      previewVisible.value = false;
      return;
    }
    if (!ensureCanvasHasNodes()) return;
    if (!ensureDataSpacesValid()) return;
    previewResult.value = null;
    // 每次打开按登记表默认值重新生成（重开重置）；无登记条目时为 {}
    previewRequest.value = JSON.stringify(buildDefaultsJson(inputParams.value), null, 2);
    previewVisible.value = true;
  }

  async function runPreview() {
    // 入参必须是合法 JSON（空文本按 {} 处理），顺手格式化回写
    let parsed: unknown;
    try {
      parsed = JSON.parse(previewRequest.value.trim() || '{}');
    } catch {
      ElMessage.error('入参不是合法 JSON，请检查后再执行');
      return;
    }
    previewRequest.value = JSON.stringify(parsed, null, 2);

    // 必填即时拦截：在最终入参上按必填路径取值，取不到/空字符串不发请求（后端另有复核）
    const missing = inputParams.value
      .filter(p => p.required && p.path)
      .find(p => {
        const value = getPathValue(parsed, p.path!);
        return value === undefined || value === null
          || (typeof value === 'string' && value.length === 0)
          || (Array.isArray(value) && value.length === 0);
      });
    if (missing) {
      // 文件类入参空着时，用户看不懂 JsonPath：直说「上传文件」
      const isFile = missing.type === 'file' || missing.type === 'files';
      ElMessage.error(
        isFile ? '请先上传必填文件，再点运行' : `缺少必填入参：${missing.path}`
      );
      return;
    }

    // 变量清单口径：INPUT 来源的必填变量按名字取入参 JSON 顶层键（后端另有复核）
    const varList = variables?.value ?? [];
    if (varList.length > 0) {
      const data = (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>;
      const missingVar = varList.find(v => {
        if (v.source !== 'INPUT' || !v.required || !v.name) return false;
        const value = data[v.name];
        return value === undefined || value === null
          || (typeof value === 'string' && value.length === 0)
          || (Array.isArray(value) && value.length === 0);
      });
      if (missingVar) {
        ElMessage.error(`缺少必填变量：${missingVar.name}`);
        return;
      }
    }

    // 已发布链路走正式执行：跑已发布版本、按档位落记录；未发布仍跑当前画布、不落库
    const publishedId = publishedChainId?.value ?? null;
    if (publishedId != null) {
      previewRunning.value = true;
      try {
        const { data } = await executeChain({
          chainId: publishedId,
          requestJson: previewRequest.value
        });
        previewVisible.value = false;
        if (!data) {
          ElMessage.error('执行接口无返回');
          return;
        }
        onChainResult?.(data);
      } finally {
        previewRunning.value = false;
      }
      return;
    }

    if (!ensureDataSpacesValid()) {
      previewVisible.value = false;
      return;
    }
    const rawProperty = treeModel.toCmpProperty();
    if (!rawProperty) {
      ElMessage.warning('画布上还没有真实组件');
      return;
    }
    // $.input 只在编辑态存在：试运行前同样拍平为直接前驱节点引用，禁用边界处拦截
    const flattened = flattenInputSugar(rawProperty);
    if (flattened.errors.length) {
      ElMessage.error(flattened.errors.join('；'));
      return;
    }
    previewRunning.value = true;
    try {
      const { data } = await previewRunApi({
        jsonEl: flattened.tree,
        requestJson: previewRequest.value,
        variables: variables?.value ?? [],
        draftComponentId: draftComponentId?.value ?? null
      });
      previewVisible.value = false;
      if (!data) {
        ElMessage.error('运行接口无返回');
        return;
      }
      if (onResult) {
        onResult({
          result: data,
          titleByTag: snapshotStepTitles(),
          requestJson: previewRequest.value
        });
        return;
      }
      previewResult.value = data;
      previewResultVisible.value = true;
    } finally {
      previewRunning.value = false;
    }
  }

  /** 结果弹窗点「再跑一次」：关结果窗、重开入参浮层（入参保留用户上次修改） */
  function reopenPreview() {
    previewResultVisible.value = false;
    previewVisible.value = true;
  }

  /**
   * 画布业务叶子按数据空间名（tag）索引：tag → {组件注册名, 解析后的 cfg}。
   * 后端 NodeStep.title 只透传用户正本（未填为 null），步骤表再用当前画布 cfg 推断默认。
   */
  const leafCfgByTag = computed(() => {
    const map = new Map<string, { code: string; cfg: unknown }>();
    const walk = (n: ElNode | null | undefined) => {
      if (!n) return;
      if (n.type === DATABUS_CHAIN_DEF_TYPE) {
        if (n.tag) map.set(n.tag, { code: DATABUS_CHAIN_DEF_TYPE, cfg: {} });
      } else if (n.componentCode) {
        let cfg: unknown = {};
        if (n.data) {
          try {
            cfg = JSON.parse(n.data);
          } catch {
            cfg = {};
          }
        }
        if (n.cmpId) map.set(n.cmpId, { code: n.componentCode, cfg });
      }
      walk(n.condition);
      n.children?.forEach(walk);
    };
    walk(treeModel.root.value);
    return map;
  });

  /** 步骤表「节点标题」列：用户正本（后端透传）优先，未填退组件 label */
  function stepTitle(row: NodeStep): string {
    if (row.title?.trim()) {
      return row.title;
    }
    const leaf = row.tag ? leafCfgByTag.value.get(row.tag) : undefined;
    const def = getDef(leaf?.code ?? row.nodeId ?? '');
    return def?.label ?? '';
  }

  /** 结果离画布时的标题快照：结果 tab 只认这次运行时的组件名 */
  function snapshotStepTitles(): Record<string, string> {
    const map: Record<string, string> = {};
    leafCfgByTag.value.forEach((leaf, tag) => {
      const label = getDef(leaf.code)?.label;
      if (label) {
        map[tag] = label;
      }
    });
    return map;
  }

  return {
    previewVisible,
    previewRunning,
    previewRequest,
    previewResultVisible,
    previewResult,
    openPreview,
    runPreview,
    reopenPreview,
    stepTitle,
    snapshotStepTitles
  };
}
