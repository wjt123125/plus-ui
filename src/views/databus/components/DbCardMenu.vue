<!--
  通用卡片下拉菜单面板（databus 通用件）。
  放在 el-dropdown 的 #dropdown 插槽内：搜索框固定在顶部，仅下方选项列表滚动，
  列表项由默认插槽传入（通常是 el-dropdown-item + DbCardOption）。
-->
<template>
  <el-dropdown-menu class="db-card-menu">
    <li
      v-if="searchable"
      class="db-card-menu__search"
      role="presentation"
      @click.stop
      @keydown.stop
    >
      <el-input
        :model-value="search"
        size="small"
        clearable
        :placeholder="searchPlaceholder"
        :aria-label="searchPlaceholder"
        @update:model-value="emit('update:search', $event)"
      >
        <template #prefix>
          <SvgIcon icon-class="lucide:search" />
        </template>
      </el-input>
    </li>
    <li
      class="db-card-menu__scroll"
      :style="{ maxHeight: `${maxHeight}px` }"
      role="presentation"
    >
      <ul class="db-card-menu__list">
        <slot />
      </ul>
      <div v-if="empty" class="db-card-menu__empty">{{ emptyText }}</div>
    </li>
  </el-dropdown-menu>
</template>

<script setup lang="ts">
defineOptions({ name: 'DbCardMenu' });

withDefaults(
  defineProps<{
    /** 搜索关键词（v-model:search） */
    search?: string;
    searchable?: boolean;
    searchPlaceholder?: string;
    /** 选项为空时显示空态文案 */
    empty?: boolean;
    emptyText?: string;
    /** 选项列表最大高度（px），超出后列表内滚动 */
    maxHeight?: number;
  }>(),
  {
    search: '',
    searchable: true,
    searchPlaceholder: '搜索',
    empty: false,
    emptyText: '暂无匹配项',
    maxHeight: 220
  }
);

const emit = defineEmits<{
  'update:search': [value: string];
}>();
</script>

<style lang="scss" scoped>
:global(.db-card-menu) {
  box-sizing: border-box;
  width: 100%;
}

:global(.db-card-menu .el-dropdown-menu__item) {
  padding: 6px 10px;
  line-height: 1.4;
}

.db-card-menu__search {
  padding: 4px 6px 6px;
  list-style: none;

  :deep(.el-input__wrapper) {
    border-radius: 8px;
  }
}

.db-card-menu__scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
  scrollbar-width: thin;
  scrollbar-color: rgba(120, 120, 128, 0.4) transparent;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(120, 120, 128, 0.38);
  }

  &::-webkit-scrollbar-thumb:hover {
    background: rgba(120, 120, 128, 0.58);
  }
}

.db-card-menu__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.db-card-menu__empty {
  padding: 10px 12px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
}
</style>
