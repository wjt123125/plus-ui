<!--
  输出 Schema 编辑器（schema 自定义控件 widgetKey=schemaBuilder）：
  字段表 / JSON Schema / 示例推断 三视图，产出 JSON Schema 文本。
  受控组件：值由 schema 表单模型经 modelValue 传入（JSON 文本字符串），改动向上 emit。
  约束与运行时校验一致：根必须是 object、最多两层、object 需声明 additionalProperties。
-->
<template>
  <div class="schema-builder">
    <DbSeg
      :options="SCHEMA_VIEW_OPTIONS"
      :model-value="view"
      class="schema-builder__tabs"
      @change="onViewChange"
    />

    <!-- 字段表（最多两层） -->
    <div v-if="view === 'fields'" class="schema-builder__fields">
      <div class="schema-builder__fields-head">
        <span>字段</span><span>类型</span><span>必填</span><span>说明</span><span />
      </div>
      <template v-for="(f, i) in rootFields" :key="f._key">
        <div class="schema-builder__field-row">
          <el-input v-model="f.name" size="small" placeholder="字段名" @change="syncFromFields" />
          <el-select v-model="f.type" size="small" @change="onRootTypeChange(f)">
            <el-option v-for="t in ROOT_TYPES" :key="t.value" :label="t.label" :value="t.value" />
          </el-select>
          <el-checkbox v-model="f.required" @change="syncFromFields" />
          <el-input v-model="f.description" size="small" placeholder="可选" @change="syncFromFields" />
          <el-button link type="danger" size="small" @click="removeField(rootFields, i)">删</el-button>
        </div>
        <template v-if="f.type === 'object' || f.type === 'array-object'">
          <div
            v-for="(c, ci) in f.children"
            :key="c._key"
            class="schema-builder__field-row schema-builder__field-row--child"
          >
            <el-input v-model="c.name" size="small" placeholder="子字段" @change="syncFromFields" />
            <el-select v-model="c.type" size="small" @change="syncFromFields">
              <el-option v-for="t in LEAF_TYPES" :key="t.value" :label="t.label" :value="t.value" />
            </el-select>
            <el-checkbox v-model="c.required" @change="syncFromFields" />
            <el-input v-model="c.description" size="small" placeholder="可选" @change="syncFromFields" />
            <el-button link type="danger" size="small" @click="removeField(f.children, ci)">删</el-button>
          </div>
          <div class="schema-builder__actions">
            <el-button link type="primary" size="small" @click="addChildField(f)">+ 子字段</el-button>
            <el-tooltip content="Schema 最多两层，第三层请拆成下一个节点" placement="top">
              <span>
                <el-button link size="small" disabled>+ 第三层</el-button>
              </span>
            </el-tooltip>
            <span class="schema-builder__hint">最多两层，再深请拆成两个节点</span>
          </div>
        </template>
      </template>
      <div class="schema-builder__actions">
        <el-button link type="primary" size="small" @click="addRootField">+ 添加字段</el-button>
        <span v-if="error" class="schema-builder__error">{{ error }}</span>
      </div>
    </div>

    <!-- Schema 文本 -->
    <div v-else-if="view === 'schema'" class="schema-builder__text">
      <el-input
        v-model="schemaText"
        type="textarea"
        :rows="10"
        spellcheck="false"
        class="schema-builder__mono"
        placeholder='{"type":"object","additionalProperties":false,"properties":{}}'
      />
      <div class="schema-builder__actions">
        <el-button size="small" type="primary" @click="applySchemaText">应用 Schema</el-button>
        <span v-if="error" class="schema-builder__error">{{ error }}</span>
      </div>
    </div>

    <!-- 示例推断 -->
    <div v-else class="schema-builder__text">
      <el-input
        v-model="sampleJson"
        type="textarea"
        :rows="8"
        spellcheck="false"
        class="schema-builder__mono"
        placeholder='{"title":"示例","tags":["a","b"],"meta":{"score":0.9}}'
      />
      <div class="schema-builder__actions">
        <el-button size="small" type="primary" @click="inferFromSample">按示例推断</el-button>
        <span class="schema-builder__hint">对象/数组对象最多展开两层，更深的字段按字符串处理</span>
        <span v-if="error" class="schema-builder__error">{{ error }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  ElButton,
  ElCheckbox,
  ElInput,
  ElOption,
  ElSelect,
  ElTooltip
} from 'element-plus';
import type { PropSchema } from '@/api/databus/component/types';
import DbSeg from '@/views/databus/workspace/components/DbSeg.vue';

defineOptions({ name: 'SchemaBuilder' });

const props = defineProps<{
  field: PropSchema;
  modelValue?: unknown;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: unknown): void;
}>();

