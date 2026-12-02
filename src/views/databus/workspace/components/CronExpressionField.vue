<!--
  Cron 表达式字段：输入 + 校验按钮 + 常用表达式建议 + 未来 5 次预览。
  从 SchedulePane 拆出（原本 ~470 行模板/逻辑/样式挤在 pane 里），字段自洽：
    - 输入停手 500ms 自动校验，同签名（表达式+时区）不重复打后端，迟到响应按序号丢弃；
    - 建议与「接下来 5 次」共用一个气泡，锚点/宽度/箭头完全一致，按 mode 切内容；
    - 表单里只常驻「校验中/已校验/有误」按钮，失败原因 hover 按钮看气泡，不占行；
    - 校验调后端统一 cron 计算，前端不重复实现表达式解析。
  父级通过 v-model 拿表达式，保存前调 ensureValid() 兜底校验。
-->
<template>
  <div class="cron-row" :class="{ 'is-error': cronStatus === 'invalid' }" @keydown="handleCronKeydown">
    <el-popover
      v-model:visible="cronPanelOpen"
      :trigger="[]"
      :trigger-keys="[]"
      placement="bottom-start"
      :width="400"
      :offset="6"
      popper-class="cron-picker-popper"
    >
      <template #reference>
        <el-input
          :model-value="modelValue"
          placeholder="如 0 0/5 * * * ?（秒 分 时 日 月 周）"
          clearable
          @click="handleCronClick"
          @input="handleCronInput"
          @blur="handleCronBlur"
        >
          <template #suffix>
            <span class="cron-actions">
              <!-- 时钟：只在已校验时出现，点开同一气泡的预览模式，箭头始终指向输入框 -->
              <SvgIcon
                v-if="cronStatus === 'valid' && previewTimes.length"
                class="cron-trigger"
                icon-class="lucide:clock"
                title="接下来 5 次"
                @mousedown.prevent
                @click="toggleCronPreview"
              />
              <el-popover
                v-if="modelValue?.trim() || cronStatus !== 'idle'"
                :disabled="cronStatus !== 'invalid' || !cronError"
                trigger="hover"
                placement="top"
                :width="360"
                :offset="6"
                popper-class="cron-error-popper"
              >
                <template #reference>
                  <el-button
                    class="cron-check-btn"
                    :class="`is-${cronStatus}`"
                    :loading="cronStatus === 'checking'"
                    :disabled="!modelValue?.trim()"
                    text
                    @click="forceCheckCron"
                  >
                    {{ cronStatusText }}
                  </el-button>
                </template>
                <div class="cron-error">{{ cronError }}</div>
              </el-popover>
            </span>
          </template>
        </el-input>
      </template>

      <div v-if="cronPanelMode === 'preview'" class="cron-preview">
        <div class="cron-preview__head">接下来 5 次</div>
        <div class="cron-preview__list">
          <div v-for="(t, i) in previewTimes" :key="i" class="cron-preview__item">
            <span class="cron-preview__idx">{{ i + 1 }}</span>
            <span class="cron-preview__time">{{ t }}</span>
          </div>
        </div>
      </div>
      <div v-else class="cron-picker">
        <div class="cron-picker__tabs" @mousedown.prevent>
          <DbSeg
            :options="cronGroupOptions"
            :model-value="cronTab"
            item-class="cron-picker__tab"
            @update:model-value="switchCronTab"
          />
        </div>
        <div class="cron-picker__list">
          <button
            v-for="(item, idx) in cronCurrentItems"
            :key="item.cron"
            type="button"
            class="cron-picker__item"
            :class="{ 'is-active': idx === cronActiveIndex }"
            @mousedown.prevent
            @mouseenter="cronActiveIndex = idx"
            @click="pickCron(item)"
          >
            <span class="cron-picker__label">
              {{ item.label }}
              <el-tag v-if="item.badge" size="small" effect="plain" :type="badgeType(item.badge)">
                {{ item.badge }}
              </el-tag>
            </span>
            <span class="cron-picker__expr">{{ item.cron }}</span>
            <span class="cron-picker__check" :class="{ 'is-on': item.matched }">✓</span>
          </button>
        </div>
      </div>
    </el-popover>
  </div>
</template>

