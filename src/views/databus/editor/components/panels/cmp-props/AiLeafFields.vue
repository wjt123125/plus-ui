<!--
  AI 推理节点专用表单（aiChat）：
  大模型连接下拉（来自连接管理 type=llm）+ 双段 Prompt（变量插入）+ 参数四列
  + 输出区（文本 / JSON：字段表、Schema、示例推断）。
  一切以 ElNode.data 的配置 JSON（connectionId / prompts / outputMode / schema）为唯一数据源，改动即序列化写回；
  节点只存 connectionId，协议/地址/密钥与供应商模型名都在连接上。
-->
<template>
  <el-form label-position="top" size="small" class="cmp-leaf__form ai-leaf">
    <ConditionLeafBadge v-if="ctx.isConditionLeaf.value" />
    <DataSpaceField
      placeholder="如 aiChat1（字母开头，字母数字下划线）"
      @data-change="emit('data-change')"
    />

    <!-- 大模型连接 -->
    <el-form-item label="大模型连接">
      <el-select
        v-model="connectionId"
        filterable
        placeholder="选择大模型连接"
        class="ai-leaf__model-select"
        @change="onFieldChange"
        @visible-change="(visible: boolean) => visible && loadConnections()"
      >
        <el-option
          v-for="c in llmConnections"
          :key="c.connectionId"
          :label="c.connectionName"
          :value="c.connectionId"
        >
          <div class="ai-leaf__opt">
            <span class="ai-leaf__opt-main">
              <SvgIcon class="ai-leaf__opt-icon" :icon-class="connectionIconOf(c)" />
              <span class="ai-leaf__opt-name">{{ c.connectionName }}</span>
            </span>
            <span class="ai-leaf__opt-id">{{ c.connectionId }}</span>
          </div>
        </el-option>
      </el-select>
      <div v-if="connectionsLoaded && !llmConnections.length" class="cmp-field__hint">
        还没有大模型连接，请先到连接管理创建大模型连接（type=llm）
      </div>
    </el-form-item>

    <!-- Prompt -->
    <div class="ai-leaf__prompt-head">
      <span class="ai-leaf__prompt-title">System Prompt</span>
      <el-popover placement="bottom-end" :width="260" trigger="click">
        <template #reference>
          <el-button link type="primary" size="small">插入变量</el-button>
        </template>
        <div class="ai-leaf__var-panel">
          <el-input v-model="varSearch" size="small" placeholder="搜索变量 / 路径" clearable />
          <div class="ai-leaf__var-group">内置变量</div>
          <button
            v-for="v in filteredBuiltin"
            :key="v.token"
            type="button"
            class="ai-leaf__var-item"
            @click="insertVariable('system', v.token)"
          >
            {{ v.label }}
          </button>
          <template v-if="filteredTags.length">
            <div class="ai-leaf__var-group">上游节点</div>
            <button
              v-for="t in filteredTags"
              :key="t"
              type="button"
              class="ai-leaf__var-item"
              @click="insertVariable('system', `{{ $.${t} }}`)"
            >
              {{ t }}
            </button>
          </template>
          <div class="ai-leaf__var-hint">也可直接在文本里手写 &#123;&#123; $.path &#125;&#125;</div>
        </div>
      </el-popover>
    </div>
    <el-input
      ref="systemRef"
      v-model="systemPrompt"
      type="textarea"
      :rows="4"
      spellcheck="false"
      class="ai-leaf__mono"
      placeholder="你是内容分类助手，只输出 JSON。"
      @change="onFieldChange"
    />

    <div class="ai-leaf__prompt-head ai-leaf__prompt-head--gap">
      <span class="ai-leaf__prompt-title">User Prompt</span>
      <el-popover placement="bottom-end" :width="260" trigger="click">
        <template #reference>
          <el-button link type="primary" size="small">插入变量</el-button>
        </template>
        <div class="ai-leaf__var-panel">
          <el-input v-model="varSearch" size="small" placeholder="搜索变量 / 路径" clearable />
          <div class="ai-leaf__var-group">内置变量</div>
          <button
            v-for="v in filteredBuiltin"
            :key="v.token"
            type="button"
            class="ai-leaf__var-item"
            @click="insertVariable('user', v.token)"
          >
            {{ v.label }}
          </button>
          <template v-if="filteredTags.length">
            <div class="ai-leaf__var-group">上游节点</div>
            <button
              v-for="t in filteredTags"
              :key="t"
              type="button"
              class="ai-leaf__var-item"
              @click="insertVariable('user', `{{ $.${t} }}`)"
            >
              {{ t }}
            </button>
          </template>
          <div class="ai-leaf__var-hint">也可直接在文本里手写 &#123;&#123; $.path &#125;&#125;</div>
        </div>
      </el-popover>
    </div>
    <el-input
      ref="userRef"
      v-model="userPrompt"
      type="textarea"
      :rows="5"
      spellcheck="false"
      class="ai-leaf__mono"
      :placeholder="userPlaceholder"
      @change="onFieldChange"
    />

    <!-- 参数四列 -->
    <div class="ai-leaf__params">
      <el-form-item label="温度">
        <el-input-number
          v-model="temperature"
          :min="0"
          :max="2"
          :step="0.1"
          controls-position="right"
          placeholder="0.2"
          @change="onFieldChange"
        />
      </el-form-item>
      <el-form-item label="最大 Token">
        <el-input-number
          v-model="maxTokens"
          :min="1"
          :step="128"
          controls-position="right"
          placeholder="1024"
          @change="onFieldChange"
        />
      </el-form-item>
      <el-form-item label="超时（秒）">
        <el-input-number
          v-model="timeoutSeconds"
          :min="0"
          :max="600"
          controls-position="right"
          placeholder="60"
          @change="onFieldChange"
        />
      </el-form-item>
      <el-form-item label="修复重试">
        <el-input-number
          v-model="repairRetries"
          :min="0"
          :max="2"
          controls-position="right"
          placeholder="1"
          @change="onFieldChange"
        />
      </el-form-item>
    </div>

    <!-- 输出 -->
    <el-form-item label="输出路径">
      <el-input
        v-model="path"
        placeholder="$.aiResult"
        @change="onFieldChange"
      />
    </el-form-item>

    <el-form-item label="输出格式">
      <el-radio-group v-model="outputMode" size="small" @change="onOutputModeChange">
        <el-radio-button value="json">JSON</el-radio-button>
        <el-radio-button value="text">纯文本</el-radio-button>
      </el-radio-group>
    </el-form-item>

    <div v-if="outputMode === 'json'" class="ai-leaf__schema">
      <el-radio-group v-model="schemaView" size="small" class="ai-leaf__schema-tabs">
        <el-radio-button value="fields">字段表</el-radio-button>
        <el-radio-button value="schema">JSON Schema</el-radio-button>
        <el-radio-button value="example">示例推断</el-radio-button>
      </el-radio-group>

      <!-- 字段表（最多两层） -->
      <div v-if="schemaView === 'fields'" class="ai-leaf__fields">
        <div class="ai-leaf__fields-head">
          <span>字段</span><span>类型</span><span>必填</span><span>说明</span><span />
        </div>
        <template v-for="(f, i) in rootFields" :key="f._key">
          <div class="ai-leaf__field-row">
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
              class="ai-leaf__field-row ai-leaf__field-row--child"
            >
              <el-input v-model="c.name" size="small" placeholder="子字段" @change="syncFromFields" />
              <el-select v-model="c.type" size="small" @change="syncFromFields">
                <el-option v-for="t in LEAF_TYPES" :key="t.value" :label="t.label" :value="t.value" />
              </el-select>
              <el-checkbox v-model="c.required" @change="syncFromFields" />
              <el-input v-model="c.description" size="small" placeholder="可选" @change="syncFromFields" />
              <el-button link type="danger" size="small" @click="removeField(f.children, ci)">删</el-button>
            </div>
            <div class="ai-leaf__field-actions">
              <el-button link type="primary" size="small" @click="addChildField(f)">+ 子字段</el-button>
              <el-tooltip content="Schema 最多两层，第三层请拆成下一个节点" placement="top">
                <span>
                  <el-button link size="small" disabled>+ 第三层</el-button>
                </span>
              </el-tooltip>
              <span class="cmp-field__hint">最多两层，再深请拆成两个节点</span>
            </div>
          </template>
        </template>
        <div class="ai-leaf__field-actions">
          <el-button link type="primary" size="small" @click="addRootField">+ 添加字段</el-button>
          <span v-if="schemaError" class="ai-leaf__error">{{ schemaError }}</span>
        </div>
      </div>

      <!-- Schema 文本 -->
      <div v-else-if="schemaView === 'schema'" class="ai-leaf__schema-text">
        <el-input
          v-model="schemaText"
          type="textarea"
          :rows="10"
          spellcheck="false"
          class="ai-leaf__mono"
          placeholder='{"type":"object","additionalProperties":false,"properties":{}}'
        />
        <div class="ai-leaf__field-actions">
          <el-button size="small" type="primary" @click="applySchemaText">应用 Schema</el-button>
          <span v-if="schemaError" class="ai-leaf__error">{{ schemaError }}</span>
        </div>
      </div>

      <!-- 示例推断 -->
      <div v-else class="ai-leaf__schema-text">
        <el-input
          v-model="sampleJson"
          type="textarea"
          :rows="8"
          spellcheck="false"
          class="ai-leaf__mono"
          placeholder='{"title":"示例","tags":["a","b"],"meta":{"score":0.9}}'
        />
        <div class="ai-leaf__field-actions">
          <el-button size="small" type="primary" @click="inferFromSample">按示例推断</el-button>
          <span class="cmp-field__hint">对象/数组对象最多展开两层，更深的字段按字符串处理</span>
          <span v-if="schemaError" class="ai-leaf__error">{{ schemaError }}</span>
        </div>
      </div>
    </div>

    </el-form>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  ElButton,
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElOption,
  ElPopover,
  ElRadioButton,
  ElRadioGroup,
  ElSelect
} from 'element-plus';
import { listConnectionOptions } from '@/api/databus/connection';
import type { ConnectionOption } from '@/api/databus/connection/types';
import SvgIcon from '@/components/SvgIcon/index.vue';
import { useConnectorOptions } from '@/views/databus/workspace/panel/useConnectorOptions';
import { useElTreeModelInject } from '../../../composables/useElTreeModel';
import ConditionLeafBadge from './ConditionLeafBadge.vue';
import DataSpaceField from './DataSpaceField.vue';
import { usePropsContext } from './usePropsContext';

