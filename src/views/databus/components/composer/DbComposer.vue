<!--
  通用输入内核：AI 会话、执行记录会话、局部调试共用。

  - 行内卡片（context / resource / node）是 contenteditable=false 的 token，
    和正文同处一条文本流，可落在编辑流任意位置；卡片能力完全由 props 决定。
  - 附件等富卡片（placement: block）走默认插槽，渲染在编辑区上方。
  - 文字由命令式 DOM 维护：外部替换正文时按「token 前字符偏移」重建文本并插回 token，
    避免卡片位置被冲掉；发送/执行只读 props.text + props.cards，卡片标签不进正文。
-->
<template>
  <div
    class="db-composer"
    :class="[
      `db-composer--${variant}`,
      `db-composer--${mode}`,
      { 'is-disabled': disabled }
    ]"
    @dragover.prevent
    @drop.prevent="onDrop"
  >
    <div v-if="blockCards.length" class="db-composer__cards" @mousedown.stop @click.stop>
      <slot v-for="card in blockCards" :key="card.key" name="card" :card="card" />
    </div>

    <div class="db-composer__body" @click="onBodyClick">
      <div
        ref="editorRef"
        class="db-composer__editor"
        :contenteditable="disabled ? 'false' : 'plaintext-only'"
        role="textbox"
        aria-multiline="true"
        :aria-label="ariaLabel"
        :spellcheck="mode === 'prose'"
        @input="onInput"
        @keydown="onKeydown"
        @paste="onPaste"
        @cut="onCut"
        @beforeinput="onBeforeInput"
        @click="onEditorClick"
      />
      <span v-if="showPlaceholder" class="db-composer__placeholder">{{ placeholder }}</span>
    </div>

    <div class="db-composer__toolbar" @mousedown.stop @click.stop>
      <div class="db-composer__toolbar-side">
        <slot name="toolbar-start" />
      </div>
      <div class="db-composer__toolbar-side">
        <slot name="toolbar-end" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type {
  ComposerCard,
  ComposerCardOpenPayload,
  ComposerKey,
  ComposerKeymap,
  ComposerMode,
  ComposerPasteFold,
  ComposerVariant
} from './composerTypes';

defineOptions({ name: 'DbComposer' });

const props = withDefaults(
  defineProps<{
    /** 正文，不含行内卡片文字；卡片靠 cards 单独传递 */
    text?: string;
    mode?: ComposerMode;
    variant?: ComposerVariant;
    cards?: ComposerCard[];
    placeholder?: string;
    disabled?: boolean;
    /** 为 true 时提交快捷键不触发 submit（仍阻止默认换行行为） */
    submitDisabled?: boolean;
    /** 是否接收剪贴板/拖入的文件；false 时忽略文件、纯文本照常粘贴 */
    allowFiles?: boolean;
    /** 超长粘贴折叠配置；不传不折叠，json 模式一律不折叠 */
    pasteFold?: ComposerPasteFold;
    keymap?: ComposerKeymap;
    ariaLabel?: string;
  }>(),
  {
    text: '',
    mode: 'prose',
    variant: 'card',
    cards: () => [],
    placeholder: '',
    disabled: false,
    submitDisabled: false,
    allowFiles: false,
    pasteFold: undefined,
    keymap: () => ({}),
    ariaLabel: '输入框'
  }
);

const emit = defineEmits<{
  'update:text': [text: string];
  submit: [];
  'card-open': [payload: ComposerCardOpenPayload];
  'card-remove': [key: string];
  'card-retry': [key: string];
  files: [files: File[]];
  'paste-text': [text: string];
}>();

const editorRef = ref<HTMLElement>();

const inlineCards = computed(() => props.cards.filter(card => card.placement === 'inline'));
const blockCards = computed(() => props.cards.filter(card => card.placement === 'block'));

