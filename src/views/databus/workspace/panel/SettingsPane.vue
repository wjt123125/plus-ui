<!--
  设置 pane：左导航 + 右内容，三组：
  - 通知渠道 / 静默期：后端尚无独立配置接口，占位空态。
  - 系统与偏好：主题切换（复用项目 useDark）、日志保留天数（本地存储）。
  「告警规则」已独立成 alert-rule-list tab（列表）与 alert-rule-form tab（表单）；
  「告警记录」已独立成 AlertPane tab。
  红线：无路由依赖、不 import Layout、不自行 router.push；本 pane 只承载配置项。
-->
<template>
  <div class="settings-pane">
    <aside class="settings-nav">
      <div class="settings-user">
        <el-avatar :src="userStore.avatar" :size="40" />
        <div class="settings-user__info">
          <div class="settings-user__name">{{ userStore.nickname || '未登录用户' }}</div>
          <div class="settings-user__role">{{ roleLabel }}</div>
        </div>
      </div>

      <div class="settings-search">
        <el-input v-model="searchKeyword" placeholder="搜索设置" clearable>
          <template #prefix>
            <SvgIcon class="settings-search__icon" icon-class="lucide:search" />
          </template>
        </el-input>
      </div>

      <button
        v-for="g in filteredGroups"
        :key="g.key"
        class="settings-nav__item"
        :class="{ active: group === g.key }"
        @click="group = g.key"
      >
        <SvgIcon class="settings-nav__icon" :icon-class="g.icon" />
        <span>{{ g.label }}</span>
      </button>
    </aside>

    <div class="settings-content">
      <div v-if="group === 'system-pref'" class="settings-content__inner">
        <div class="page-header">
          <div class="page-title-wrap">
            <h2 class="page-title">系统与偏好</h2>
            <p class="page-subtitle">调整外观主题与数据保留时长。</p>
          </div>
        </div>

        <section class="setting-section">
          <h3 class="setting-section__title">外观设置</h3>
          <div class="setting-row">
            <div class="setting-row__text">
              <div class="setting-row__label">主题</div>
              <div class="setting-row__desc">选择浅色或深色界面</div>
            </div>
            <button
              type="button"
              class="theme-toggle"
              :class="{ 'is-dark': themeMode === 'dark' }"
              :aria-pressed="themeMode === 'dark'"
              aria-label="切换浅色/深色主题"
              @click="toggleTheme"
            >
              <span class="theme-toggle__thumb">
                <span class="theme-toggle__icons">
                  <SvgIcon class="theme-toggle__icon theme-toggle__icon--sun" icon-class="lucide:sun" />
                  <SvgIcon class="theme-toggle__icon theme-toggle__icon--moon" icon-class="lucide:moon" />
                </span>
              </span>
            </button>
          </div>
        </section>

        <section class="setting-section">
          <h3 class="setting-section__title">数据管理</h3>
          <div class="setting-row">
            <div class="setting-row__text">
              <div class="setting-row__label">日志保留天数</div>
              <div class="setting-row__desc">执行记录与告警记录的保留天数</div>
            </div>
            <el-input-number
              v-model="retentionDays"
              :min="1"
              :max="365"
              @change="handleRetentionChange"
            />
          </div>
        </section>
      </div>

      <div v-else class="settings-content__empty">
        <el-empty description="该设置项暂未开放" :image-size="72" />
      </div>
    </div>
  </div>
</template>

<script setup name="SettingsPane" lang="ts">
import { ElMessage } from 'element-plus';
import { useDark, useStorage } from '@vueuse/core';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import { useUserStore } from '@/store/modules/user';

/**
 * 设置 pane：左导航 + 右内容。
 * 分组：通知渠道（空态）/ 静默期（空态）/ 系统与偏好（主题、保留天数）。
 * 告警规则已独立成 alert-rule-list tab（列表）与 alert-rule-form tab（新增/编辑），不再挤在设置里。
 */

// settings pane 渲染 lucide 图标，需注入子集（幂等，与工作台其它组件共用一次注入）
useLucideSubset();

const userStore = useUserStore();

/** 左导航分组。通知渠道/静默期后端尚无独立配置接口，落占位空态；告警规则已独立成 tab。 */
const SETTINGS_GROUPS = [
  { key: 'notify-channel', label: '通知渠道', icon: 'lucide:send' },
  { key: 'silence-window', label: '静默期', icon: 'lucide:clock' },
  { key: 'system-pref', label: '系统与偏好', icon: 'lucide:settings' }
] as const;

const group = ref<string>('system-pref');

/* ------------------------------ 用户卡 ------------------------------ */

/** 角色编码 → 中文展示（兜底显示原编码） */
const ROLE_LABEL_MAP: Record<string, string> = {
  admin: '管理员'
};
const roleLabel = computed(() => {
  const code = userStore.roles?.[0];
  if (!code) return '用户';
  return ROLE_LABEL_MAP[code] ?? code;
});

/* ------------------------------ 搜索 ------------------------------ */

const searchKeyword = ref('');
const filteredGroups = computed(() => {
  const kw = searchKeyword.value.trim();
  if (!kw) return SETTINGS_GROUPS;
  return SETTINGS_GROUPS.filter((g) => g.label.includes(kw));
});

/* ------------------------------ 主题（复用项目 useDark 机制） ------------------------------ */

// 与 layout/Settings 抽屉一致：storageKey=useDarkKey，自动给 html 加/去 dark class 并持久化
const isDark = useDark({
  storageKey: 'useDarkKey',
  valueDark: 'dark',
  valueLight: 'light'
});
const themeMode = computed({
  get: () => (isDark.value ? 'dark' : 'light'),
  set: (v: string | number) => {
    isDark.value = v === 'dark';
  }
});
const handleThemeChange = () => {
  ElMessage.success(`已切换为${isDark.value ? '深色' : '浅色'}主题`);
};
const toggleTheme = () => {
  themeMode.value = themeMode.value === 'dark' ? 'light' : 'dark';
  handleThemeChange();
};

