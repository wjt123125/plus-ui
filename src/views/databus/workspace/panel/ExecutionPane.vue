<!--
  执行记录 pane（列表 + 记录两视图，2026-10-20 管理页 tab 化，databus-workspace-tabs.md §10 步骤3）。
  同一组件既是工作台 execution-list tab 的内容，也是路由瘦壳（execution/index.vue）的内核，故：
    - embedded=true（路由页宿主）：列表↔记录由 pane 内部 activeRecordId 切换，记录视图带「返回列表」
    - embedded=false（工作台 tab 宿主）：只渲染列表；点行统一 emit('open')，由宿主打开记录详情 tab
  红线：无路由依赖、不 import Layout、不自行 router.push；动作一律 emit 上抛。
  列表视图整体平移自原 execution/index.vue；限宽居中骨架统一用全局 .db-pane-inner（2026-10-31 收敛，勿再自写 max-width）。
-->
<template>
  <div class="exec-pane">
    <!-- 列表视图 -->
    <div v-if="viewRecordId == null" v-loading="loading" class="exec-list">
      <div class="exec-list__scroll">
        <div class="db-pane-inner">
          <!-- 顶部标题栏 -->
          <div class="page-header">
            <div class="page-title-wrap">
              <h2 class="page-title">执行记录</h2>
              <p class="page-subtitle">链路每次执行的记录。</p>
            </div>
            <div class="header-actions">
              <DbConfirmBubble
                title="清理过期记录"
                content="将物理清理保留期前的执行记录及节点明细，删除后不可恢复。"
                confirm-text="确定清理"
                danger
                @confirm="handleCleanup"
              >
                <button
                  v-hasPermi="['databus:execution:remove']"
                  class="cleanup-btn"
                  :disabled="cleaning"
                >
                  <el-icon><Delete /></el-icon>
                  <span>{{ cleaning ? '清理中…' : '清理过期记录' }}</span>
                </button>
              </DbConfirmBubble>
              <button
                v-hasPermi="['databus:execution:execute']"
                class="add-btn"
                @click="handleManualExecute"
              >
                <el-icon><VideoPlay /></el-icon>
                <span>手动执行</span>
              </button>
            </div>
          </div>

          <!-- 筛选行 -->
          <div class="filter-bar">
            <el-select
              v-model="queryParams.chainCode"
              class="chain-select"
              filterable
              allow-create
              default-first-option
              clearable
              :loading="chainLoading"
              placeholder="选择或输入链路编码 / 名称搜索"
              @change="handleChainChange"
              @clear="handleQuery"
            >
              <el-option
                v-for="c in chainOptions"
                :key="String(c.id)"
                :label="`${c.chainName}（#${c.chainCode}）`"
                :value="c.chainCode"
              >
                <span class="opt-name">{{ c.chainName }}</span>
                <span class="opt-code">#{{ c.chainCode }}</span>
              </el-option>
            </el-select>
            <el-date-picker
              v-model="dateRange"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间起"
              end-placeholder="开始时间止"
              value-format="YYYY-MM-DD HH:mm:ss"
              :shortcuts="dateShortcuts"
              clearable
              @change="handleDateChange"
            />
            <el-select
              v-model="queryParams.triggerSource"
              class="source-select"
              clearable
              placeholder="全部来源"
              @change="handleTriggerChange"
            >
              <el-option
                v-for="o in TRIGGER_OPTIONS"
                :key="o.value"
                :label="o.label"
                :value="o.value"
              />
            </el-select>
          </div>

          <!-- 状态分段：统一走 DbSeg（全局 .db-seg 轨道 + 滑动滑块） -->
          <DbSeg
            :options="STATUS_OPTIONS"
            :model-value="queryParams.status"
            @change="(v) => changeStatus(String(v))"
          />

          <!-- 行列表替代 el-table：一次执行一行，常态只留状态与链路编码，
               起止时间/耗时/错误原因随 hover 展开；行尾打开会话/重跑。
               首屏用骨架屏占位，翻页/筛选仍走容器遮罩 loading -->
          <div v-loading="loading && recordList.length > 0" class="db-list--framed">
            <div v-if="loading && recordList.length === 0" class="list-skeleton">
              <el-skeleton animated :rows="9" />
            </div>
            <el-empty
              v-else-if="recordList.length === 0"
              description="暂无执行记录（手动执行一条已发布链路产生首条记录）"
              :image-size="80"
            />
            <ul v-else class="db-list">
              <li
                v-for="row in recordList"
                :key="String(row.id)"
                class="db-row db-float exec-row"
                @click="openDetail(row)"
              >
                <div class="db-row__meta">
                  <div class="db-row__line">
                    <StatusDot
                      :tone="statusTone(row.status)"
                      :label="statusLabel(row.status)"
                      :title="row.errorMsg || undefined"
                    />
                    <span class="db-row__name db-mono">#{{ row.chainCode }}</span>
                  </div>
                  <!-- 触发来源 / 起止时间 / 错误原因收进 hover hint：常态行只留状态与链路编码 -->
                  <div class="db-row__hint db-row__hint--indent">
                    <div class="db-row__hint-line">
                      <span v-if="row.triggerSource" class="db-row__hint-time">{{ triggerLabel(row.triggerSource) }}</span>
                      <span class="db-mono db-row__hint-time">开始 {{ formatTime(row.startTime) }}</span>
                      <span class="db-mono db-row__hint-time">结束 {{ formatTime(row.endTime) }}</span>
                      <span class="db-mono db-row__hint-time">耗时 {{ formatDuration(row.duration) }}</span>
                    </div>
                    <div v-if="row.errorMsg" class="db-row__summary exec-error" :title="row.errorMsg">
                      {{ row.errorMsg }}
                    </div>
                  </div>
                </div>
                <!-- ops 区阻断冒泡：行点击=打开会话；打开会话/重跑收进「更多」，危险语义的重跑仍就地确认 -->
                <div class="db-row__ops" @click.stop>
                  <el-dropdown
                    trigger="click"
                    placement="bottom-end"
                    popper-class="db-menu-popper"
                    @command="(cmd: string) => onRowCommand(row, cmd)"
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
                          v-hasPermi="['databus:execution:query']"
                          class="db-menu-item is-primary"
                          command="detail"
                        >
                          <el-icon><View /></el-icon><span>查看详情</span>
                        </el-dropdown-item>
                        <el-dropdown-item
                          v-hasPermi="['databus:execution:query']"
                          class="db-menu-item"
                          command="ask-ai"
                        >
                          <el-icon><ChatDotRound /></el-icon><span>AI 分析</span>
                        </el-dropdown-item>
                        <el-dropdown-item
                          v-hasPermi="['databus:execution:execute']"
                          class="db-menu-item is-success"
                          @click.prevent
                        >
                          <DbConfirmBubble
                            title="重跑确认"
                            :content="`确认以原始入参重跑链路 #${row.chainCode}？将产生一条新执行记录，原记录不变。`"
                            confirm-text="重跑"
                            @confirm="handleRerunRow(row)"
                          >
                            <span class="db-menu-trigger">
                              <el-icon><RefreshRight /></el-icon><span>重跑</span>
                            </span>
                          </DbConfirmBubble>
                        </el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
              </li>
            </ul>
          </div>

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

    <!-- 记录视图 -->
    <div v-else class="exec-record-view">
      <!-- 路由瘦壳无 tab 可关，补「返回列表」逃生口 -->
      <div v-if="embedded" class="exec-record-view__bar">
        <button type="button" class="back-btn" @click="backToList">
          <el-icon><ArrowLeft /></el-icon>
          <span>返回列表</span>
        </button>
      </div>
      <ExecutionRecordBody
        :record-id="viewRecordId"
        :active="active"
        :refresh-token="refreshToken"
        :chat-enabled="!embedded"
        @rerun="handleRerunResult"
        @open-file="handleOpenFile"
        @ask-ai="(id: number | string, title?: string) => emit('open-conversation', id, title)"
      />
    </div>

    <ManualExecuteDialog v-model:visible="executeDialogVisible" @executed="handleExecuted" />
  </div>
