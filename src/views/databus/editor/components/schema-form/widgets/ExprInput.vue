<!-- DATA 角色参数输入：常量或 {{ $.nodes.<节点>.<字段> }} 引用。
     输入框与 { } 按钮合成一个控件；非编辑态把引用渲染成标签（可整体删除），点击进入编辑；
     { } 弹出「可用数据」弹层，Tab 分组（上一步 / 上游节点 / 变量），点选或拖拽插入。 -->
<template>
  <div class="expr-input" :class="{ 'is-error': validationErrors.length > 0 }">
    <div
      class="expr-input__control"
      :class="{ 'is-editing': editing, 'is-empty': !hasValue }"
      @click="onControlClick"
      @dragover.prevent="onDragOver"
      @drop="onDrop"
    >
      <div class="expr-input__main">
        <el-input
          v-if="editing"
          ref="inputRef"
          class="expr-input__edit"
          :model-value="modelValue ?? ''"
          :placeholder="placeholder"
          @update:model-value="onInput"
          @blur="onBlur"
          @focus="rememberCursor"
          @click.stop="rememberCursor"
          @keyup="rememberCursor"
        />
        <div v-else class="expr-input__display">
          <template v-for="(seg, i) in segments" :key="i">
            <span v-if="seg.type === 'text'" class="expr-input__text">{{ seg.text }}</span>
            <span v-else class="expr-input__tag" :class="`is-${seg.kind}`" :title="seg.tip">
              <span class="expr-input__tag-text">{{ seg.label }}</span>
              <button
                type="button"
                class="expr-input__tag-remove"
                title="删除引用"
                @click.stop="removeSegment(seg)"
              >
                ×
              </button>
            </span>
          </template>
          <span v-if="!hasValue" class="expr-input__placeholder">{{ placeholder }}</span>
        </div>
      </div>

      <el-popover
        v-model:visible="panelVisible"
        placement="bottom-end"
        :width="260"
        :offset="6"
        :show-arrow="false"
        trigger="click"
        popper-class="db-popper expr-data-popper"
      >
        <template #reference>
          <button
            type="button"
            class="expr-input__trigger"
            title="打开可用数据"
            @click.stop="rememberCursor"
          >
            { }
          </button>
        </template>

        <div class="expr-panel">
          <div class="expr-panel__tabs">
            <button
              v-for="t in tabs"
              :key="t.key"
              type="button"
              class="expr-panel__tab"
              :class="{ 'is-active': activeTab === t.key }"
              @click="activeTab = t.key"
            >
              {{ t.label }}
              <span v-if="t.count > 0" class="expr-panel__count">
                {{ t.count > 99 ? '99+' : t.count }}
              </span>
            </button>
          </div>

          <div class="expr-panel__body">
            <!-- 上一步 -->
            <template v-if="activeTab === 'prev'">
              <template v-if="dataSources.enabled && dataSources.previous">
                <div class="expr-panel__node-head">
                  <span class="expr-panel__node">{{ dataSources.previous.tag }}</span>
                  <span v-if="dataSources.previous.title" class="expr-panel__sub">
                    {{ dataSources.previous.title }}
                  </span>
                </div>
                <div v-if="dataSources.previous.outputs.length" class="expr-panel__list">
                  <button
                    v-for="f in dataSources.previous.outputs"
                    :key="f.name"
                    type="button"
                    class="expr-panel__item"
                    draggable="true"
                    :title="f.description || f.name"
                    @dragstart="onDragStart($event, refToken('input', [], f.name))"
                    @click="insertToken(refToken('input', [], f.name))"
                  >
                    <span class="expr-panel__item-name">{{ fieldLabel(f) }}</span>
                    <span class="expr-panel__item-meta">{{ fieldMeta(f) }}</span>
                    <span class="expr-panel__item-add">+</span>
                  </button>
                </div>
                <div v-else class="expr-panel__empty">未声明产出字段</div>
              </template>
              <div
                v-else
                class="expr-panel__empty"
                :title="dataSources.previousReason"
              >
                无可用上一步
              </div>
            </template>

            <!-- 上游节点 -->
            <template v-else-if="activeTab === 'nodes'">
              <template v-if="dataSources.enabled && dataSources.nodes.length">
                <div v-for="n in dataSources.nodes" :key="n.tag" class="expr-panel__node-block">
                  <div class="expr-panel__node-head">
                    <span class="expr-panel__node">{{ n.tag }}</span>
                    <span v-if="n.title" class="expr-panel__sub">{{ n.title }}</span>
                    <span v-if="n.isLoop" class="expr-panel__badge">循环</span>
                  </div>
                  <div v-if="n.outputs.length" class="expr-panel__list">
                    <button
                      v-for="f in n.outputs"
                      :key="f.name"
                      type="button"
                      class="expr-panel__item"
                      draggable="true"
                      :title="f.description || f.name"
                      @dragstart="onDragStart($event, refToken('nodes', [n.tag], f.name))"
                      @click="insertToken(refToken('nodes', [n.tag], f.name))"
                    >
                      <span class="expr-panel__item-name">{{ fieldLabel(f) }}</span>
                      <span class="expr-panel__item-meta">{{ fieldMeta(f) }}</span>
                      <span class="expr-panel__item-add">+</span>
                    </button>
                  </div>
                  <div v-else class="expr-panel__empty expr-panel__empty--inline">未声明产出字段</div>
                </div>
              </template>
              <div v-else class="expr-panel__empty">暂无可用上游节点</div>
            </template>

            <!-- 变量 -->
            <template v-else>
              <template v-if="dataSources.enabled && dataSources.variables.length">
                <div class="expr-panel__list">
                  <button
                    v-for="v in dataSources.variables"
                    :key="v.name"
                    type="button"
                    class="expr-panel__item"
                    draggable="true"
                    :title="`${v.source || 'INPUT'}${v.type ? ' · ' + v.type : ''}`"
                    @dragstart="onDragStart($event, varToken(v.name))"
                    @click="insertToken(varToken(v.name))"
                  >
                    <span class="expr-panel__item-name">{{ v.name }}</span>
                    <span class="expr-panel__item-meta">{{ v.source || 'INPUT' }}</span>
                    <span class="expr-panel__item-add">+</span>
                  </button>
                </div>
              </template>
              <div v-else class="expr-panel__empty">暂无变量</div>
            </template>
          </div>
        </div>
      </el-popover>
    </div>

    <!-- 三级校验提示：错误标红 -->
    <div v-if="validationErrors.length" class="expr-input__error">
      <div v-for="(msg, i) in validationErrors" :key="i">{{ msg }}</div>
    </div>

    <!-- 手打路径引导 -->
    <div v-if="manualPathHint && !validationErrors.length" class="expr-input__hint">
      <span>这里要选字段，不能手打位置</span>
      <el-button link type="primary" size="small" @click="openPanel">打开可用数据</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { ElButton, ElInput, ElPopover } from 'element-plus';
