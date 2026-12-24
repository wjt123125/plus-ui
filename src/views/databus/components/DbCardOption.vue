<!--
  通用卡片菜单单行选项（databus 通用件）。
  结构固定为「可选状态圆点 + 可选等宽短码 + 主文案」，字号紧凑，窄菜单内也能整行显示。
-->
<template>
  <span class="db-card-option" :class="{ 'is-active': active }">
    <DbStatusDot v-if="tone" :tone="tone" :title="dotTitle" />
    <span v-if="code" class="db-card-option__code">{{ code }}</span>
    <span class="db-card-option__label">
      <slot>{{ label }}</slot>
    </span>
  </span>
</template>

<script setup lang="ts">
import DbStatusDot from './DbStatusDot.vue';

defineOptions({ name: 'DbCardOption' });

withDefaults(
  defineProps<{
    /** 主文案；也可用默认插槽覆盖 */
    label?: string;
    /** 前置短码（如 #ID、字段名），等宽小字显示 */
    code?: string;
    /** 前置状态圆点语义色；不传不显示圆点 */
    tone?: 'success' | 'danger' | 'warning' | 'muted';
    dotTitle?: string;
    active?: boolean;
  }>(),
  {
    label: '',
    code: '',
    tone: undefined,
    dotTitle: undefined,
    active: false
  }
);
</script>

<style lang="scss" scoped>
.db-card-option {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
}

.db-card-option__code {
  flex: none;
  color: var(--el-text-color-secondary);
  font-family: ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.db-card-option__label {
  flex: none;
  color: var(--el-text-color-primary);
  font-variant-numeric: tabular-nums;
}

.db-card-option.is-active .db-card-option__label {
  font-weight: 600;
}
</style>