</template>

<script setup lang="ts" name="ExecutionPane">
import { ArrowLeft, ChatDotRound, Delete, RefreshRight, VideoPlay, View } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { cleanupExecution, listExecution, rerunExecution } from '@/api/databus/execution';
import { buildDatabusFileContentUrl } from '@/api/databus/file';
import type {
  DatabusExecutionFileVo,
  DatabusExecutionQuery,
  DatabusExecutionResult,
  DatabusExecutionVo,
  ExecutionCleanupResult
} from '@/api/databus/execution/types';
import { useChainOptions } from '@/views/databus/editor/composables/useChainOptions';
import { useLoading } from '@/hooks/async/useLoading';
import ManualExecuteDialog from '@/views/databus/execution/ManualExecuteDialog.vue';
import ExecutionRecordBody from './ExecutionRecordBody.vue';
import DbSeg from '@/views/databus/workspace/components/DbSeg.vue';
import StatusDot from '@/views/databus/workspace/components/StatusDot.vue';
import DbConfirmBubble from '@/views/databus/components/DbConfirmBubble.vue';
import { EXECUTION_STATUS } from '@/constants/databus';

const props = defineProps<{
  /** 记录视图主键（雪花 id 超 2^53，故与 VO 同宽）；embedded 时忽略，改由内部状态驱动 */
  recordId?: number | string | null;
  /** true：路由瘦壳宿主，列表↔记录内部切换；false：工作台 tab 宿主，点击开新 tab */
  embedded?: boolean;
  /** 宿主自增触发列表刷新（别处重跑/执行后同步） */
  refreshToken?: number;
  /** 当前 tab 是否激活：重新激活时刷新列表（记录视图由 ExecutionRecordBody 自己刷时间线） */
  active?: boolean;
}>();

