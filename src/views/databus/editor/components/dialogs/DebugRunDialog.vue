<!--
  局部调试冒泡：锚定右上运行浮钮，与试运行共用同一套气泡与发送钮样式。
  - 仅执行画布选中的单节点或同一路径连续段（上游冻结）；
  - 上游输入只读取可挑选的 FULL 档历史执行记录，并允许手工修改；
  - 默认禁止真实外部调用，显式勾选后才放行。
-->
<template>
  <div class="dbg-root">
  <el-popover
    :visible="visible"
    :virtual-ref="anchor ?? undefined"
    virtual-triggering
    placement="bottom-end"
    popper-class="db-scope db-preview-pop db-debug-pop"
    :width="520"
    :persistent="false"
  >
    <div class="dbg-pop" @keydown.esc="close">
      <div v-if="recordsLoading" class="dbg-pop__state">正在读取历史执行记录…</div>

      <template v-else>
        <div v-if="!recordsAvailable" class="dbg-pop__state is-warn">
          {{ recordsReason || '当前链路暂不支持局部调试' }}
        </div>
        <div v-else-if="!records.length" class="dbg-pop__state is-warn">
          还没有含节点数据的 FULL 档历史执行记录，请先整链运行一次
        </div>
        <template v-else>
          <div v-if="inputLoading" class="dbg-pop__state">正在读取节点输入快照…</div>
          <div v-else-if="!inputAvailable" class="dbg-pop__state is-warn">
            {{ inputReason || '所选节点在该记录中没有可用的输入快照' }}
          </div>
          <DbComposer
            v-else
            :text="inputJson"
            :cards="debugCards"
            mode="json"
            variant="embedded"
            placeholder="调试输入（上游上下文 JSON）"
            :disabled="running"
            :submit-disabled="!canRun || running"
            :allow-files="false"
            :keymap="debugKeymap"
            aria-label="调试输入"
            @update:text="inputJson = $event"
            @submit="execute"
          >
            <template #card="{ card }">
              <el-dropdown
                v-if="card.kind === 'record'"
                trigger="click"
                :disabled="running"
                popper-class="dbg-record-popper"
                :popper-style="recordPopperStyle"
                @command="onRecordCommand"
                @visible-change="onRecordDropdownVisible"
              >
                <DbCard
                  ref="recordPillRef"
                  tone="subtle"
                  icon="lucide:play"
                  caret
                  :disabled="running"
                  aria-label="选择历史执行记录"
                  @click="syncRecordMenuWidth"
                >
                  <template v-if="selectedRecord">
                    <DbStatusDot
                      :tone="selectedRecord.status === 'SUCCESS' ? 'success' : 'danger'"
                      :title="recordStatusText(selectedRecord.status)"
                    />
                    <span class="dbg-rec__id">#{{ selectedRecord.id }}</span>
                    <span class="dbg-rec__time">{{ formatTime(selectedRecord.startTime) }}</span>
                  </template>
                  <template v-else>选择历史执行记录</template>
                </DbCard>
                <template #dropdown>
                  <DbCardMenu
                    v-model:search="recordSearch"
                    search-placeholder="搜索记录 ID"
                    :empty="!filteredRecords.length"
                    empty-text="没有匹配 ID 的记录"
                  >
                    <el-dropdown-item
                      v-for="record in filteredRecords"
                      :key="String(record.id)"
                      :command="record.id"
                    >
                      <DbCardOption
                        :active="record.id === selectedRecordId"
                        :tone="record.status === 'SUCCESS' ? 'success' : 'danger'"
                        :dot-title="recordStatusText(record.status)"
                        :code="`#${record.id}`"
                        :label="formatTime(record.startTime)"
                      />
                    </el-dropdown-item>
                  </DbCardMenu>
                </template>
              </el-dropdown>

              <DbCard
                v-else-if="card.kind === 'node'"
                tone="accent"
                icon="lucide:layers"
                :count="selectedNodes.length"
                caret
                :disabled="running"
                aria-label="查看调试节点"
                @click="toggleNodesDetail"
              >
                节点
              </DbCard>
            </template>
            <template #toolbar-start>
              <el-checkbox
                v-model="allowRealCall"
                size="small"
                :disabled="running"
                title="默认拦截 HTTP、数据库、BPM、AI、文件或未识别脚本等外部调用；勾选后才会真实调用"
              >
                允许真实调用
              </el-checkbox>
            </template>
            <template #toolbar-end>
              <button
                type="button"
                class="db-composer__send"
                :class="{ 'is-running': running }"
                :disabled="!canRun"
                :title="running ? '执行中' : '执行调试'"
                :aria-label="running ? '执行中' : '执行调试'"
                @click="execute"
              >
                <SvgIcon v-if="running" icon-class="lucide:loader-circle" class="db-composer__spin" />
                <SvgIcon v-else icon-class="lucide:send-filled" />
              </button>
            </template>
          </DbComposer>
        </template>
      </template>
    </div>
  </el-popover>
  <el-popover
    :visible="nodesDetailVisible"
    :virtual-ref="nodesAnchor ?? undefined"
    virtual-triggering
    placement="bottom-end"
    popper-class="db-scope db-preview-pop db-debug-pop"
    :width="300"
    :persistent="false"
    @update:visible="nodesDetailVisible = $event"
  >
    <div class="dbg-nodes">
      <div class="dbg-nodes__title">
        {{ selectedNodes.length > 1 ? `已选 ${selectedNodes.length} 个节点` : '当前调试节点' }}
      </div>
      <div class="dbg-nodes__sub">局部调试只执行所选节点，上游输入取自历史记录快照</div>
      <div class="dbg-nodes__list">
        <div v-for="node in selectedNodes" :key="node.tag" class="dbg-nodes__item">
          <div class="dbg-nodes__info">
            <div class="dbg-nodes__name">{{ node.title || node.tag }}</div>
            <div class="dbg-nodes__tag">{{ node.tag }}</div>
          </div>
          <button type="button" class="dbg-nodes__btn" @click="locateNode(node.tag)">查看</button>
        </div>
      </div>
    </div>
  </el-popover>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import type { ChainVariable } from '@/api/databus/chain/types';
