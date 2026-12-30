<!--
  普通算子网关（WHEN/CATCH/AND/OR/NOT/CHAIN 及 SWITCH 空菱形）：
  SWITCH case 管理、布尔操作数导航、CHAIN 子流程引用三选一特化，其余算子只编辑 tag。
  注意：已挂条件件的菱形（isConditionLeaf）不会进入本件，由叶子表单接管，
  否则条件配置会被算子 tag 截胡（投影节点同时带 operator+isCondition）。
-->
<template>
  <el-form label-position="top" size="small" class="cmp-gate__form">
    <SwitchCasesField v-if="ctx.needsCasesEdit.value" />
    <BooleanOperands v-if="ctx.isBooleanOpNode.value" />
    <!-- CHAIN 子流程：数据空间 + 选子链（值=子链 chainCode，存 ElNode.cmpId） -->
    <template v-if="ctx.isChainNode.value">
      <DataSpaceField chain @data-change="emit('data-change')" />
      <el-form-item>
        <template #label>
          <span class="cmp-label">
            引用子流程
            <el-tooltip
              content="只引用已发布的子链，草稿/已下线需先发布"
              placement="top"
              :show-after="200"
            >
              <el-icon class="cmp-label__help"><QuestionFilled /></el-icon>
            </el-tooltip>
          </span>
        </template>
        <ChainSelect
          :model-value="chainRefCode"
          :exclude-id="editingChainId"
          openable
          placeholder="选择要引用的子流程"
          @update:model-value="onChainRefChange"
        />
      </el-form-item>
      <el-form-item>
        <template #label>
          <span class="cmp-label">
            入参映射
            <el-tooltip
              content="只列子链 INPUT 变量，需逐项映射，必填必传"
              placement="top"
              :show-after="200"
            >
              <el-icon class="cmp-label__help"><QuestionFilled /></el-icon>
            </el-tooltip>
          </span>
        </template>
        <div v-if="!subchainFound" class="cmp-field__hint">
          未找到该子流程（可能已删除或属于精选模板）
        </div>
        <div v-else-if="subInputs.length === 0" class="cmp-field__hint">
          该子流程没有声明 INPUT 变量
        </div>
        <template v-else>
          <div v-for="(row, idx) in inputRows" :key="idx" class="chain-input-row">
            <el-select
              v-model="row.name"
              class="chain-input-row__name"
              size="small"
              popper-class="db-select-popper db-select-popper--compact"
              placeholder="子链入参"
              @change="saveChainData"
            >
              <el-option
                v-for="v in subInputs"
                :key="v.name"
                :label="`${v.name}${v.required ? '（必填）' : ''}`"
                :value="v.name!"
                :disabled="isInputTaken(v.name!, idx)"
              />
            </el-select>
            <ExprInput
              class="chain-input-row__value"
              :model-value="row.value ?? ''"
              @update:model-value="onInputValue(idx, $event)"
            />
            <el-button
              class="chain-input-row__remove"
              link
              type="danger"
              :icon="Delete"
              title="删除映射"
              aria-label="删除映射"
              @click="removeInput(idx)"
            />
          </div>
          <div v-if="missingRequired.length" class="cmp-field__hint cmp-field__hint--danger">
            必填入参未映射：{{ missingRequired.join('、') }}
          </div>
          <el-button
            class="chain-inputs__add"
            text
            size="small"
            :icon="Plus"
            title="添加入参映射"
            aria-label="添加入参映射"
            @click="addInput"
          />
        </template>
      </el-form-item>
      <el-form-item>
        <template #label>
          <span class="cmp-label">
            出参（下游可引用字段）
            <el-tooltip :content="outputHint" placement="top" :show-after="200">
              <el-icon class="cmp-label__help"><QuestionFilled /></el-icon>
            </el-tooltip>
          </span>
        </template>
        <div v-if="subOutputs.length === 0" class="cmp-field__hint">
          子链没有声明出参：在子链变量清单勾选「作为出参」后保存/发布会自动刷新
        </div>
        <div v-else class="chain-outputs">
          <el-table :data="subOutputs" size="small" class="chain-outputs__table">
            <el-table-column label="字段" width="96">
              <template #default="{ row }">
                <span class="chain-outputs__name">{{ row.name }}</span>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="58">
              <template #default="{ row }">
                <span class="chain-outputs__type">{{ row.type || 'string' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="说明" min-width="48">
              <template #default="{ row }">
                <span class="chain-outputs__desc">{{ row.description || '—' }}</span>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-form-item>
    </template>
    <el-form-item v-else label="标签 tag">
      <el-input
        v-model="tag"
        placeholder="可选，对应 EL 的 .tag(&quot;x&quot;)"
        clearable
        @change="onTagChange"
      />
    </el-form-item>
  </el-form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTooltip
} from 'element-plus';
import { Delete, Plus, QuestionFilled } from '@element-plus/icons-vue';
import type { ChainVariable } from '@/api/databus/chain/types';
import { getChain } from '@/api/databus/chain';
import { DATABUS_CHAIN_DEF_TYPE } from '@/constants/databus-chain';
import { useElTreeModelInject } from '../../../composables/useElTreeModel';
import { useChainOptions } from '../../../composables/useChainOptions';
import ChainSelect from '../../common/ChainSelect.vue';
import ExprInput from '../../schema-form/widgets/ExprInput.vue';
import BooleanOperands from './BooleanOperands.vue';
import DataSpaceField from './DataSpaceField.vue';
import SwitchCasesField from './SwitchCasesField.vue';
import { usePropsContext } from './usePropsContext';
import { SPACE_NAME_RE } from './constants';

defineOptions({ name: 'OperatorGateFields' });

const emit = defineEmits<{ (e: 'data-change'): void }>();

const ctx = usePropsContext();
const treeModel = useElTreeModelInject();
const route = useRoute();

const tag = ref('');

// 切节点即重建；immediate 同步算子 tag
watch(
  () => [ctx.elNode.value?.id, ctx.elNode.value?.tag] as const,
  () => {
    tag.value = ctx.elNode.value?.tag ?? '';
  },
  { immediate: true }
);

function onTagChange() {
  const n = ctx.canvasNode.value;
  if (!n) return;
  const next = tag.value.trim();
  if (next && !SPACE_NAME_RE.test(next)) {
    ElMessage.error('节点标识仅支持字母、数字、下划线，且不能以数字开头');
    tag.value = ctx.elNode.value?.tag ?? '';
    return;
  }
  tag.value = next;
  treeModel.updateOperatorTag(n.id, next);
  emit('data-change');
}

/** 当前引用的子链编码 */
const chainRefCode = computed(() => ctx.elNode.value?.cmpId ?? '');

/** 当前编辑链主键（路由 query.id）：下拉据此排除自身防直接递归；实验模式无 id 不排除 */
const editingChainId = computed(() => {
  const id = route.query.id;
  return id === undefined || id === null || id === '' ? null : String(id);
});

/** ChainSelect 单选模式只给标量；签名兼容其联合类型，多选值取第一个 */
function onChainRefChange(value: string | number | (string | number)[]) {
  const chainCode = String(Array.isArray(value) ? (value[0] ?? '') : value);
  const n = ctx.elNode.value;
  if (!n) return;
  treeModel.updateChainRef(n.id, chainCode);
  inputRows.value = [];
  emit('data-change');
}

// ── 子链详情与变量清单（选中的子链当前声明的 INPUT / output=true） ──
const chainOptions = useChainOptions(() => ({ pageNum: 1, pageSize: 1000, isTemplate: '0' }));
const subVariables = ref<ChainVariable[]>([]);
const subchainFound = ref(false);

const subInputs = computed(() =>
  subVariables.value.filter((v) => v.source === 'INPUT' && (v.name ?? '').trim())
);
const subOutputs = computed(() =>
  subVariables.value
    .filter((v) => v.output === true && (v.name ?? '').trim())
    .map((v) => ({ name: v.name!.trim(), type: v.type, description: v.description }))
);

const outputRefExample = computed(() => {
  const tagText = (ctx.elNode.value?.tag || '节点标识').trim();
  const first = subOutputs.value[0]?.name;
  return `{{ $.nodes.${tagText}.${first || '出参名'} }}`;
});

/** 出参区说明（收进 label 旁问号提示，示例路径随节点标识与首个出参变化） */
const outputHint = computed(
  () => `只读：保存/发布时自动刷新；下游用 ${outputRefExample.value} 引用`
);

/** 加载所选子链的完整变量清单（列表行可能不含 variables，统一取详情） */
async function loadSubchain(chainCode: string) {
  subVariables.value = [];
  subchainFound.value = false;
  if (!chainCode) return;
  try {
    const rows = await chainOptions.ensure();
    const row = rows.find((c) => c.chainCode === chainCode);
    if (!row) return;
    let variables = row.variables;
    if ((!variables || variables.length === 0) && row.id !== undefined && row.id !== null) {
      const res = await getChain(row.id);
      variables = res.data?.variables;
    }
    subVariables.value = variables ?? [];
    subchainFound.value = true;
  } catch {
    subchainFound.value = false;
  }
}

// ── CHAIN data（{inputs, outputs}）读写 ──
interface ChainInputRow {
  name?: string;
  value?: string;
}
interface ChainCanvasData {
  inputs?: ChainInputRow[];
  outputs?: Array<{ name?: string; type?: string; description?: string }>;
}

const inputRows = ref<ChainInputRow[]>([]);

/** 入参下拉是否已被其他行占用（同一 INPUT 只能映射一次） */
function isInputTaken(name: string, rowIdx: number): boolean {
  return inputRows.value.some((r, i) => i !== rowIdx && (r.name ?? '').trim() === name);
}

/** 子链必填入参里还没映射的项 */
const missingRequired = computed(() => {
  if (!subchainFound.value) return [];
  const mapped = new Set(
    inputRows.value.map((r) => (r.name ?? '').trim()).filter(Boolean)
  );
  return subInputs.value
    .filter((v) => v.required === true && v.name && !mapped.has(v.name.trim()))
    .map((v) => v.name!.trim());
});

function parseNodeData(): ChainCanvasData {
  const raw = ctx.elNode.value?.data;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ChainCanvasData) : {};
  } catch {
    return {};
  }
}

