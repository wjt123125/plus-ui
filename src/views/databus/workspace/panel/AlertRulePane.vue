<!--
  告警规则列表 pane（kind=alert-rule-list，全局单例）
  embedded=false（工作台 tab 宿主）：行点击/新增 emit('open') 由宿主开 alert-rule-form tab；
  embedded=true（standalone 裸页宿主）：列表↔表单在 pane 内部切换，不依赖 tab 容器。
  风格对齐 ConnectionPane：全局 .db-list--framed / .db-row / .db-float 行列表 + 搜索框 + DbSeg 分段筛选。
    - 行上只留高频的启停开关，编辑/删除收进「更多」；
    - 新增/编辑与列表共用同一套表单 pane（AlertRuleFormPane）。
  红线：无路由依赖、不 import Layout、不 router.push；动作一律 emit 上抛。
-->
<template>
  <div class="rule-pane">
    <div v-if="editingRuleId !== undefined" class="rule-pane__form db-pane-gutter">
      <AlertRuleFormPane :rule-id="editingRuleId" @saved="onFormSaved" @close="onFormClose" />
    </div>

    <div v-else v-loading="loading" class="rule-pane__scroll">
      <div class="db-pane-inner">
        <div class="page-header">
          <div class="page-title-wrap">
            <h2 class="page-title">告警规则</h2>
            <p class="page-subtitle">共 {{ total }} 条规则，命中后按渠道通知，恢复后自动收线。</p>
          </div>
          <button v-hasPermi="['databus:alert:add']" class="add-btn db-float" @click="handleAdd">
            <el-icon><Plus /></el-icon>
            <span>新增规则</span>
          </button>
        </div>

        <div class="search-form">
          <div class="search-input-wrapper">
            <el-icon class="search-input-icon"><Search /></el-icon>
            <el-input
              v-model="queryParams.ruleName"
              class="search-input"
              placeholder="搜索规则名称..."
              clearable
              @keyup.enter="handleQuery"
              @clear="handleQuery"
            />
            <button type="button" class="search-submit-btn" @click="handleQuery">搜索</button>
          </div>
        </div>

        <div class="filter-bar">
          <DbSeg
            :options="TYPE_OPTIONS"
            :model-value="queryParams.ruleType"
            @change="(v) => changeType(String(v))"
          />
        </div>

        <DbSeg
          :options="ENABLED_OPTIONS"
          :model-value="queryParams.enabled"
          @change="(v) => changeEnabled(String(v))"
        />

        <ul v-if="ruleList.length > 0" class="db-list db-list--framed">
          <li
            v-for="row in ruleList"
            :key="row.id"
            class="db-row db-float is-clickable"
            @click="handleEdit(row)"
          >
            <span class="db-row__icon rule-tile">
              <SvgIcon icon-class="lucide:bell" />
            </span>
            <div class="db-row__meta">
              <div class="db-row__line">
                <StatusDot
                  :tone="row.enabled === FLAG.YES ? 'success' : 'info'"
                  :label="row.enabled === FLAG.YES ? '已启用' : '已停用'"
                />
                <span class="db-row__name" :title="row.ruleName">{{ row.ruleName }}</span>
              </div>
              <!-- 编码 / 通知渠道 / 描述统一收进 hover hint，常态行只留名称与开关 -->
              <div class="db-row__summary db-row__hint db-row__hint--indent">
                <span class="rule-code-wrap">
                  <span class="db-mono rule-code">#{{ row.chainCode }}</span>
                  <button type="button" class="db-row__copy" title="复制编码" @click.stop="copyCode(row.chainCode)">
                    <SvgIcon icon-class="lucide:copy" />
                  </button>
                </span>
                <span
                  v-if="notifyChannels(row.notifyType).length"
                  class="rule-channels"
                  role="img"
                  :title="channelsText(row.notifyType)"
                  :aria-label="channelsText(row.notifyType)"
                >
                  <SvgIcon
                    v-for="channel in notifyChannels(row.notifyType)"
                    :key="channel.value"
                    class="rule-channel-icon"
                    :icon-class="channel.icon"
                  />
                </span>
                <span v-if="row.ruleDesc" class="rule-desc" :title="row.ruleDesc">{{ row.ruleDesc }}</span>
              </div>
            </div>
            <div class="db-row__aside rule-switch" @click.stop>
              <el-switch
                v-model="row.enabled"
                :active-value="FLAG.YES"
                :inactive-value="FLAG.NO"
                size="small"
                :loading="togglingId === row.id"
                @click.stop
                @change="() => toggleEnabled(row)"
              />
            </div>
            <div class="db-row__ops" @click.stop>
              <el-dropdown
                trigger="click"
                placement="bottom-end"
                popper-class="db-menu-popper"
                @command="() => handleEdit(row)"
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
                    <el-dropdown-item
                      v-hasPermi="['databus:alert:edit']"
                      class="db-menu-item is-primary"
                      command="edit"
                    >
                      <el-icon><Edit /></el-icon><span>编辑</span>
                    </el-dropdown-item>
                    <el-dropdown-item
                      v-hasPermi="['databus:alert:remove']"
                      class="db-menu-item is-danger"
                      @click.prevent
                    >
                      <DbConfirmBubble
                        title="删除告警规则"
                        :content="`确认删除规则「${row.ruleName}」？已产生的告警记录会保留。`"
                        confirm-text="删除"
                        danger
                        @confirm="handleDelete(row)"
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
        <el-empty v-else-if="!loading" description="暂无告警规则" />

        <pagination
          v-show="total > 0"
          v-model:page="queryParams.pageNum"
          v-model:limit="queryParams.pageSize"
          :total="total"
          @pagination="getList"
        />
      </div>
    </div>
  </div>