/** 空态看正文和卡片两边：只有卡片也算「有内容」，不再显示占位提示 */
const empty = computed(() => !props.text && !props.cards.length);
const showPlaceholder = computed(() => empty.value && !!props.placeholder);

/** 已发过删除事件、等待宿主从 props 里摘掉的卡片；避免连续 input 重复发 */
const pendingRemovals = new Set<string>();

function isTokenNode(node: Node | null): node is HTMLElement {
  return (
    !!node &&
    node.nodeType === Node.ELEMENT_NODE &&
    (node as HTMLElement).dataset.composerCard !== undefined
  );
}

/** 只统计 token 之外的文字，卡片标签不算用户输入 */
function textOfNode(root: Node): string {
  let out = '';
  root.childNodes.forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? '';
      return;
    }
    if (isTokenNode(node)) {
      return;
    }
    out += textOfNode(node);
  });
  return out;
}

function readText(): string {
  const el = editorRef.value;
  return el ? textOfNode(el) : '';
}

function cardSig(card: ComposerCard): string {
  return [
    card.kind,
    card.title,
    card.note ?? '',
    card.tag ?? '',
    card.removable ? '1' : '0',
    card.openable ? '1' : '0'
  ].join('\u0000');
}

/** 令牌头部叉号是唯一可点的删除位；不可移除时整个头部都不渲染 */
function createTokenHead(): HTMLElement {
  const head = document.createElement('span');
  head.className = 'db-composer__token-head';
  head.dataset.act = 'remove';
  head.setAttribute('role', 'button');
  head.setAttribute('aria-label', '移除');
  head.innerHTML =
    '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" ' +
    'stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
  return head;
}

function renderToken(node: HTMLElement, card: ComposerCard) {
  const sig = cardSig(card);
  node.dataset.kind = card.kind;
  if (card.openable) {
    node.dataset.openable = 'true';
  } else {
    delete node.dataset.openable;
  }
  if (card.removable) {
    node.dataset.removable = 'true';
  } else {
    delete node.dataset.removable;
  }
  if (node.dataset.sig === sig) {
    return;
  }
  node.dataset.sig = sig;
  node.innerHTML = '';
  if (card.removable) {
    node.appendChild(createTokenHead());
  }
  const label = document.createElement('span');
  label.className = 'db-composer__token-label';
  label.textContent = card.title;
  node.appendChild(label);
  if (card.tag) {
    const tag = document.createElement('span');
    tag.className = 'db-composer__token-tag';
    tag.textContent = card.tag;
    node.appendChild(tag);
  }
  if (card.note) {
    const note = document.createElement('span');
    note.className = 'db-composer__token-note';
    note.textContent = `· ${card.note}`;
    node.appendChild(note);
  }
}

function createToken(card: ComposerCard): HTMLElement {
  const el = document.createElement('span');
  el.className = 'db-composer__token';
  el.dataset.composerCard = card.key;
  el.contentEditable = 'false';
  renderToken(el, card);
  return el;
}

/** 算一个 token 前面有多少正文字符（跳过所有 token） */
function textBefore(el: HTMLElement, token: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.setEndBefore(token);
  return textOfNode(range.cloneContents()).length;
}

/**
 * 外部替换正文：按 token 前面的字符偏移重建文本，再把原 token 节点按偏移插回。
 * 偏移超出新正文长度时夹到末尾；同偏移的 token 保持原有先后顺序。
 */
function applyText(value: string) {
  const el = editorRef.value;
  if (!el) {
    return;
  }
  const tokens = Array.from(el.querySelectorAll<HTMLElement>('[data-composer-card]')).map(
    token => ({ token, offset: textBefore(el, token) })
  );
  Array.from(el.childNodes).forEach(node => node.remove());
  if (!tokens.length) {
    if (value) {
      el.appendChild(document.createTextNode(value));
    }
    return;
  }
  let cursor = 0;
  for (const item of tokens) {
    const offset = Math.min(item.offset, value.length);
    if (offset > cursor) {
      el.appendChild(document.createTextNode(value.slice(cursor, offset)));
      cursor = offset;
    }
    el.appendChild(item.token);
  }
  if (cursor < value.length) {
    el.appendChild(document.createTextNode(value.slice(cursor)));
  }
}

