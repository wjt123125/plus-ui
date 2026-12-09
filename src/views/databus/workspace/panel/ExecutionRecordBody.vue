<!--
  执行记录详情正文。
  版式与「试运行结果」同口径：结果横幅 → 失败原因 → 入参 → 出参 → 执行过程 → 运行文件。
  记录是「看」的界面：节点过程、耗时、信息量都要一眼可见；聊天只走右侧 AI 栏，
  本组件只提供「加入会话 / 问 AI」两个入口，不内嵌输入框。
-->
<template>
  <div v-loading="loading && !detail" class="er">
    <template v-if="detail">
      <!-- 操作条：刷新 / 重跑 / 问 AI / 加入会话；聊天入口独立页隐藏 -->
      <div class="er__toolbar">
        <el-button size="small" :loading="refreshing" @click="refresh">刷新</el-button>
        <el-button
          v-hasPermi="['databus:execution:execute']"
          type="primary"
          size="small"
          :loading="rerunning"
          @click="handleRerun"
        >
          重跑
        </el-button>
        <template v-if="chatEnabled">
          <el-button size="small" @click="handleAskAi">
            <SvgIcon class="er__btn-icon" icon-class="lucide:sparkles" />问 AI
          </el-button>
          <el-button size="small" @click="addRecordToChat">
            <SvgIcon class="er__btn-icon" icon-class="lucide:message-square-plus" />加入会话
          </el-button>
        </template>
      </div>

      <!-- 结果横幅：页面唯一焦点；成败靠底色与图标，耗时用大号等宽数字承载 -->
      <header class="er__banner" :class="bannerClass">
        <el-icon class="er__banner-icon">
          <CircleCheckFilled v-if="isOk" />
          <CircleCloseFilled v-else-if="isBad" />
          <Loading v-else-if="isRunning" class="er__spin" />
          <RemoveFilled v-else />
        </el-icon>
        <div class="er__banner-main">
          <span class="er__banner-title">{{ verdict }}</span>
          <span v-if="statText" class="er__banner-meta" :title="statText">{{ statText }}</span>
        </div>
        <span class="er__banner-cost" :class="{ 'is-running': isRunning }">{{ costText }}</span>
      </header>

      <!-- 失败原因：失败节点已带原文时不再重复；整体异常（无节点）时它是唯一出口 -->
      <div v-if="showIssueCard" class="er__card">
        <div class="er__error-head">
          <span class="er__error-bar" aria-hidden="true" />
          <span class="er__error-title">失败原因</span>
          <button type="button" class="er__error-copy" @click="copyText(issue, '已复制错误原文')">
            复制
          </button>
        </div>
        <FoldableErrorText :text="issue" />
      </div>

      <!-- 入参：空态给一句说明，不让卡片凭空消失 -->
      <details class="er__card" open>
        <summary class="er__card-head">
          <span class="er__card-title">入参</span>
          <span v-if="requestMeta" class="er__card-meta">{{ requestMeta }}</span>
          <el-icon class="er__fold-caret"><ArrowRight /></el-icon>
        </summary>
        <JsonCodeEditor
          v-if="requestIsJson"
          :model-value="requestText"
          readonly
          plain
          :height="heightFor(requestText)"
        />
        <pre v-else-if="requestRaw" class="er__plain">{{ requestRaw }}</pre>
        <p v-else class="er__empty">{{ requestEmptyText }}</p>
      </details>

      <!-- 出参 -->
      <details class="er__card" open>
        <summary class="er__card-head">
          <span class="er__card-title">出参</span>
          <span v-if="outputMeta" class="er__card-meta">{{ outputMeta }}</span>
          <el-icon class="er__fold-caret"><ArrowRight /></el-icon>
        </summary>
        <JsonCodeEditor
          v-if="outputIsJson"
          :model-value="outputText"
          readonly
          plain
          :height="heightFor(outputText)"
        />
        <pre v-else-if="outputRaw" class="er__plain">{{ outputRaw }}</pre>
        <p v-else class="er__empty">{{ outputEmptyText }}</p>
      </details>

      <!-- 执行过程：主链 depth=0 不缩进，子链按层级缩进；每步可展开看快照 -->
      <details class="er__card" open>
        <summary class="er__card-head">
          <span class="er__card-title">执行过程</span>
          <span v-if="nodes.length" class="er__card-meta">
            {{ nodes.length }} 步{{ failedNodeCount ? ` · 失败 ${failedNodeCount}` : '' }}
          </span>
          <el-icon class="er__fold-caret"><ArrowRight /></el-icon>
        </summary>

        <ol v-if="nodes.length" class="er__steps">
          <li
            v-for="(node, i) in nodes"
            :key="`${node.id}-${i}`"
            class="er__step-wrap"
            :style="{ paddingLeft: depthPx(node) }"
          >
            <div class="er__step" :class="{ 'is-open': isStepOpen(i) }" @click="toggleStep(i)">
              <el-icon class="er__step-caret"><ArrowRight /></el-icon>
              <StatusDot
                :tone="nodeTone(node)"
                :label="nodeStatusText(node)"
                :title="node.errorMsg || ''"
              />
              <span class="er__step-main">
                <span class="er__step-title">{{ node.tag || node.nodeType || '未命名步骤' }}</span>
                <span v-if="node.nodeType" class="er__step-chip">{{ node.nodeType }}</span>
                <span v-if="ownerChainOf(node)" class="er__step-chip">{{ ownerChainOf(node) }}</span>
                <span v-if="node.branchInfo" class="er__step-chip is-branch">{{ node.branchInfo }}</span>
              </span>
              <span
                class="er__step-result"
                :class="{ 'is-error': node.status === 'FAILED' }"
                :title="nodeResultText(node)"
              >
                {{ nodeResultText(node) }}
              </span>
              <span class="er__step-time">{{ formatDuration(node.duration) }}</span>
            </div>

            <!-- 步骤明细：就地展开，复制 / 加入会话收在右上角 -->
            <section
              v-if="isStepOpen(i)"
              class="er__step-detail"
              :data-context-anchor="`execution-record-${recordId}-step-${node.id}`"
            >
              <header class="er__step-detail-head">
                <span class="er__step-detail-title">步骤明细</span>
                <div class="er__step-detail-actions">
                  <button
                    type="button"
                    class="er__step-action"
                    title="复制明细"
                    @click.stop="copyNodeDetail(node)"
                  >
                    <el-icon><CopyDocument /></el-icon>
                  </button>
                  <button
                    v-if="chatEnabled"
                    type="button"
                    class="er__step-action"
                    title="加入会话"
                    @click.stop="addNodeToChat(node)"
                  >
                    <SvgIcon icon-class="lucide:sparkles" />
                  </button>
                </div>
              </header>

              <dl class="er__step-meta">
                <div><dt>状态</dt><dd :class="{ 'is-error': node.status === 'FAILED' }">{{ nodeStatusText(node) }}</dd></div>
                <div><dt>数据空间</dt><dd>{{ node.tag || '-' }}</dd></div>
                <div><dt>组件</dt><dd>{{ node.nodeType || '-' }}</dd></div>
                <div><dt>耗时</dt><dd>{{ formatDuration(node.duration) }}</dd></div>
                <div><dt>开始</dt><dd :title="node.startTime || ''">{{ formatTime(node.startTime) }}</dd></div>
                <div><dt>结束</dt><dd :title="node.endTime || ''">{{ formatTime(node.endTime) }}</dd></div>
                <div v-if="node.branchInfo"><dt>分支</dt><dd>{{ node.branchInfo }}</dd></div>
                <div v-if="ownerChainOf(node)"><dt>所属链路</dt><dd>{{ ownerChainOf(node) }}</dd></div>
              </dl>

              <div v-if="node.errorMsg" class="er__step-detail-error">
                <FoldableErrorText :text="node.errorMsg" />
              </div>

              <div v-if="nodeInputText(node)" class="er__snapshot">
                <span class="er__snapshot-title">入参快照</span>
                <JsonCodeEditor :model-value="nodeInputText(node)" readonly plain height="240px" />
              </div>
              <div v-if="nodeOutputText(node)" class="er__snapshot">
                <span class="er__snapshot-title">输出快照</span>
                <JsonCodeEditor :model-value="nodeOutputText(node)" readonly plain height="240px" />
              </div>
              <p v-if="!node.errorMsg && !nodeInputText(node) && !nodeOutputText(node)" class="er__empty">
                本步未记录数据快照（日志级别可能为 BASIC/OFF）
              </p>
            </section>
          </li>
        </ol>

        <p v-else class="er__empty">{{ nodesEmptyText }}</p>
      </details>

      <!-- 运行文件：入参与产物 -->
      <details v-if="files.length" class="er__card">
        <summary class="er__card-head">
          <span class="er__card-title">运行文件</span>
          <span class="er__card-meta">{{ files.length }} 个</span>
          <el-icon class="er__fold-caret"><ArrowRight /></el-icon>
        </summary>
        <div v-if="inputFiles.length" class="er__file-group">
          <span class="er__file-group-title">输入文件</span>
          <div class="er__files">
            <DbFileCard
              v-for="file in inputFiles"
              :key="`in-${file.fileId}`"
              :name="file.fileName || `${file.fileId}`"
              :size="fileSize(file)"
              :ext="fileExt(file)"
              :mime-type="file.mimeType"
              :thumb-url="fileThumb(file)"
              @open="emit('openFile', file)"
              @preview="emit('openFile', file)"
            />
          </div>
        </div>
        <div v-if="outputFiles.length" class="er__file-group">
          <span class="er__file-group-title">输出文件</span>
          <div class="er__files">
            <DbFileCard
              v-for="file in outputFiles"
              :key="`out-${file.fileId}`"
              :name="file.fileName || `${file.fileId}`"
              :size="fileSize(file)"
              :ext="fileExt(file)"
              :mime-type="file.mimeType"
              :thumb-url="fileThumb(file)"
              @open="emit('openFile', file)"
              @preview="emit('openFile', file)"
            />
          </div>
        </div>
      </details>
    </template>

    <!-- 加载失败：给重试入口，不让页面空白 -->
    <div v-else-if="loadError" class="er__load-error">
      <el-alert :title="loadError" type="error" :closable="false" show-icon />
      <el-button size="small" @click="refresh">重试</el-button>
    </div>

    <el-empty v-else-if="!loading" description="未找到执行记录" :image-size="90" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  ArrowRight,
  CircleCheckFilled,
  CircleCloseFilled,
  CopyDocument,
  Loading,
  RemoveFilled
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import {
  getExecution,
  rerunExecution
} from '@/api/databus/execution';
import type {
  DatabusExecutionFileVo,
  DatabusExecutionNodeVo,
  DatabusExecutionResult,
  ExecutionDetailVo
} from '@/api/databus/execution/types';
import { buildDatabusFileContentUrl } from '@/api/databus/file';
import DbFileCard from '@/views/databus/components/DbFileCard.vue';
import FoldableErrorText from '@/views/databus/components/FoldableErrorText.vue';
import { fileExtFromMime, fileExtFromName } from '@/views/databus/components/file-meta';
import JsonCodeEditor from '@/views/databus/editor/components/common/JsonCodeEditor.vue';
import StatusDot from '@/views/databus/workspace/components/StatusDot.vue';
import { usePaneRefresh } from '@/views/databus/workspace/composables/usePaneRefresh';
import { formatDuration, formatTime } from '@/views/databus/workspace/panel/monitor/monitorFormat';
import { nextContextId, useAgentContext } from '@/views/databus/workbench/ai/useAgentContext';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';

