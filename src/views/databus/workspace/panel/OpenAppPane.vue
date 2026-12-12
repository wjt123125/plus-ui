<!--
  开放应用 pane（2026-12-12 tab 化）：外部系统接入面收成一个工作台 tab。
  - 应用：只读列表，新增/编辑/密钥一律上抛宿主开「详情 tab」（2026-12-13 去掉弹窗与抽屉）；
  - 审计：外部调用流水，按应用/方法/状态码筛选，只读；
  - 接口文档：外部系统的接入说明（OpenApiDoc）。
  红线：无路由依赖、不 import Layout、不自行 router.push；动作一律 emit 上抛。
-->
<template>
  <div class="open-app-pane">
    <div class="open-app-pane__scroll">
      <div class="db-pane-inner">
        <div class="page-header">
          <div class="page-title-wrap">
            <h2 class="page-title">开放应用</h2>
            <p class="page-subtitle">共 {{ appTotal }} 个应用，外部系统凭 API Key 调用，不走登录态。</p>
          </div>
          <button
            v-if="view !== 'guide'"
            v-hasPermi="['databus:open:add']"
            class="add-btn db-float"
            @click="openApp('new', '新建应用')"
          >
            <el-icon><Plus /></el-icon>
            <span>新增应用</span>
          </button>
        </div>

        <div class="open-app-pane__scopes">
          <DbSeg :options="viewOptions" :model-value="view" @change="changeView" />
        </div>

        <!-- ---------------- 应用 ---------------- -->
        <template v-if="view === 'apps'">
          <div class="search-form">
            <div class="search-input-wrapper">
              <el-icon class="search-input-icon"><Search /></el-icon>
              <el-input
                v-model="appQuery.appName"
                class="search-input"
                placeholder="搜索应用名称..."
                clearable
                @keyup.enter="searchApps"
                @clear="searchApps"
              />
              <button type="button" class="search-submit-btn" @click="searchApps">搜索</button>
            </div>
          </div>

          <div class="filter-bar">
            <el-input
              v-model="appQuery.appCode"
              class="filter-item"
              placeholder="应用编码"
              clearable
              @keyup.enter="searchApps"
              @clear="searchApps"
            />
            <DbSeg
              :options="appStatusOptions"
              :model-value="appQuery.status"
              @change="(v) => changeAppStatus(String(v))"
            />
          </div>

          <ul v-if="apps.length > 0" v-loading="appLoading" class="db-list db-list--framed">
            <!-- 行点击＝进详情 tab（同连接列表：行是最高频动作，密钥在详情里签发） -->
            <li
              v-for="app in apps"
              :key="String(app.id)"
              class="db-row db-float is-clickable"
              @click="openApp(app.id ?? 'new', app.appName)"
            >
              <span class="db-row__icon app-tile">
                <SvgIcon icon-class="lucide:key-round" />
              </span>
              <div class="db-row__meta">
                <div class="db-row__line">
                  <StatusDot
                    :tone="app.status === '0' ? 'success' : 'info'"
                    :label="app.status === '0' ? '已启用' : '已停用'"
                  />
                  <span class="db-row__name" :title="app.appName">{{ app.appName }}</span>
                </div>
                <!-- 编码 / 调用范围收进 hover hint，常态行只留名称与状态 -->
                <div class="db-row__summary db-row__hint db-row__hint--indent">
                  <span class="app-code-wrap">
                    <span class="db-mono app-code">{{ app.appCode }}</span>
                    <button type="button" class="db-row__copy" title="复制编码" @click.stop="copyCode(app.appCode)">
                      <SvgIcon icon-class="lucide:copy" />
                    </button>
                  </span>
                  <span class="app-scopes">{{ scopesText(app.scopes) }}</span>
                </div>
              </div>
              <div class="db-row__aside app-rate">{{ app.rateLimit ?? 60 }} 次/分钟</div>
              <div class="db-row__ops" @click.stop>
                <el-dropdown
                  trigger="click"
                  placement="bottom-end"
                  popper-class="db-menu-popper"
                  @command="(cmd: string) => onAppCommand(app, cmd)"
                >
                  <el-button size="small" text class="db-row__more" aria-label="更多操作">
                    <svg class="db-row__dots" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                      <circle cx="12" cy="5" r="2.4" fill="currentColor" />
                      <circle cx="12" cy="12" r="2.4" fill="currentColor" />
                      <circle cx="12" cy="19" r="2.4" fill="currentColor" />
                    </svg>
                  </el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item class="db-menu-item is-primary" command="edit">
                        <el-icon><Edit /></el-icon><span>编辑</span>
                      </el-dropdown-item>
                      <el-dropdown-item
                        v-hasPermi="['databus:open:edit']"
                        class="db-menu-item is-danger"
                        @click.prevent
                      >
                        <DbConfirmBubble
                          title="删除应用"
                          :content="`删除后该应用的密钥全部失效，外部系统将无法再调用。确认删除「${app.appName}」？`"
                          confirm-text="删除"
                          danger
                          @confirm="removeApp(app)"
                        >
                          <span>
                            <el-icon><Delete /></el-icon><span>删除</span>
                          </span>
                        </DbConfirmBubble>
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </li>
          </ul>
          <el-empty v-else-if="!appLoading" description="暂无开放应用" />

          <pagination
            v-show="appTotal > 0"
            v-model:page="appQuery.pageNum"
            v-model:limit="appQuery.pageSize"
            :total="appTotal"
            @pagination="loadApps()"
          />
        </template>

        <!-- ---------------- 审计 ---------------- -->
        <template v-else-if="view === 'audits'">
          <div class="filter-bar">
            <el-select
              v-model="auditQuery.appId"
              class="filter-item"
              placeholder="全部应用"
              clearable
              @change="searchAudits"
            >
              <el-option
                v-for="app in apps"
                :key="String(app.id)"
                :label="app.appName"
                :value="String(app.id)"
              />
            </el-select>
            <el-select
              v-model="auditQuery.method"
              class="filter-item"
              placeholder="全部方法"
              clearable
              @change="searchAudits"
            >
              <el-option v-for="m in METHOD_OPTIONS" :key="m" :label="m" :value="m" />
            </el-select>
            <el-input
              v-model="auditQuery.status"
              class="filter-item"
              placeholder="状态码（如 200 / 401）"
              clearable
              @keyup.enter="searchAudits"
              @clear="searchAudits"
            />
          </div>

          <ul v-if="audits.length > 0" v-loading="auditLoading" class="db-list db-list--framed">
            <li v-for="row in audits" :key="String(row.id)" class="db-row db-float">
              <div class="db-row__meta">
                <div class="db-row__line">
                  <StatusDot
                    :tone="auditTone(row.status)"
                    :label="String(row.status ?? '-')"
                    :title="row.errorMsg || undefined"
                  />
                  <span class="db-mono open-app-pane__code">{{ row.method }} {{ row.path }}</span>
                </div>
                <div class="db-row__hint db-row__hint--indent">
                  <div class="db-row__summary">
                    {{ row.errorMsg || `${row.latency ?? 0} ms` }}
                  </div>
                  <div class="db-row__hint-line db-mono">
                    <span>{{ appLabel(row.appId) }}</span>
                    <span>{{ row.ip || '-' }}</span>
                    <span class="db-row__hint-time">{{ fmtTime(row.createTime) }}</span>
                  </div>
                </div>
              </div>
              <div class="db-row__aside db-mono">{{ row.latency ?? 0 }} ms</div>
            </li>
          </ul>
          <el-empty v-else-if="!auditLoading" description="暂无调用记录（外部系统调一次接口才会产生一行）" />

          <pagination
            v-show="auditTotal > 0"
            v-model:page="auditQuery.pageNum"
            v-model:limit="auditQuery.pageSize"
            :total="auditTotal"
            @pagination="loadAudits()"
          />
        </template>

        <!-- ---------------- 接口文档 ---------------- -->
        <template v-else>
          <OpenApiDoc />
        </template>
      </div>
    </div>

  </div>