import { debugRun, getDebugInput, listDebugRecords } from '@/api/databus/el';
import type {
  CmpProperty,
  DebugRecordItem,
  PreviewRunVo
} from '@/api/databus/el/types';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import DbComposer from '@/views/databus/components/composer/DbComposer.vue';
import DbCard from '@/views/databus/components/DbCard.vue';
import DbCardMenu from '@/views/databus/components/DbCardMenu.vue';
import DbCardOption from '@/views/databus/components/DbCardOption.vue';
import DbStatusDot from '@/views/databus/components/DbStatusDot.vue';
import type {
  ComposerCard,
  ComposerKeymap
} from '@/views/databus/components/composer/composerTypes';

defineOptions({ name: 'DebugRunDialog' });

useLucideSubset();

const props = withDefaults(
  defineProps<{
    visible: boolean;
    chainId: number | string;
    /** 选中节点数据空间名（单节点 1 个，连续段多个） */
    selectedTags: string[];
    /** 选中节点展示信息 */
    selectedNodes: Array<{ tag: string; title?: string }>;
    /** 当前画布组件树（已拍平 $.input 糖） */
    jsonEl: CmpProperty | null;
    variables?: ChainVariable[];
  }>(),
  { variables: () => [] }
);

const emit = defineEmits<{
  'update:visible': [value: boolean];
  executed: [payload: { result: PreviewRunVo; inputJson: string }];
  /** 点节点详情里的「查看」：宿主把对应节点定位到画布并选中 */
  locate: [tag: string];
}>();

const anchor = ref<HTMLElement | null>(null);
const recordsLoading = ref(false);
const recordsAvailable = ref(false);
const recordsReason = ref('');
const records = ref<DebugRecordItem[]>([]);
const selectedRecordId = ref<number | string | null>(null);

const inputLoading = ref(false);
const inputAvailable = ref(false);
const inputReason = ref('');
const inputJson = ref('');
const allowRealCall = ref(false);
const running = ref(false);
const nodesDetailVisible = ref(false);
const nodesAnchor = ref<HTMLElement | null>(null);

const selectedRecord = computed(
  () => records.value.find((record) => record.id === selectedRecordId.value) ?? null
);

/** 输入内核卡片：历史执行记录卡 + 调试节点范围卡，均走 block 卡片区，与附件卡等保持同一模型 */
const debugCards = computed<ComposerCard[]>(() => {
  const list: ComposerCard[] = [
    {
      key: 'debug:record',
      kind: 'record',
      placement: 'block',
      title: selectedRecord.value
        ? `执行记录 #${selectedRecord.value.id}`
        : '选择历史执行记录',
      removable: false,
      openable: true
    }
  ];
  const count = props.selectedNodes.length;
  if (count) {
    list.push({
      key: 'debug:nodes',
      kind: 'node',
      placement: 'block',
      title:
        count === 1
          ? props.selectedNodes[0].title || props.selectedNodes[0].tag
          : `已选 ${count} 个节点`,
      removable: false,
      openable: true
    });
  }
  return list;
});