</template>

<script setup name="AlertRulePane" lang="ts">
import { Delete, Edit, Plus, Search } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import { ALERT_NOTIFY_TYPE_OPTIONS, ALERT_RULE_TYPE_OPTIONS, delAlertRule, listAlertRule, updateAlertRule } from '@/api/databus/alert';
import type { DatabusAlertRuleQuery, DatabusAlertRuleVo } from '@/api/databus/alert/types';
import { useLoading } from '@/hooks/async/useLoading';
import { FLAG } from '@/constants/databus';
import DbSeg from '@/views/databus/workspace/components/DbSeg.vue';
import StatusDot from '@/views/databus/workspace/components/StatusDot.vue';
import DbConfirmBubble from '@/views/databus/components/DbConfirmBubble.vue';
import AlertRuleFormPane from './AlertRuleFormPane.vue';
import { usePaneRefresh } from '../composables/usePaneRefresh';

const props = defineProps<{
  /** 宿主自增令牌：表单 tab 保存后刷新列表 */
  refreshToken?: number;
  /** true：standalone 裸页宿主，列表↔表单在 pane 内部切换；false：工作台 tab 宿主，上抛 open */
  embedded?: boolean;
}>();

const emit = defineEmits<{
  /** 新增/编辑：宿主开 alert-rule-form tab（不带 id＝新增）；embedded 时不上抛 */
  (e: 'open', ruleId?: number | string, title?: string): void;
}>();

/** embedded 模式内部编辑主键（undefined = 列表视图） */
const editingRuleId = ref<number | string | undefined>(undefined);

useLucideSubset();

const TYPE_OPTIONS = [
  { value: '', label: '全部类型' },
  ...ALERT_RULE_TYPE_OPTIONS.map((item) => ({ value: item.value, label: item.label }))
];

const ENABLED_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: FLAG.YES, label: '启用' },
  { value: FLAG.NO, label: '停用' }
];

const queryParams = ref<DatabusAlertRuleQuery>({
  pageNum: 1,
  pageSize: 10,
  ruleName: '',
  ruleType: '',
  enabled: ''
});

const ruleList = ref<DatabusAlertRuleVo[]>([]);
const total = ref(0);
const togglingId = ref<number | string>();
const { loading, withLoading } = useLoading(true);

const getList = async () => {
  await withLoading(async () => {
    const res = await listAlertRule(queryParams.value);
    ruleList.value = res.data?.rows ?? [];
    total.value = res.data?.total ?? 0;
  });
};

const handleQuery = () => {
  queryParams.value.pageNum = 1;
  void getList();
};

const changeType = (value: string) => {
  queryParams.value.ruleType = value;
  handleQuery();
};

const changeEnabled = (value: string) => {
  queryParams.value.enabled = value;
  handleQuery();
};

/** 新增：embedded 切内部表单视图，否则上抛开表单 tab */
const handleAdd = () => {
  if (props.embedded) {
    editingRuleId.value = 'new';
    return;
  }
  emit('open');
};

/** 编辑（行点击或「更多」菜单）：embedded 切内部表单视图，否则上抛 */
const handleEdit = (row: DatabusAlertRuleVo) => {
  if (props.embedded) {
    editingRuleId.value = row.id;
    return;
  }
  emit('open', row.id, row.ruleName);
};