</template>

<script setup name="OpenAppPane" lang="ts">
/**
 * 开放应用 pane：应用列表 + 调用审计 + 接口文档。
 * 应用的新增/编辑/密钥自 2026-12-13 起走详情 tab（kind=open-app-form），这里只留只读列表，
 * 点击行/新增按钮一律 emit('open') 上抛宿主。
 * 鉴权失败类审计行没有 appId，列表里按「未通过鉴权」展示。
 */
import { Delete, Edit, Plus, Search } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { reactive, ref, watch } from 'vue';
import {
  delOpenApp,
  listOpenApp,
  listOpenAudit,
  OPEN_APP_STATUS_OPTIONS,
  OPEN_SCOPE_OPTIONS
} from '@/api/databus/open';
import type { OpenAppVo, OpenAuditVo } from '@/api/databus/open/types';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import DbConfirmBubble from '@/views/databus/components/DbConfirmBubble.vue';
import DbSeg, { type DbSegOption } from '../components/DbSeg.vue';
import StatusDot from '../components/StatusDot.vue';
import OpenApiDoc from './OpenApiDoc.vue';
import { usePaneRefresh } from '../composables/usePaneRefresh';

const props = withDefaults(
  defineProps<{
    /** 当前 tab 是否激活（切回来时重取，避免看到别处改过的旧值） */
    active?: boolean;
    /** 宿主主动刷新令牌 */
    refreshToken?: number;
  }>(),
  { active: true, refreshToken: 0 }
);