const emit = defineEmits<{
  /** 非 embedded：打开（或聚焦）一条执行记录详情 tab */
  (e: 'open', recordId: number | string, title?: string): void;
  /** 非 embedded：打开绑定这条记录的 AI 会话 */
  (e: 'open-conversation', recordId: number | string, title?: string): void;
  /** 非 embedded：请求宿主刷新执行列表 tab */
  (e: 'refresh'): void;
  /** 非 embedded：打开「手动执行」tab（不再弹窗）；embedded 独立窗口无 tab 容器，仍走本地弹窗 */
  (e: 'manual-execute'): void;
  /** 非 embedded：执行记录里点了「查看文件」，宿主开运行文件预览 tab */
  (e: 'open-file', file: DatabusExecutionFileVo): void;
}>();

interface StatusOption {
  value: string;
  label: string;
}

const STATUS_OPTIONS: StatusOption[] = [
  { value: '', label: '全部' },
  { value: EXECUTION_STATUS.SUCCESS, label: '成功' },
  { value: EXECUTION_STATUS.FAILED, label: '失败' },
  { value: EXECUTION_STATUS.RUNNING, label: '进行中' }
];

/** 触发来源选项（与后端 TriggerSourceEnum 对齐；定时调度来源为本轮新增） */
const TRIGGER_OPTIONS: StatusOption[] = [
  { value: 'MANUAL', label: '手动执行' },
  { value: 'SCHEDULED', label: '定时调度' },
  { value: 'API', label: '接口调用' },
  { value: 'ALERT', label: '告警通知' }
];

const TRIGGER_LABELS: Record<string, string> = {
  MANUAL: '手动执行',
  SCHEDULED: '定时调度',
  API: '接口调用',
  ALERT: '告警通知'
};

const dateShortcuts = [
  {
    text: '最近1小时',
    value: () => {
      const end = new Date();
      const start = new Date(end.getTime() - 3600 * 1000);
      return [start, end];
    }
  },
  {
    text: '今天',
    value: () => {
      const end = new Date();
      const start = new Date(end.setHours(0, 0, 0, 0));
      return [start, new Date()];
    }
  },
  {
    text: '最近7天',
    value: () => {
      const end = new Date();
      const start = new Date(end.getTime() - 7 * 24 * 3600 * 1000);
      return [start, end];
    }
  }
];

const { loading, withLoading } = useLoading(true);