<script setup lang="ts" name="CronExpressionField">
import { previewChainSchedule } from '@/api/databus/chain';
import { extractErrorMessage } from '@/utils/request';
import DbSeg from './DbSeg.vue';

const props = defineProps<{
  modelValue?: string;
  /** cron 解释时区：只参与校验签名与预览请求，落库由父级统一提交 */
  timezone: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

type CronCheckStatus = 'idle' | 'checking' | 'valid' | 'invalid';

interface CronPreset {
  label: string;
  cron: string;
  /** 轻量徽标，只做提示，不参与匹配 */
  badge?: '常用' | '推荐' | '最小粒度';
}

interface CronPresetGroup {
  title: string;
  items: CronPreset[];
}

/**
 * Cron 预设（冒泡建议，不限制手写）：按常用逻辑分组，每组固定 5 条，组内按使用频率排序。
 * 「最常用」组是其他组高频项的快捷入口，同一表达式跨组重复是有意的；
 * 命中判定只看表达式本身，所以两处会同时打勾。
 */
const CRON_GROUPS: CronPresetGroup[] = [
  {
    title: '最常用',
    items: [
      { label: '每 5 分钟', cron: '0 0/5 * * * ?', badge: '常用' },
      { label: '每小时整点', cron: '0 0 * * * ?', badge: '常用' },
      { label: '每天 02:00', cron: '0 0 2 * * ?', badge: '常用' },
      { label: '每天 09:00', cron: '0 0 9 * * ?', badge: '常用' },
      { label: '每周一 09:00', cron: '0 0 9 ? * MON', badge: '常用' }
    ]
  },
  {
    title: '高频',
    items: [
      { label: '每分钟', cron: '0 * * * * ?', badge: '最小粒度' },
      { label: '每 5 分钟', cron: '0 0/5 * * * ?' },
      { label: '每 10 分钟', cron: '0 0/10 * * * ?' },
      { label: '每 15 分钟', cron: '0 0/15 * * * ?' },
      { label: '每 30 分钟', cron: '0 0/30 * * * ?' }
    ]
  },
  {
    title: '小时级',
    items: [
      { label: '每小时整点', cron: '0 0 * * * ?' },
      { label: '每 2 小时', cron: '0 0 0/2 * * ?' },
      { label: '每 6 小时', cron: '0 0 0/6 * * ?' },
      { label: '每 12 小时（00/12 点）', cron: '0 0 0/12 * * ?' },
      { label: '工作时段每小时（9–18）', cron: '0 0 9-18 * * ?' }
    ]
  },
  {
    title: '每天',
    items: [
      { label: '每天 00:00', cron: '0 0 0 * * ?' },
      { label: '每天 02:00', cron: '0 0 2 * * ?' },
      { label: '每天 09:00', cron: '0 0 9 * * ?' },
      { label: '每天 12:00', cron: '0 0 12 * * ?' },
      { label: '每天 18:00', cron: '0 0 18 * * ?' }
    ]
  },
  {
    title: '每周',
    items: [
      { label: '每周一 09:00', cron: '0 0 9 ? * MON', badge: '推荐' },
      { label: '工作日 09:00', cron: '0 0 9 ? * MON-FRI', badge: '推荐' },
      { label: '工作日 18:00', cron: '0 0 18 ? * MON-FRI' },
      { label: '每周五 18:00', cron: '0 0 18 ? * FRI' },
      { label: '每周日 02:00', cron: '0 0 2 ? * SUN' }
    ]
  },
  {
    title: '每月',
    items: [
      { label: '每月 1 日 00:00', cron: '0 0 0 1 * ?' },
      { label: '每月 1 日 09:00', cron: '0 0 9 1 * ?', badge: '推荐' },
      { label: '每月最后一天 23:00', cron: '0 0 23 L * ?' },
      { label: '每季度首日 09:00', cron: '0 0 9 1 1,4,7,10 ?' },
      { label: '每月 15 日 09:00', cron: '0 0 9 15 * ?' }
    ]
  }
];

/** 输入停止后再校验，避免每敲一个字符都打后端 */
const CRON_CHECK_DEBOUNCE = 500;

const cronStatus = ref<CronCheckStatus>('idle');
const cronError = ref('');
const previewTimes = ref<string[]>([]);
/** 请求序号：迟到的旧响应直接丢弃，避免慢请求覆盖新结果 */
let cronCheckSeq = 0;
let cronCheckTimer: ReturnType<typeof setTimeout> | undefined;
/** 已校验签名（normalize(cron)+时区）：同签名不重复请求 */
let lastCheckedSignature = '';
/** 最近一次由本组件输入/选中写出去的值：watch 用它区分「自家输入」与「外部回填」 */
let lastEmitted: string | null = null;

/** 命中判定：折叠空白 + 大写，避免手写空格差异导致漏勾 */
const normalizeCron = (expr?: string) => (expr ?? '').trim().replace(/\s+/g, ' ').toUpperCase();

const cronSignature = () => `${normalizeCron(props.modelValue)}|${props.timezone}`;

const resetCheckState = () => {
  cronCheckSeq += 1;
  cronStatus.value = 'idle';
  cronError.value = '';
  previewTimes.value = [];
  lastCheckedSignature = '';
};

/**
 * 校验表达式并预览未来 5 次触发时间。
 * force=false 时同签名直接复用上次结果（失焦、切时区、重复点击都不重复打后端）；
 * 接口已标记 silent，失败只落到字段级提示，不弹全局 toast。
 */
const runCronCheck = async (force = false) => {
  if (cronCheckTimer) {
    clearTimeout(cronCheckTimer);
    cronCheckTimer = undefined;
  }
  const cron = props.modelValue?.trim();
  if (!cron) {
    resetCheckState();
    return;
  }
  const signature = cronSignature();
  if (!force && signature === lastCheckedSignature) {
    return;
  }
  const seq = ++cronCheckSeq;
  cronStatus.value = 'checking';
  cronError.value = '';
  try {
    const res = await previewChainSchedule({ cronExpression: cron, timezone: props.timezone });
    if (seq !== cronCheckSeq) {
      return;
    }
    previewTimes.value = res.data ?? [];
    lastCheckedSignature = signature;
    cronStatus.value = 'valid';
  } catch (error) {
    if (seq !== cronCheckSeq) {
      return;
    }
    previewTimes.value = [];
    lastCheckedSignature = signature;
    cronError.value = (await extractErrorMessage(error)) || 'Cron 表达式不合法';
    cronStatus.value = 'invalid';
  }
};

/** 输入变化立即作废旧结果，停手 500ms 再自动校验；一开始输入就收起气泡，避免挡住下方表单 */
const handleCronInput = (value: string) => {
  lastEmitted = value;
  emit('update:modelValue', value);
  closeCronPicker();
  resetCheckState();
  cronCheckTimer = setTimeout(() => {
    cronCheckTimer = undefined;
    void runCronCheck();
  }, CRON_CHECK_DEBOUNCE);
};

// 外部回填（首次载入 / 令牌刷新）立即校验；自家输入已走 handleCronInput 的防抖，不重复
watch(
  () => props.modelValue,
  (value) => {
    if (value === lastEmitted) {
      return;
    }
    resetCheckState();
    if (value?.trim()) {
      void runCronCheck(true);
    }
  }
);

// 时区只影响解释结果，变了就得按新签名重算（同签名自动跳过）
watch(
  () => props.timezone,
  () => {
    if (props.modelValue?.trim()) {
      void runCronCheck();
    }
  }
);

/** 状态按钮：强制重试一次（同签名也重发） */
const forceCheckCron = () => {
  closeCronPicker();
  void runCronCheck(true);
};

/** 保存前兜底：未校验或签名已变时补一次校验 */
const ensureValid = async () => {
  if (!props.modelValue?.trim()) {
    return false;
  }
  if (cronStatus.value !== 'valid' || cronSignature() !== lastCheckedSignature) {
    await runCronCheck(true);
  }
  return cronStatus.value === 'valid';
};

const cronStatusText = computed(() => {
  if (cronStatus.value === 'checking') return '校验中';
  if (cronStatus.value === 'valid') return '已校验';
  if (cronStatus.value === 'invalid') return '有误';
  return '校验';
});

/* ---------------- 建议 / 预览气泡 ---------------- */

/** 建议与「接下来 5 次」共用一个气泡：mode 决定内容，锚点/箭头始终在输入框 */
const cronPanelOpen = ref(false);
const cronPanelMode = ref<'picker' | 'preview'>('picker');
const cronActiveIndex = ref(0);
/** 当前分组 tab：只渲染该组条目，避免长列表滚动 */
const cronTab = ref(CRON_GROUPS[0].title);

/** 状态不再是「已校验」时，预览模式立刻收起（图标也会随 v-if 消失） */
watch(cronStatus, (status) => {
  if (status !== 'valid' && cronPanelMode.value === 'preview') {
    cronPanelOpen.value = false;
  }
});

const cronGroupOptions = CRON_GROUPS.map((group) => ({ label: group.title, value: group.title }));

const cronActiveValue = computed(() => normalizeCron(props.modelValue));

const cronGroupsView = computed(() =>
  CRON_GROUPS.map((group) => ({
    title: group.title,
    items: group.items.map((item) => ({
      ...item,
      matched: normalizeCron(item.cron) === cronActiveValue.value
    }))
  }))
);

const cronCurrentItems = computed(
  () => cronGroupsView.value.find((group) => group.title === cronTab.value)?.items ?? []
);

const badgeType = (badge: string): 'warning' | 'primary' | 'info' => {
  if (badge === '常用') return 'warning';
  if (badge === '推荐') return 'primary';
  return 'info';
};

/** 切组：高亮落到该组命中项，没有命中则回到首项 */
const switchCronTab = (value: string | number) => {
  cronTab.value = String(value);
  const hit = cronCurrentItems.value.findIndex((item) => item.matched);
  cronActiveIndex.value = hit >= 0 ? hit : 0;
};

const openCronPicker = () => {
  const hitGroup = CRON_GROUPS.find((group) =>
    group.items.some((item) => normalizeCron(item.cron) === cronActiveValue.value)
  );
  if (hitGroup) {
    cronTab.value = hitGroup.title;
  }
  const hit = cronCurrentItems.value.findIndex((item) => item.matched);
  cronActiveIndex.value = hit >= 0 ? hit : 0;
  cronPanelMode.value = 'picker';
  cronPanelOpen.value = true;
};

const closeCronPicker = () => {
  cronPanelOpen.value = false;
};

const isCronPickerOpen = computed(() => cronPanelOpen.value && cronPanelMode.value === 'picker');

/** 时钟图标：同一气泡切到 / 收回「接下来 5 次」 */
const toggleCronPreview = () => {
  if (cronPanelOpen.value && cronPanelMode.value === 'preview') {
    cronPanelOpen.value = false;
    return;
  }
  cronPanelMode.value = 'preview';
  cronPanelOpen.value = true;
};

/**
 * 点击输入框（文字区/光标定位，不含图标与校验按钮）一律展开常用表达式建议。
 * 必须用 click 而不是 focus：focus 发生在 mousedown 阶段，气泡挂载后 Element Plus 立即
 * 注册 window 级 click 监听，同一次点击随后的 click 会把气泡判成「外部点击」当场关掉。
 */
const handleCronClick = (event: MouseEvent) => {
  // suffix 里的图标/按钮各自管各自的弹层，不参与输入框点击逻辑
  if ((event.target as HTMLElement | null)?.closest('.cron-actions')) {
    return;
  }
  openCronPicker();
};

/** 焦点真正离开时关气泡并补一次校验（同签名不会重复请求） */
const handleCronBlur = (event: FocusEvent) => {
  const next = event.relatedTarget as HTMLElement | null;
  if (next?.closest('.cron-row') || next?.closest('.cron-picker-popper')) {
    return;
  }
  closeCronPicker();
  void runCronCheck();
};

const pickCron = (item: CronPreset) => {
  lastEmitted = item.cron;
  emit('update:modelValue', item.cron);
  closeCronPicker();
  void runCronCheck(true);
};

/** 气泡 teleport 到 body，只能靠 document 级 mousedown 判断是否点到外面 */
const onDocumentMousedown = (event: MouseEvent) => {
  if (!cronPanelOpen.value) {
    return;
  }
  const target = event.target as HTMLElement | null;
  if (target?.closest('.cron-picker-popper') || target?.closest('.cron-row')) {
    return;
  }
  cronPanelOpen.value = false;
};

/** 打开时接管 ↑↓（组内）/ ←→（切组）/ Enter / Esc；关闭时只响应 ↓（打开列表） */
const handleCronKeydown = (event: KeyboardEvent) => {
  if (event.isComposing) {
    return;
  }
  if (event.key === 'Escape') {
    if (cronPanelOpen.value) {
      event.preventDefault();
      closeCronPicker();
    }
    return;
  }
  if (!isCronPickerOpen.value) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openCronPicker();
    }
    return;
  }
  const items = cronCurrentItems.value;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!items.length) {
      return;
    }
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    cronActiveIndex.value = (cronActiveIndex.value + delta + items.length) % items.length;
    return;
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    const current = CRON_GROUPS.findIndex((group) => group.title === cronTab.value);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    switchCronTab(CRON_GROUPS[(current + delta + CRON_GROUPS.length) % CRON_GROUPS.length].title);
    return;
  }
  if (event.key === 'Enter') {
    const item = items[cronActiveIndex.value];
    if (item) {
      event.preventDefault();
      pickCron(item);
    }
  }
};