/** 表单保存成功：embedded 回列表并回读；否则由宿主关 tab（本 pane 不处理） */
const onFormSaved = () => {
  editingRuleId.value = undefined;
  void getList();
};

/** 表单取消：embedded 回列表 */
const onFormClose = () => {
  editingRuleId.value = undefined;
};

/** 行上开关：成功提示并保留新状态，失败回滚到原状态 */
const toggleEnabled = async (row: DatabusAlertRuleVo) => {
  const next = row.enabled;
  togglingId.value = row.id;
  try {
    await updateAlertRule({ ...row, enabled: next });
    ElMessage.success(next === FLAG.YES ? '规则已启用' : '规则已停用');
  } catch {
    row.enabled = next === FLAG.YES ? FLAG.NO : FLAG.YES;
  } finally {
    togglingId.value = undefined;
  }
};

const handleDelete = async (row: DatabusAlertRuleVo) => {
  if (row.id === undefined) {
    return;
  }
  await delAlertRule(row.id);
  ElMessage.success('已删除');
  if (ruleList.value.length === 1 && (queryParams.value.pageNum ?? 1) > 1) {
    queryParams.value.pageNum = (queryParams.value.pageNum ?? 1) - 1;
  }
  void getList();
};

/* ------------------------------ 展示辅助 ------------------------------ */

/** 行内复制链路编码 */
const copyCode = async (code?: string | null) => {
  const text = (code ?? '').trim();
  if (!text) {
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`已复制编码：${text}`);
  } catch {
    ElMessage.warning('复制失败，请手动选择文本复制');
  }
};

/** 通知渠道 → 枚举项（含图标），未匹配的渠道直接丢弃 */
const notifyChannels = (notifyType?: string | null) =>
  (notifyType ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => ALERT_NOTIFY_TYPE_OPTIONS.find((item) => item.value === t))
    .filter((item): item is (typeof ALERT_NOTIFY_TYPE_OPTIONS)[number] => Boolean(item));

const channelsText = (notifyType?: string | null) =>
  (notifyType ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => ALERT_NOTIFY_TYPE_OPTIONS.find((item) => item.value === t)?.label ?? t)
    .join(' · ');

onMounted(() => {
  void getList();
});

// 令牌刷新：表单 tab 保存后回读；有本地请求在跑时不重复触发
usePaneRefresh(
  props,
  () => {
    if (!loading.value) {
      void getList();
    }
  },
  { immediate: false }
);
</script>

<style lang="scss" scoped>
.rule-pane {
  height: 100%;
  min-width: 0;
  overflow: hidden;
  background: transparent;
}

/* 表单视图（embedded）：撑满 pane 高度，两侧留白由全局 .db-pane-gutter 提供 */
.rule-pane__form {
  height: 100%;
}

/* 列表视图：滚动区吃满 pane 高度（内层滚动，外层不出现双滚动条） */
.rule-pane__scroll {
  height: 100%;
  overflow-y: auto;
  background: transparent;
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
  font-size: 22px;
  font-weight: 700;
  color: var(--el-text-color-primary, #1d2129);
}

.page-subtitle {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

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

/* 筛选条 */
.filter-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

/* 行图标：告警色小方块（与连接列表同形状，颜色固定为告警琥珀） */
.rule-tile {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  justify-content: center;
  font-size: 16px;
  color: #f59e0b;
  background: color-mix(in srgb, #f59e0b 14%, transparent);
}

/* 第二行：编码 + 通知渠道 + 逻辑描述，始终保持单行 */
.db-row__meta .db-row__summary {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0;
  min-width: 0;
}

/* 编码：跟随第二行 hint 一起出现；与复制按钮同组，组右侧留 8px 接后续内容 */
.rule-code-wrap {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: 8px;
}

.rule-code {
  flex: 0 0 auto;
  font-size: 11px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

/* 逻辑描述：剩余空间不足时截断 */
.rule-desc {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 通知渠道：跟在编码后面，与编码一起在第二行 */
.rule-channels {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  margin-right: 8px;
  white-space: nowrap;
  color: var(--el-text-color-secondary);
}

.rule-channel-icon {
  flex: 0 0 auto;
  font-size: 14px;
}

/* 开关：基元的 __aside 是竖排，这里按一行排 */
.rule-switch {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}
</style>