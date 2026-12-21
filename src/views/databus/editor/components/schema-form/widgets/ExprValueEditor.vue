<!-- JSON + DATA 混合值控件（setValue.value 类字段，设计稿 §6.4）：
     字符串态走 ExprInput（常量 / {{ }} 表达式，覆盖 80% 配置）；
     数字/布尔/对象/数组等复杂类型 v1 不在表单内编辑，提示去 JSON 高级模式，避免误转型。 -->
<template>
  <div class="expr-value">
    <ExprInput
      v-if="isString"
      :model-value="(modelValue as string | null) ?? ''"
      :placeholder="placeholder || defaultPlaceholder"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <el-input v-else :model-value="complexPreview" readonly placeholder="（空）">
      <template #suffix>
        <el-tooltip
          content="当前值为数字/布尔/对象/数组，表单模式不直接编辑，避免类型误转；请切到 JSON 高级模式修改"
          placement="top"
          :show-after="200"
        >
          <span class="expr-value__tag">复杂类型</span>
        </el-tooltip>
      </template>
    </el-input>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ElInput, ElTooltip } from 'element-plus';
import ExprInput from './ExprInput.vue';

defineOptions({ name: 'ExprValueEditor' });

// 不用 withDefaults：modelValue 是 unknown，字符串默认值会把 prop 类型收窄成 string
const props = defineProps<{
  modelValue?: unknown;
  placeholder?: string;
}>();

const defaultPlaceholder = '常量 或 {{ $.nodes.<节点>.<字段> }}';

const emit = defineEmits<{
  (e: 'update:modelValue', value: unknown): void;
}>();

const isString = computed(() => typeof props.modelValue === 'string');

const complexPreview = computed(() => {
  const v = props.modelValue;
  if (v == null) return '';
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
});
</script>

<style scoped>
.expr-value__tag {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: var(--db-r-pill, 999px);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: var(--db-fs-xs, 11px);
  line-height: 18px;
  cursor: help;
}
</style>
