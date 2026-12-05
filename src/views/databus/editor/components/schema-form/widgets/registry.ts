import type { Component } from 'vue';
import PromptEditor from './PromptEditor.vue';
import SchemaBuilder from './SchemaBuilder.vue';

/**
 * 自定义控件注册表：{@code PropSchema.ui.widgetKey} → 组件。
 * <p>
 * 组件契约：props {@code field: PropSchema} + {@code modelValue?: unknown}，
 * emit {@code update:modelValue}；控件自身不落盘，由 schema 表单统一写回。
 * 后端下发未注册的 key 时降级为普通文本输入，不白屏。
 */
const WIDGETS: Record<string, Component> = {
  promptEditor: PromptEditor,
  schemaBuilder: SchemaBuilder
};

export function resolveWidget(key?: string | null): Component | undefined {
  if (!key) return undefined;
  return WIDGETS[key];
}