defineOptions({ name: 'ExecutionRecordBody' });

useLucideSubset();

const props = withDefaults(
  defineProps<{
    /** 执行记录 id；空值=尚未选中记录 */
    recordId?: number | string | null;
    /** 宿主自增的重载令牌 */
    refreshToken?: number;
    /** 当前 tab 是否激活：进行中记录只在激活时轮询 */
    active?: boolean;
    /** 是否显示「问 AI / 加入会话」；独立页没有 AI 栏时关掉 */
    chatEnabled?: boolean;
  }>(),
  { recordId: null, refreshToken: 0, active: false, chatEnabled: true }
);

const emit = defineEmits<{
  /** 重跑成功：由宿主决定提示与切到新记录 */
  rerun: [result: DatabusExecutionResult];
  /** 打开执行文件预览 */
  openFile: [file: DatabusExecutionFileVo];
  /** 打开绑定这条记录的 AI 会话 */
  askAi: [recordId: number | string, title?: string];
}>();

const { addContext } = useAgentContext();

const detail = ref<ExecutionDetailVo>();
const loading = ref(false);
const refreshing = ref(false);
const rerunning = ref(false);
const loadError = ref('');
const now = ref(Date.now());
/** 用户手动展开/收起的步骤（键是列表下标） */
const openSteps = ref<Record<number, boolean>>({});