function loadNodeInputs() {
  const data = parseNodeData();
  inputRows.value = Array.isArray(data.inputs)
    ? data.inputs
        .filter((i) => i && typeof i === 'object')
        .map((i) => ({
          name: typeof i.name === 'string' ? i.name : '',
          value: i.value === undefined || i.value === null ? '' : String(i.value)
        }))
    : [];
}

function saveChainData() {
  const n = ctx.elNode.value;
  if (!n) return;
  const data = parseNodeData();
  const inputs = inputRows.value
    .filter((r) => (r.name ?? '').trim())
    .map((r) => ({ name: (r.name ?? '').trim(), value: r.value ?? '' }));
  // outputs 快照优先用子链当前变量清单；查不到子链时保留已有快照
  const outputs = subchainFound.value
    ? subOutputs.value
    : (data.outputs ?? []);
  const next = JSON.stringify({ inputs, outputs });
  if (next !== (n.data ?? JSON.stringify({ inputs: [], outputs: [] }))) {
    treeModel.updateChainData(n.id, next);
    emit('data-change');
  }
}

function addInput() {
  inputRows.value.push({ name: '', value: '' });
}

/** 表达式输入改动（ExprInput 无失焦事件，改一次存一次） */
function onInputValue(idx: number, value: string) {
  const row = inputRows.value[idx];
  if (!row) return;
  row.value = value;
  saveChainData();
}

