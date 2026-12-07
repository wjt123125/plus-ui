<!--
  手动执行 pane（2026-12-02 由 ManualExecuteDialog 弹窗改 tab，kind=manual-exec）。
  选型依据 docs/databus-workspace-tabs.md §2.3：选链路 + 填入参 + 执行是「页面级功能」，
  有表单且要反复调参重跑，进 tab 常驻比每次弹窗更顺手。
    - 树右键链路进入：chainId 只读锁定（同链路单例 key=manual-exec:{chainId}）；
    - 执行记录页「手动执行」进入：不带 chainId，现场选已发布链路（全局单例 key=manual-exec:new）。
  执行结果上抛宿主：写运行终端并刷新执行列表 tab（记录详情经终端行「详情」打开）。
  注：独立窗口（standalone 瘦壳无 tab 容器）仍走 ManualExecuteDialog，属 detach 窗口的必要兜底。
-->
<template>
  <div class="exec-pane">
    <header class="exec-pane__head">
      <span class="exec-pane__title">{{ title }}</span>
      <span v-if="lockedChainId != null && chainCode" class="exec-pane__code">#{{ chainCode }}</span>
      <span class="exec-pane__spacer" />
      <span v-if="dirty" class="exec-pane__dirty">有未执行的改动</span>
    </header>

    <div class="exec-pane__scroll">
      <div class="db-pane-inner">
        <el-alert
          title="仅已发布链路可执行；执行走正式通道，按链路记录档位（BASIC/FULL）生成一条新执行记录。"
          type="info"
          :closable="false"
          show-icon
          style="margin-bottom: 12px"
        />

        <el-form label-width="92px" @submit.prevent>
          <el-form-item label="选择链路" required>
            <ChainSelect
              ref="chainSelectRef"
              v-model="chainId"
              value-key="id"
              :status="CHAIN_STATUS.ENABLED"
              :clearable="false"
              :show-status-tag="false"
              :disabled="lockedChainId != null"
              placeholder="选择已发布链路"
              @change="handleChainChange"
            />
            <div v-if="lockedChainId != null" class="hint">从资源树进入已锁定该链路；如需换链请从记录页「手动执行」进入。</div>
          </el-form-item>
          <el-form-item label="执行入参">
            <FileInputFields ref="fileFieldsRef" v-model="requestJson" :params="params" />
          </el-form-item>
        </el-form>
      </div>
    </div>

    <footer class="exec-pane__footer">
      <span class="hint">执行成功后结果写入运行终端，并生成一条「手动执行」来源的执行记录。</span>
      <span class="exec-pane__spacer" />
      <el-button type="primary" :loading="executing" @click="handleExecute">
        <el-icon><VideoPlay /></el-icon>执行
      </el-button>
    </footer>
  </div>
</template>

<script setup lang="ts" name="ManualExecutePane">
import { VideoPlay } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { getChain } from '@/api/databus/chain';
import type { ChainInputParam } from '@/api/databus/chain/types';
import { CHAIN_STATUS } from '@/constants/databus';
import { executeChain } from '@/api/databus/execution';
import type { DatabusExecutionResult } from '@/api/databus/execution/types';
import { buildDefaultsJson } from '@/views/databus/editor/input-params';
import ChainSelect from '@/views/databus/editor/components/common/ChainSelect.vue';
import FileInputFields from '@/views/databus/editor/components/common/FileInputFields.vue';

const props = defineProps<{
  /** 锁定链路 id（树右键进入）；不传＝现场选链（记录页「手动执行」进入） */
  chainId?: number | string;
}>();

const emit = defineEmits<{
  (e: 'dirty-change', dirty: boolean): void;
  /** 执行完成（成败都抛；chainCode 供宿主写终端行首编码） */
  (e: 'executed', result: DatabusExecutionResult, chainCode: string): void;
}>();

const chainSelectRef = ref<InstanceType<typeof ChainSelect>>();
const fileFieldsRef = ref<InstanceType<typeof FileInputFields>>();
const chainId = ref<number | string | undefined>(props.chainId);
const requestJson = ref('');
/** 当前链路的入参登记表：file / files 条目渲染上传控件 */
const params = ref<ChainInputParam[]>([]);
const executing = ref(false);
const chainCode = ref('');
const chainName = ref('');

const lockedChainId = computed(() => props.chainId);
const title = computed(() => (chainName.value ? `手动执行 · ${chainName.value}` : '手动执行'));

/* ---------------- 脏状态：链路 + 入参快照比对 ---------------- */

const dirty = ref(false);
let baseline: string | null = null;

function snapshot(): string {
  return JSON.stringify({ chainId: chainId.value ?? null, requestJson: requestJson.value });
}

function markBaseline() {
  baseline = snapshot();
  dirty.value = false;
  emit('dirty-change', false);
}

watch(snapshot, (val) => {
  if (baseline === null) {
    return;
  }
  const next = val !== baseline;
  if (next !== dirty.value) {
    dirty.value = next;
    emit('dirty-change', next);
  }
});

/* ---------------- 链路选择与入参预填 ---------------- */

const prefillDefaults = async (id: number | string) => {
  const detail = await getChain(id);
  chainCode.value = detail.data?.chainCode ?? '';
  chainName.value = detail.data?.chainName ?? '';
  params.value = detail.data?.inputParams ?? [];
  const defaults = buildDefaultsJson(params.value);
  if (Object.keys(defaults).length > 0) {
    requestJson.value = JSON.stringify(defaults, null, 2);
  }
};

/** 切换链路：清空入参后按该链登记表默认值重填 */
const handleChainChange = async (id: number | string) => {
  requestJson.value = '';
  params.value = [];
  // 换链路时清掉上一条链路的未分配文件，避免新链路的文件卡里混入旧文件
  fileFieldsRef.value?.reset();
  if (id !== undefined && id !== null && id !== '') {
    await prefillDefaults(id);
  }
  await nextTick();
  markBaseline();
};

onMounted(async () => {
  await chainSelectRef.value?.refresh();
  if (props.chainId !== undefined) {
    await prefillDefaults(props.chainId);
  }
  await nextTick();
  markBaseline();
});

/* ---------------- 执行 ---------------- */

const handleExecute = async () => {
  if (chainId.value === undefined || chainId.value === null || chainId.value === '') {
    ElMessage.warning('请选择要执行的链路');
    return;
  }
  const json = requestJson.value.trim();
  if (json) {
    try {
      JSON.parse(json);
    } catch {
      ElMessage.error('执行入参不是合法 JSON，请修正后再执行');
      return;
    }
  }
  executing.value = true;
  try {
    const res = await executeChain({ chainId: chainId.value, requestJson: json });
    markBaseline();
    emit('executed', res.data, chainCode.value);
  } finally {
    executing.value = false;
  }
};
</script>

<style lang="scss" scoped>
.exec-pane {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.exec-pane__head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--el-border-color-lighter, #ebeef5);
}

.exec-pane__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary, #1d2129);
  white-space: nowrap;
}

.exec-pane__code {
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.exec-pane__spacer {
  flex: 1;
}

.exec-pane__dirty {
  font-size: 12px;
  color: var(--el-color-warning, #e6a23c);
}

.exec-pane__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.exec-pane__footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 24px;
  border-top: 1px solid var(--el-border-color-lighter, #ebeef5);
}

.hint {
  margin-left: 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>