const ROOT_TYPES = [
  { label: '文本', value: 'string' },
  { label: '数字', value: 'number' },
  { label: '整数', value: 'integer' },
  { label: '布尔', value: 'boolean' },
  { label: '字符串数组', value: 'array' },
  { label: '对象', value: 'object' },
  { label: '对象数组', value: 'array-object' }
];
const LEAF_TYPES = [
  { label: '文本', value: 'string' },
  { label: '数字', value: 'number' },
  { label: '整数', value: 'integer' },
  { label: '布尔', value: 'boolean' },
  { label: '字符串数组', value: 'array' }
];
/** 视图切换仅本地生效，不落盘 */
const SCHEMA_VIEW_OPTIONS = [
  { label: '字段表', value: 'fields' },
  { label: 'JSON Schema', value: 'schema' },
  { label: '示例推断', value: 'example' }
];

interface FieldRow {
  _key: number;
  name: string;
  type: string;
  required: boolean;
  description: string;
  children?: FieldRow[];
}

let fieldSeq = 0;
const nextKey = () => ++fieldSeq;

const view = ref<'fields' | 'schema' | 'example'>('fields');
const schemaText = ref(defaultSchema());
const rootFields = ref<FieldRow[]>([]);
const sampleJson = ref('');
const error = ref('');

watch(
  () => props.modelValue,
  (value) => {
    const text = typeof value === 'string' ? value : '';
    schemaText.value = text || defaultSchema();
    rootFields.value = parseSchemaToFields(schemaText.value);
    error.value = '';
  },
  { immediate: true }
);

function defaultSchema(): string {
  return JSON.stringify({
    type: 'object',
    additionalProperties: false,
    properties: {},
    required: []
  });
}

function emitText(text: string) {
  emit('update:modelValue', text);
}

function onViewChange(v: string | number) {
  view.value = v === 'schema' ? 'schema' : v === 'example' ? 'example' : 'fields';
}

/* ------------------------------ Schema 字段表 ------------------------------ */

function parseSchemaToFields(text: string): FieldRow[] {
  try {
    return schemaToRows(JSON.parse(text));
  } catch {
    return [];
  }
}

function schemaToRows(schema: any): FieldRow[] {
  if (!schema || typeof schema !== 'object') return [];
  const required: string[] = Array.isArray(schema.required) ? schema.required : [];
  const properties = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
  return Object.entries(properties).map(([name, p]: [string, any]) => {
    const row: FieldRow = {
      _key: nextKey(),
      name,
      type: p?.type ?? 'string',
      required: required.includes(name),
      description: typeof p?.description === 'string' ? p.description : ''
    };
    if (p?.type === 'array' && p?.items?.type === 'object') {
      row.type = 'array-object';
      row.children = objectToChildren(p.items);
    } else if (p?.type === 'object') {
      row.children = objectToChildren(p);
    }
    return row;
  });
}

function objectToChildren(obj: any): FieldRow[] {
  const required: string[] = Array.isArray(obj?.required) ? obj.required : [];
  const properties = obj?.properties && typeof obj.properties === 'object' ? obj.properties : {};
  return Object.entries(properties).map(([name, p]: [string, any]) => ({
    _key: nextKey(),
    name,
    type: p?.type === 'array' ? 'array' : p?.type ?? 'string',
    required: required.includes(name),
    description: typeof p?.description === 'string' ? p.description : ''
  }));
}

function onRootTypeChange(f: FieldRow) {
  if (f.type === 'object' || f.type === 'array-object') {
    if (!f.children?.length) f.children = [];
  } else {
    f.children = undefined;
  }
  syncFromFields();
}

function addRootField() {
  rootFields.value.push({
    _key: nextKey(),
    name: `field${rootFields.value.length + 1}`,
    type: 'string',
    required: false,
    description: ''
  });
  syncFromFields();
}

function addChildField(f: FieldRow) {
  if (!f.children) f.children = [];
  f.children.push({
    _key: nextKey(),
    name: `child${f.children.length + 1}`,
    type: 'string',
    required: false,
    description: ''
  });
  syncFromFields();
}

function removeField(list: FieldRow[] | undefined, index: number) {
  list?.splice(index, 1);
  syncFromFields();
}

function syncFromFields() {
  error.value = '';
  const names = new Set<string>();
  for (const f of rootFields.value) {
    if (!f.name.trim()) {
      error.value = '字段名不能为空';
      return;
    }
    if (names.has(f.name)) {
      error.value = `字段名重复：${f.name}`;
      return;
    }
    names.add(f.name);
  }
  schemaText.value = JSON.stringify(buildSchema(rootFields.value), null, 2);
  emitText(schemaText.value);
}

function buildSchema(fields: FieldRow[]) {
  const properties: Record<string, any> = {};
  const required: string[] = [];
  for (const f of fields) {
    const name = f.name.trim();
    if (!name) continue;
    if (f.required) required.push(name);
    if (f.type === 'object') {
      properties[name] = buildNestedObject(f);
    } else if (f.type === 'array-object') {
      properties[name] = { type: 'array', items: buildNestedObject(f) };
    } else if (f.type === 'array') {
      properties[name] = { type: 'array', items: { type: 'string' } };
    } else {
      properties[name] = leafProp(f);
    }
  }
  return { type: 'object', additionalProperties: false, properties, required };
}

