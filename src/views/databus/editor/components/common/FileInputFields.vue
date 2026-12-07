<!--
  入参输入区：对齐 AI 助手输入框，而不是「表单 + JSON 代码编辑器」。
  - 文件参数：作为附件文件卡（DbFileCard）铺在正文上方。上传 / 拖拽 / 粘贴即成卡。
    只有 1 个文件参数时自动落位；≥2 个时新文件先入本地「未分配池」，点文件卡弹路径选择：
    选中已占用的单文件参数＝替换（旧文件退回未分配池），选中 files 参数＝追加。
  - 正文：整份请求 JSON 的纯文本编辑（聊天框样式，无行号 / 格式化工具栏）。
    文件只把 {"$file":"<id>"} 描述符写入 JSON，字节留在服务端。
  - 底部工具行：低调的 + 附件入口与提示，不放大按钮。
-->
<template>
  <div
    class="fif"
    :class="{ 'is-dragover': dragActive, 'is-flat': flat }"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <div v-if="cards.length" class="fif-files">
      <DbFileCard
        v-for="card in cards"
        :key="card.key"
        :name="card.name"
        :size="card.size"
        :ext="card.ext"
        :mime-type="card.mimeType"
        :status="card.state === 'failed' ? 'FAILED' : undefined"
        :meta="card.meta"
        :failed-text="card.state === 'failed' ? card.meta : undefined"
        :title="card.state === 'failed' ? card.meta : undefined"
        removable
        @open="anchor => handleCardOpen(card, anchor)"
        @remove="removeCard(card)"
        @retry="retryUpload(card)"
      />
    </div>

    <textarea
      ref="editorRef"
      class="fif-editor"
      :value="modelValue"
      spellcheck="false"
      placeholder="输入或粘贴请求 JSON"
      @input="onTextInput"
      @paste="onEditorPaste"
    />

    <div
      v-if="fileParams.length || pool.length || hint || $slots.actions"
      class="fif-toolbar"
    >
      <div
        v-if="fileParams.length || pool.length || hint"
        class="fif-toolbar__main"
      >
        <template v-if="fileParams.length">
          <button
            type="button"
            class="fif-attach"
            :class="{ 'is-busy': uploading > 0 }"
            title="添加文件"
            @click="pickFiles"
          >
            <SvgIcon icon-class="lucide:plus" />
          </button>
          <span v-if="uploading > 0" class="fif-hint">上传中…</span>
        </template>
        <span v-if="pool.length" class="fif-hint">点击未分配文件选择入参路径</span>
        <span v-if="hint" class="fif-msg" :class="{ 'is-error': hintTone === 'error' }">
          {{ hint }}
        </span>
      </div>
      <div v-if="$slots.actions" class="fif-toolbar__actions">
        <slot name="actions" />
      </div>
    </div>

    <input
      ref="fileInputRef"
      type="file"
      class="fif-file-input"
      multiple
      @change="onFileInputChange"
    />

    <el-popover
      v-if="fileParams.length > 1"
      v-model:visible="pickerVisible"
      :virtual-ref="pickerAnchor"
      virtual-triggering
      :width="280"
      placement="bottom-start"
      popper-class="db-popper"
    >
      <div class="fif-picker">
        <div class="fif-picker__title">选择入参路径</div>
        <button
          v-for="param in fileParams"
          :key="param.path"
          type="button"
          class="fif-picker__item"
          :class="{ 'is-current': param.path === pickerOrigin }"
          @click="assignPicker(param)"
        >
          <span class="fif-picker__path">{{ param.path }}</span>
          <span class="fif-picker__action">{{ pickerAction(param) }}</span>
        </button>
      </div>
    </el-popover>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { ChainInputParam } from '@/api/databus/chain/types';
import { getDatabusFile, getDatabusFileUploadLimit, uploadDatabusFile } from '@/api/databus/file';
import { extractErrorMessage } from '@/utils/request';
import { fileExtFromMime, fileExtFromName } from '@/views/databus/components/file-meta';
import DbFileCard from '@/views/databus/components/DbFileCard.vue';
import { deletePathValue, getPathValue, setPathValue } from '../../input-params';