/* ------------------------------ 数据保留天数（无后端，先存本地） ------------------------------ */

const retentionDays = useStorage<number>('databus-retention-days', 30);
const handleRetentionChange = () => {
  ElMessage.success(`保留天数已设为 ${retentionDays.value} 天`);
};
</script>

<style lang="scss" scoped>
/* pane 骨架：吃满宿主高度，左导航定宽、右内容内滚（外层不出现双滚动条） */
.settings-pane {
  height: 100%;
  min-width: 0;
  display: flex;
  overflow: hidden;
  /* 透明：底色由工作台面板 .ws-panel 统一铺，pane 自身透明（decisions.md §十六） */
  background: transparent;
  /* 限宽居中：动态 padding 撑出两侧留白，导航+内容整体位于中央限宽列内（与 .db-pane-inner 同口径） */
  padding: 0 max(0px, calc((100% - var(--db-content-max, 92%)) / 2));
}

.settings-nav {
  flex-shrink: 0;
  width: 200px;
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: transparent;
  border-right: none;
  overflow-y: auto;
}

.settings-nav__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border: none;
  border-radius: var(--db-r-control, 10px);
  background: transparent;
  color: var(--el-text-color-regular, #363b41);
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;

  &:hover {
    background: var(--el-fill-color, #e8e8e8);
    color: var(--el-color-primary);
  }

  &.active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.settings-nav__icon {
  font-size: 16px;
  flex-shrink: 0;
}

/* 用户卡：头像 + 用户名 + 角色 */
.settings-user {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 12px 16px;

  /* 头像不许参与 flex 收缩：昵称过长时信息区占满剩余宽度，
     头像若被压缩（宽<高）圆就变成竖椭圆 */
  :deep(.el-avatar) {
    flex-shrink: 0;
  }
}

.settings-user__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.settings-user__name {
  font-size: 14px;
  font-weight: 600;
  color: var(--app-text-title, #1f2937);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-user__role {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

/* 搜索框 */
.settings-search {
  padding: 0 8px 12px;
}

.settings-search__icon {
  font-size: 16px;
  color: var(--el-text-color-placeholder);
}

.settings-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.settings-content__inner {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px 24px 32px;
}

.settings-content__empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.page-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.page-title {
  margin: 0;
  font-size: var(--app-font-size-title, 22px);
  font-weight: 700;
  color: var(--app-text-title, #1f2937);
}

.page-subtitle {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

/* 系统与偏好：分区块展示（对齐 Trae 设置页） */
.setting-section {
  background: var(--app-surface-bg, #fff);
  border: 1px solid var(--app-surface-border, #e5e7eb);
  border-radius: var(--db-r-card, 14px);
  padding: 8px 20px;
}

.setting-section__title {
  margin: 0;
  padding: 12px 0 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-top: 1px solid var(--el-border-color-lighter, #f0f2f5);

  &:first-child {
    border-top: none;
  }
}

.setting-row__text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.setting-row__label {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.setting-row__desc {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}

/* 主题开关：自绘 iOS 质感开关。
   不用 el-switch 的原因：其圆点固定 16px，放 14px 图标过挤，且图标色只能取浅色轨道色，
   无法按亮/暗态分别着色。自绘后尺寸、圆点阴影、图标交叉过渡都可控。
   颜色一律引用 EP 全局主题变量，跟随 settings.ts 的主题色配置，不在组件内写死。 */
.theme-toggle {
  --toggle-w: 46px;
  --toggle-h: 26px;
  --toggle-pad: 2px;
  --toggle-thumb: calc(var(--toggle-h) - var(--toggle-pad) * 2);

  position: relative;
  flex-shrink: 0;
  width: var(--toggle-w);
  height: var(--toggle-h);
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--el-fill-color-darker);
  cursor: pointer;
  transition: background-color 0.24s ease;

  &:hover {
    background: var(--el-fill-color-dark);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary-light-7);
    outline-offset: 2px;
  }
}

.theme-toggle__thumb {
  position: absolute;
  top: var(--toggle-pad);
  left: var(--toggle-pad);
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--toggle-thumb);
  height: var(--toggle-thumb);
  border-radius: 50%;
  background: var(--el-color-white);
  box-shadow: var(--el-box-shadow-lighter);
  transition: transform 0.26s cubic-bezier(0.4, 0, 0.2, 1);
}

/* 两个图标叠在同一格，靠透明度+旋转做交叉过渡，避免 v-if 切换时的闪跳 */
.theme-toggle__icons {
  display: grid;
  place-items: center;
  font-size: 13px;
}

.theme-toggle__icon {
  grid-area: 1 / 1;
  transition: opacity 0.18s ease, transform 0.26s cubic-bezier(0.4, 0, 0.2, 1);
}

.theme-toggle__icon--sun {
  color: var(--el-color-warning);
  opacity: 1;
  transform: none;
}

.theme-toggle__icon--moon {
  color: var(--el-color-primary);
  opacity: 0;
  transform: rotate(-75deg) scale(0.7);
}

.theme-toggle.is-dark {
  background: var(--el-color-primary);

  &:hover {
    background: var(--el-color-primary-light-3);
  }

  .theme-toggle__thumb {
    transform: translateX(calc(var(--toggle-w) - var(--toggle-thumb) - var(--toggle-pad) * 2));
  }

  .theme-toggle__icon--sun {
    opacity: 0;
    transform: rotate(75deg) scale(0.7);
  }

  .theme-toggle__icon--moon {
    opacity: 1;
    transform: none;
  }
}
</style>