onMounted(() => document.addEventListener('mousedown', onDocumentMousedown, true));
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentMousedown, true);
  if (cronCheckTimer) {
    clearTimeout(cronCheckTimer);
    cronCheckTimer = undefined;
  }
});

defineExpose({ ensureValid, errorText: cronError });
</script>

<style lang="scss" scoped>
.cron-row {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  width: 100%;

  &.is-error :deep(.el-input__wrapper) {
    box-shadow: 0 0 0 1px var(--el-color-danger) inset;
  }
}

/* 时钟 + 校验按钮都放进输入框 suffix，同一圆角框内，没有接缝 */
.cron-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cron-check-btn {
  height: 22px;
  padding: 0 8px;
  font-size: 12px;
  border-radius: 5px;

  &.is-idle,
  &.is-checking {
    color: var(--el-text-color-secondary);
  }

  &.is-valid,
  &.is-valid:hover {
    color: var(--el-color-success);
  }

  &.is-invalid,
  &.is-invalid:hover {
    color: var(--el-color-danger);
  }
}

/* 状态与执行时间不常驻表单：有误只保留按钮红字（hover 看原因），时间走时钟气泡 */
.cron-trigger {
  display: inline-flex;
  align-items: center;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.15s ease;

  &:hover {
    color: var(--el-color-primary);
  }
}

