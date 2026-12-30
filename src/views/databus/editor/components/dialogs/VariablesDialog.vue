<template>
  <el-dialog
    :model-value="visible"
    title="变量清单"
    width="980px"
    append-to-body
    class="db-scope"
    @update:model-value="onVisibleChange"
  >
    <div class="variables-dialog">
      <p class="variables-dialog__tip">
        变量清单是声明式映射：读 <code v-pre>{{ $.vars.orderAmount }}</code> 时系统按来源解析。链路入参由调用方传入；
        绑定节点产出选上游节点的一个产出字段；计算得出绑定「计算变量」组件的 result 产出。
        变量名、来源节点标识、来源字段名只允许字母、数字、下划线且不能以数字开头（不支持中文），中文含义请写「说明」列。
        勾选「作为出参」的变量会在本链被别的链当作子流程引用时回传父链。
      </p>

      <el-table :data="rows" size="small" border max-height="420">
        <el-table-column label="变量名" min-width="140">
          <template #default="{ row }">
            <el-input v-model="row.name" size="small" placeholder="orderAmount" />
          </template>
        </el-table-column>
        <el-table-column label="类型" width="108">
          <template #default="{ row }">
            <el-select v-model="row.type" size="small">
              <el-option v-for="t in TYPES" :key="t" :label="t" :value="t" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="来源" width="124">
          <template #default="{ row }">
            <el-select v-model="row.source" size="small">
              <el-option label="链路入参" value="INPUT" />
              <el-option label="绑定节点产出" value="BIND" />
              <el-option label="计算得出" value="COMPUTED" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="来源节点" min-width="130">
          <template #default="{ row }">
            <el-input
              v-model="row.nodeId"
              size="small"
              :disabled="row.source === 'INPUT'"
              :placeholder="row.source === 'INPUT' ? '—' : 'orderQuery'"
            />
          </template>
        </el-table-column>
        <el-table-column label="来源字段" min-width="120">
          <template #default="{ row }">
            <el-input
              v-model="row.field"
              size="small"
              :disabled="row.source === 'INPUT'"
              :placeholder="row.source === 'INPUT' ? '—' : 'amount'"
            />
          </template>
        </el-table-column>
        <el-table-column label="必填" width="58" align="center">
          <template #default="{ row }">
            <el-switch v-model="row.required" :disabled="row.source !== 'INPUT'" />
          </template>
        </el-table-column>
        <el-table-column label="说明" min-width="140">
          <template #default="{ row }">
            <el-input v-model="row.description" size="small" placeholder="可选，中文说明" />
          </template>
        </el-table-column>
        <el-table-column label="作为出参" width="76" align="center">
          <template #default="{ row }">
            <el-switch v-model="row.output" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="58" align="center">
          <template #default="{ $index }">
            <el-button size="small" type="danger" link @click="removeRow($index)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="variables-dialog__foot">
        <el-button size="small" @click="addRow">
          <el-icon class="el-icon--left"><Plus /></el-icon>新增变量
        </el-button>
        <el-button
          v-if="addableSuggestions.length"
          size="small"
          type="primary"
          plain
          @click="addSuggestions"
        >
          <el-icon class="el-icon--left"><MagicStick /></el-icon>
          按引用提取变量（{{ addableSuggestions.length }}）
        </el-button>
      </div>
    </div>

    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { MagicStick, Plus } from '@element-plus/icons-vue';
import type { ChainVariable, ChainVariableSource } from '@/api/databus/chain/types';
import type { VariableSuggestion } from '../../composables/variableSuggest';

const TYPES: Array<NonNullable<ChainVariable['type']>> = ['string', 'number', 'boolean', 'object', 'array'];
const SOURCES: ChainVariableSource[] = ['INPUT', 'BIND', 'COMPUTED'];
/** 路径标识符规则，与后端 DatabusIdentifier 保持一致 */
const IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const IDENTIFIER_RULE = '只允许字母、数字、下划线，且不能以数字开头（不支持中文和特殊字符）';

interface VariableDraft {
  name: string;
  /** 载入时的原名（用于保存时判断是否改名；新增行为空串） */
  originName: string;
  type: NonNullable<ChainVariable['type']>;
  source: ChainVariableSource;
  required: boolean;
  nodeId: string;
  field: string;
  description: string;
  /** 是否作为子链出参 */
  output: boolean;
  /** 自动提取来源（节点+字段）；用户改过来源则保存时不再联动重写引用 */
  autoFrom?: { tag: string; field: string } | null;
}

const props = defineProps<{
  visible: boolean;
  variables: ChainVariable[];
  /** 按当前编排树生成的 BIND 变量建议（可空） */
  suggestions?: VariableSuggestion[];
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  /** list 为保存后的变量清单；renames 为改名对（旧名→新名）；rewrites 为自动提取的节点字段引用改写清单 */
  (
    e: 'save',
    list: ChainVariable[],
    renames: Array<{ from: string; to: string }>,
    rewrites: Array<{ tag: string; field: string; varName: string }>
  ): void;
}>();