defineOptions({ name: 'AiLeafFields' });

const emit = defineEmits<{ (e: 'data-change'): void }>();

const ctx = usePropsContext();
const treeModel = useElTreeModelInject();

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
const BUILTIN_VARS = [
  { label: '_executionId 执行 ID', token: '{{ $_executionId }}' },
  { label: '_nodeId 节点 ID', token: '{{ $_nodeId }}' },
  { label: '_chainCode 链路编码', token: '{{ $_chainCode }}' },
  { label: '_now 当前时间', token: '{{ $_now }}' }
];
/** User Prompt 占位示例：拼出来避免模板里出现 mustache 被 Vue 当插值 */
const userPlaceholder = `标题：${'{{'} $.request.title ${'}}'}`;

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

/** 大模型连接标识（databus_connection.connection_id，协议/地址/密钥都在连接上） */
const connectionId = ref('');
const systemPrompt = ref('');
const userPrompt = ref('');
const temperature = ref<number | undefined>();
const maxTokens = ref<number | undefined>();
const timeoutSeconds = ref<number | undefined>();
const repairRetries = ref<number | undefined>(1);
const outputMode = ref<'json' | 'text'>('json');
const path = ref('$.aiResult');
const schemaText = ref('');
const schemaView = ref<'fields' | 'schema' | 'example'>('fields');
const rootFields = ref<FieldRow[]>([]);
const schemaError = ref('');
const sampleJson = ref('');
const varSearch = ref('');
const systemRef = ref<any>(null);
const userRef = ref<any>(null);