let ticker: ReturnType<typeof setInterval> | null = null;
/** 同一条记录的请求在飞时丢弃重复触发（激活 watcher 与轮询可能同时发生） */
let inFlight = false;

const execution = computed(() => detail.value?.execution);
const files = computed<DatabusExecutionFileVo[]>(() => detail.value?.files ?? []);

/** 节点按开始时间排序，缺时间的排末尾，保证主链/子链展开顺序稳定 */
const nodes = computed<DatabusExecutionNodeVo[]>(() => {
  return [...(detail.value?.nodes ?? [])].toSorted((a, b) => {
    const at = timeValue(a.startTime);
    const bt = timeValue(b.startTime);
    if (at !== bt) {
      return at - bt;
    }
    return String(a.id).localeCompare(String(b.id));
  });
});

const isRunning = computed(() => execution.value?.status === 'RUNNING');
const isOk = computed(() => execution.value?.status === 'SUCCESS');
const isBad = computed(() => execution.value?.status === 'FAILED');

const bannerClass = computed(() => (isOk.value ? 'is-ok' : isBad.value ? 'is-bad' : isRunning.value ? 'is-running' : 'is-idle'));

const verdict = computed(() => {
  switch (execution.value?.status) {
    case 'SUCCESS':
      return '执行成功';
    case 'FAILED':
      return '执行失败';
    case 'RUNNING':
      return '执行中';
    default:
      return '执行记录';
  }
});