/** embedded 模式内部记录主键（undefined = 列表视图） */
const activeRecordId = ref<number | string | undefined>(undefined);
/** 当前展示的记录主键：工作台 tab 由 prop 驱动，路由页由内部状态驱动 */
const viewRecordId = computed<number | string | undefined>(() => {
  const id = props.embedded ? activeRecordId.value : props.recordId;
  return id === null || id === undefined || id === '' ? undefined : id;
});

const recordList = ref<DatabusExecutionVo[]>([]);
const total = ref(0);

const dateRange = ref<[string, string] | null>(null);
const queryParams = ref<DatabusExecutionQuery>({
  pageNum: 1,
  pageSize: 10,
  chainCode: undefined,
  status: '',
  beginTime: undefined,
  endTime: undefined
});

const executeDialogVisible = ref(false);

/**
 * 链路建议：共享 useChainOptions 数据通道（与编辑器切换器/CHAIN 引用选择器同源缓存）。
 * 不按状态过滤、含模板——历史记录里的链路此刻可能已下线/草稿/转模板，仍要能选到精确编码。
 */
const {
  chains: chainOptions,
  loading: chainLoading,
  ensure: ensureChainOptions
} = useChainOptions(() => ({ pageNum: 1, pageSize: 1000 }));

/** 分页查询 */
const getList = async () => {
  await withLoading(async () => {
    const res = await listExecution(queryParams.value);
    recordList.value = res.data?.rows ?? [];
    total.value = res.data?.total ?? 0;
  });
};

/** 刷新列表：embedded 自刷，否则上抛宿主（刷新 execution-list tab） */
const refreshList = () => (props.embedded ? getList() : emit('refresh'));

/** 打开（或聚焦）一条记录：embedded 切内部记录视图，否则上抛开新 tab */
const openRecord = (id: number | string, title?: string) => {
  if (props.embedded) {
    activeRecordId.value = id;
    return;
  }
  emit('open', id, title);
};

/** 记录里的运行文件：工作台上抛宿主开预览 tab；独立页没有 tab 容器，直接新窗口打开 */
const handleOpenFile = (file: DatabusExecutionFileVo) => {
  if (props.embedded) {
    window.open(buildDatabusFileContentUrl(file.fileId), '_blank');
    return;
  }
  emit('open-file', file);
};

/** 记录视图「返回列表」（仅 embedded 需要） */
const backToList = () => {
  activeRecordId.value = undefined;
};

const handleQuery = () => {
  queryParams.value.pageNum = 1;
  getList();
};

const changeStatus = (value: string) => {
  queryParams.value.status = value;
  handleQuery();
};

const handleDateChange = (val: [string, string] | null) => {
  queryParams.value.beginTime = val?.[0];
  queryParams.value.endTime = val?.[1];
  handleQuery();
};

/** 来源筛选：el-select 清空给空串，统一归一成 undefined，避免把空串当精确条件 */
const handleTriggerChange = (val?: string) => {
  queryParams.value.triggerSource = val || undefined;
  handleQuery();
};

/**
 * 链路选择/自由输入变化（el-select filterable + allow-create）：
 * 选中建议项 → 值为精确 chainCode；手动输入回车创建 → 值为编码片段走后端 LIKE。
 * el-select 清空时会给空串，统一归一成 undefined 防止把空串当模糊条件。
 */
const handleChainChange = (val: string | undefined) => {
  queryParams.value.chainCode = val || undefined;
  handleQuery();
};

/**
 * 手动执行入口：工作台 tab 宿主上抛开 manual-exec:new tab；
 * 独立窗口（embedded）没有 tab 容器，保留弹窗作为兜底。
 */
const handleManualExecute = () => {
  if (props.embedded) {
    executeDialogVisible.value = true;
    return;
  }
  emit('manual-execute');
};

/** 保留期清理：就地气泡确认后调手动端点（与凌晨定时任务同入口），报删除行数并刷新 */
const cleaning = ref(false);

const handleCleanup = async () => {
  cleaning.value = true;
  try {
    const res = await cleanupExecution();
    const data: ExecutionCleanupResult = res.data;
    ElMessage.success(
      `清理完成：删除执行记录 ${data.executionDeleted} 条、节点明细 ${data.nodeDeleted} 行`
      + (data.truncated ? '（达到单轮上限，剩余下次继续）' : '')
    );
    await getList();
  } finally {
    cleaning.value = false;
  }
};