const connectionOptions = ref<ConnectionOption[]>([]);
const connectionsLoaded = ref(false);
/** 只取大模型族连接（connectorFamily 或 connectorType 为 llm） */
const llmConnections = computed(() =>
  connectionOptions.value.filter(
    (c) => c.connectorFamily === 'llm' || c.connectorType === 'llm'
  )
);

const filteredBuiltin = computed(() => {
  const kw = varSearch.value.trim().toLowerCase();
  return kw ? BUILTIN_VARS.filter((v) => v.label.toLowerCase().includes(kw)) : BUILTIN_VARS;
});

const upstreamTags = computed(() => {
  const out: string[] = [];
  const currentId = ctx.elNode.value?.id;
  const walk = (n: any) => {
    if (!n) return;
    if (n.componentCode && n.componentCode !== 'aiChat' && n.cmpId && n.id !== currentId) {
      out.push(n.cmpId);
    }
    if (n.condition) walk(n.condition);
    n.children?.forEach(walk);
  };
  walk(treeModel.root.value);
  return out;
});

const filteredTags = computed(() => {
  const kw = varSearch.value.trim().toLowerCase();
  return kw ? upstreamTags.value.filter((t) => t.toLowerCase().includes(kw)) : upstreamTags.value;
});

/** 大模型连接图标：与连接管理、对话面板共用同一套解析，避免各处长不一样 */
const { loadConnectorOptions, connectionIconOf } = useConnectorOptions();