defineOptions({ name: 'FileInputFields' });

const props = defineProps<{
  /** 链路入参登记表（只用 path/type；file/files 之外的交给正文 JSON 直接编辑） */
  params: ChainInputParam[];
  /** 整份入参 JSON 文本（单一真值源，文件只存 {"$file":"<id>"}） */
  modelValue: string;
  /** 无边框模式：嵌在冒泡/卡片里时由外层提供描边，避免框套框 */
  flat?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();

const editorRef = ref<HTMLTextAreaElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

/** 正文高度随内容长高，封顶后内部滚动（与 AI 会话输入框一致） */
const EDITOR_MAX_HEIGHT = 240;
function syncEditorHeight() {
  const el = editorRef.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, EDITOR_MAX_HEIGHT)}px`;
}

onMounted(() => {
  // 提前拉限额，第一次选文件就能立即预检
  void uploadLimitMb();
  syncEditorHeight();
});

/** 文件类型入参（file / files） */
const fileParams = computed(() =>
  props.params.filter(p => p.path && (p.type === 'file' || p.type === 'files'))
);

/** 最近一次可解析的 JSON：打字中途非法时卡片不闪没，仅用于展示 */
const lastGood = ref<Record<string, unknown>>({});

watch(
  () => props.modelValue,
  text => {
    try {
      lastGood.value = parseRoot(text);
    } catch {
      // 保留上一次合法结构，避免编辑过程中文件卡消失
    }
    // 外部写入（打开弹层按默认值重建、reset）也要跟着撑高
    nextTick(syncEditorHeight);
  },
  { immediate: true }
);

/* ---------------- 文件元数据与未分配池 ---------------- */

interface FileMeta {
  name?: string;
  size?: number;
  mimeType?: string;
}

/** 上传返回或详情回填的文件元数据 */
const metaCache = ref<Record<string, FileMeta>>({});
/** 详情拉取失败（文件过期/撤回）：已绑定的文件卡显示失效 */
const metaFailed = ref<Set<string>>(new Set());
/** 已上传但还没绑定路径的文件 id（仅 ≥2 个文件参数时使用） */
const pool = ref<string[]>([]);
/** 正在拉详情的 id，防重复请求 */
const loadingMeta = new Set<string>();
/** 上传中文件数（并发时避免 loading 提前消失） */
const uploading = ref(0);

interface FailedUpload {
  key: string;
  name: string;
  size?: number;
  mimeType?: string;
  reason: string;
  /** 保留原始 File，点重试直接再传，不用用户重新选 */
  file: File;
}

/** 上传失败的文件：常驻失败卡展示原因，可重试或移除 */
const failedUploads = ref<FailedUpload[]>([]);
let failedSeq = 0;

interface FileCardEntry {
  key: string;
  /** 失败卡没有服务端 fileId，用空串占位 */
  id: string;
  name: string;
  ext: string;
  size?: number;
  mimeType?: string;
  state: 'matched' | 'unassigned' | 'invalid' | 'failed';
  path?: string;
  /** 覆盖第二行文案：路径 / 未分配 / 失效 / 失败原因 */
  meta?: string;
  /** 上传失败时保留原始文件，供重试直接复用 */
  file?: File;
}

const cards = computed<FileCardEntry[]>(() => {
  const list: FileCardEntry[] = [];
  for (const param of fileParams.value) {
    for (const id of idsAt(param.path)) {
      list.push(makeCard(id, param.path, metaFailed.value.has(id) ? 'invalid' : 'matched'));
    }
  }
  for (const id of pool.value) {
    // 已绑定的文件不再以「未分配」重复展示
    if (list.some(card => card.id === id)) {
      continue;
    }
    list.push(makeCard(id, undefined, 'unassigned'));
  }
  for (const item of failedUploads.value) {
    list.push({
      key: `failed:${item.key}`,
      id: '',
      name: item.name,
      ext: fileExtFromName(item.name) || fileExtFromMime(item.mimeType),
      size: item.size,
      mimeType: item.mimeType,
      state: 'failed',
      meta: item.reason,
      file: item.file
    });
  }
  return list;
});

function makeCard(
  id: string,
  path: string | undefined,
  state: FileCardEntry['state']
): FileCardEntry {
  const meta = metaCache.value[id];
  return {
    key: `${path ?? 'pool'}:${id}`,
    id,
    name: meta?.name ?? `文件 ${id}`,
    ext: fileExtFromName(meta?.name) || fileExtFromMime(meta?.mimeType),
    size: meta?.size,
    mimeType: meta?.mimeType,
    state,
    path,
    meta:
      state === 'unassigned'
        ? '未分配 · 点击选择路径'
        : state === 'invalid'
          ? '文件已失效'
          : fileParams.value.length > 1
            ? path
            : undefined
  };
}

/** 面板上所有可见的 fileId：未知元数据的按需拉详情回填文件名 */
const allIds = computed(() => {
  const ids = new Set<string>(pool.value);
  for (const param of fileParams.value) {
    idsAt(param.path).forEach(id => ids.add(id));
  }
  return [...ids];
});

watch(
  allIds,
  ids => {
    ids.forEach(id => void loadMeta(id));
  },
  { immediate: true }
);

async function loadMeta(id: string) {
  if (metaCache.value[id] || loadingMeta.has(id)) {
    return;
  }
  loadingMeta.add(id);
  try {
    const { data } = await getDatabusFile(id);
    if (data) {
      metaCache.value[id] = {
        name: data.fileName,
        size: data.fileSize ? Number(data.fileSize) : undefined,
        mimeType: data.mimeType
      };
      markMetaFailed(id, false);
    }
  } catch {
    // 文件可能已过期/被撤回：已绑定的文件卡提示失效
    markMetaFailed(id, true);
  } finally {
    loadingMeta.delete(id);
  }
}

function markMetaFailed(id: string, failed: boolean) {
  const next = new Set(metaFailed.value);
  if (failed) {
    next.add(id);
  } else {
    next.delete(id);
  }
  metaFailed.value = next;
}

function addToPool(id: string) {
  if (!pool.value.includes(id)) {
    pool.value = [...pool.value, id];
  }
}

/* ---------------- 正文读写 ---------------- */

/** 解析入参 JSON：空文本按 {}，顶层非对象视为非法 */
function parseRoot(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (!trimmed) {
    return {};
  }
  const parsed: unknown = JSON.parse(trimmed);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('顶层须为 JSON 对象');
  }
  return parsed as Record<string, unknown>;
}

/** 当前可写的最新 JSON；非法时把提示落到提示行并返回 null */
function parseLatest(): Record<string, unknown> | null {
  try {
    return parseRoot(props.modelValue);
  } catch {
    setHint('入参 JSON 不是合法对象，请先修正正文', 'error');
    return null;
  }
}

function onTextInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value);
  syncEditorHeight();
}

/** 从任意值收集文件引用 id（支持单描述符或描述符数组） */
function collectIds(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(item => collectIds(item));
  }
  if (value !== null && typeof value === 'object') {
    const id = (value as Record<string, unknown>).$file;
    if (id !== undefined && id !== null && String(id)) {
      return [String(id)];
    }
  }
  return [];
}

function idsAt(path?: string): string[] {
  return path ? collectIds(getPathValue(lastGood.value, path)) : [];
}

/** 某份 JSON 里所有文件参数引用到的 id */
function referencedIds(json: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  for (const param of fileParams.value) {
    collectIds(getPathValue(json, param.path!)).forEach(id => ids.add(id));
  }
  return ids;
}

/**
 * 提交 JSON：单文件模式直接覆盖；≥2 文件参数时同步未分配池——
 * 池里已被引用的移出，从 JSON 掉出来的旧文件回到池里（未分配）。
 */
function commitJson(latest: Record<string, unknown>, before: Set<string>) {
  const after = referencedIds(latest);
  if (fileParams.value.length > 1) {
    pool.value = pool.value.filter(id => !after.has(id));
    for (const id of before) {
      if (!after.has(id)) {
        addToPool(id);
      }
    }
  }
  emit('update:modelValue', JSON.stringify(latest, null, 2));
}

/** 把文件写到目标参数：files 追加，file 覆盖 */
function setAtParam(json: Record<string, unknown>, id: string, path: string) {
  const param = fileParams.value.find(p => p.path === path);
  if (param?.type === 'files') {
    const current = collectIds(getPathValue(json, path));
    if (!current.includes(id)) {
      setPathValue(json, path, [...current, id].map(fileRef));
    }
  } else {
    setPathValue(json, path, fileRef(id));
  }
}

function fileRef(id: string) {
  return { $file: id };
}

/** 从所有文件参数里摘掉某个 id（单个删除 / 替换时旧值清理） */
function detachEverywhere(json: Record<string, unknown>, id: string) {
  for (const param of fileParams.value) {
    const path = param.path!;
    const value = getPathValue(json, path);
    if (param.type === 'files' && Array.isArray(value)) {
      const next = value.filter(item => String((item as Record<string, unknown>)?.$file) !== id);
      if (next.length) {
        setPathValue(json, path, next);
      } else {
        deletePathValue(json, path);
      }
    } else if (String((value as Record<string, unknown> | undefined)?.$file ?? '') === id) {
      deletePathValue(json, path);
    }
  }
}

/** 删除文件卡：从 JSON 摘除；未分配池与失败卡直接移除 */
function removeCard(card: FileCardEntry) {
  if (card.state === 'unassigned') {
    pool.value = pool.value.filter(id => id !== card.id);
    return;
  }
  if (card.state === 'failed') {
    failedUploads.value = failedUploads.value.filter(item => `failed:${item.key}` !== card.key);
    return;
  }
  const latest = parseLatest();
  if (!latest) {
    return;
  }
  const before = referencedIds(latest);
  detachEverywhere(latest, card.id);
  commitJson(latest, before);
}

/** 重试失败卡：移除失败记录后复用原文件重新上传 */
function retryUpload(card: FileCardEntry) {
  if (card.state !== 'failed' || !card.file) {
    return;
  }
  failedUploads.value = failedUploads.value.filter(item => `failed:${item.key}` !== card.key);
  void uploadFiles([card.file]);
}

/* ---------------- 文件卡点击 / 路径选择 ---------------- */

const pickerVisible = ref(false);
const pickerAnchor = ref<HTMLElement | null>(null);
const pickerId = ref<string | null>(null);
const pickerOrigin = ref<string | null>(null);

/** 失败卡不支持切换目标路径；文件参数不足 2 个时也无可选路径，点击忽略 */
function handleCardOpen(card: FileCardEntry, anchor: HTMLElement) {
  if (card.state === 'failed' || fileParams.value.length < 2) {
    return;
  }
  pickerId.value = card.id;
  pickerOrigin.value = card.path ?? null;
  pickerAnchor.value = anchor;
  pickerVisible.value = true;
}

/** 目标路径上的当前状态文案 */
function pickerAction(param: ChainInputParam): string {
  if (!pickerId.value) {
    return '';
  }
  if (param.path === pickerOrigin.value) {
    return '当前';
  }
  const occupied = collectIds(getPathValue(lastGood.value, param.path!));
  if (param.type === 'files') {
    return occupied.length ? '追加' : '放入';
  }
  return occupied.length ? '替换' : '放入';
}

/** 选中路径：写入 / 替换 / 追加，随后同步未分配池 */
function assignPicker(param: ChainInputParam) {
  const id = pickerId.value;
  if (!id) {
    return;
  }
  const latest = parseLatest();
  if (!latest) {
    pickerVisible.value = false;
    return;
  }
  const before = referencedIds(latest);
  // 同一文件只挂一处：目标里已有该 id 就保持原样，否则先摘掉别处引用再写入
  if (!collectIds(getPathValue(latest, param.path!)).includes(id)) {
    detachEverywhere(latest, id);
    setAtParam(latest, id, param.path!);
  }
  commitJson(latest, before);
  pickerVisible.value = false;
}

/* ---------------- 上传 ---------------- */

/** 上传限额（MB）：只拉一次；拿不到时跳过预检，交给服务端兜底 */
let uploadLimitMbPromise: Promise<number | undefined> | undefined;

function uploadLimitMb(): Promise<number | undefined> {
  if (!uploadLimitMbPromise) {
    uploadLimitMbPromise = getDatabusFileUploadLimit()
      .then(res => {
        const mb = Number(res?.data);
        return Number.isFinite(mb) && mb > 0 ? mb : undefined;
      })
      .catch(() => {
        // 拉取失败不缓存，下次上传前重试；本次跳过预检
        uploadLimitMbPromise = undefined;
        return undefined;
      });
  }
  return uploadLimitMbPromise;
}

/** 失败文件不消失：留一张失败卡，原因常驻并可重试 */
function addFailedUpload(file: File, reason: string) {
  failedUploads.value = [
    ...failedUploads.value,
    {
      key: `f${++failedSeq}`,
      name: file.name,
      size: file.size,
      mimeType: file.type,
      reason,
      file
    }
  ];
}

function pickFiles() {
  fileInputRef.value?.click();
}

function onFileInputChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (files.length) {
    void uploadFiles(files);
  }
}

/** 编辑器内粘贴：带文件才拦截，纯文本保留默认粘贴 */
function onEditorPaste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files ?? []);
  if (!files.length || !fileParams.value.length) {
    return;
  }
  event.preventDefault();
  void uploadFiles(files);
}

async function uploadFiles(files: File[]) {
  if (!fileParams.value.length) {
    return;
  }
  const latest = parseLatest();
  if (!latest) {
    return;
  }
  const before = referencedIds(latest);
  const limitMb = await uploadLimitMb();
  uploading.value += files.length;
  for (const file of files) {
    if (limitMb !== undefined && file.size > limitMb * 1024 * 1024) {
      // 超限文件不发请求：Servlet 层会直接断连，拿不到具体原因
      addFailedUpload(file, `文件不能超过 ${limitMb}MB`);
      uploading.value -= 1;
      continue;
    }
    try {
      const { data } = await uploadDatabusFile(file);
      const id = data?.id ? String(data.id) : '';
      if (!id) {
        throw new Error('上传返回缺少文件 id');
      }
      metaCache.value[id] = {
        name: data.fileName ?? file.name,
        size: Number(data.fileSize ?? file.size),
        mimeType: data.mimeType ?? file.type
      };
      // 只有一个文件参数时直接落位；多个时先入未分配池
      if (fileParams.value.length === 1) {
        setAtParam(latest, id, fileParams.value[0].path!);
      } else {
        addToPool(id);
      }
    } catch (error) {
      addFailedUpload(file, (await extractErrorMessage(error)) || '上传失败，请重试');
    } finally {
      uploading.value -= 1;
    }
  }
  commitJson(latest, before);
}

/* ---------------- 拖拽 ---------------- */

const dragDepth = ref(0);
const dragActive = computed(() => dragDepth.value > 0 && fileParams.value.length > 0);

function onDragEnter() {
  if (fileParams.value.length) {
    dragDepth.value += 1;
  }
}

function onDragLeave() {
  dragDepth.value = Math.max(0, dragDepth.value - 1);
}

function onDrop(event: DragEvent) {
  dragDepth.value = 0;
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (files.length && fileParams.value.length) {
    void uploadFiles(files);
  }
}

/* ---------------- 提示 ---------------- */

const hint = ref('');
const hintTone = ref<'info' | 'error'>('info');
let hintTimer = 0;

function setHint(text: string, tone: 'info' | 'error' = 'info') {
  hint.value = text;
  hintTone.value = tone;
  window.clearTimeout(hintTimer);
  if (text) {
    hintTimer = window.setTimeout(() => {
      hint.value = '';
    }, 4000);
  }
}

/* ---------------- 暴露给父级 ---------------- */

defineExpose({
  /** 弹窗重开时清掉未分配池、失败卡与提示（不删服务端文件） */
  reset() {
    pool.value = [];
    failedUploads.value = [];
    pickerVisible.value = false;
    pickerAnchor.value = null;
    pickerId.value = null;
    pickerOrigin.value = null;
    window.clearTimeout(hintTimer);
    hint.value = '';
    dragDepth.value = 0;
  }
});
</script>

<style lang="scss" scoped>
/* 输入坞：与 AI 助手输入框同构——白底描边卡，聚焦只强化描边/投影 */
.fif {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px 8px;
  border: 1px solid var(--db-rule-strong, rgba(60, 60, 67, 0.24));
  border-radius: var(--db-r-card, 14px);
  background: var(--db-surface, #fff);
  transition:
    border-color 0.15s,
    box-shadow 0.15s;

  &:focus-within {
    border-color: var(--db-accent, #0a84ff);
    box-shadow: 0 0 0 2px var(--db-accent-soft, rgba(10, 132, 255, 0.16));
  }
}

/* 拖拽悬停：整卡给一圈虚线提示 */
.fif.is-dragover {
  border-color: var(--db-blue, #007aff);
  box-shadow: 0 0 0 2px var(--db-blue-soft, rgba(0, 122, 255, 0.16));
}

/* 无边框模式：外层冒泡已经是卡片，这里只留内容 */
.fif.is-flat {
  padding: 0;
  border: 0;
  background: transparent;
  box-shadow: none;

  &:focus-within {
    box-shadow: none;
  }
}

/* 文件卡条：空间不够自动折行 */
.fif-files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 正文：聊天式纯文本框，去掉代码编辑器的一切外框 */
.fif-editor {
  width: 100%;
  min-height: 88px;
  max-height: 240px;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--db-ink, #1c1c1e);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-wrap;
  resize: none;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;

  /* 滚动条平时隐形，悬停正文才浮现，避免长 JSON 一直挂一条灰条 */
  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    border-radius: 3px;
    background: transparent;
  }

  &:hover {
    scrollbar-color: var(--db-rule-strong, rgba(60, 60, 67, 0.25)) transparent;

    &::-webkit-scrollbar-thumb {
      background: var(--db-rule-strong, rgba(60, 60, 67, 0.25));
    }
  }

  &::placeholder {
    color: var(--db-ink-muted, #6e6e73);
  }
}

/* 底行工具条：低调的附件入口 + 提示 */
.fif-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

/* 左侧：附件入口 + 提示，放不下时换行 */
.fif-toolbar__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

/* 右侧：宿主注入的动作（如试运行发送钮），固定不压缩 */
.fif-toolbar__actions {
  display: flex;
  flex: none;
  align-items: center;
  margin-left: auto;
}

.fif-attach {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--db-r-control, 10px);
  background: transparent;
  color: var(--db-ink, #1c1c1e);
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;

  :deep(svg) {
    display: block;
    width: 18px;
    height: 18px;
  }

  &:hover {
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }

  &.is-busy {
    opacity: 0.5;
    pointer-events: none;
  }
}

.fif-hint {
  color: var(--db-ink-muted, #6e6e73);
  font-size: var(--db-fs-sm, 12px);
}

.fif-msg {
  font-size: var(--db-fs-sm, 12px);
  color: var(--db-ink-muted, #6e6e73);

  &.is-error {
    color: var(--db-red, #ff3b30);
  }
}

/* 系统文件选择器只做跳板，不参与布局 */
.fif-file-input {
  display: none;
}

/* 路径选择浮层 */
.fif-picker {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fif-picker__title {
  padding: 2px 6px 6px;
  color: var(--db-ink-muted, #6e6e73);
  font-size: var(--db-fs-xs, 11px);
}

.fif-picker__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--db-ink, #1c1c1e);
  font-family: inherit;
  font-size: var(--db-fs-sm, 12px);
  text-align: left;
  cursor: pointer;

  &:hover {
    background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
  }

  &.is-current {
    color: var(--db-ink-muted, #6e6e73);
  }
}

.fif-picker__path {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fif-picker__action {
  flex: none;
  color: var(--db-accent, #0a84ff);
  font-size: var(--db-fs-xs, 11px);
}
</style>