const emit = defineEmits<{
  /** 开开放应用详情 tab：id='new' 即新建（宿主按同 id 单例去重） */
  (e: 'open', id: number | string, title: string): void;
}>();

useLucideSubset();

/** 进详情 tab：新增/编辑/行点击共用一条出口 */
function openApp(id: number | string, title: string) {
  emit('open', id, title);
}

/* ------------------------------ 视图切换 ------------------------------ */

type PaneView = 'apps' | 'audits' | 'guide';

const view = ref<PaneView>('apps');
const viewOptions: DbSegOption[] = [
  { label: '应用', value: 'apps' },
  { label: '调用审计', value: 'audits' },
  { label: '接口文档', value: 'guide' }
];

function changeView(value: string | number) {
  view.value = value as PaneView;
  if (view.value === 'audits') {
    void loadAudits();
  } else if (view.value === 'apps' && !apps.value.length) {
    void loadApps();
  }
}

/* ------------------------------ 应用列表 ------------------------------ */

const apps = ref<OpenAppVo[]>([]);
const appTotal = ref(0);
const appLoading = ref(false);

const appQuery = reactive<{ pageNum: number; pageSize: number; appName: string; appCode: string; status: string }>({
  pageNum: 1,
  pageSize: 10,
  appName: '',
  appCode: '',
  status: ''
});

const appStatusOptions: DbSegOption[] = [
  { value: '', label: '全部' },
  ...OPEN_APP_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))
];

function changeAppStatus(value: string) {
  appQuery.status = value;
  searchApps();
}

function searchApps() {
  appQuery.pageNum = 1;
  void loadApps();
}

async function loadApps() {
  if (appLoading.value) {
    return;
  }
  appLoading.value = true;
  try {
    const res = await listOpenApp(appQuery);
    apps.value = res.data?.rows ?? [];
    appTotal.value = res.data?.total ?? 0;
  } finally {
    appLoading.value = false;
  }
}

