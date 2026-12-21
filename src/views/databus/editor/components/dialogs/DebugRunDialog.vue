<!--
  局部调试对话框：
  - 仅执行画布选中的单节点或同一路径连续段（上游冻结）；
  - 上游输入只读取可挑选的 FULL 档历史执行记录，并允许手工修改；
  - 默认禁止真实外部调用，显式勾选后才放行。
-->
<template>
  <el-dialog
    :model-value="visible"
    title="局部调试"
    width="680px"
    append-to-body
    class="db-scope"
    :close-on-click-modal="false"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="dbg">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        :title="`本次只执行画布选中的 ${selectedNodes.length} 个节点，上游不重跑；上游输入取自历史执行记录。`"
      />
      <div class="dbg__selected">
        <span class="dbg__label">选中节点</span>
        <div class="dbg__tags">
          <el-tag v-for="node in selectedNodes" :key="node.tag" size="small" effect="plain">
            {{ node.title || node.tag }}
            <span v-if="node.title" class="dbg__tag-code">{{ node.tag }}</span>
          </el-tag>
        </div>
      </div>

      <div v-if="recordsLoading" class="dbg__loading">正在读取历史执行记录…</div>

      <template v-else>
        <el-alert
          v-if="!recordsAvailable"
          type="warning"
          :closable="false"
          show-icon
          :title="recordsReason || '当前链路暂不支持局部调试'"
        />
        <el-alert
          v-else-if="!records.length"
          type="warning"
          :closable="false"
          show-icon
          title="当前链路还没有含节点数据的 FULL 档历史执行记录，请先将档位设为 FULL 并整链运行一次"
        />
        <template v-else>
          <el-form label-position="top" class="dbg__form">
            <el-form-item label="历史执行记录（仅 FULL 档且有节点数据）">
              <el-select
                v-model="selectedRecordId"
                class="dbg__select"
                placeholder="请选择历史执行记录"
                :disabled="running"
                @change="loadInput"
              >
                <el-option
                  v-for="record in records"
                  :key="String(record.id)"
                  :value="record.id"
                  :label="recordLabel(record)"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="调试输入（上游上下文，可手工修改）">
              <div v-if="inputLoading" class="dbg__loading">正在读取节点输入快照…</div>
              <el-alert
                v-else-if="!inputAvailable"
                type="warning"
                :closable="false"
                show-icon
                :title="inputReason || '所选节点在该记录中没有可用的输入快照'"
              />
              <template v-else>
                <el-input
                  v-model="inputJson"
                  type="textarea"
                  :rows="12"
                  resize="vertical"
                  class="dbg__json"
                  :disabled="running"
                />
                <div class="dbg__hint">
                  来自记录 {{ formatTime(selectedRecord?.startTime) }}，首个选中节点「{{ firstNodeLabel }}」执行前快照；修改只作用于本次调试。
                </div>
              </template>
            </el-form-item>
          </el-form>

          <el-checkbox v-model="allowRealCall" :disabled="running">
            允许真实调用外部资源
          </el-checkbox>
          <div class="dbg__hint">
            默认关闭：选中节点包含 HTTP、数据库、BPM、AI、文件或未识别脚本等组件时会被拦截；勾选后才会真实调用，请谨慎操作。
          </div>
        </template>
      </template>
    </div>

    <template #footer>
      <div class="dbg__footer">
        <el-button :disabled="running" @click="emit('update:visible', false)">取消</el-button>
        <el-button type="primary" :loading="running" :disabled="!canRun" @click="execute">
          执行调试
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import type { ChainVariable } from '@/api/databus/chain/types';
import { debugRun, getDebugInput, listDebugRecords } from '@/api/databus/el';
import type {
  CmpProperty,
  DebugRecordItem,
  PreviewRunVo
} from '@/api/databus/el/types';

defineOptions({ name: 'DebugRunDialog' });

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
}>();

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

const selectedRecord = computed(() =>
  records.value.find((r) => String(r.id) === String(selectedRecordId.value)) ?? null
);

const firstNodeLabel = computed(() => {
  const first = props.selectedNodes[0];
  return first?.title || first?.tag || '选中节点';
});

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

function formatTime(value?: string | null) {
  if (!value) return '-';
  return value.replace('T', ' ');
}

function recordLabel(record: DebugRecordItem) {
  const status = record.status === 'SUCCESS' ? '成功' : record.status === 'FAILED' ? '失败' : (record.status || '-');
  return `${formatTime(record.startTime)} · ${status} · ${record.nodeCount ?? 0} 个节点 · 记录 ${record.id}`;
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
    inputJson.value = prettyInputJson(data.inputJson || '');
  } catch (e) {
    inputAvailable.value = false;
    inputReason.value = (e as Error)?.message || '读取调试输入失败';
  } finally {
    inputLoading.value = false;
  }
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      void loadRecords();
    }
  },
  { immediate: true }
);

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
      // 校验/拦截类失败（未真正执行）：保持弹窗打开，用户可改输入、允许真实调用或重新选记录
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
</script>

<style scoped>
.dbg {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dbg__selected {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.dbg__label {
  flex-shrink: 0;
  padding-top: 2px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.dbg__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.dbg__tag-code {
  margin-left: 4px;
  opacity: 0.65;
}

.dbg__loading {
  padding: 8px 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.dbg__form {
  margin-top: 4px;
}

.dbg__select {
  width: 100%;
}

.dbg__json :deep(.el-textarea__inner) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 12px;
  line-height: 1.55;
}

.dbg__hint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.dbg__footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
</style>