const failedNodeCount = computed(() => nodes.value.filter((n) => n.status === 'FAILED').length);

/** 耗时：终态用接口值；运行中用本地时钟实时累加 */
const elapsedMs = computed<number | null>(() => {
  const exec = execution.value;
  if (!exec) {
    return null;
  }
  if (exec.status === 'RUNNING') {
    const start = timeValue(exec.startTime);
    return start ? Math.max(0, now.value - start) : null;
  }
  if (exec.duration !== null && exec.duration !== undefined) {
    return exec.duration;
  }
  const start = timeValue(exec.startTime);
  const end = timeValue(exec.endTime);
  return start && end ? Math.max(0, end - start) : null;
});

const costText = computed(() =>
  elapsedMs.value === null ? '—' : formatDuration(elapsedMs.value)
);

/** 横幅副行：链路编码 · 触发来源 · 开始时间 · 步数 */
const statText = computed(() => {
  const exec = execution.value;
  if (!exec) {
    return '';
  }
  const parts: string[] = [];
  if (exec.chainCode) {
    parts.push(`#${exec.chainCode}`);
  }
  parts.push(triggerLabel(exec.triggerSource));
  if (exec.startTime) {
    parts.push(formatTime(exec.startTime));
  }
  parts.push(`${nodes.value.length} 步`);
  return parts.filter(Boolean).join(' · ');
});

/** 失败原因只留一条：失败节点已带原文时不重复 */
const issue = computed(() => execution.value?.errorMsg ?? '');

const showIssueCard = computed(() => !!issue.value && !nodes.value.some((n) => n.status === 'FAILED' && n.errorMsg));

const requestRaw = computed(() => (execution.value?.requestData ?? '').trim());
const requestText = computed(() => prettyJson(execution.value?.requestData));
const requestIsJson = computed(() => !!requestText.value);
const requestMeta = computed(() => {
  const n = countKeys(execution.value?.requestData);
  return n ? `入参 ${n} 项` : '';
});
const requestEmptyText = computed(() =>
  isRunning.value ? '执行中，入参尚未落库' : '本次执行未记录入参'
);

const outputRaw = computed(() => (execution.value?.responseData ?? '').trim());
const outputText = computed(() => prettyJson(execution.value?.responseData));
const outputIsJson = computed(() => !!outputText.value);
const outputMeta = computed(() => {
  const n = countKeys(execution.value?.responseData);
  return n ? `${n} 个键` : '';
});
const outputEmptyText = computed(() => {
  if (isRunning.value) {
    return '执行中，尚无出参';
  }
  return isBad.value ? '本次执行未产出结果' : '本次执行没有输出数据';
});

const nodesEmptyText = computed(() => {
  if (isRunning.value) {
    return '执行中，节点明细将在完成后写入';
  }
  return '本次未采集节点明细（日志级别可能为 BASIC/OFF）';
});

const inputFiles = computed(() => files.value.filter((f) => f.direction === 'INPUT'));
const outputFiles = computed(() => files.value.filter((f) => f.direction !== 'INPUT'));