import {
  fieldLabel,
  fieldMeta,
  parseReferenceChips,
  hasRawPath,
  useDataSources,
  useRefLabelMode,
  validateValueReferences,
  type ReferenceChip
} from './dataSources';

defineOptions({ name: 'ExprInput' });

const props = withDefaults(
  defineProps<{
    modelValue?: string | null;
    placeholder?: string;
  }>(),
  { modelValue: '', placeholder: '常量 或 {{ $.nodes.<节点>.<字段> }}' }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const dataSources = useDataSources();
const labelMode = useRefLabelMode();
const inputRef = ref<InstanceType<typeof ElInput> | null>(null);
const editing = ref(false);
const panelVisible = ref(false);
const activeTab = ref<'prev' | 'nodes' | 'vars'>('prev');
/** 最近一次输入框光标位置（打开面板/拖拽后焦点离开输入框仍能按原位置插入） */
const lastCursor = ref<number | null>(null);

const hasValue = computed(() => !!(props.modelValue ?? ''));
const validationErrors = computed(() => validateValueReferences(props.modelValue ?? '', dataSources.value));
const manualPathHint = computed(() => hasRawPath(props.modelValue ?? ''));

const tabs = computed(() => [
  { key: 'prev' as const, label: '上一步', count: dataSources.value.previous?.outputs.length ?? 0 },
  { key: 'nodes' as const, label: '上游节点', count: dataSources.value.nodes.length },
  { key: 'vars' as const, label: '变量', count: dataSources.value.variables.length }
]);

interface DisplaySegment {
  type: 'text' | 'ref';
  text?: string;
  label?: string;
  /** 悬停提示（另一种写法） */
  tip?: string;
  kind?: ReferenceChip['kind'];
  start?: number;
  end?: number;
}

/** 把参数值拆成「文本 + 引用标签」片段，非编辑态只展示标签，不再重复展示路径 */
const segments = computed<DisplaySegment[]>(() => {
  const value = props.modelValue ?? '';
  if (!value) return [];
  const chips = parseReferenceChips(value, dataSources.value, labelMode.value);
  const out: DisplaySegment[] = [];
  let pos = 0;
  for (const chip of chips) {
    if (chip.start > pos) out.push({ type: 'text', text: value.slice(pos, chip.start) });
    out.push({
      type: 'ref',
      label: chip.label,
      tip: chip.tip,
      kind: chip.kind,
      start: chip.start,
      end: chip.end
    });
    pos = chip.end;
  }
  if (pos < value.length) out.push({ type: 'text', text: value.slice(pos) });
  return out;
});

const SIMPLE_NAME = /^[A-Za-z0-9_\-\u4e00-\u9fa5]+$/;

/** 字段/节点名转路径片段：特殊字符用括号名字写法 */
function keyAccess(name: string): string {
  return SIMPLE_NAME.test(name) ? `.${name}` : `['${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}']`;
}

/** 生成引用写法：input / nodes / vars 三形态 */
function refToken(kind: 'input' | 'nodes', nodes: string[], field: string): string {
  if (kind === 'input') {
    return `{{ $.input${keyAccess(field)} }}`;
  }
  const prefix = `$.nodes${nodes.map(keyAccess).join('')}`;
  return `{{ ${prefix}${keyAccess(field)} }}`;
}

function varToken(name: string): string {
  return `{{ $.vars${keyAccess(name)} }}`;
}

function onInput(value: string) {
  emit('update:modelValue', value);
}

function nativeInput(): HTMLInputElement | null {
  const root = (inputRef.value?.$el ?? null) as HTMLElement | null;
  return root?.querySelector('input') ?? null;
}

function rememberCursor() {
  const el = nativeInput();
  if (el) {
    lastCursor.value = el.selectionStart ?? null;
  }
}

function onControlClick() {
  if (editing.value) return;
  editing.value = true;
  void nextTick(() => {
    const el = nativeInput();
    if (!el) return;
    el.focus();
    const pos = (props.modelValue ?? '').length;
    el.setSelectionRange(pos, pos);
    lastCursor.value = pos;
  });
}

function onBlur() {
  window.setTimeout(() => {
    if (!panelVisible.value) {
      editing.value = false;
    }
  }, 120);
}

/** 插入文本：编辑态按光标位置插入；展示态追加到末尾 */
function insertAtCursor(text: string) {
  const current = props.modelValue ?? '';
  if (!editing.value) {
    emit('update:modelValue', current + text);
    return;
  }
  const el = nativeInput();
  const active = el && document.activeElement === el;
  const rawStart = active ? el?.selectionStart : lastCursor.value;
  const start = Math.min(Math.max(rawStart ?? current.length, 0), current.length);
  const end = active ? (el?.selectionEnd ?? start) : start;
  const next = current.slice(0, start) + text + current.slice(end);
  emit('update:modelValue', next);
  lastCursor.value = start + text.length;
  void nextTick(() => {
    const target = nativeInput();
    if (!target) return;
    target.focus();
    target.setSelectionRange(start + text.length, start + text.length);
  });
}

function insertToken(token: string) {
  insertAtCursor(token);
  panelVisible.value = false;
}

function openPanel() {
  rememberCursor();
  panelVisible.value = true;
}

function onDragStart(e: DragEvent, token: string) {
  if (!e.dataTransfer) return;
  e.dataTransfer.setData('application/x-databus-ref', token);
  e.dataTransfer.setData('text/plain', token);
  e.dataTransfer.effectAllowed = 'copy';
  rememberCursor();
}

function onDragOver(e: DragEvent) {
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
}

function onDrop(e: DragEvent) {
  const token =
    e.dataTransfer?.getData('application/x-databus-ref') ||
    e.dataTransfer?.getData('text/plain') ||
    '';
  if (!token) return;
  e.preventDefault();
  insertAtCursor(token);
  panelVisible.value = false;
}

/** 删除标签：整段移除该 `{{ ... }}` 引用 */
function removeSegment(seg: DisplaySegment) {
  if (seg.start == null || seg.end == null) return;
  const current = props.modelValue ?? '';
  emit('update:modelValue', current.slice(0, seg.start) + current.slice(seg.end));
}
</script>

<style scoped>
.expr-input {
  width: 100%;
}

/* 输入框 + 右侧 { } 按钮合为一体的外框 */
.expr-input__control {
  display: flex;
  align-items: stretch;
  min-height: 28px;
  border: 1px solid var(--el-border-color);
  border-radius: var(--db-r-control, 10px);
  background: var(--el-bg-color);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  overflow: hidden;
}

.expr-input__control:hover {
  border-color: var(--el-border-color-hover, var(--el-text-color-placeholder));
}

.expr-input__control:focus-within {
  border-color: var(--db-focus-border, #0fdc78);
}

.expr-input.is-error .expr-input__control {
  border-color: var(--el-color-danger);
}

.expr-input__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  padding: 0 8px;
  cursor: text;
}

.expr-input__edit {
  width: 100%;
}

.expr-input__edit :deep(.el-input__wrapper) {
  padding: 0;
  background: transparent;
  box-shadow: none !important;
}

.expr-input__edit :deep(.el-input__inner) {
  height: 26px;
  line-height: 26px;
  font-size: var(--db-fs-sm, 12px);
}

.expr-input__display {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-height: 26px;
  padding: 3px 0;
  font-size: var(--db-fs-sm, 12px);
  line-height: 20px;
}

.expr-input__text {
  white-space: pre-wrap;
  color: var(--el-text-color-regular);
  word-break: break-all;
}

.expr-input__placeholder {
  color: var(--el-text-color-placeholder);
  font-size: var(--db-fs-sm, 12px);
}

.expr-input__tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
  height: 20px;
  padding: 0 3px 0 7px;
  border-radius: var(--db-r-pill, 999px);
  background: var(--db-accent-soft, rgba(120, 120, 128, 0.12));
  color: var(--db-ink, #1c1c1e);
  font-size: var(--db-fs-xs, 11px);
  line-height: 20px;
}

.expr-input__tag.is-input {
  background: var(--el-color-warning-light-9);
}

.expr-input__tag.is-var {
  background: var(--el-color-success-light-9);
}

.expr-input__tag.is-expr {
  border-radius: var(--db-r-tag, 7px);
}

.expr-input__tag-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.expr-input__tag-remove {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

.expr-input__tag-remove:hover {
  background: var(--el-fill-color-dark);
  color: var(--el-color-danger);
}

.expr-input__trigger {
  flex: none;
  width: 26px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--el-text-color-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.expr-input__trigger:hover {
  background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  color: var(--el-text-color-primary);
}

.expr-input__error {
  margin-top: 6px;
  padding: 5px 8px;
  border-radius: var(--db-r-tag, 7px);
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
  font-size: var(--db-fs-sm, 12px);
  line-height: 1.5;
}

.expr-input__hint {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding: 4px 8px;
  border-radius: var(--db-r-tag, 7px);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: var(--db-fs-sm, 12px);
}
</style>

<style>
/* 弹层挂 body：popper-class 带 db-popper 接入 databus 设计令牌，圆角/阴影与现有弹层统一 */
.expr-data-popper.el-popover.el-popper {
  z-index: 3000 !important;
  padding: 0;
  overflow: hidden;
  border-radius: var(--db-r-control, 10px) !important;
  box-shadow: var(--db-shadow-md) !important;
}

.expr-data-popper .expr-panel {
  display: flex;
  flex-direction: column;
  font-size: var(--db-fs-sm, 12px);
  color: var(--el-text-color-regular);
  background: var(--db-bg-solid, #fff);
}

.expr-data-popper .expr-panel__tabs {
  position: relative;
  display: flex;
  /* 段间距留出徽章溢出宽度，避免相邻段底色压住徽章 */
  gap: 6px;
  margin: 8px 8px 0;
  padding: 2px;
  border-radius: var(--db-r-control, 10px);
  background: var(--db-surface-subtle, rgba(120, 120, 128, 0.06));
  overflow: visible;
}

.expr-data-popper .expr-panel__tab {
  position: relative;
  /* 与 .db-seg 分层一致：轨道在底，分段内容在上，角标再高一档 */
  z-index: 1;
  flex: 1 1 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: var(--db-r-tag, 7px);
  background: transparent;
  color: var(--el-text-color-secondary);
  font-size: var(--db-fs-sm, 12px);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.expr-data-popper .expr-panel__tab:hover {
  color: var(--el-text-color-primary);
}

.expr-data-popper .expr-panel__tab.is-active {
  background: var(--db-bg-solid, #fff);
  color: var(--el-text-color-primary);
  font-weight: 600;
  box-shadow: var(--db-shadow-xs, 0 1px 2px rgba(0, 0, 0, 0.04));
}

/* 计数徽章：右上角红色冒泡，与物料管理视角分段同款 */
.expr-data-popper .expr-panel__count {
  position: absolute;
  z-index: 2;
  top: -5px;
  right: -4px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--el-color-danger, #f56c6c);
  box-shadow: 0 0 0 2px var(--db-bg-solid, #fff);
  color: #fff;
  font-size: 10px;
  font-weight: 600;
  line-height: 16px;
  text-align: center;
  pointer-events: none;
}

/* 滚动区：滚动条平时隐形，悬停才细条出现 */
.expr-data-popper .expr-panel__body {
  max-height: 280px;
  overflow-y: auto;
  padding: 8px;
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.expr-data-popper .expr-panel__body:hover {
  scrollbar-color: rgba(60, 60, 67, 0.28) transparent;
}

.expr-data-popper .expr-panel__body::-webkit-scrollbar {
  width: 6px;
}

.expr-data-popper .expr-panel__body::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: transparent;
}

.expr-data-popper .expr-panel__body:hover::-webkit-scrollbar-thumb {
  background: rgba(60, 60, 67, 0.24);
}

.expr-data-popper .expr-panel__node-block + .expr-panel__node-block {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--db-rule, rgba(60, 60, 67, 0.12));
}

.expr-data-popper .expr-panel__node-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.expr-data-popper .expr-panel__node {
  padding: 0 6px;
  border-radius: var(--db-r-tag, 7px);
  background: var(--db-accent-soft, rgba(120, 120, 128, 0.12));
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--db-fs-xs, 11px);
  font-weight: 600;
  line-height: 18px;
  color: var(--el-text-color-primary);
}

.expr-data-popper .expr-panel__sub {
  color: var(--el-text-color-secondary);
}

.expr-data-popper .expr-panel__badge {
  padding: 0 5px;
  border-radius: var(--db-r-pill, 999px);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: var(--db-fs-xs, 11px);
  line-height: 16px;
}

.expr-data-popper .expr-panel__list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.expr-data-popper .expr-panel__item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 5px 8px;
  border: none;
  border-radius: var(--db-r-tag, 7px);
  background: transparent;
  color: var(--el-text-color-primary);
  font-size: var(--db-fs-sm, 12px);
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.expr-data-popper .expr-panel__item:hover {
  background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
}

.expr-data-popper .expr-panel__item-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.expr-data-popper .expr-panel__item-meta {
  flex: none;
  color: var(--el-text-color-secondary);
  font-size: var(--db-fs-xs, 11px);
}

.expr-data-popper .expr-panel__item-add {
  flex: none;
  width: 14px;
  color: var(--el-text-color-secondary);
  font-weight: 600;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.expr-data-popper .expr-panel__item:hover .expr-panel__item-add {
  opacity: 1;
  color: var(--el-text-color-primary);
}

.expr-data-popper .expr-panel__empty {
  padding: 16px 8px;
  color: var(--el-text-color-secondary);
  font-size: var(--db-fs-sm, 12px);
  line-height: 1.6;
  text-align: center;
}

.expr-data-popper .expr-panel__empty--inline {
  padding: 4px 2px;
  text-align: left;
}


</style>