/** 拉启用连接的轻量选项：挂载时一次；下拉展开时再拉，保证新建的连接能立刻选到 */
async function loadConnections() {
  void loadConnectorOptions();
  try {
    const res = await listConnectionOptions();
    connectionOptions.value = res.data ?? [];
  } catch {
    connectionOptions.value = [];
  } finally {
    connectionsLoaded.value = true;
  }
}

onMounted(() => {
  void loadConnections();
});

watch(
  () => [ctx.elNode.value?.id, ctx.elNode.value?.data] as const,
  () => loadFromData(ctx.elNode.value?.data),
  { immediate: true }
);

function loadFromData(data?: string) {
  const cfg = parseCfg(data);
  connectionId.value = typeof cfg.connectionId === 'string' ? cfg.connectionId : '';
  systemPrompt.value = str(cfg.systemPrompt);
  userPrompt.value = str(cfg.userPrompt);
  temperature.value = num(cfg.temperature);
  maxTokens.value = num(cfg.maxTokens);
  timeoutSeconds.value = num(cfg.timeoutSeconds);
  repairRetries.value = cfg.repairRetries == null ? 1 : num(cfg.repairRetries);
  outputMode.value = cfg.outputMode === 'text' ? 'text' : 'json';
  path.value = str(cfg.path) || '$.aiResult';
  schemaText.value = str(cfg.outputSchema) || defaultSchema();
  rootFields.value = parseSchemaToFields(schemaText.value);
  schemaError.value = '';
}