/** 切换记录：清状态并取一次详情；挂载由这里负责，usePaneRefresh 只管令牌与轮询 */
watch(
  () => props.recordId,
  (id) => {
    openSteps.value = {};
    detail.value = undefined;
    loadError.value = '';
    stopTicker();
    if (id !== null && id !== undefined && id !== '') {
      void load(false);
    }
  },
  { immediate: true }
);

/** 切到本 tab 时补一次刷新，避免常驻面板停在旧数据 */
watch(
  () => props.active,
  (active) => {
    if (active && detail.value && !loading.value) {
      void load(true);
    }
  }
);

/** 运行中 1 秒一跳：本地累加耗时 */
watch(
  isRunning,
  (running) => {
    if (running) {
      startTicker();
    } else {
      stopTicker();
    }
  },
  { immediate: true }
);

usePaneRefresh(props, () => load(true), {
  pollMs: 3000,
  enabled: () => props.active && isRunning.value,
  immediate: false
});

onBeforeUnmount(stopTicker);

async function load(silent: boolean) {
  const id = props.recordId;
  if (id === null || id === undefined || id === '') {
    return;
  }
  if (inFlight) {
    return;
  }
  inFlight = true;
  if (!silent) {
    loading.value = true;
  }
  try {
    const { data } = await getExecution(id);
    detail.value = data;
    loadError.value = '';
  } catch (error: any) {
    loadError.value = error?.message || '加载执行记录失败';
  } finally {
    inFlight = false;
    loading.value = false;
  }
}

async function refresh() {
  refreshing.value = true;
  try {
    await load(true);
  } finally {
    refreshing.value = false;
  }
}

async function handleRerun() {
  if (props.recordId === null || props.recordId === undefined) {
    return;
  }
  rerunning.value = true;
  try {
    const { data } = await rerunExecution(props.recordId);
    emit('rerun', data);
  } catch (error: any) {
    ElMessage.error(error?.message || '重跑失败');
  } finally {
    rerunning.value = false;
  }
}

function handleAskAi() {
  if (props.recordId === null || props.recordId === undefined) {
    return;
  }
  emit('askAi', props.recordId, recordTitle.value);
}

const recordTitle = computed(() => {
  const code = execution.value?.chainCode;
  return code ? `执行记录 · #${code}` : `执行记录 #${props.recordId}`;
});

/** 整条记录加入会话：结论 + 各步摘要，作为「执行明细」上下文卡 */
function addRecordToChat() {
  const exec = execution.value;
  if (!exec) {
    return;
  }
  const lines: string[] = [
    `执行记录：#${exec.chainCode}`,
    `状态：${verdict.value}`,
    `触发来源：${triggerLabel(exec.triggerSource)}`,
    `开始：${formatTime(exec.startTime)}`,
    `结束：${formatTime(exec.endTime)}`,
    `耗时：${costText.value}`,
    `步数：${nodes.value.length}`
  ];
  if (exec.errorMsg) {
    lines.push(`失败原因：${exec.errorMsg}`);
  }
  const failed = nodes.value.filter((n) => n.status === 'FAILED');
  if (failed.length) {
    lines.push(`失败步骤：${failed.map((n) => n.tag || n.nodeType).join('、')}`);
  }
  const text = lines.join('\n');
  addContext({
    id: nextContextId(),
    kind: 'excerpt',
    type: 'execution-record',
    title: `执行明细 · #${exec.chainCode}`,
    preview: text.replace(/\s+/g, ' ').trim().slice(0, 120),
    payload: { text },
    source: {
      assetType: 'chain',
      assetId: exec.chainId ?? undefined,
      assetName: exec.chainCode,
      recordId: props.recordId ?? undefined,
      anchor: `execution-record-${props.recordId ?? ''}`,
      capturedAt: new Date().toISOString()
    },
    fingerprint: `execution-record|${props.recordId ?? ''}|all`
  });
  revealAi();
  ElMessage.success('已加入会话');
}