/** 手动执行完成：提示成败 + 刷新列表；有 recordId 直接打开新记录 */
const handleExecuted = async (result: DatabusExecutionResult) => {
  if (result.success) {
    ElMessage.success(`执行成功，耗时 ${formatDuration(result.costTime)}`);
  } else {
    ElMessage.error(`执行失败：${result.message || '未知错误'}`);
  }
  await refreshList();
  if (result.recordId) {
    openRecord(result.recordId);
  }
};

/** 列表行：行点击与「查看详情」都打开记录详情 tab */
const openDetail = (row: DatabusExecutionVo) => {
  openRecord(row.id, `执行记录 · #${row.chainCode}`);
};

/** 列表行内重跑：就地气泡确认 → 调接口 → 打开新记录 */
const handleRerunRow = async (row: DatabusExecutionVo) => {
  const res = await rerunExecution(row.id);
  await handleRerunResult(res.data);
};

/** 记录视图内重跑完成：提示 + 刷新列表 + 切到新记录 */
const handleRerunResult = async (result: DatabusExecutionResult) => {
  if (result.success) {
    ElMessage.success(`重跑成功，耗时 ${formatDuration(result.costTime)}`);
  } else {
    ElMessage.error(`重跑失败：${result.message || '未知错误'}`);
  }
  await refreshList();
  if (result.recordId) {
    openRecord(result.recordId);
  }
};

/** 状态 → 圆点色调（状态短词只作为圆点 hover 提示，不再行内显示 tag） */
const statusTone = (status: string): 'success' | 'danger' | 'warning' => {
  if (status === EXECUTION_STATUS.SUCCESS) return 'success';
  if (status === EXECUTION_STATUS.FAILED) return 'danger';
  return 'warning';
};

const statusLabel = (status: string) => {
  if (status === EXECUTION_STATUS.SUCCESS) return '成功';
  if (status === EXECUTION_STATUS.FAILED) return '失败';
  if (status === EXECUTION_STATUS.RUNNING) return '进行中';
  return status;
};

/** 触发来源展示名（未知来源原样透出，避免历史数据被吞） */
const triggerLabel = (source: string) => TRIGGER_LABELS[source] ?? source;

/** 行尾「更多」菜单：详情与 AI 分析是两条独立入口，重跑走就地气泡确认 */
const onRowCommand = (row: DatabusExecutionVo, cmd: string) => {
  if (cmd === 'detail') {
    openDetail(row);
    return;
  }
  if (cmd === 'ask-ai') {
    emit('open-conversation', row.id, `执行记录 · #${row.chainCode}`);
  }
};

const formatTime = (t?: string | null) => {
  if (!t) return '-';
  return t.replace('T', ' ').slice(0, 19);
};