function removeInput(idx: number) {
  inputRows.value.splice(idx, 1);
  saveChainData();
}

/** 子链变量清单加载后，把 outputs 快照同步进节点 data（下游字段选择即刻生效） */
function syncOutputsSnapshot() {
  const n = ctx.elNode.value;
  if (!n || n.type !== DATABUS_CHAIN_DEF_TYPE) return;
  if (!subchainFound.value) return;
  const data = parseNodeData();
  const nextOutputs = subOutputs.value;
  const prevOutputs = data.outputs ?? [];
  if (JSON.stringify(nextOutputs) === JSON.stringify(prevOutputs)) return;
  const inputs = inputRows.value
    .filter((r) => (r.name ?? '').trim())
    .map((r) => ({ name: (r.name ?? '').trim(), value: r.value ?? '' }));
  treeModel.updateChainData(n.id, JSON.stringify({ inputs, outputs: nextOutputs }));
  emit('data-change');
}

// 切节点/切子链：重建本地输入行并拉取子链变量；随后同步出参快照
watch(
  () => [ctx.elNode.value?.id, chainRefCode.value] as const,
  async ([nodeId, code]) => {
    if (!nodeId || !ctx.isChainNode.value) return;
    loadNodeInputs();
    await loadSubchain(code);
    syncOutputsSnapshot();
  },
  { immediate: true }
);

// 子链详情加载完成后补同步出参快照
watch(
  () => [subchainFound.value, subOutputs.value.length] as const,
  () => {
    if (ctx.isChainNode.value) syncOutputsSnapshot();
  }
);
</script>