const rows = ref<VariableDraft[]>([]);

function toDraft(v: ChainVariable): VariableDraft {
  return {
    name: v.name ?? '',
    originName: v.name ?? '',
    type: v.type ?? 'string',
    source: v.source ?? 'INPUT',
    required: v.required === true,
    nodeId: v.nodeId ?? '',
    field: v.field ?? '',
    description: v.description ?? '',
    output: v.output === true,
    autoFrom: null
  };
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      rows.value = (props.variables ?? []).map(toDraft);
    }
  },
  { immediate: true }
);

function addRow() {
  rows.value.push({
    name: '',
    originName: '',
    type: 'string',
    source: 'INPUT',
    required: false,
    nodeId: '',
    field: '',
    description: '',
    output: false,
    autoFrom: null
  });
}

/** 尚未加入草稿的自动提取建议 */
const addableSuggestions = computed(() => {
  const existingBind = new Set(
    rows.value
      .filter((r) => r.source !== 'INPUT')
      .map((r) => `${r.nodeId.trim()}\u0000${r.field.trim()}`)
  );
  return (props.suggestions ?? []).filter((s) => !existingBind.has(`${s.nodeId}\u0000${s.field}`));
});

function addSuggestions() {
  for (const s of addableSuggestions.value) {
    rows.value.push({
      name: s.name,
      originName: '',
      type: s.type,
      source: 'BIND',
      required: false,
      nodeId: s.nodeId,
      field: s.field,
      description: `自动提取：${s.reason}`,
      output: false,
      autoFrom: { tag: s.nodeId, field: s.field }
    });
  }
}

function removeRow(index: number) {
  rows.value.splice(index, 1);
}

function validate(list: VariableDraft[]): string | null {
  const seen = new Set<string>();
  for (const row of list) {
    const name = row.name.trim();
    if (!name) return '变量名不能为空';
    if (!IDENTIFIER_RE.test(name)) return `变量名「${name}」不合法：${IDENTIFIER_RULE}`;
    if (seen.has(name)) return `变量名重复：${name}`;
    seen.add(name);
    if (!TYPES.includes(row.type)) return `变量类型非法：${row.type}`;
    if (!SOURCES.includes(row.source)) return `变量来源非法：${row.source}`;
    if (row.source !== 'INPUT') {
      const nodeId = row.nodeId.trim();
      const field = row.field.trim();
      if (!nodeId || !field) {
        return `变量 ${name} 是绑定/计算来源，必须填写来源节点与来源字段`;
      }
      if (!IDENTIFIER_RE.test(nodeId)) {
        return `变量 ${name} 的来源节点标识「${nodeId}」不合法：${IDENTIFIER_RULE}`;
      }
      if (!IDENTIFIER_RE.test(field)) {
        return `变量 ${name} 的来源字段名「${field}」不合法：${IDENTIFIER_RULE}`;
      }
    }
  }
  return null;
}

function save() {
  const error = validate(rows.value);
  if (error) {
    ElMessage.error(error);
    return;
  }
  const renames: Array<{ from: string; to: string }> = [];
  const rewrites: Array<{ tag: string; field: string; varName: string }> = [];
  const list: ChainVariable[] = rows.value.map(row => {
    const name = row.name.trim();
    if (row.originName && row.originName !== name) {
      renames.push({ from: row.originName, to: name });
    }
    const nodeId = row.source === 'INPUT' ? undefined : row.nodeId.trim();
    const field = row.source === 'INPUT' ? undefined : row.field.trim();
    if (
      row.autoFrom &&
      row.source === 'BIND' &&
      nodeId === row.autoFrom.tag &&
      field === row.autoFrom.field
    ) {
      rewrites.push({ tag: row.autoFrom.tag, field: row.autoFrom.field, varName: name });
    }
    const item: ChainVariable = {
      name,
      type: row.type,
      source: row.source,
      required: row.source === 'INPUT' ? row.required : undefined,
      nodeId,
      field,
      description: row.description.trim() || undefined,
      output: row.output ? true : undefined
    };
    return item;
  });
  emit('save', list, renames, rewrites);
  emit('update:visible', false);
}

function close() {
  emit('update:visible', false);
}

function onVisibleChange(value: boolean) {
  emit('update:visible', value);
}
</script>

<style scoped>
.variables-dialog__tip {
  margin: 0 0 12px;
  padding: 8px 12px;
  border-left: 3px solid var(--el-color-primary);
  border-radius: 6px;
  background: var(--el-color-primary-light-9);
  font-size: 12px;
  line-height: 1.7;
  color: var(--el-text-color-regular);
}

.variables-dialog__tip code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--el-bg-color);
  color: var(--el-color-primary);
  font-family: 'JetBrains Mono', Consolas, monospace;
}

.variables-dialog__foot {
  margin-top: 10px;
}
</style>