function parseCfg(data?: string): Record<string, any> {
  if (!data) return {};
  try {
    const obj = JSON.parse(data);
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

const str = (v: any) => (typeof v === 'string' ? v : '');
const num = (v: any) => (typeof v === 'number' && !Number.isNaN(v) ? v : undefined);

function defaultSchema(): string {
  return JSON.stringify({
    type: 'object',
    additionalProperties: false,
    properties: {},
    required: []
  });
}

function onFieldChange() {
  const n = ctx.elNode.value;
  if (!n) return;
  const cfg: Record<string, any> = {};
  if (connectionId.value) cfg.connectionId = connectionId.value;
  if (systemPrompt.value) cfg.systemPrompt = systemPrompt.value;
  if (userPrompt.value) cfg.userPrompt = userPrompt.value;
  if (temperature.value != null) cfg.temperature = temperature.value;
  if (maxTokens.value != null) cfg.maxTokens = maxTokens.value;
  if (timeoutSeconds.value != null) cfg.timeoutSeconds = timeoutSeconds.value;
  if (repairRetries.value != null) cfg.repairRetries = repairRetries.value;
  cfg.outputMode = outputMode.value;
  if (outputMode.value === 'json') cfg.outputSchema = schemaText.value || defaultSchema();
  cfg.path = path.value;
  treeModel.updateLeafData(n.id, { data: JSON.stringify(cfg) });
  emit('data-change');
}

function onOutputModeChange() {
  onFieldChange();
}

/* ------------------------------ 变量插入 ------------------------------ */

function insertVariable(target: 'system' | 'user', token: string) {
  const inst = target === 'system' ? systemRef.value : userRef.value;
  const el: HTMLTextAreaElement | undefined = inst?.textarea;
  const current = target === 'system' ? systemPrompt.value : userPrompt.value;
  if (!el) {
    if (target === 'system') systemPrompt.value = current + token;
    else userPrompt.value = current + token;
    onFieldChange();
    return;
  }
  const start = el.selectionStart ?? current.length;
  const end = el.selectionEnd ?? start;
  const next = current.slice(0, start) + token + current.slice(end);
  if (target === 'system') systemPrompt.value = next;
  else userPrompt.value = next;
  onFieldChange();
  requestAnimationFrame(() => {
    el.focus();
    const pos = start + token.length;
    el.selectionStart = el.selectionEnd = pos;
  });
}

/* ------------------------------ Schema 字段表 ------------------------------ */

function parseSchemaToFields(text: string): FieldRow[] {
  try {
    const schema = JSON.parse(text);
    return schemaToRows(schema);
  } catch {
    return [];
  }
}

function schemaToRows(schema: any): FieldRow[] {
  if (!schema || typeof schema !== 'object') return [];
  const required: string[] = Array.isArray(schema.required) ? schema.required : [];
  const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
  return Object.entries(props).map(([name, p]: [string, any]) => {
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
  const req: string[] = Array.isArray(obj?.required) ? obj.required : [];
  const props = obj?.properties && typeof obj.properties === 'object' ? obj.properties : {};
  return Object.entries(props).map(([name, p]: [string, any]) => ({
    _key: nextKey(),
    name,
    type: p?.type === 'array' ? 'array' : p?.type ?? 'string',
    required: req.includes(name),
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
  schemaError.value = '';
  const names = new Set<string>();
  for (const f of rootFields.value) {
    if (!f.name.trim()) {
      schemaError.value = '字段名不能为空';
      return;
    }
    if (names.has(f.name)) {
      schemaError.value = `字段名重复：${f.name}`;
      return;
    }
    names.add(f.name);
  }
  const schema = buildSchema(rootFields.value);
  schemaText.value = JSON.stringify(schema, null, 2);
  onFieldChange();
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
      properties[name] = {
        type: 'array',
        items: buildNestedObject(f)
      };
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
  schemaError.value = '';
  try {
    const schema = JSON.parse(schemaText.value);
    if (!schema || schema.type !== 'object') {
      schemaError.value = '根必须是 object';
      return;
    }
    const problems: string[] = [];
    checkDepth(schema, 0, problems);
    if (problems.length) {
      schemaError.value = problems[0];
      return;
    }
    rootFields.value = schemaToRows(schema);
    schemaText.value = JSON.stringify(schema, null, 2);
    onFieldChange();
  } catch (e: any) {
    schemaError.value = `不是合法 JSON：${e?.message ?? ''}`;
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
  schemaError.value = '';
  let sample: any;
  try {
    sample = JSON.parse(sampleJson.value || '{}');
  } catch (e: any) {
    schemaError.value = `示例不是合法 JSON：${e?.message ?? ''}`;
    return;
  }
  if (!sample || typeof sample !== 'object' || Array.isArray(sample)) {
    schemaError.value = '示例根必须是 JSON 对象';
    return;
  }
  rootFields.value = Object.entries(sample).map(([name, value]) => {
    const row = inferRow(name, value);
    return row;
  });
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
.ai-leaf__model-select {
  width: 100%;
}

.ai-leaf__opt {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.ai-leaf__opt-main {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.ai-leaf__opt-icon {
  flex-shrink: 0;
  font-size: 14px;
}

.ai-leaf__opt-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-leaf__opt-id {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.ai-leaf__prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.ai-leaf__prompt-head--gap {
  margin-top: 10px;
}

.ai-leaf__prompt-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.ai-leaf__mono :deep(textarea) {
  font-family: var(--el-font-family-mono, Consolas, Monaco, monospace);
  font-size: 12px;
}

.ai-leaf__params {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 10px;
  margin-top: 10px;
}

.ai-leaf__params :deep(.el-input-number) {
  width: 100%;
}

.ai-leaf__var-panel {
  max-height: 280px;
  overflow-y: auto;
}

.ai-leaf__var-group {
  margin: 8px 0 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.ai-leaf__var-item {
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

.ai-leaf__var-item:hover {
  background: var(--el-fill-color-light);
}

.ai-leaf__var-hint {
  margin-top: 8px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.ai-leaf__fields-head,
.ai-leaf__field-row {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) 96px 40px minmax(0, 1fr) 32px;
  gap: 6px;
  align-items: center;
}

.ai-leaf__fields-head {
  margin-bottom: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.ai-leaf__field-row {
  margin-bottom: 6px;
}

.ai-leaf__field-row--child {
  padding-left: 16px;
}

.ai-leaf__field-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin: 4px 0 8px;
}

.ai-leaf__schema-tabs {
  margin-bottom: 8px;
}

.ai-leaf__error {
  font-size: 11px;
  color: var(--el-color-danger);
}

.cmp-field__hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  line-height: 1.4;
}
</style>