/** 单步加入会话：步骤标识 + 快照，模型才知道这段输出来自哪一步 */
function addNodeToChat(node: DatabusExecutionNodeVo) {
  const body = nodeOutputText(node) || node.errorMsg || nodeInputText(node);
  if (!body) {
    ElMessage.warning('本步没有可加入会话的数据明细');
    return;
  }
  const text = [
    `数据空间：${node.tag || '本步'}`,
    `组件：${node.nodeType || '-'}`,
    `结果：${nodeStatusText(node)}`,
    `耗时：${formatDuration(node.duration)}`,
    `开始：${node.startTime || '-'}`,
    `结束：${node.endTime || '-'}`,
    '',
    body
  ].join('\n');
  const title = node.tag || node.nodeType || '步骤明细';
  addContext({
    id: nextContextId(),
    kind: 'excerpt',
    type: 'execution-record',
    title: `步骤明细 · ${title}${node.status === 'FAILED' ? '（失败）' : ''}`,
    preview: text.replace(/\s+/g, ' ').trim().slice(0, 120),
    payload: { text },
    source: {
      assetType: 'chain',
      assetId: execution.value?.chainId ?? undefined,
      assetName: execution.value?.chainCode,
      nodeName: title,
      recordId: props.recordId ?? undefined,
      anchor: `execution-record-${props.recordId ?? ''}-step-${node.id}`,
      capturedAt: new Date().toISOString()
    },
    fingerprint: `execution-record|${props.recordId ?? ''}|${node.id}`
  });
  revealAi();
  ElMessage.success(`已加入会话：${title}`);
}

/** 工作区默认收起 AI 栏：不展开的话暂存区新卡片看不见，会像「点了没反应」 */
function revealAi() {
  window.dispatchEvent(new Event('databus:reveal-ai'));
}

async function copyNodeDetail(node: DatabusExecutionNodeVo) {
  const text = nodeOutputText(node) || node.errorMsg || nodeInputText(node);
  if (!text) {
    ElMessage.warning('本步没有可复制的数据明细');
    return;
  }
  await copyText(text, '已复制步骤明细');
}

async function copyText(text: string, successTip: string) {
  if (!text) {
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(successTip);
  } catch {
    ElMessage.warning('复制失败，请手动选中复制');
  }
}

/* ---------- 步骤展示 ---------- */

function isStepOpen(index: number): boolean {
  return !!openSteps.value[index];
}

function toggleStep(index: number) {
  openSteps.value = { ...openSteps.value, [index]: !openSteps.value[index] };
}

function nodeTone(node: DatabusExecutionNodeVo): 'success' | 'danger' | 'info' {
  if (node.status === 'FAILED') {
    return 'danger';
  }
  return node.status === 'SUCCESS' ? 'success' : 'info';
}

function nodeStatusText(node: DatabusExecutionNodeVo): string {
  switch (node.status) {
    case 'SUCCESS':
      return '成功';
    case 'FAILED':
      return '失败';
    default:
      return node.status || '未知';
  }
}

function nodeResultText(node: DatabusExecutionNodeVo): string {
  if (node.status === 'FAILED') {
    return node.errorMsg || '执行失败';
  }
  return node.branchInfo ? `完成 · ${node.branchInfo}` : '完成';
}

/** 子链步骤才显示所属链路，主链不重复链码 */
function ownerChainOf(node: DatabusExecutionNodeVo): string {
  const chain = node.ownerChain;
  if (!chain || chain === execution.value?.chainCode) {
    return '';
  }
  return chain;
}

/** 主链 depth=0 不缩进，每深一层 +16px，上限 5 层防止列表被撑爆 */
function depthPx(node: DatabusExecutionNodeVo): string {
  const d = Math.min(node.depth ?? 0, 5);
  return d * 16 + 'px';
}

function nodeInputText(node: DatabusExecutionNodeVo): string {
  return prettyJson(node.inputJson);
}

function nodeOutputText(node: DatabusExecutionNodeVo): string {
  return prettyJson(node.outputJson);
}

/* ---------- 文件 ---------- */

function fileSize(file: DatabusExecutionFileVo): number | undefined {
  const n = Number(file.fileSize);
  return Number.isFinite(n) && file.fileSize !== undefined && file.fileSize !== '' ? n : undefined;
}

function fileExt(file: DatabusExecutionFileVo): string {
  return fileExtFromName(file.fileName) || fileExtFromMime(file.mimeType);
}

function fileThumb(file: DatabusExecutionFileVo): string | undefined {
  return file.mimeType?.startsWith('image/') ? buildDatabusFileContentUrl(file.fileId) : undefined;
}

/* ---------- 通用 ---------- */

function triggerLabel(source?: string): string {
  switch (source) {
    case 'MANUAL':
      return '手动触发';
    case 'API':
      return '接口调用';
    case 'ALERT':
      return '告警触发';
    case 'SCHEDULED':
      return '定时调度';
    default:
      return source || '未知来源';
  }
}

