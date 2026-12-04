<!--
  监控时间窗分段控件。总览与详情共用同一个 useMonitorWindow 单例，
  任意一页改时段，两页都会按新窗口重取（全局一个时间窗）。
-->
<template>
  <div class="seg-control" role="group" aria-label="时间范围">
    <button
      v-for="p in presets"
      :key="p.value"
      type="button"
      class="seg-item"
      :class="{ active: !customRange && hours === p.value }"
      :disabled="disabled"
      @click="selectPreset(p.value)"
    >
      {{ p.label }}
    </button>
    <el-popover
      v-model:visible="rangeVisible"
      placement="bottom-end"
      :width="320"
      trigger="click"
      :teleported="false"
    >
      <template #reference>
        <button
          type="button"
          class="seg-item seg-item-custom"
          :class="{ active: !!customRange }"
          :disabled="disabled"
          :title="customTitle"
        >
          {{ customLabel }}
        </button>
      </template>
      <div class="shortcut-list">
        <button
          v-for="s in shortcuts"
          :key="s.value"
          type="button"
          class="shortcut-chip"
          @click="pickShortcut(s.value)"
        >
          {{ s.label }}
        </button>
      </div>
      <el-date-picker
        v-model="customRange"
        type="daterange"
        value-format="YYYY-MM-DD"
        :teleported="false"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        style="width: 100%"
        @change="handleCustomRange"
      />
    </el-popover>
  </div>
</template>

<script setup name="MonitorWindowBar" lang="ts">
import { ref } from 'vue';
import { useMonitorWindow } from '../../composables/useMonitorWindow';

withDefaults(defineProps<{ disabled?: boolean }>(), { disabled: false });

const {
  hours,
  customRange,
  presets,
  shortcuts,
  customLabel,
  customTitle,
  selectPreset,
  applyShortcut,
  handleCustomRange
} = useMonitorWindow();

const rangeVisible = ref(false);

/** 快捷区间：选完即收起弹层（日期选择器需要继续操作，不自动收） */
const pickShortcut = (h: number) => {
  applyShortcut(h);
  rangeVisible.value = false;
};
</script>

<style scoped lang="scss">
.seg-control {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--db-r-pill, 999px);
  background: var(--db-bg-subtle, rgba(120, 120, 128, 0.12));
}

.seg-item {
  border: 0;
  background: transparent;
  padding: 4px 12px;
  border-radius: var(--db-r-pill, 999px);
  font-family: inherit;
  font-size: 12px;
  color: var(--db-ink-muted, #6e6e73);
  cursor: pointer;
  transition: all var(--db-dur-fast, 0.14s) var(--db-ease, ease);
  white-space: nowrap;

  &:hover:not(:disabled) {
    color: var(--db-ink, #1c1c1e);
  }

  &.active {
    background: var(--db-bg-solid, #ffffff);
    color: var(--db-ink, #1c1c1e);
    box-shadow: var(--db-shadow-xs, 0 1px 2px rgba(0, 0, 0, 0.04));
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

/* 自定义段固定宽度：选中后文案变长也不会把整排按钮挤走 */
.seg-item-custom {
  width: 112px;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 自定义弹层里的常用区间快捷项 */
.shortcut-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.shortcut-chip {
  border: 0.5px solid var(--db-rule, rgba(60, 60, 67, 0.12));
  background: transparent;
  padding: 4px 10px;
  border-radius: var(--db-r-pill, 999px);
  font-family: inherit;
  font-size: 12px;
  color: var(--db-ink-secondary, #3a3a3c);
  cursor: pointer;
  transition: all var(--db-dur-fast, 0.14s) var(--db-ease, ease);

  &:hover {
    border-color: var(--db-rule-strong, rgba(60, 60, 67, 0.24));
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }
}
</style>