/** scopes 以逗号字符串落库，前端拆成标签 */
function splitScopes(scopes?: string | null): string[] {
  return (scopes ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function scopeLabel(value: string): string {
  return OPEN_SCOPE_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

/** 调用范围压成一行文本（行 hint 里不铺标签，保持与告警规则行同一密度） */
function scopesText(scopes?: string | null): string {
  const list = splitScopes(scopes);
  return list.length ? list.map(scopeLabel).join(' · ') : '全部范围';
}

/** 复制应用编码：编码是外部系统对接的唯一凭据，行内一键带走 */
function copyCode(code?: string | null) {
  const text = (code ?? '').trim();
  if (!text) {
    return;
  }
  navigator.clipboard.writeText(text).then(
    () => ElMessage.success(`已复制编码：${text}`),
    () => ElMessage.warning('复制失败，请手动选择文本复制')
  );
}

function onAppCommand(app: OpenAppVo, command: string) {
  if (command === 'edit') {
    openApp(app.id ?? 'new', app.appName);
  }
}

/* ------------------------------ 删除应用 ------------------------------ */

async function removeApp(app: OpenAppVo) {
  if (app.id == null) {
    return;
  }
  await delOpenApp(app.id);
  ElMessage.success('已删除');
  await loadApps();
}

function appLabel(appId?: number | string | null): string {
  if (appId == null) {
    return '未通过鉴权';
  }
  return apps.value.find((a) => String(a.id) === String(appId))?.appName ?? `应用 ${appId}`;
}

/* ------------------------------ 审计列表 ------------------------------ */

const METHOD_OPTIONS = ['GET', 'POST', 'PUT', 'DELETE'];

const audits = ref<OpenAuditVo[]>([]);
const auditTotal = ref(0);
const auditLoading = ref(false);

const auditQuery = reactive<{
  pageNum: number;
  pageSize: number;
  appId: string;
  method: string;
  status: string;
}>({ pageNum: 1, pageSize: 10, appId: '', method: '', status: '' });

function searchAudits() {
  auditQuery.pageNum = 1;
  void loadAudits();
}

async function loadAudits() {
  if (auditLoading.value) {
    return;
  }
  auditLoading.value = true;
  try {
    const res = await listOpenAudit({
      pageNum: auditQuery.pageNum,
      pageSize: auditQuery.pageSize,
      appId: auditQuery.appId || undefined,
      method: auditQuery.method || undefined,
      status: auditQuery.status ? Number(auditQuery.status) || undefined : undefined
    });
    audits.value = res.data?.rows ?? [];
    auditTotal.value = res.data?.total ?? 0;
  } finally {
    auditLoading.value = false;
  }
}

function auditTone(status?: number | null): 'success' | 'danger' | 'warning' | 'info' {
  if (status == null) {
    return 'info';
  }
  if (status < 400) {
    return 'success';
  }
  return status < 500 ? 'warning' : 'danger';
}

/** ISO 时间 → 本地可读（后端返回 yyyy-MM-ddTHH:mm:ss） */
function fmtTime(value?: string | null): string {
  return value ? value.replace('T', ' ').slice(0, 19) : '';
}

/* ------------------------------ 取数时机 ------------------------------ */

const reload = () => {
  if (view.value === 'apps') {
    return loadApps();
  }
  if (view.value === 'audits') {
    return loadAudits();
  }
  return Promise.resolve();
};

usePaneRefresh(props, reload);

// 切回该 tab 时重取当前视图（首帧由 usePaneRefresh 挂载取数，这里只管 false → true）
watch(
  () => props.active,
  (v) => {
    if (v) void reload();
  }
);
</script>

<style lang="scss" scoped>
.open-app-pane {
  height: 100%;
  min-width: 0;
  overflow: hidden;
  background: transparent;
}

/* 列表视图：滚动区吃满 pane 高度（内层滚动，外层不出现双滚动条） */
.open-app-pane__scroll {
  height: 100%;
  overflow-y: auto;
  background: transparent;
}

.open-app-pane__scopes {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

/* 应用编码 / 请求路径一律等宽，便于对账 */
.open-app-pane__code {
  font-size: 12px;
  color: var(--el-text-color-secondary);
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
  min-width: 0;
}

.page-title {
  margin: 0;
  font-size: var(--app-font-size-title, 22px);
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--db-ink, #1c1c1e);
}

.page-subtitle {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

/* 页头主操作：与告警规则 / 连接管理同一颗渐变胶囊 */
.add-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 20px;
  border: none;
  border-radius: 9999px;
  background: linear-gradient(
    135deg,
    var(--el-color-primary) 0%,
    var(--el-color-primary-light-3) 100%
  );
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
  --db-zoom: 1.015;
}

/* 搜索框：与连接管理同款拼接输入 + 右侧搜索按钮 */
.search-form {
  width: 100%;
}

.search-input-wrapper {
  display: flex;
  align-items: center;
  gap: 0;
  background: var(--el-bg-color, #fff);
  border: 2px solid var(--el-border-color, #e8eaec);
  border-radius: 12px;
  padding: 4px 4px 4px 14px;
  transition: all 0.2s ease;
}

.search-input-icon {
  color: var(--el-text-color-secondary);
  font-size: 16px;
}

.search-input {
  flex: 1;

  :deep(.el-input__wrapper) {
    box-shadow: none !important;
    background: transparent !important;
    padding: 0 8px;
  }

  :deep(.el-input__inner) {
    border: none;
    outline: none;
    background: transparent;
    font-size: 14px;
    height: 32px;
  }
}

.search-submit-btn {
  border: none;
  background: var(--el-color-primary);
  color: #fff;
  padding: 8px 22px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.2s ease;

  &:hover {
    background: var(--el-color-primary-light-3);
  }
}

/* 筛选条：与告警记录同口径，超过一行自动换行 */
.filter-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.filter-item {
  width: 200px;
  max-width: 100%;
}

/* 行图标：凭据语义的钥匙（与连接/告警行同形状，取开放应用 tab 的粉色） */
.app-tile {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  justify-content: center;
  font-size: 16px;
  color: #e879a6;
  background: color-mix(in srgb, #e879a6 14%, transparent);
}

/* 第二行：编码 + 调用范围，始终保持单行 */
.db-row__meta .db-row__summary {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0;
  min-width: 0;
}

/* 编码：跟随第二行 hint 一起出现；与复制按钮同组，组右侧留 8px 接后续内容 */
.app-code-wrap {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: 8px;
}

.app-code {
  flex: 0 0 auto;
  font-size: 11px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

/* 调用范围文本：超出时省略，不把状态列挤走 */
.app-scopes {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

/* 右侧信息位：限流额度，弱化为辅助信息 */
.app-rate {
  white-space: nowrap;
}
</style>