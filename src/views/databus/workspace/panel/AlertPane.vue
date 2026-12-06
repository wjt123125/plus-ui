<!--
  告警记录 pane（2026-10-20 管理页 tab 化，databus-workspace-tabs.md §10 步骤4）。
  平移自原 alert/index.vue 的「告警记录」页签：只读历史告警（状态/类型/时间区间筛选），
  行内展示通知结果与恢复时间；「立即评估」入口随页头一起搬来。
  告警规则的 CRUD 已独立为 alert-rule-list tab（列表）与 alert-rule-form tab（表单），此处不再承载。
  红线：无路由依赖、不 import Layout、不自行 router.push。
-->
<template>
  <div class="alert-pane">
    <div class="alert-pane__scroll">
      <div class="db-pane-inner">
        <div class="page-header">
          <div class="page-title-wrap">
            <h2 class="page-title">告警记录</h2>
            <p class="page-subtitle">记录每条规则的触发与恢复。</p>
          </div>
          <div class="header-actions">
            <el-button
              v-hasPermi="['databus:alert:evaluate']"
              :loading="evaluating"
              @click="handleEvaluate"
            >
              <el-icon><Bell /></el-icon>
              <span>立即评估</span>
            </el-button>
          </div>
        </div>

        <div class="filter-bar">
          <el-input
            v-model="recordQuery.ruleName"
            class="filter-item"
            placeholder="规则名称"
            clearable
            @keyup.enter="handleRecordQuery"
            @clear="handleRecordQuery"
          />
          <el-input
            v-model="recordQuery.chainCode"
            class="filter-item"
            placeholder="链路编码"
            clearable
            @keyup.enter="handleRecordQuery"
            @clear="handleRecordQuery"
          />
          <el-date-picker
            v-model="recordDateRange"
            type="datetimerange"
            range-separator="至"
            start-placeholder="触发时间起"
            end-placeholder="触发时间止"
            value-format="YYYY-MM-DD HH:mm:ss"
            clearable
            @change="handleRecordDateChange"
          />
          <!-- 状态分段：统一走 DbSeg（全局 .db-seg 轨道 + 滑动滑块） -->
          <DbSeg
            :options="STATUS_OPTIONS"
            :model-value="recordQuery.status"
            @change="(v) => changeRecordStatus(String(v))"
          />
        </div>

        <!-- 行列表（连接器管理同款）替代 el-table：一次告警一行，常态只留状态与规则名，
             类型/通知结果/摘要/触发恢复时间随 hover 展开 -->
        <div v-loading="recordLoading && recordList.length > 0" class="db-list--framed">
          <div v-if="recordLoading && recordList.length === 0" class="record-skeleton">
            <el-skeleton animated :rows="7" />
          </div>
          <el-empty
            v-else-if="recordList.length === 0"
            description="暂无告警记录（规则命中后产生首条）"
            :image-size="80"
          />
          <ul v-else class="db-list">
            <li v-for="row in recordList" :key="String(row.id)" class="db-row db-float">
              <Icon
                icon="lucide:bell"
                class="db-row__icon record-icon"
                :class="row.status === ALERT_STATUS.FIRING ? 'is-firing' : 'is-recovered'"
              />
              <div class="db-row__meta">
                <div class="db-row__line">
                  <StatusDot
                    :tone="row.status === ALERT_STATUS.FIRING ? 'danger' : 'success'"
                    :label="row.status === ALERT_STATUS.FIRING ? '触发中' : '已恢复'"
                  />
                  <span class="db-row__name">{{ row.ruleName || '-' }}</span>
                </div>
                <!-- 类型 / 通知结果 / 链路与摘要 / 触发恢复时间收进 hover hint：常态行只留告警状态与规则名 -->
                <div class="db-row__hint db-row__hint--indent">
                  <div class="db-row__hint-line">
                    <span class="db-mono">#{{ row.chainCode }}</span>
                    <el-tag size="small" effect="plain">{{ ruleTypeLabel(row.alertType) }}</el-tag>
                    <el-tooltip
                      v-if="row.notifyStatus"
                      :content="notifyDetailText(row.notifyDetail)"
                      :disabled="!row.notifyDetail"
                      placement="top"
                    >
                      <el-tag size="small" effect="plain" :type="notifyTagType(row.notifyStatus)">
                        {{ notifyLabel(row.notifyStatus) }}
                      </el-tag>
                    </el-tooltip>
                  </div>
                  <div class="db-row__summary" :title="row.message || undefined">
                    {{ row.message || '（无摘要）' }}
                  </div>
                  <div class="db-row__hint-line db-mono">
                    <span class="db-row__hint-time">触发 {{ formatTime(row.triggerTime) }}</span>
                    <span class="db-row__hint-time" :class="{ 'is-pending': !row.recoverTime }">恢复 {{ formatTime(row.recoverTime) }}</span>
                  </div>
                </div>
              </div>
            </li>
          </ul>
        </div>

        <pagination
          v-show="recordTotal > 0"
          v-model:page="recordQuery.pageNum"
          v-model:limit="recordQuery.pageSize"
          :total="recordTotal"
          @pagination="getRecordList()"
        />
      </div>
    </div>
  </div>