const recordPillRef = ref<InstanceType<typeof DbCard> | null>(null);
const recordMenuWidth = ref(0);
const recordSearch = ref('');
const recordPopperStyle = computed(() =>
  recordMenuWidth.value ? { width: `${recordMenuWidth.value}px` } : undefined
);
const filteredRecords = computed(() => {
  const keyword = recordSearch.value.trim().toLowerCase();
  if (!keyword) return records.value;
  return records.value.filter((record) => String(record.id).toLowerCase().includes(keyword));
});

function syncRecordMenuWidth() {
  const width = recordPillRef.value?.getEl()?.offsetWidth ?? 0;
  if (width && width !== recordMenuWidth.value) {
    recordMenuWidth.value = width;
  }
}

function onRecordDropdownVisible(visible: boolean) {
  recordSearch.value = '';
  if (visible) {
    syncRecordMenuWidth();
  }
}

const canRun = computed(
  () =>
    recordsAvailable.value &&
    records.value.length > 0 &&
    selectedRecordId.value != null &&
    inputAvailable.value &&
    !inputLoading.value &&
    !running.value &&
    inputJson.value.trim().length > 0
);

/** 回车换行、Ctrl/Cmd+Enter 提交；发送按钮始终保留 */
const debugKeymap: ComposerKeymap = { submit: 'Mod+Enter' };

function toggleNodesDetail(event?: MouseEvent) {
  if (nodesDetailVisible.value) {
    nodesDetailVisible.value = false;
    return;
  }
  const trigger = event?.currentTarget;
  nodesAnchor.value = trigger instanceof HTMLElement ? trigger : null;
  nodesDetailVisible.value = true;
}

function onRecordCommand(command: string | number | object) {
  if (typeof command !== 'string' && typeof command !== 'number') return;
  recordSearch.value = '';
  if (command === selectedRecordId.value) return;
  selectedRecordId.value = command;
  nodesDetailVisible.value = false;
  void loadInput();
}

function locateNode(tag: string) {
  nodesDetailVisible.value = false;
  emit('locate', tag);
}

function close() {
  emit('update:visible', false);
}

/** 点击浮层与触发浮钮之外的区域即关闭；内部嵌套的记录下拉/节点详情浮层不算外部 */
function onPointerDownOutside(event: PointerEvent) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (
    target.closest(
      '.db-preview-pop, .dbg-record-popper, .db-popper, .flow-preview-trigger'
    )
  ) {
    return;
  }
  close();
}

function unbindOutside() {
  document.removeEventListener('pointerdown', onPointerDownOutside, true);
}

function formatTime(value?: string | null) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

function recordStatusText(status?: string | null) {
  if (status === 'SUCCESS') return '成功';
  if (status === 'FAILED') return '失败';
  return status || '-';
}