/**
 * 按 cards 对账行内 token：删除已不存在的、原地更新文案/能力、补插缺失的。
 * 焦点在输入框内时插在光标处，否则追加到正文末尾并滚到底。
 */
function syncCards() {
  const el = editorRef.value;
  if (!el) {
    return;
  }
  const inline = inlineCards.value;
  const byKey = new Map(inline.map(card => [card.key, card]));

  el.querySelectorAll<HTMLElement>('[data-composer-card]').forEach(node => {
    const key = node.dataset.composerCard ?? '';
    const card = byKey.get(key);
    if (!card) {
      node.remove();
      return;
    }
    renderToken(node, card);
    byKey.delete(key);
  });

  if (!byKey.size) {
    return;
  }

  const selection = window.getSelection();
  const focused =
    document.activeElement === el &&
    !!selection?.rangeCount &&
    el.contains(selection.anchorNode);
  const range = focused ? selection!.getRangeAt(0).cloneRange() : null;
  for (const card of inline) {
    if (!byKey.has(card.key)) {
      continue;
    }
    const node = createToken(card);
    if (range) {
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
    } else {
      el.appendChild(node);
    }
    byKey.delete(card.key);
  }
  if (range) {
    selection!.removeAllRanges();
    selection!.addRange(range);
  } else {
    el.scrollTop = el.scrollHeight;
  }
}

const cardsSignature = computed(() =>
  props.cards
    .map(
      card =>
        `${card.key}\u0000${card.kind}\u0000${card.placement}\u0000${card.title}\u0000${card.tag ?? ''}\u0000${card.note ?? ''}\u0000${card.removable ? '1' : '0'}\u0000${card.openable ? '1' : '0'}`
    )
    .join('\u0001')
);

watch(
  cardsSignature,
  () => {
    syncCards();
    const inlineKeys = new Set(inlineCards.value.map(card => card.key));
    for (const key of Array.from(pendingRemovals)) {
      if (!inlineKeys.has(key)) {
        pendingRemovals.delete(key);
      }
    }
  },
  { flush: 'post' }
);

watch(
  () => props.text,
  value => {
    const el = editorRef.value;
    if (!el) {
      return;
    }
    const next = value ?? '';
    if (readText() !== next) {
      applyText(next);
      syncCards();
    }
  }
);

onMounted(() => {
  applyText(props.text ?? '');
  syncCards();
});

/** 光标落在编辑区空白/文字上时聚焦编辑器（token 点击在 editor 上单独处理） */
function onBodyClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (target?.closest('[data-composer-card]')) {
    return;
  }
  focusEditor();
}

function focusEditor() {
  if (props.disabled) {
    return;
  }
  editorRef.value?.focus();
}

/** 光标前/后是否紧邻一个 token；中间有空文本节点会跳过 */
function tokenSibling(node: Node, dir: 'previous' | 'next'): HTMLElement | null {
  let cur: Node | null = dir === 'previous' ? node.previousSibling : node.nextSibling;
  while (cur) {
    if (cur.nodeType === Node.TEXT_NODE) {
      if ((cur.textContent ?? '').length > 0) {
        return null;
      }
      cur = dir === 'previous' ? cur.previousSibling : cur.nextSibling;
      continue;
    }
    return isTokenNode(cur) ? cur : null;
  }
  return null;
}