function buildNestedObject(f: FieldRow) {
  const properties: Record<string, any> = {};
  const required: string[] = [];
  for (const c of f.children ?? []) {
    const name = c.name.trim();
    if (!name) continue;
    if (c.required) required.push(name);
    properties[name] = c.type === 'array' ? { type: 'array', items: { type: 'string' } } : leafProp(c);
  }
  return { type: 'object', additionalProperties: false, properties, required };
}

function leafProp(f: FieldRow) {
  const prop: Record<string, any> = { type: f.type || 'string' };
  if (f.description?.trim()) prop.description = f.description.trim();
  return prop;
}

function applySchemaText() {
  error.value = '';
  try {
    const schema = JSON.parse(schemaText.value);
    if (!schema || schema.type !== 'object') {
      error.value = '根必须是 object';
      return;
    }
    const problems: string[] = [];
    checkDepth(schema, 0, problems);
    if (problems.length) {
      error.value = problems[0];
      return;
    }
    rootFields.value = schemaToRows(schema);
    schemaText.value = JSON.stringify(schema, null, 2);
    emitText(schemaText.value);
  } catch (e: any) {
    error.value = `不是合法 JSON：${e?.message ?? ''}`;
  }
}

/** 只允许两层（根 object + 一层子字段）；第三层报错 */
function checkDepth(node: any, depth: number, problems: string[]) {
  if (!node || typeof node !== 'object') return;
  if (depth > 2) {
    problems.push('Schema 最多两层，更深的字段请拆成两个节点');
    return;
  }
  if (node.type === 'object') {
    if (depth >= 2) {
      problems.push('Schema 最多两层，更深的字段请拆成两个节点');
      return;
    }
    Object.values(node.properties ?? {}).forEach((p) => checkDepth(p, depth + 1, problems));
  } else if (node.type === 'array' && node.items && typeof node.items === 'object') {
    if (node.items.type === 'object') {
      if (depth >= 2) {
        problems.push('Schema 最多两层，更深的字段请拆成两个节点');
        return;
      }
      checkDepth(node.items, depth + 1, problems);
    }
  }
}

/* ------------------------------ 示例推断 ------------------------------ */

function inferFromSample() {
  error.value = '';
  let sample: any;
  try {
    sample = JSON.parse(sampleJson.value || '{}');
  } catch (e: any) {
    error.value = `示例不是合法 JSON：${e?.message ?? ''}`;
    return;
  }
  if (!sample || typeof sample !== 'object' || Array.isArray(sample)) {
    error.value = '示例根必须是 JSON 对象';
    return;
  }
  rootFields.value = Object.entries(sample).map(([name, value]) => inferRow(name, value));
  syncFromFields();
}

function inferRow(name: string, value: any): FieldRow {
  if (isPlainObject(value)) {
    return {
      _key: nextKey(),
      name,
      type: 'object',
      required: true,
      description: '',
      children: Object.entries(value).map(([k, v]) => inferChild(k, v))
    };
  }
  if (Array.isArray(value)) {
    const first = value[0];
    if (isPlainObject(first)) {
      return {
        _key: nextKey(),
        name,
        type: 'array-object',
        required: true,
        description: '',
        children: Object.entries(first).map(([k, v]) => inferChild(k, v))
      };
    }
    return { _key: nextKey(), name, type: 'array', required: true, description: '' };
  }
  return { _key: nextKey(), name, type: primitiveType(value), required: true, description: '' };
}

function inferChild(name: string, value: any): FieldRow {
  // 第二层只允许基础类型/字符串数组，更深的对象按字符串处理
  if (Array.isArray(value)) {
    return { _key: nextKey(), name, type: 'array', required: true, description: '原示例为数组' };
  }
  if (isPlainObject(value)) {
    return { _key: nextKey(), name, type: 'string', required: true, description: '示例为嵌套对象，已降级为字符串' };
  }
  return { _key: nextKey(), name, type: primitiveType(value), required: true, description: '' };
}

function primitiveType(value: any): string {
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'string';
}

function isPlainObject(v: any): boolean {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
</script>

<style scoped>
.schema-builder {
  width: 100%;
}

.schema-builder__tabs {
  margin-bottom: 8px;
}

.schema-builder__mono :deep(textarea) {
  font-family: var(--el-font-family-mono, Consolas, Monaco, monospace);
  font-size: 12px;
}

.schema-builder__fields-head,
.schema-builder__field-row {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) 96px 40px minmax(0, 1fr) 32px;
  gap: 6px;
  align-items: center;
}

.schema-builder__fields-head {
  margin-bottom: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.schema-builder__field-row {
  margin-bottom: 6px;
}

.schema-builder__field-row--child {
  padding-left: 16px;
}

.schema-builder__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin: 4px 0 8px;
}

.schema-builder__hint {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  line-height: 1.4;
}

.schema-builder__error {
  font-size: 11px;
  color: var(--el-color-danger);
}
</style>