function timeValue(value?: string | null): number {
  if (!value) {
    return 0;
  }
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function startTicker() {
  if (ticker) {
    return;
  }
  now.value = Date.now();
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1000);
}

function stopTicker() {
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

/** JSON 美化：字符串先解析；非法/空返回空串 */
function prettyJson(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') {
    return '';
  }
  if (typeof raw === 'string') {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return '';
    }
  }
  return JSON.stringify(raw, null, 2);
}

/** 顶层键数：对象取键数、数组取长度，非 JSON 记 0 */
function countKeys(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') {
    return 0;
  }
  let val: unknown = raw;
  if (typeof raw === 'string') {
    try {
      val = JSON.parse(raw);
    } catch {
      return 0;
    }
  }
  if (Array.isArray(val)) {
    return val.length;
  }
  return val && typeof val === 'object' ? Object.keys(val as object).length : 0;
}

/** 编辑器高度跟行数走：短 JSON 不占一大块，长 JSON 最多 8 行后内部滚动 */
function heightFor(jsonText: string): string {
  const lines = Math.min(Math.max(jsonText.split('\n').length, 2), 8);
  return `${lines * 20 + 10}px`;
}
</script>

<style scoped>
.er {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 160px;
}

/* ---------- 操作条 ---------- */
.er__toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: flex-end;
}

.er__toolbar :deep(.el-button + .el-button) {
  margin-left: 0;
}

.er__btn-icon {
  margin-right: 4px;
  font-size: 13px;
}

/* ---------- 结果横幅：页面唯一焦点 ---------- */
.er__banner {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  margin-top: -4px;
  margin-bottom: 4px;
  padding: 10px 16px;
  border-radius: var(--db-r-control, 10px);
}