function tokenAdjacent(range: Range, direction: 'backward' | 'forward'): HTMLElement | null {
  const el = editorRef.value;
  if (!el) {
    return null;
  }
  const { startContainer, startOffset } = range;
  if (startContainer.nodeType === Node.TEXT_NODE) {
    const len = (startContainer.textContent ?? '').length;
    if (direction === 'backward') {
      if (startOffset > 0) {
        return null;
      }
      return tokenSibling(startContainer, 'previous');
    }
    if (startOffset < len) {
      return null;
    }
    return tokenSibling(startContainer, 'next');
  }
  if (startContainer === el) {
    const child =
      direction === 'backward' ? el.childNodes[startOffset - 1] : el.childNodes[startOffset];
    if (!child) {
      return null;
    }
    if (isTokenNode(child)) {
      return child;
    }
    if (child.nodeType === Node.TEXT_NODE && (child.textContent ?? '').length === 0) {
      return tokenSibling(child, direction === 'backward' ? 'previous' : 'next');
    }
  }
  return null;
}

function cardByKey(key: string): ComposerCard | undefined {
  return props.cards.find(card => card.key === key);
}

/** 退格/Delete 紧邻 token：可移除的发 card-remove，不可移除的只阻止默认删除 */
function handleAdjacentDelete(direction: 'backward' | 'forward'): boolean {
  const el = editorRef.value;
  const selection = window.getSelection();
  if (!el || !selection?.rangeCount) {
    return false;
  }
  const range = selection.getRangeAt(0);
  if (!range.collapsed || !el.contains(range.startContainer)) {
    return false;
  }
  const token = tokenAdjacent(range, direction);
  if (!token) {
    return false;
  }
  const key = token.dataset.composerCard ?? '';
  const card = cardByKey(key);
  if (card?.removable) {
    pendingRemovals.add(key);
    emit('card-remove', key);
  }
  return true;
}

function tokensIntersecting(range: Range): HTMLElement[] {
  const el = editorRef.value;
  if (!el) {
    return [];
  }
  return Array.from(el.querySelectorAll<HTMLElement>('[data-composer-card]')).filter(token =>
    range.intersectsNode(token)
  );
}

/** 选区删除/剪切覆盖不可移除 token 时阻止；可移除的交给 input 对账补发删除 */
function onBeforeInput(event: InputEvent) {
  if (props.disabled || !event.inputType?.startsWith('delete')) {
    return;
  }
  const sel = window.getSelection();
  if (!sel?.rangeCount) {
    return;
  }
  const range = sel.getRangeAt(0);
  if (range.collapsed) {
    return;
  }
  const tokens = tokensIntersecting(range);
  if (tokens.some(token => !cardByKey(token.dataset.composerCard ?? '')?.removable)) {
    event.preventDefault();
  }
}

function onCut(event: ClipboardEvent) {
  if (props.disabled) {
    return;
  }
  const sel = window.getSelection();
  if (!sel?.rangeCount) {
    return;
  }
  const range = sel.getRangeAt(0);
  if (range.collapsed) {
    return;
  }
  const tokens = tokensIntersecting(range);
  if (tokens.some(token => !cardByKey(token.dataset.composerCard ?? '')?.removable)) {
    event.preventDefault();
  }
}

/** 输入后对账：可移除 token 被 DOM 删掉则补发 card-remove，不可移除 token 被删则补回 DOM */
function reconcileDomCards() {
  const el = editorRef.value;
  if (!el) {
    return;
  }
  const domKeys = new Set<string>();
  el.querySelectorAll<HTMLElement>('[data-composer-card]').forEach(token => {
    domKeys.add(token.dataset.composerCard ?? '');
  });
  for (const card of inlineCards.value) {
    if (domKeys.has(card.key)) {
      continue;
    }
    if (card.removable) {
      if (!pendingRemovals.has(card.key)) {
        pendingRemovals.add(card.key);
        emit('card-remove', card.key);
      }
    } else {
      el.appendChild(createToken(card));
    }
  }
}

function afterEdit() {
  reconcileDomCards();
  emit('update:text', readText());
}

function onInput() {
  if (props.disabled) {
    return;
  }
  afterEdit();
}

