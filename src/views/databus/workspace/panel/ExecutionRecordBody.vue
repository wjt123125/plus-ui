<!--
  执行记录正文（原 ExecutionDetailDrawer 剥壳，2026-10-20 管理页 tab 化，databus-workspace-tabs.md §10 步骤3）。
  工作台 execution-record tab 与执行路由瘦壳裸页共用同一份，故不含 el-drawer；
  结构：总账（状态/耗时/错误/入参/出参 + 重跑）+ FULL 档节点明细时序表（BASIC 档显示空态提示）。
  自取数（recordId 变化即重载）；重跑仅 emit 上抛，由宿主决定开新记录 tab 还是切内部视图。
  红线：无路由依赖、不 import Layout、不自行 router.push。
-->
<template>
  <div v-loading="loading" class="exec-record">
    <template v-if="detail">
      <!-- 总账区 -->
      <div class="section">
        <div class="section-head">
          <span class="section-title">执行总账</span>
          <el-tag :type="statusTagType(detail.execution.status)" effect="dark" size="small">
            {{ statusLabel(detail.execution.status) }}
          </el-tag>
          <el-button
            v-hasPermi="['databus:execution:execute']"
            class="rerun-btn"
            type="primary"
            size="small"
            :loading="rerunning"
            @click="handleRerun"
          >
            <el-icon><RefreshRight /></el-icon>重跑
          </el-button>
        </div>
        <el-descriptions :column="3" border size="small">
          <el-descriptions-item label="链路编码">
            #{{ detail.execution.chainCode }}
          </el-descriptions-item>
          <el-descriptions-item label="开始时间">
            {{ formatTime(detail.execution.startTime) }}
          </el-descriptions-item>
          <el-descriptions-item label="结束时间">
            {{ formatTime(detail.execution.endTime) }}
          </el-descriptions-item>
          <el-descriptions-item label="总耗时">
            {{ formatDuration(detail.execution.duration) }}
          </el-descriptions-item>
          <el-descriptions-item label="记录id" :span="2">
            <span class="mono">{{ detail.execution.id }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.execution.errorMsg" label="错误信息" :span="3">
            <FoldableErrorText class="error-text" :text="detail.execution.errorMsg" />
          </el-descriptions-item>
        </el-descriptions>

        <div class="json-grid">
          <div class="json-block">
            <div class="json-label">执行入参（重跑依据）</div>
            <JsonCodeEditor
              :model-value="pretty(detail.execution.requestData)"
              height="220px"
              readonly
            />
          </div>
          <div class="json-block">
            <div class="json-label">最终输出（执行结束数据树）</div>
            <JsonCodeEditor
              :model-value="pretty(detail.execution.responseData)"
              height="220px"
              readonly
            />
          </div>
        </div>
      </div>

      <!-- 运行文件区：只展示元数据，字节按 fileId 走内容接口按需下载 -->
      <div v-if="fileGroups.length" class="section">
        <div class="section-head">
          <span class="section-title">运行文件</span>
          <span class="section-sub">共 {{ detail.files?.length ?? 0 }} 个</span>
        </div>
        <div class="file-groups">
          <div v-for="group in fileGroups" :key="group.key" class="file-group">
            <div class="file-group__label">{{ group.label }}</div>
            <div class="file-group__cards">
              <DbFileCard
                v-for="file in group.files"
                :key="`${file.direction}:${file.fileId}`"
                :name="file.fileName || `文件 ${file.fileId}`"
                :size="fileSizeOf(file.fileSize)"
                :ext="fileExtFromName(file.fileName) || fileExtFromMime(file.mimeType)"
                :mime-type="file.mimeType"
                :thumb-url="file.mimeType?.startsWith('image/') ? buildDatabusFileContentUrl(file.fileId) : undefined"
                @open="openFileBubble(file, $event)"
                @preview="openFileBubble(file, $event)"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 节点明细区（FULL） -->
      <div class="section">
        <div class="section-head">
          <span class="section-title">节点明细</span>
          <span class="section-sub">共 {{ detail.nodes.length }} 行（按开始时间排序）</span>
        </div>
        <el-alert
          v-if="detail.nodes.length === 0"
          title="该记录为 BASIC 基础档，不采集节点级明细；FULL 档才记录每个节点的输入/输出/分支。"
          type="info"
          :closable="false"
          show-icon
        />
        <el-table
          v-else
          :data="detail.nodes"
          size="small"
          border
          row-key="id"
          class="node-table"
        >
          <el-table-column type="expand">
            <template #default="{ row }">
              <div class="node-io">
                <div class="json-block">
                  <div class="json-label">节点前数据树快照</div>
                  <JsonCodeEditor :model-value="pretty(row.inputJson)" height="200px" readonly />
                </div>
                <div class="json-block">
                  <div class="json-label">节点后数据空间快照</div>
                  <JsonCodeEditor :model-value="pretty(row.outputJson)" height="200px" readonly />
                </div>
              </div>
              <div v-if="row.errorMsg" class="node-error">
                <span class="node-error__label">错误：</span>
                <FoldableErrorText :text="row.errorMsg" />
              </div>
            </template>
          </el-table-column>
          <el-table-column label="#" type="index" width="44" align="center" />
          <el-table-column prop="tag" label="tag（数据空间）" min-width="140" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="node-cell" :style="{ paddingLeft: depthPx(row) }" :title="ownerTip(row)">
                <span v-if="row.depth" class="node-subchain">↳ </span>{{ row.tag }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="nodeType" label="节点类型" min-width="110" show-overflow-tooltip />
          <el-table-column label="分支" min-width="120" show-overflow-tooltip>
            <template #default="{ row }">
              <el-tag v-if="row.branchInfo" size="small" type="warning">{{ row.branchInfo }}</el-tag>
              <span v-else class="text-muted">-</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="80" align="center">
            <template #default="{ row }">
              <el-tag :type="row.status === EXECUTION_STATUS.SUCCESS ? 'success' : 'danger'" size="small">
                {{ row.status === EXECUTION_STATUS.SUCCESS ? '成功' : '失败' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="耗时" width="92" align="right">
            <template #default="{ row }">{{ formatDuration(row.duration) }}</template>
          </el-table-column>
          <el-table-column label="开始时间" width="168">
            <template #default="{ row }">{{ formatTime(row.startTime) }}</template>
          </el-table-column>
        </el-table>
      </div>
    </template>

    <el-empty v-else-if="!loading" description="执行记录不存在或已被清理" />

    <!-- 文件卡冒泡：与 AI 会话文件卡同一套，点卡片只弹详情，预览由气泡按钮触发 -->
    <ContextDetailDialog
      v-model:visible="bubbleVisible"
      :item="bubbleItem"
      :anchor="bubbleAnchor"
      :jump-label="bubbleJumpLabel"
      secondary-label="下载"
      :show-note="false"
      @jump="handleBubbleJump"
      @secondary="handleBubbleDownload"
    />
  </div>
</template>

<script setup lang="ts" name="ExecutionRecordBody">
import { RefreshRight } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { buildDatabusFileContentUrl, downloadDatabusFile } from '@/api/databus/file';
import { getExecution, rerunExecution } from '@/api/databus/execution';
import type {
  DatabusExecutionFileVo,
  DatabusExecutionResult,
  ExecutionDetailVo
} from '@/api/databus/execution/types';
import JsonCodeEditor from '@/views/databus/editor/components/common/JsonCodeEditor.vue';
import FoldableErrorText from '@/views/databus/components/FoldableErrorText.vue';
import DbFileCard from '@/views/databus/components/DbFileCard.vue';
import ContextDetailDialog from '@/views/databus/workbench/ai/ContextDetailDialog.vue';
import { fileExtFromMime, fileExtFromName, formatFileSize } from '@/views/databus/components/file-meta';
import { EXECUTION_STATUS } from '@/constants/databus';
import { usePaneRefresh } from '../composables/usePaneRefresh';

const props = defineProps<{
  /** 要展示的记录主键（雪花 id 超 2^53，故与 VO 同宽）；变化即重载 */
  recordId?: number | string | null;
  /** 宿主刷新令牌：RUNNING 记录需要静默刷新最新状态 */
  refreshToken?: number;
}>();

const emit = defineEmits<{
  /** 重跑完成（宿主据此打开新记录 / 刷新列表） */
  rerun: [result: DatabusExecutionResult];
  /** 文件冒泡里点了「查看文件/查看原图」，由宿主打开预览 tab */
  'open-file': [file: DatabusExecutionFileVo];
}>();

const detail = ref<ExecutionDetailVo>();
const loading = ref(false);
const rerunning = ref(false);

/** 文件卡冒泡：点卡片只弹元信息，是否打开预览由气泡里的按钮决定 */
const bubbleVisible = ref(false);
const bubbleFile = ref<DatabusExecutionFileVo>();
const bubbleAnchor = ref<HTMLElement | null>(null);

const bubbleItem = computed(() => {
  const file = bubbleFile.value;
  if (!file) return null;
  const ext = (fileExtFromName(file.fileName) || fileExtFromMime(file.mimeType)).toUpperCase();
  return {
    id: `exec-file:${file.direction}:${file.fileId}`,
    kind: 'excerpt' as const,
    title: file.fileName || `文件 ${file.fileId}`,
    // 与 AI 会话文件卡一致：冒泡头部只报元信息，如「PNG · 158.6 KB」
    preview: [ext, formatFileSize(fileSizeOf(file.fileSize))].filter(Boolean).join(' · '),
    /** 存储路径只在冒泡里展示，卡片上不再堆路径和下载按钮 */
    extra: file.path || '',
    media: { status: 'READY' }
  };
});

const bubbleJumpLabel = computed(() =>
  bubbleFile.value?.mimeType?.startsWith('image/') ? '查看原图' : '查看文件'
);

function openFileBubble(file: DatabusExecutionFileVo, anchor?: HTMLElement): void {
  bubbleFile.value = file;
  bubbleAnchor.value = anchor ?? null;
  bubbleVisible.value = true;
}

function handleBubbleJump(): void {
  if (bubbleFile.value) {
    emit('open-file', bubbleFile.value);
  }
}

/** 下载入口从卡片下方挪进冒泡，产物仍然可存 */
function handleBubbleDownload(): void {
  if (bubbleFile.value) {
    handleFileDownload(bubbleFile.value);
  }
}

/** 加载详情 */
const loadDetail = async (id: number | string, silent = false) => {
  if (!silent) {
    loading.value = true;
  }
  try {
    const res = await getExecution(id);
    detail.value = res.data;
  } finally {
    if (!silent) {
      loading.value = false;
    }
  }
};

watch(
  () => props.recordId,
  (id) => {
    bubbleVisible.value = false;
    if (id !== null && id !== undefined && id !== '') {
      loadDetail(id);
    } else {
      detail.value = undefined;
    }
  },
  { immediate: true }
);

// 令牌刷新：静默重取（列表重跑/他处状态变化后，记录内容跟着更新）
usePaneRefresh(props, () => {
  if (props.recordId !== null && props.recordId !== undefined && props.recordId !== '') {
    return loadDetail(props.recordId, true);
  }
}, { immediate: false });

const handleRerun = async () => {
  if (!detail.value) return;
  rerunning.value = true;
  try {
    const res = await rerunExecution(detail.value.execution.id);
    ElMessage.success('重跑已发起');
    emit('rerun', res.data);
  } finally {
    rerunning.value = false;
  }
};

/** 运行文件分组：产物在前、入参在后，空组不展示 */
const fileGroups = computed(() => {
  const files = detail.value?.files ?? [];
  return [
    { key: 'OUTPUT', label: '产出文件', files: files.filter(f => f.direction === 'OUTPUT') },
    { key: 'INPUT', label: '入参文件', files: files.filter(f => f.direction === 'INPUT') }
  ].filter(group => group.files.length > 0);
});

/** 文件大小可能是字符串（Long 序列化），统一转数值给文件卡 */
const fileSizeOf = (size?: number | string) => (size ? Number(size) : undefined);

/** 冒泡里点「下载」：拉字节落盘（对象存储私有，必须带鉴权走接口） */
async function handleFileDownload(file: DatabusExecutionFileVo) {
  try {
    await downloadDatabusFile(file.fileId, file.fileName);
  } catch {
    ElMessage.error('文件下载失败，可能已过期');
  }
}

const statusTagType = (status: string): 'success' | 'danger' | 'warning' | 'info' => {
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

/** 时间格式化：后端 LocalDateTime 序列化为 'yyyy-MM-ddTHH:mm:ss'，精确到秒 */
const formatTime = (t?: string | null) => {
  if (!t) return '-';
  return t.replace('T', ' ').slice(0, 19);
};

/** 耗时人话化：<1s 显示毫秒，否则秒（3 位小数） */
const formatDuration = (ms?: number | null) => {
  if (ms === null || ms === undefined) return '-';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(3)} s`;
};

/** JSON 美化展示：空值给空串，非法或普通文本原样返回 */
const pretty = (raw?: string | null) => {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
};

/** 子链行缩进：depth×16px（主链 0/null 顶格，与试运行明细同一视觉规则） */
const depthPx = (row: { depth?: number | null }) => `${(row.depth ?? 0) * 16}px`;

/** 子链行悬停提示所属链；主链行无提示 */
const ownerTip = (row: { depth?: number | null; ownerChain?: string | null }) =>
  row.depth ? `所属子链：${row.ownerChain ?? '-'}` : undefined;
</script>

<style lang="scss" scoped>
.exec-record {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow-y: auto;
  padding: 20px 24px 32px;
  /* 透明：原为不透明白（中间白层截胡采样的典型，decisions.md §十六-3）；底色由上层统一铺 */
  background: transparent;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.section-sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.rerun-btn {
  margin-left: auto;
}

.mono {
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 12px;
}

.error-text {
  color: var(--el-color-danger);
  white-space: pre-wrap;
  word-break: break-all;
}

.json-grid,
.node-io {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.json-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.json-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.file-groups {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.file-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.file-group__label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.file-group__cards {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.node-error {
  margin-top: 8px;
  padding: 6px 10px;
  display: flex;
  align-items: flex-start;
  gap: 4px;
  font-size: 12px;
  color: var(--el-color-danger);
  background: var(--el-color-danger-light-9);
  border-radius: 4px;
  word-break: break-all;
}

.node-error__label {
  flex: none;
}

.text-muted {
  color: var(--el-text-color-placeholder);
}

.node-cell {
  display: inline-block;
  white-space: nowrap;
}

.node-subchain {
  color: var(--el-color-primary);
  font-weight: 600;
}
</style>