</template>

<script setup name="AlertPane" lang="ts">
import { Bell } from '@element-plus/icons-vue';
import { Icon } from '@iconify/vue';
import { ElMessage } from 'element-plus';
import {
  ALERT_NOTIFY_TYPE_OPTIONS,
  ALERT_RULE_TYPE_OPTIONS,
  evaluateAlert,
  listAlertRecord
} from '@/api/databus/alert';
import type {
  AlertEvaluateVo,
  DatabusAlertRecordQuery,
  DatabusAlertRecordVo
} from '@/api/databus/alert/types';
import { useLoading } from '@/hooks/async/useLoading';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import DbSeg from '@/views/databus/workspace/components/DbSeg.vue';
import StatusDot from '@/views/databus/workspace/components/StatusDot.vue';
import { ALERT_DISPATCH_STATUS, ALERT_NOTIFY_STATUS, ALERT_STATUS } from '@/constants/databus';
import { usePaneRefresh } from '../composables/usePaneRefresh';

/**
 * 告警记录 pane：只读历史告警列表（分页/筛选）+ 手动评估。
 */

const props = withDefaults(defineProps<{ active?: boolean; refreshToken?: number; pollMs?: number }>(), {
  active: true,
  /** 自动轮询间隔（毫秒），0 关闭；宿主可覆盖 */
  pollMs: 30000
});

/* 行图标走离线 lucide 子集，否则内网环境图标空白（详见 useLucideSubset 注释） */
useLucideSubset();

const STATUS_OPTIONS = [
  { value: '', label: '全部' },
  { value: ALERT_STATUS.FIRING, label: '触发中' },
  { value: ALERT_STATUS.RECOVERED, label: '已恢复' }
];

/* ------------------------------ 记录 ------------------------------ */

const recordList = ref<DatabusAlertRecordVo[]>([]);
const recordTotal = ref(0);
const { loading: recordLoading, withLoading: withRecordLoading } = useLoading(true);
const recordDateRange = ref<[string, string] | null>(null);

const recordQuery = ref<DatabusAlertRecordQuery>({
  pageNum: 1,
  pageSize: 10,
  ruleName: '',
  chainCode: '',
  alertType: '',
  status: '',
  beginTime: undefined,
  endTime: undefined
});

const getRecordList = async (silent = false) => {
  const task = async () => {
    const res = await listAlertRecord(recordQuery.value);
    recordList.value = res.data?.rows ?? [];
    recordTotal.value = res.data?.total ?? 0;
  };
  // 静默模式（轮询/令牌刷新）不闪表格 loading，保留当前页数据直到新数据到达
  if (silent) {
    await task();
  } else {
    await withRecordLoading(task);
  }
};

const handleRecordQuery = () => {
  recordQuery.value.pageNum = 1;
  getRecordList();
};

const changeRecordStatus = (value: string) => {
  recordQuery.value.status = value;
  handleRecordQuery();
};

const handleRecordDateChange = (val: [string, string] | null) => {
  recordQuery.value.beginTime = val?.[0];
  recordQuery.value.endTime = val?.[1];
  handleRecordQuery();
};

