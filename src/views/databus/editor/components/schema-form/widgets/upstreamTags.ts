import { inject, computed, type ComputedRef, type InjectionKey } from 'vue';

/**
 * 当前编辑节点可见的上游数据空间名（Prompt 变量插入等通用控件消费）。
 * 由属性面板外壳 provide；控件在面板外使用（如物料预览）时注入默认空列表，不报错。
 */
export const UPSTREAM_TAGS_KEY: InjectionKey<ComputedRef<string[]>> = Symbol('databus:upstream-tags');

export function useUpstreamTags(): ComputedRef<string[]> {
  return inject(UPSTREAM_TAGS_KEY, computed(() => []));
}