const formatDuration = (ms?: number | null) => {
  if (ms === null || ms === undefined) return '-';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(3)} s`;
};

onMounted(() => {
  // 仅列表视图需要台账数据与链路建议（记录视图自取数）
  if (viewRecordId.value == null) {
    ensureChainOptions().catch(() => {});
    getList();
  }
});

/** 宿主自增令牌触发列表重载（仅列表视图，别处重跑/执行后同步） */
watch(
  () => props.refreshToken,
  () => {
    if (viewRecordId.value == null) {
      getList();
    }
  }
);

/** 切回本 tab 时刷新列表（首次激活由挂载取数，不重复请求） */
watch(
  () => props.active,
  (val, prev) => {
    if (val && !prev && viewRecordId.value == null) {
      getList();
    }
  }
);
</script>

<style lang="scss" scoped>
.exec-pane {
  height: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* 透明：pane 根铺实色白会把上层底色盖死，玻璃采样就只剩白 */
  background: transparent;
}

/* 列表视图：滚动区吃满 pane 高度（内层滚动，外层不出现双滚动条） */
.exec-list {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.exec-list__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* 透明：底色由上层统一铺（_tokens.scss 的 --db-bg） */
  background: transparent;
}

/* 记录视图：正文（ExecutionRecordBody）自吃剩余高度并内层滚动 */
.exec-record-view {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.exec-record-view__bar {
  flex-shrink: 0;
  padding: 8px 12px 0;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--el-border-color, #e8eaec);
  border-radius: var(--db-r-control, 10px);
  background: var(--el-bg-color, #fff);
  color: var(--el-text-color-regular, #363b41);
  font-size: 13px;
  cursor: pointer;
  transition:
    color 0.2s ease,
    border-color 0.2s ease;

  &:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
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

.cleanup-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 18px;
  border-radius: var(--db-r-control, 10px);
  border: 1px solid var(--el-color-danger-light-5, #fde2e2);
  background: var(--el-bg-color, #fff);
  color: var(--el-color-danger);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;

  &:hover:not(:disabled) {
    border-color: var(--el-color-danger);
    background: var(--el-color-danger-light-9, #fef0f0);
  }

  &:active:not(:disabled) {
    border-color: var(--el-color-danger);
    background: var(--el-color-danger-light-8, #fde2e2);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-danger);
    outline-offset: 2px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.add-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 20px;
  border: none;
  border-radius: var(--db-r-control, 10px);
  background: var(--el-color-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s ease;

  &:hover {
    background: var(--el-color-primary-light-3);
  }

  &:active {
    background: var(--el-color-primary-dark-2);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

/* 吸顶玻璃筛选条（decisions.md §十六-4 试点）：滚动容器就是外层 .exec-list__scroll，
   列表行从这条玻璃下面流过——背后有内容在动，backdrop-filter 才看得出材质。
   负 margin 抵掉 .db-pane-inner 的 gap 与左右 24px 内边距做成通栏，上下再用等量 padding 补回间距，
   否则行会在吸顶条四周的缝隙里露头。 */
.filter-bar {
  position: sticky;
  top: 0;
  /* 高于行 hover 的 z-index: 5（_primitives.scss 浮起规则），不然浮起的行会盖到吸顶条上 */
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin: -16px -24px;
  padding: 16px 24px;
  /* 底用卡片玻璃色（亮色即 72% 白），不要用 --db-bg #f2f2f7：面板本身已垫白，
     灰底罩在白面板上会浮出一条淡灰带（2026-11-01 用户反馈「颜色不正」） */
  background: var(--db-glass-bg);
  backdrop-filter: var(--db-glass-filter);
  -webkit-backdrop-filter: var(--db-glass-filter);
}

.chain-select,
.source-select {
  max-width: 100%;

  :deep(.el-select__wrapper) {
    border-radius: var(--db-r-control, 10px);
    min-height: 40px;
    box-shadow: 0 0 0 1.5px var(--el-border-color, #e8eaec) inset;
    transition: box-shadow 0.2s ease;
  }
}

.chain-select {
  width: 320px;
}

.source-select {
  width: 160px;
}

/* el-option 内容在本 SFC 模板内编译（自带 scope id），下拉虽 teleport 到 body 仍可命中，故不用 :deep */
.opt-name {
  font-size: 13px;
  color: var(--el-text-color-primary);
}

.opt-code {
  float: right;
  margin-left: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  font-family: 'JetBrains Mono', Consolas, monospace;
}

/* 状态分段样式由全局 .db-seg / .db-seg__item 提供（databus-tabs），此处不再自造 tab 外观 */

/* 列表区：一层框原则——框与留白都由 .db-list--framed 提供（1px 实边 + 10px 圆角 + 四边 16px），
   列表自身不画框、不出留白（见 _primitives.scss）。
   框型与物料管理 / 告警记录同一套基元，三处共用一条，不要在这里再写一份。
   不要改成 0.5px 内阴影发丝线：容器是纯白、页面是浅灰，0.5px 在普通屏上被四舍五入，
   会出现"有的边有、有的边没有"的残框；而且行分隔线是 1px，外框比内线还细也不成体统。 */

.list-skeleton {
  padding: var(--db-p-lg);
}

/* 整行可点＝打开记录详情（唯一入口）；行内 ops 区 @click.stop 各自处理 */
.exec-row {
  cursor: pointer;
}

/* 错误摘要：失败行是这条记录最要紧的信息，随 hover hint 展开并压过副标题的中性色 */
.db-row__summary.exec-error {
  color: var(--el-color-danger);
}
</style>