/* ------------------------------ 评估 ------------------------------ */

const evaluating = ref(false);

const handleEvaluate = async () => {
  evaluating.value = true;
  try {
    const res = await evaluateAlert();
    const data: AlertEvaluateVo = res.data;
    ElMessage.success(
      `评估完成：扫描 ${data.ruleCount} 条规则，触发 ${data.firedCount} 条、恢复 ${data.recoveredCount} 条，`
      + `通知成功 ${data.notifySuccess} / 失败 ${data.notifyFailed}，耗时 ${data.costMillis} ms`
    );
    await getRecordList();
  } finally {
    evaluating.value = false;
  }
};

/* ------------------------------ 展示辅助 ------------------------------ */

const ruleTypeLabel = (type?: string) =>
  ALERT_RULE_TYPE_OPTIONS.find((item) => item.value === type)?.label ?? type ?? '-';

const notifyLabel = (status?: string | null) => {
  if (status === ALERT_NOTIFY_STATUS.SUCCESS) return '已发送';
  if (status === ALERT_NOTIFY_STATUS.PARTIAL) return '部分成功';
  if (status === ALERT_DISPATCH_STATUS.DISPATCHED) return '已投递';
  if (status === ALERT_NOTIFY_STATUS.FAILED) return '发送失败';
  if (status === ALERT_NOTIFY_STATUS.SKIPPED) return '未配置';
  return '-';
};

/** 通知结果标签色（行列表改用 el-tag，替代原表格里的裸文字着色） */
const notifyTagType = (status?: string | null): 'success' | 'warning' | 'danger' | 'info' => {
  if (status === ALERT_NOTIFY_STATUS.SUCCESS || status === ALERT_DISPATCH_STATUS.DISPATCHED) return 'success';
  if (status === ALERT_NOTIFY_STATUS.PARTIAL) return 'warning';
  if (status === ALERT_NOTIFY_STATUS.FAILED) return 'danger';
  return 'info';
};

const notifyTypeLabel = (type: string) =>
  ALERT_NOTIFY_TYPE_OPTIONS.find((item) => item.value === type)?.label ?? type;

/** 逐渠道通知明细（JSON → 可读文本，tooltip 展示） */
const notifyDetailText = (detail?: string | null) => {
  if (!detail) return '';
  try {
    const parsed = JSON.parse(detail) as Record<string, string>;
    return Object.entries(parsed)
      .map(([channel, status]) => `${notifyTypeLabel(channel)}：${status}`)
      .join('\n');
  } catch {
    return detail;
  }
};

const formatTime = (t?: string | null) => {
  if (!t) return '-';
  return t.replace('T', ' ').slice(0, 19);
};

onMounted(() => {
  getRecordList();
});

// 令牌刷新 + 自动轮询：只在 tab 激活时跑，避免后台 tab 持续打接口
usePaneRefresh(props, () => getRecordList(true), {
  pollMs: props.pollMs,
  enabled: () => props.active,
  immediate: false
});
</script>

<style lang="scss" scoped>
/* pane 骨架：吃满宿主高度，滚动收在内层（外层不出现双滚动条） */
.alert-pane {
  height: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* 透明：底色由工作台面板 .ws-panel 统一铺，pane 自身透明（decisions.md §十六） */
  background: transparent;
}

.alert-pane__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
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

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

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

/* 状态分段样式由全局 .db-seg / .db-seg__item 提供（databus-tabs），此处不再自造 tab 外观 */

/* 列表区：一层框原则——框与留白都由 .db-list--framed 提供（1px 实边 + 10px 圆角 + 四边 16px），
   列表自身不画框、不出留白（见 _primitives.scss）。
   框型必须与执行记录 / 物料管理一致，三处共用同一条基元，不要在这里再写一份。 */

.record-skeleton {
  padding: var(--db-p-lg);
}

.record-icon.is-firing {
  color: var(--el-color-danger);
}

.record-icon.is-recovered {
  color: var(--el-color-success);
}

/* FIRING 尚未收线，恢复时间是占位符 */
.db-row__hint .is-pending {
  color: var(--el-text-color-placeholder);
}
</style>