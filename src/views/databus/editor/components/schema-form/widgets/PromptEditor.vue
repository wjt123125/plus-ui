<!--
  Prompt 编辑器（schema 自定义控件 widgetKey=promptEditor）：
  多行文本 + 「插入变量」浮层（内置变量 / 上游数据空间），变量插入到当前光标处。
  受控组件：值由 schema 表单模型经 modelValue 传入，改动向上 emit，不自行保存。
-->
<template>
  <div class="prompt-editor">
    <div class="prompt-editor__head">
      <el-popover placement="bottom-end" :width="260" trigger="click">
        <template #reference>
          <el-button link type="primary" size="small">插入变量</el-button>
        </template>
        <div class="prompt-editor__vars">
          <el-input v-model="keyword" size="small" placeholder="搜索变量 / 路径" clearable />
          <div class="prompt-editor__var-group">内置变量</div>
          <button
            v-for="v in filteredBuiltin"
            :key="v.token"
            type="button"
            class="prompt-editor__var-item"
            @click="insertVariable(v.token)"
          >
            {{ v.label }}
          </button>
          <template v-if="filteredFields.length">
            <div class="prompt-editor__var-group">上游节点</div>
            <button
              v-for="item in filteredFields"
              :key="item.token"
              type="button"
              class="prompt-editor__var-item"
              :title="item.description"
              @click="insertVariable(item.token)"
            >
              {{ item.label }}
            </button>
          </template>
          <div class="prompt-editor__var-hint">也可直接在文本里手写 &#123;&#123; $.nodes.&lt;节点&gt;.&lt;字段&gt; &#125;&#125;</div>
        </div>
      </el-popover>
    </div>
    <el-input
      ref="textRef"
      :model-value="text"
      type="textarea"
      :rows="4"
      spellcheck="false"
      class="prompt-editor__input"
      :placeholder="field.placeholder ?? undefined"
      @update:model-value="onInput"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElButton, ElInput, ElPopover } from 'element-plus';
import type { PropSchema } from '@/api/databus/component/types';
import { useDataSources } from './dataSources';

defineOptions({ name: 'PromptEditor' });

const props = defineProps<{
  field: PropSchema;
  modelValue?: unknown;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: unknown): void;
}>();

const BUILTIN_VARS = [
  { label: '_executionId 执行 ID', token: '{{ _executionId }}' },
  { label: '_nodeId 节点 ID', token: '{{ _nodeId }}' },
  { label: '_chainCode 链路编码', token: '{{ _chainCode }}' },
  { label: '_now 当前时间', token: '{{ _now }}' }
];

const keyword = ref('');
const textRef = ref<{ textarea?: HTMLTextAreaElement } | null>(null);
const dataSources = useDataSources();

const text = computed(() => (typeof props.modelValue === 'string' ? props.modelValue : ''));

const filteredBuiltin = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return kw ? BUILTIN_VARS.filter((v) => v.label.toLowerCase().includes(kw)) : BUILTIN_VARS;
});

const filteredFields = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  const items: { label: string; description: string; token: string }[] = [];
  for (const node of dataSources.value.nodes) {
    for (const field of node.outputs) {
      const label = field.description ? `${node.tag}.${field.name} · ${field.description}` : `${node.tag}.${field.name}`;
      if (kw && !label.toLowerCase().includes(kw)) continue;
      items.push({
        label,
        description: field.description ?? '',
        token: `{{ $.nodes.${node.tag}.${field.name} }}`
      });
    }
  }
  return items;
});

function onInput(value: string) {
  emit('update:modelValue', value);
}

/** 插入到光标处；取不到 textarea 实例时退化为追加到末尾 */
function insertVariable(token: string) {
  const el = textRef.value?.textarea;
  const current = text.value;
  if (!el) {
    emit('update:modelValue', current + token);
    return;
  }
  const start = el.selectionStart ?? current.length;
  const end = el.selectionEnd ?? start;
  emit('update:modelValue', current.slice(0, start) + token + current.slice(end));
  requestAnimationFrame(() => {
    el.focus();
    const pos = start + token.length;
    el.selectionStart = el.selectionEnd = pos;
  });
}
</script>

<style scoped>
.prompt-editor {
  width: 100%;
}

.prompt-editor__head {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 2px;
}

.prompt-editor__input :deep(textarea) {
  font-family: var(--el-font-family-mono, Consolas, Monaco, monospace);
  font-size: 12px;
}

.prompt-editor__vars {
  max-height: 280px;
  overflow-y: auto;
}

.prompt-editor__var-group {
  margin: 8px 0 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.prompt-editor__var-item {
  display: block;
  width: 100%;
  padding: 5px 8px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 6px;
}

.prompt-editor__var-item:hover {
  background: var(--el-fill-color-light);
}

.prompt-editor__var-hint {
  margin-top: 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
</style>