function prettyInputJson(raw: string) {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

async function loadRecords() {
  recordsLoading.value = true;
  recordsAvailable.value = false;
  recordsReason.value = '';
  records.value = [];
  selectedRecordId.value = null;
  inputAvailable.value = false;
  inputReason.value = '';
  inputJson.value = '';
  allowRealCall.value = false;
  try {
    const { data } = await listDebugRecords(props.chainId);
    if (!data) {
      recordsReason.value = '读取历史执行记录无返回';
      return;
    }
    recordsAvailable.value = !!data.available;
    recordsReason.value = data.reason || '';
    records.value = data.records ?? [];
    if (recordsAvailable.value && records.value.length > 0) {
      selectedRecordId.value = records.value[0].id;
    }
  } catch (e) {
    recordsReason.value = (e as Error)?.message || '读取历史执行记录失败';
  } finally {
    recordsLoading.value = false;
  }
  if (recordsAvailable.value && selectedRecordId.value != null) {
    await loadInput();
  }
}

async function loadInput() {
  const recordId = selectedRecordId.value;
  const tag = props.selectedTags[0];
  if (recordId == null || !tag) {
    inputAvailable.value = false;
    return;
  }
  inputLoading.value = true;
  inputAvailable.value = false;
  inputReason.value = '';
  inputJson.value = '';
  let loadedText = '';
  try {
    const { data } = await getDebugInput({
      chainId: props.chainId,
      recordId,
      tag
    });
    if (!data || !data.available) {
      inputAvailable.value = false;
      inputReason.value = data?.reason || '未读取到调试输入';
      return;
    }
    inputAvailable.value = true;
    loadedText = prettyInputJson(data.inputJson || '');
  } catch (e) {
    inputAvailable.value = false;
    inputReason.value = (e as Error)?.message || '读取调试输入失败';
    return;
  } finally {
    inputLoading.value = false;
  }
  // 先让输入区以空正文挂载，节点卡落在编辑流起点；下一拍再写入输入快照，
  // applyText 按字符偏移重建正文，节点卡保持在正文之前。
  await nextTick();
  inputJson.value = loadedText;
}

async function execute() {
  if (!canRun.value || !props.jsonEl) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(inputJson.value);
  } catch {
    ElMessage.error('调试输入不是合法 JSON，请检查后再执行');
    return;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    ElMessage.error('调试输入必须是包含 nodes 与 vars 两个根区的对象');
    return;
  }
  running.value = true;
  try {
    const { data } = await debugRun({
      chainId: props.chainId,
      executionRecordId: selectedRecordId.value,
      selectedTags: props.selectedTags,
      jsonEl: props.jsonEl,
      variables: props.variables,
      inputJson: inputJson.value,
      allowRealCall: allowRealCall.value
    });
    if (!data) {
      ElMessage.error('局部调试接口无返回');
      return;
    }
    if (data.executed !== true && data.valid === false) {
      // 校验/拦截类失败（未真正执行）：保持冒泡打开，用户可改输入、允许真实调用或重新选记录
      ElMessage.error(data.message || data.errorMessage || '局部调试未通过校验');
      return;
    }
    emit('executed', { result: data, inputJson: inputJson.value });
    emit('update:visible', false);
  } catch (e) {
    ElMessage.error((e as Error)?.message || '局部调试请求失败');
  } finally {
    running.value = false;
  }
}

watch(
  () => [selectedRecordId.value, records.value.length] as const,
  async () => {
    await nextTick();
    syncRecordMenuWidth();
  }
);

watch(
  () => props.visible,
  (visible) => {
    if (!visible) {
      unbindOutside();
      nodesDetailVisible.value = false;
      return;
    }
    const triggers = Array.from(document.querySelectorAll<HTMLElement>('.flow-preview-trigger'));
    anchor.value = triggers.find((el) => el.offsetParent !== null) ?? triggers[0] ?? null;
    void loadRecords();
    unbindOutside();
    document.addEventListener('pointerdown', onPointerDownOutside, true);
  },
  { immediate: true }
);

onBeforeUnmount(unbindOutside);
</script>

<style lang="scss" scoped>
.dbg-pop {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* ---------- 输入卡片区：记录卡 + 节点范围卡 ---------- */

:deep(.db-composer__cards .el-dropdown) {
  min-width: 0;
  max-width: 100%;
  line-height: 1;
}

.dbg-rec__id {
  flex: none;
  color: var(--db-ink-muted, #6e6e73);
  font-family: ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.dbg-rec__time {
  font-variant-numeric: tabular-nums;
}

/* ---------- 所选节点详情冒泡 ---------- */

.dbg-nodes {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dbg-nodes__title {
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
}

.dbg-nodes__sub {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.dbg-nodes__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 180px;
  overflow-y: auto;
}

.dbg-nodes__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--el-fill-color-light);
}

.dbg-nodes__info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dbg-nodes__name {
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 12px;
  line-height: 1.5;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.dbg-nodes__tag {
  overflow: hidden;
  color: var(--el-text-color-secondary);
  font-family: ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.dbg-nodes__btn {
  flex: none;
  padding: 4px 10px;
  border: 0;
  border-radius: 6px;
  background: var(--el-text-color-primary);
  color: var(--el-bg-color);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.5;
  cursor: pointer;
  transition: opacity 0.15s;

  &:hover {
    opacity: 0.85;
  }
}

.dbg-pop__state {
  padding: 2px 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--db-ink-muted, #6e6e73);

  &.is-warn {
    color: var(--db-amber, #b25000);
  }
}

.dbg-pop :deep(.el-checkbox) {
  height: 24px;
  margin-right: 0;
  color: var(--db-ink-muted, #6e6e73);
  font-size: 12px;
}

.dbg-pop :deep(.el-checkbox__label) {
  padding-left: 6px;
  font-size: 12px;
  color: var(--db-ink-muted, #6e6e73);
}
</style>
