<!-- OBJECT_ROWS：List<Bean> 行编辑（boList/fields/mappings 等）。
     列＝元素 Bean 的 fields；标量列行内 FieldControl；OBJECT 列用 popover 弹层
     （行内塞分组表单太宽，如 boCreate.rewrite）；其余容器型列兜底 JSON 高级模式。
     行对象是父模型数组内同一引用，直接改属性；增删行替换数组并冒泡 change。 -->
<template>
  <div class="object-rows">
    <div v-if="!rows.length" class="object-rows__empty">暂无行，点下方按钮添加</div>
    <div v-for="(row, rowIndex) in rows" :key="rowIndex" class="object-rows__row">
      <div
        v-for="col in fields"
        :key="col.name"
        class="object-rows__cell"
        :class="cellClass(col)"
      >
        <!-- 行内嵌套对象：弹层编辑（boCreate.boList[].rewrite） -->
        <el-popover
          v-if="col.widget === 'OBJECT'"
          placement="bottom-start"
          :width="340"
          trigger="click"
        >
          <template #reference>
            <el-button size="small" plain @click="ensureNested(rowIndex, col)">
              {{ nestedLabel(row[col.name]) }}
            </el-button>
          </template>
          <div class="object-rows__nested-title">{{ col.label || col.name }}</div>
          <SchemaField
            v-for="child in col.fields ?? []"
            :key="child.name"
            :field="child"
            :model="nestedModel(row, col)"
            :name-path="`${col.name}.${child.name}`"
            @change="emitChange"
          />
        </el-popover>

        <FieldControl
          v-else
          :field="cellField(col)"
          :model-value="row[col.name]"
          @update:model-value="onCellUpdate(rowIndex, col.name, $event)"
        />
      </div>
      <!-- 删除按钮不常显：鼠标悬停 / 聚焦该行才出现 -->
      <el-button
        class="object-rows__remove"
        link
        type="danger"
        :icon="Delete"
        :aria-label="`删除第 ${rowIndex + 1} 行`"
        @click="removeRow(rowIndex)"
      />
    </div>
    <el-tooltip content="添加一行" placement="top">
      <el-button
        class="object-rows__add"
        size="small"
        :icon="Plus"
        aria-label="添加一行"
        @click="addRow"
      />
    </el-tooltip>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ElButton, ElPopover, ElTooltip } from 'element-plus';
import { Delete, Plus } from '@element-plus/icons-vue';
import type { PropSchema } from '@/api/databus/component/types';
import FieldControl from '../FieldControl.vue';
import SchemaField from '../SchemaField.vue';

defineOptions({ name: 'ObjectRowsEditor' });

const props = defineProps<{
  modelValue?: unknown;
  fields: PropSchema[];
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: unknown): void;
  (e: 'change'): void;
}>();

const rows = computed<Record<string, unknown>[]>(() =>
  Array.isArray(props.modelValue) ? (props.modelValue as Record<string, unknown>[]) : []
);

/** 行内无表头：列宽按控件形态分配，文本类均分，枚举/数值/开关/对象按钮各自定宽 */
function cellClass(col: PropSchema): string {
  if (col.widget === 'SELECT') return 'object-rows__cell--select';
  if (col.widget === 'NUMBER') return 'object-rows__cell--number';
  if (col.widget === 'BOOLEAN' || col.widget === 'OBJECT') return 'object-rows__cell--fixed';
  return '';
}

/** 无表头时下拉的占位文案退回列名，否则一排「请选择」分不清哪列是哪列 */
function cellField(col: PropSchema): PropSchema {
  if (col.widget === 'SELECT' && !col.placeholder) {
    return { ...col, placeholder: col.label || col.name || '请选择' };
  }
  return col;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 弹层打开时确保嵌套对象已建（行内预建，避免子控件写冻结空对象） */
function ensureNested(index: number, col: PropSchema) {
  const row = rows.value[index];
  if (row && !isPlainObject(row[col.name])) {
    row[col.name] = {};
    emitChange();
  }
}

/** 嵌套 SchemaField 的模型；未建时给冻结空对象（渲染只读兜底，点击时 ensureNested 已预建） */
const FROZEN_EMPTY = Object.freeze({}) as Record<string, unknown>;
function nestedModel(row: Record<string, unknown>, col: PropSchema): Record<string, unknown> {
  const v = row[col.name];
  return isPlainObject(v) ? v : FROZEN_EMPTY;
}

function nestedLabel(value: unknown): string {
  if (!isPlainObject(value)) return '设置';
  return Object.keys(value).length ? '编辑策略' : '设置';
}

function commit(next: Record<string, unknown>[]) {
  emit('update:modelValue', next);
  emit('change');
}

function addRow() {
  commit([...rows.value, {}]);
}

function removeRow(index: number) {
  commit(rows.value.filter((_, i) => i !== index));
}

function onCellUpdate(index: number, name: string, value: unknown) {
  const next = rows.value.map((row, i) => {
    if (i !== index) return row;
    return { ...row, [name]: value };
  });
  commit(next);
}

function emitChange() {
  emit('change');
}
</script>

<style scoped>
/* 行列表形态（对齐子链入参映射）：不套表格，一行一组控件，删除图标收进 hover */
.object-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  min-width: 0;
}

.object-rows__row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.object-rows__cell {
  flex: 1 1 0;
  min-width: 0;
}

.object-rows__cell--select {
  flex: 0 1 118px;
  min-width: 92px;
}

.object-rows__cell--number {
  flex: 0 0 112px;
  min-width: 0;
}

.object-rows__cell--fixed {
  flex: 0 0 auto;
}

.object-rows__remove {
  flex: none;
  padding: 4px;
  opacity: 0;
  transition: opacity 0.15s;
  color: var(--el-color-danger);
}

.object-rows__row:hover .object-rows__remove,
.object-rows__row:focus-within .object-rows__remove {
  opacity: 1;
}

@media (hover: none) {
  .object-rows__remove {
    opacity: 1;
  }
}

.object-rows__add {
  align-self: flex-start;
  border: none;
}

.object-rows__empty {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.object-rows__nested-title {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}
</style>