<style scoped>
.cmp-gate__form {
  margin-top: 4px;
}

.cmp-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cmp-label__help {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  cursor: help;
}

.cmp-label__help:hover {
  color: var(--el-color-primary);
}

.cmp-field__hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  line-height: 1.4;
}

.cmp-field__hint--danger {
  color: var(--el-color-danger);
}

.chain-input-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  width: 100%;
}

.chain-input-row__name {
  width: 132px;
  flex: none;
}

/* 入参选择器压轻：高度对齐 ExprInput（28px）、小圆角、无填底，只留 0.5px 描边 */
.chain-input-row .chain-input-row__name :deep(.el-select__wrapper) {
  min-height: 28px;
  padding: 0 8px;
  border-radius: var(--db-r-tag, 7px);
  background: transparent;
  box-shadow: inset 0 0 0 0.5px var(--db-rule, var(--el-border-color));
  font-size: var(--db-fs-sm, 12px);
}

.chain-input-row .chain-input-row__name :deep(.el-select__wrapper:hover) {
  box-shadow: inset 0 0 0 0.5px var(--db-rule-strong, var(--el-border-color-hover));
}

.chain-input-row .chain-input-row__name :deep(.el-select__wrapper.is-focused) {
  box-shadow: inset 0 0 0 1px var(--db-focus-border, var(--el-color-primary));
}

.chain-input-row__value {
  flex: 1;
  min-width: 0;
}

/* 添加入参：纯图标按钮，对齐行删除按钮的轻型样式 */
.chain-inputs__add {
  padding: 4px;
  color: var(--el-text-color-regular);
}

.chain-inputs__add:hover {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

/* 行删除按钮：默认隐藏，hover 该行才出现 */
.chain-input-row__remove {
  padding: 4px;
  color: var(--el-color-danger);
  opacity: 0;
  transition: opacity 0.12s ease, background-color 0.12s ease;
}

.chain-input-row:hover .chain-input-row__remove,
.chain-input-row__remove:focus-visible {
  opacity: 1;
}

.chain-input-row__remove:hover {
  color: var(--el-color-danger);
  background: var(--el-color-danger-light-9);
}

/* 出参表格：外框由容器自己画（避免 el-table 边框模式把右侧挤出去被 overflow 裁掉），
   格子之间只画发丝竖线，字段/类型定宽，说明列吃剩余宽度 */
.chain-outputs {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--db-rule, var(--el-border-color-lighter));
  border-radius: var(--db-r-tag, 7px);
  overflow: hidden;
  background: var(--el-bg-color);
}

.chain-outputs__table {
  width: 100%;
  --el-table-border-color: var(--el-border-color-lighter);
  --el-table-header-bg-color: var(--el-fill-color-light);
  --el-table-tr-bg-color: transparent;
  --el-table-row-hover-bg-color: transparent;
}

.chain-outputs__table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.chain-outputs__table :deep(.el-table__cell) {
  padding: 5px 0;
  font-size: 12px;
  border-right: 0.5px solid var(--el-border-color-lighter);
}

.chain-outputs__table :deep(.el-table__header th.el-table__cell) {
  background: var(--el-fill-color-light);
  border-bottom: 1px solid var(--db-rule, var(--el-border-color-lighter));
}

.chain-outputs__table :deep(.el-table__body td.el-table__cell) {
  background: transparent;
}

.chain-outputs__table :deep(.el-table__body tr:last-child td.el-table__cell) {
  border-bottom: none;
}

.chain-outputs__table :deep(.el-table__row .el-table__cell:last-child),
.chain-outputs__table :deep(.el-table__header .el-table__cell:last-child) {
  border-right: none;
}

.chain-outputs__table :deep(.el-table__cell .cell) {
  padding: 0 8px;
  line-height: 18px;
}

.chain-outputs__table :deep(.el-table__header .cell) {
  font-size: 11px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}

.chain-outputs__name {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 500;
  color: var(--el-text-color-primary);
  word-break: break-all;
}

.chain-outputs__type {
  display: inline-block;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--db-accent-soft, var(--el-fill-color));
  color: var(--db-accent, var(--el-text-color-secondary));
  font-size: 10px;
  line-height: 16px;
}

.chain-outputs__desc {
  color: var(--el-text-color-secondary);
  word-break: break-word;
}
</style>