function resolveEventKey(event: KeyboardEvent): ComposerKey | null {
  if (event.key !== 'Enter') {
    return null;
  }
  const mod = event.ctrlKey || event.metaKey;
  const shift = event.shiftKey;
  const alt = event.altKey;
  if (mod && !shift && !alt) {
    return 'Mod+Enter';
  }
  if (!mod && shift && !alt) {
    return 'Shift+Enter';
  }
  if (!mod && !shift && alt) {
    return 'Alt+Enter';
  }
  if (!mod && !shift && !alt) {
    return 'Enter';
  }
  return null;
}

function isSubmitKey(event: KeyboardEvent): boolean {
  const resolved = resolveEventKey(event);
  if (!resolved) {
    return false;
  }
  const submit = props.keymap?.submit;
  const keys = Array.isArray(submit) ? submit : submit ? [submit] : [];
  return keys.includes(resolved);
}

/** 手动插入纯文本，换行只产生 \n 文本节点，不引入 <div>/<br> */
function insertPlainText(value: string) {
  const el = editorRef.value;
  if (!el || !value) {
    return;
  }
  el.focus();
  const selection = window.getSelection();
  if (!selection?.rangeCount || !el.contains(selection.anchorNode)) {
    el.appendChild(document.createTextNode(value));
    const end = document.createRange();
    end.selectNodeContents(el);
    end.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(end);
    return;
  }
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(value);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function onKeydown(event: KeyboardEvent) {
  if (props.disabled) {
    return;
  }
  if (event.key === 'Backspace') {
    if (handleAdjacentDelete('backward')) {
      event.preventDefault();
    }
    return;
  }
  if (event.key === 'Delete') {
    if (handleAdjacentDelete('forward')) {
      event.preventDefault();
    }
    return;
  }
  if (event.key !== 'Enter') {
    return;
  }
  // IME 合成中不拦截：Enter 用于确认候选词
  if (event.isComposing || event.keyCode === 229) {
    return;
  }
  // Enter 一律阻止默认，避免 contenteditable 生成 <div>/<br>
  event.preventDefault();
  if (isSubmitKey(event) && !props.submitDisabled) {
    emit('submit');
    return;
  }
  // 未匹配或禁用态：插入单个换行并同步文本
  insertPlainText('\n');
  afterEdit();
}

function onPaste(event: ClipboardEvent) {
  if (props.disabled) {
    event.preventDefault();
    return;
  }
  const clipboard = event.clipboardData;
  if (!clipboard) {
    return;
  }
  const files = Array.from(clipboard.files);
  if (files.length && props.allowFiles) {
    event.preventDefault();
    emit('files', files);
    return;
  }
  const text = clipboard.getData('text/plain') ?? '';
  event.preventDefault();
  if (!text) {
    return;
  }
  // json 模式不做长粘贴折叠；prose 配置了 pasteFold 才折叠成上下文卡
  if (props.mode === 'prose' && props.pasteFold) {
    const { maxChars, maxLines } = props.pasteFold;
    if (text.length > maxChars || text.split('\n').length > maxLines) {
      emit('paste-text', text);
      return;
    }
  }
  insertPlainText(text);
  afterEdit();
}

function onDrop(event: DragEvent) {
  if (props.disabled || !props.allowFiles) {
    return;
  }
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (files.length) {
    emit('files', files);
  }
}

function onEditorClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  const token = target?.closest<HTMLElement>('[data-composer-card]');
  if (!token) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const key = token.dataset.composerCard ?? '';
  const card = cardByKey(key);
  if (!card) {
    return;
  }
  if (target?.closest('[data-act="remove"]')) {
    if (card.removable) {
      emit('card-remove', key);
    }
    return;
  }
  if (card.openable) {
    emit('card-open', { key, anchor: token });
  }
  focusEditor();
}

defineExpose({ focus: focusEditor });
</script>

<style lang="scss">
@use './composer.scss';
</style>