.er__banner.is-ok {
  background: var(--el-color-success-light-9, #f0f9eb);
  color: var(--el-color-success, #67c23a);
}

.er__banner.is-bad {
  background: var(--el-color-danger-light-9, #fef0f0);
  color: var(--el-color-danger, #f56c6c);
}

.er__banner.is-running {
  background: var(--el-color-primary-light-9, #ecf5ff);
  color: var(--el-color-primary, #409eff);
}

.er__banner.is-idle {
  background: var(--el-fill-color-lighter, #fafafa);
  color: var(--db-ink-muted, #6e6e73);
}

.er__banner-icon {
  flex: none;
  font-size: 28px;
}

.er__spin {
  animation: er-spin 1s linear infinite;
}

@keyframes er-spin {
  to {
    transform: rotate(360deg);
  }
}

.er__banner-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.er__banner-title {
  color: var(--db-ink, #1c1c1e);
  font-size: 15px;
  font-weight: 600;
  line-height: 20px;
}

.er__banner-meta {
  overflow: hidden;
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.er__banner-cost {
  margin-left: auto;
  color: var(--db-ink, #1c1c1e);
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 24px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.er__banner-cost.is-running {
  color: var(--el-color-primary, #409eff);
}

/* ---------- 失败原因卡 ---------- */
.er__error-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.er__error-bar {
  flex: none;
  width: 3px;
  height: 12px;
  border-radius: 2px;
  background: var(--el-color-danger, #f56c6c);
}

.er__error-title {
  color: var(--el-color-danger, #f56c6c);
  font-size: 13px;
  font-weight: 700;
  line-height: 16px;
}

.er__error-copy {
  margin-left: auto;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--db-ink-muted, #6e6e73);
  font-size: 12px;
  line-height: 16px;
  cursor: pointer;
}

.er__error-copy:hover {
  color: var(--el-color-primary);
  text-decoration: underline;
}

/* ---------- 区块卡片：白底 + 细描边 + 无投影 ---------- */
.er__card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--el-border-color-lighter, #ebeef5);
  border-radius: var(--db-r-control, 10px);
  background: var(--el-bg-color, #fff);
}

.er__card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  list-style: none;
  cursor: pointer;
}

.er__card-head::-webkit-details-marker {
  display: none;
}

.er__card-title {
  color: var(--db-ink, #1c1c1e);
  font-size: 13px;
  font-weight: 700;
  line-height: 16px;
}

.er__card-meta {
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.er__fold-caret {
  margin-left: auto;
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  transition: transform 0.18s ease;
}

.er__card[open] .er__fold-caret {
  transform: rotate(90deg);
}

.er__plain {
  margin: 0;
  padding: 8px 10px;
  overflow: auto;
  max-height: 240px;
  border-radius: var(--db-r-control, 10px);
  background: var(--el-fill-color-lighter, #fafafa);
  color: var(--db-ink-secondary, #3a3a3c);
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.er__empty {
  margin: 0;
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  line-height: 18px;
}

/* ---------- 执行过程 ---------- */
.er__steps {
  margin: 0;
  padding: 0;
  list-style: none;
}

.er__step {
  display: grid;
  grid-template-columns: 12px 8px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  min-height: 34px;
  padding-right: 8px;
  border-radius: var(--db-r-tag, 7px);
  cursor: pointer;
  transition: background-color 0.15s ease;
}

/* 行间细分隔线：靠内阴影画，不增加盒子边框 */
.er__step-wrap + .er__step-wrap {
  box-shadow: inset 0 1px 0 var(--el-border-color-lighter, #ebeef5);
}

.er__step:hover,
.er__step.is-open {
  background: var(--el-fill-color-lighter, #fafafa);
}

.er__step-caret {
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  transition: transform 0.18s ease;
}

.er__step.is-open .er__step-caret {
  transform: rotate(90deg);
}

.er__step-main {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.er__step-title {
  overflow: hidden;
  color: var(--db-ink, #1c1c1e);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.er__step-chip {
  flex: none;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--el-fill-color-light, #f5f7fa);
  color: var(--db-ink-secondary, #3a3a3c);
  font-size: 10px;
  line-height: 16px;
}

.er__step-chip.is-branch {
  background: var(--el-color-primary-light-9, #ecf5ff);
  color: var(--el-color-primary, #409eff);
}

.er__step-result {
  overflow: hidden;
  max-width: 300px;
  color: var(--db-ink-secondary, #3a3a3c);
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.er__step-result.is-error {
  color: var(--el-color-danger, #f56c6c);
}

.er__step-time {
  min-width: 64px;
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

/* ---------- 步骤明细：行内展开，白底细描边 ---------- */
.er__step-detail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0 8px 10px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter, #ebeef5);
  border-radius: var(--db-r-control, 10px);
  background: var(--el-bg-color, #fff);
}

.er__step-detail-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.er__step-detail-title {
  color: var(--db-ink, #1c1c1e);
  font-size: 12px;
  font-weight: 700;
  line-height: 16px;
}

.er__step-detail-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.er__step-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--db-ink-secondary, #3a3a3c);
  font-size: 13px;
  line-height: 0;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.er__step-action:hover {
  background: var(--el-fill-color-light, #f5f7fa);
  color: var(--el-color-primary);
}

.er__step-action :deep(svg) {
  width: 15px;
  height: 15px;
}

.er__step-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 6px 16px;
  margin: 0;
  font-size: 11px;
  line-height: 16px;
}

.er__step-meta div {
  display: flex;
  gap: 6px;
  min-width: 0;
}

.er__step-meta dt {
  flex: none;
  color: var(--db-ink-muted, #6e6e73);
}

.er__step-meta dd {
  margin: 0;
  overflow: hidden;
  color: var(--db-ink-secondary, #3a3a3c);
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.er__step-meta dd.is-error {
  color: var(--el-color-danger, #f56c6c);
}

/* 错误块：小号等宽字 + 细红边，读起来像「日志片段」 */
.er__step-detail-error {
  padding: 8px 10px;
  border: 1px solid var(--el-color-danger-light-7, #fab6b6);
  border-radius: var(--db-r-tag, 7px);
  background: var(--el-color-danger-light-9, #fef0f0);
  color: var(--el-color-danger-dark-2, #c45656);
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 12px;
  line-height: 18px;
}

/* 折叠箭头跟随错误色，避免红块里出现一个蓝色图标 */
.er__step-detail-error :deep(.fe__caret) {
  color: var(--el-color-danger, #f56c6c);
}

.er__snapshot {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.er__snapshot-title {
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  line-height: 16px;
}

/* ---------- 运行文件 ---------- */
.er__file-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.er__file-group-title {
  color: var(--db-ink-muted, #6e6e73);
  font-size: 11px;
  line-height: 16px;
}

.er__files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* ---------- 加载失败 ---------- */
.er__load-error {
  display: flex;
  align-items: center;
  gap: 12px;
}
</style>