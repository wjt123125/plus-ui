<!--
  通用触发器卡片（databus 通用件，输入内核与其他场景共用）。
  可单独作为操作卡片，也可作为 el-dropdown / el-popover 的触发元素：
  - subtle：浅灰底，承载普通信息（如当前选择项）
  - accent：墨黑底，承载主要上下文/强调入口
  图标、计数徽标、下拉箭头均按需开启；默认插槽放文案或状态圆点 + 文本。
-->
<template>
  <button
    ref="btnRef"
    type="button"
    class="db-card"
    :class="[`db-card--${tone}`, { 'has-count': hasCount }]"
    :disabled="disabled"
  >
    <slot name="icon">
      <SvgIcon v-if="icon" :icon-class="icon" class="db-card__icon" />
    </slot>
    <span class="db-card__label"><slot /></span>
    <span v-if="hasCount" class="db-card__count">{{ count }}</span>
    <SvgIcon v-if="caret" icon-class="lucide:chevron-down" class="db-card__caret" />
  </button>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

defineOptions({ name: 'DbCard' });

const props = withDefaults(
  defineProps<{
    /** subtle=浅灰常规，accent=墨黑强调 */
    tone?: 'subtle' | 'accent';
    /** lucide 图标名（必须落在离线子集内），也可用 #icon 插槽覆盖 */
    icon?: string;
    /** 数量徽标（薄荷绿小圆标）；不传则不显示 */
    count?: string | number;
    /** 是否显示下拉箭头 */
    caret?: boolean;
    disabled?: boolean;
  }>(),
  {
    tone: 'subtle',
    icon: '',
    count: undefined,
    caret: false,
    disabled: false
  }
);

const btnRef = ref<HTMLButtonElement | null>(null);
const hasCount = computed(() => props.count !== undefined && props.count !== null);

defineExpose({
  /** 取真实按钮节点：供宿主测宽、作为气泡锚点 */
  getEl: () => btnRef.value
});
</script>

<style lang="scss" scoped>
.db-card {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  min-width: 0;
  padding: 0 11px;
  border: 0;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s, transform 0.12s, opacity 0.15s;

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid var(--db-accent, #1c1c1e);
    outline-offset: 2px;
  }

  &--subtle {
    max-width: 100%;
    background: var(--db-surface-subtle, rgba(120, 120, 128, 0.08));
    color: var(--db-ink-secondary, #3a3a3c);

    &:hover:not(:disabled) {
      background: var(--db-accent-soft, rgba(120, 120, 128, 0.14));
    }
  }

  &--accent {
    flex: none;
    padding-right: 8px;
    background: var(--db-accent, #1c1c1e);
    color: var(--db-surface, #fff);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);

    &:hover:not(:disabled) {
      background: var(--db-accent-hover, #3a3a3c);
    }
  }
}

.db-card__icon {
  flex: none;
  width: 13px;
  height: 13px;
}

.db-card__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.db-card__caret {
  flex: none;
  width: 12px;
  height: 12px;
  opacity: 0.55;
}

.db-card__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--db-mint, #0fdc78);
  color: #0b3d24;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
</style>