/* 接下来 5 次与常用表达式同一个气泡外壳，内容一行一条 */
.cron-preview {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* 标题行盒模型与建议气泡的 tab 行一致（2 + 26 + 6），保证两种内容总高度相同 */
.cron-preview__head {
  display: flex;
  align-items: center;
  height: 26px;
  margin: 2px 2px 6px;
  padding: 0 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.cron-preview__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cron-preview__item {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  min-height: 32px;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 13px;
  line-height: 20px;
}

.cron-preview__idx {
  color: var(--el-text-color-placeholder);
  text-align: right;
  font-size: 12px;
}

.cron-preview__time {
  font-family: 'JetBrains Mono', Consolas, monospace;
  color: var(--el-text-color-primary);
}

/* 有误原因也用气泡，避免长文本挤在表单里 */
:global(.el-popover.cron-error-popper) {
  padding: 10px 12px;
  border-radius: 8px;
  box-shadow: var(--el-box-shadow-light);
}

.cron-error {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-color-danger);
  word-break: break-word;
}

/* 气泡外壳（teleport 到 body，scoped 选择器够不到，单独放行） */
:global(.el-popover.cron-picker-popper) {
  padding: 6px;
  border-radius: 8px;
  box-shadow: var(--el-box-shadow-light);
}

.cron-picker {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cron-picker__tabs {
  padding: 2px 2px 6px;

  :deep(.db-seg) {
    display: flex;
    width: 100%;
  }

  /* DbSeg 段默认 min-width:64px + 左右 14px，6 组会撑破 400px 气泡，压成等分紧凑段 */
  :deep(.db-seg__item) {
    flex: 1;
    min-width: 0;
    padding: 0 8px;
    font-size: 12px;
    white-space: nowrap;
  }
}

.cron-picker__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cron-picker__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 14px;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 32px;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover,
  &.is-active {
    background: var(--el-fill-color-light, #f5f7fa);
  }
}

.cron-picker__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  font-size: 13px;
  color: var(--el-text-color-primary);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cron-picker__expr {
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.cron-picker__check {
  font-size: 12px;
  color: transparent;
}

.cron-picker__check.is-on {
  color: var(--el-color-primary);
}
</style>