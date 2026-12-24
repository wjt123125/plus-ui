<!--
  检查器「链路」页：按运行时根区口径展示可引用的数据
  运行时根区只有两个：$.vars 全局变量 / $.nodes 节点产出。
  $.input 上一步（仅选中节点时出现）是编辑期糖，由后端解析时改写回 $.nodes.<上游标识>，
  这里一并列出只为方便就近取用。点击条目复制可直接粘贴的 {{ }} 引用写法。
-->
<template>
  <div class="data-panel">
    <!-- 全局变量 -->
    <section class="dp-section">
      <header class="dp-section__head">
        <el-tooltip content="全局变量：声明式变量，点击条目复制引用" placement="top">
          <span class="dp-section__title">全局变量</span>
        </el-tooltip>
        <code class="dp-root">$.vars</code>
        <span class="dp-count">{{ variables.length }}</span>
      </header>
      <div v-if="variables.length" class="dp-rows">
        <button
          v-for="v in variables"
          :key="v.name"
          type="button"
          class="dp-row"
          :title="`点击复制 {{ ${varPath(v.name ?? '')} }}`"
          @click="copy(varRef(v.name ?? ''))"
        >
          <span class="dp-row__line">
            <span class="dp-row__name">{{ v.name }}</span>
            <span class="dp-row__meta">{{ sourceLabel(v.source) }} · {{ v.type || 'string' }}</span>
            <el-icon class="dp-row__copy"><CopyDocument /></el-icon>
          </span>
          <span v-if="v.source !== 'INPUT' && v.nodeId" class="dp-row__sub">
            ← {{ v.nodeId }}.{{ v.field }}
          </span>
        </button>
      </div>
      <p v-else class="dp-empty">
        暂无变量
        <el-tooltip content="可在画布右键菜单「变量清单」添加" placement="top">
          <el-icon class="dp-empty__tip"><InfoFilled /></el-icon>
        </el-tooltip>
      </p>
    </section>

    <!-- 节点产出 -->
    <section class="dp-section">
      <header class="dp-section__head">
        <el-tooltip content="节点产出：$.nodes.<节点标识>.<字段>" placement="top">
          <span class="dp-section__title">节点产出</span>
        </el-tooltip>
        <code class="dp-root">$.nodes</code>
        <span class="dp-count">{{ nodes.length }}</span>
      </header>
      <div v-if="nodes.length" class="dp-nodes">
        <div v-for="n in nodes" :key="n.tag" class="dp-node">
          <button
            type="button"
            class="dp-node__head"
            :class="{ 'is-static': !n.outputs.length }"
            @click="n.outputs.length && toggleTag(n.tag)"
          >
            <el-icon v-if="n.outputs.length" class="dp-node__chevron">
              <ArrowDown v-if="!collapsedTags.has(n.tag)" />
              <ArrowRight v-else />
            </el-icon>
            <span class="dp-tag">{{ n.tag }}</span>
            <span class="dp-node__title">{{ n.title }}</span>
            <span v-if="n.isLoop" class="dp-badge">循环</span>
            <span class="dp-node__count">{{ n.outputs.length || '—' }}</span>
          </button>
          <div v-if="n.outputs.length && !collapsedTags.has(n.tag)" class="dp-node__fields">
            <button
              v-for="f in n.outputs"
              :key="f.name"
              type="button"
              class="dp-row"
              :title="`点击复制 {{ ${nodePath(n.tag, f.name)} }}`"
              @click="copy(nodeRef(n.tag, f.name))"
            >
              <span class="dp-row__line">
                <span class="dp-row__name">{{ fieldLabel(f) }}</span>
                <span class="dp-row__meta">{{ fieldMeta(f, 'object') }}</span>
                <el-icon class="dp-row__copy"><CopyDocument /></el-icon>
              </span>
            </button>
          </div>
          <p v-else-if="!n.outputs.length" class="dp-empty dp-empty--inline">未声明产出字段</p>
        </div>
      </div>
      <p v-else class="dp-empty">画布上还没有业务节点</p>
    </section>

    <!-- 上一步：仅选中节点时出现 -->
    <section v-if="selectedId" class="dp-section">
      <header class="dp-section__head">
        <el-tooltip content="上一步：编辑期糖，保存时拍平为具体节点" placement="top">
          <span class="dp-section__title">上一步</span>
        </el-tooltip>
        <code class="dp-root">$.input</code>
      </header>
      <template v-if="previous">
        <div class="dp-node dp-node--prev">
          <div class="dp-node__head is-static">
            <span class="dp-tag">{{ previous.tag }}</span>
            <span class="dp-node__title">{{ previous.title }}</span>
          </div>
          <div v-if="previous.outputs.length" class="dp-node__fields">
            <button
              v-for="f in previous.outputs"
              :key="f.name"
              type="button"
              class="dp-row"
              :title="`点击复制 {{ $.input.${f.name} }}`"
              @click="copy(inputRef(f.name))"
            >
              <span class="dp-row__line">
                <span class="dp-row__name">{{ fieldLabel(f) }}</span>
                <span class="dp-row__meta">{{ fieldMeta(f, 'object') }}</span>
                <el-icon class="dp-row__copy"><CopyDocument /></el-icon>
              </span>
            </button>
          </div>
          <p v-else class="dp-empty dp-empty--inline">该节点未声明产出字段</p>
        </div>
      </template>
      <p v-else class="dp-empty">
        无可用上一步
        <el-tooltip content="汇合点后、循环体首节点、循环后首节点或非直连节点没有唯一直接前驱" placement="top">
          <el-icon class="dp-empty__tip"><InfoFilled /></el-icon>
        </el-tooltip>
      </p>
    </section>
    <p v-else class="dp-hint">选中节点后显示上一步</p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue';
import { ElIcon, ElMessage, ElTooltip } from 'element-plus';
import { ArrowDown, ArrowRight, CopyDocument, InfoFilled } from '@element-plus/icons-vue';
import { useElTreeModelInject, type ElNode } from '../../composables/useElTreeModel';
import { analyzeSugar } from '../../composables/inputSugar';
import { getDef } from '../../cmp-defs';
import { DATABUS_CHAIN_DEF_TYPE } from '@/constants/databus-chain';
import {
  fieldLabel,
  fieldMeta,
  useChainVariables,
  type DataSourceField
} from '../schema-form/widgets/dataSources';

defineOptions({ name: 'DataContextPanel' });

const props = defineProps<{
  /** 画布当前选中的节点 id（无选中为 null） */
  selectedId?: string | null;
}>();

const treeModel = useElTreeModelInject();
const variables = useChainVariables();

const LOOP_CODES = new Set(['forLoop', 'iteratorLoop', 'whileLoop']);
const SIMPLE_NAME = /^[A-Za-z0-9_\-\u4e00-\u9fa5]+$/;

/** 节点产出折叠态（默认展开） */
const collapsedTags = reactive(new Set<string>());
function toggleTag(tag: string) {
  if (collapsedTags.has(tag)) collapsedTags.delete(tag);
  else collapsedTags.add(tag);
}

function sourceLabel(source?: string): string {
  if (source === 'BIND') return '绑定';
  if (source === 'COMPUTED') return '计算';
  return '入参';
}

function keyAccess(name: string): string {
  return SIMPLE_NAME.test(name) ? `.${name}` : `['${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}']`;
}

function varPath(name: string): string {
  return `$.vars${keyAccess(name)}`;
}

function nodePath(tag: string, field: string): string {
  return `$.nodes${keyAccess(tag)}${keyAccess(field)}`;
}

function varRef(name: string): string {
  return `{{ ${varPath(name)} }}`;
}

function nodeRef(tag: string, field: string): string {
  return `{{ ${nodePath(tag, field)} }}`;
}

function inputRef(field: string): string {
  return `{{ $.input${keyAccess(field)} }}`;
}

function outputsOfElNode(node: ElNode): DataSourceField[] {
  if (node.type === DATABUS_CHAIN_DEF_TYPE) {
    try {
      const cfg = node.data ? (JSON.parse(node.data) as { outputs?: unknown }) : null;
      const outs = Array.isArray(cfg?.outputs) ? (cfg.outputs as Array<Record<string, unknown>>) : [];
      return outs
        .filter((o) => typeof o?.name === 'string' && (o.name as string).trim())
        .map((o) => ({
          name: o.name as string,
          type: typeof o.type === 'string' ? o.type : undefined,
          description: typeof o.description === 'string' ? o.description : undefined
        }));
    } catch {
      return [];
    }
  }
  const code = node.componentCode;
  if (!code) return [];
  if (code === 'script' || code === 'booleanScript') {
    try {
      const cfg = node.data ? (JSON.parse(node.data) as { outputs?: unknown }) : null;
      const outs = Array.isArray(cfg?.outputs) ? (cfg.outputs as Array<Record<string, unknown>>) : [];
      return outs
        .filter((o) => typeof o?.name === 'string' && (o.name as string).trim())
        .map((o) => ({
          name: o.name as string,
          type: typeof o.type === 'string' ? o.type : undefined,
          description: typeof o.description === 'string' ? o.description : undefined
        }));
    } catch {
      return [];
    }
  }
  const def = getDef(code);
  return def?.outputs?.map((o) => ({ name: o.name, type: o.type, description: o.description })) ?? [];
}

interface DataNodeItem {
  tag: string;
  title: string;
  componentCode: string;
  outputs: DataSourceField[];
  isLoop: boolean;
}

/** 全链业务节点及其产出字段（按画布树顺序） */
const nodes = computed<DataNodeItem[]>(() => {
  const list: DataNodeItem[] = [];
  const walk = (n: ElNode | null | undefined) => {
    if (!n) return;
    if (n.type === DATABUS_CHAIN_DEF_TYPE) {
      if (n.tag) {
        list.push({
          tag: n.tag,
          title: n.title?.trim() || n.cmpId || '子流程',
          componentCode: '',
          outputs: outputsOfElNode(n),
          isLoop: false
        });
      }
    } else if (n.componentCode && n.cmpId) {
      const code = n.componentCode;
      list.push({
        tag: n.cmpId,
        title: n.title?.trim() || getDef(code)?.label || code,
        componentCode: code,
        outputs: outputsOfElNode(n),
        isLoop: LOOP_CODES.has(code)
      });
    }
    if (n.condition) walk(n.condition);
    n.children?.forEach(walk);
  };
  walk(treeModel.root.value);
  return list;
});

/** 当前选中节点的直接前驱（$.input 糖可用时非空） */
const previous = computed<DataNodeItem | null>(() => {
  const id = props.selectedId;
  if (!id) return null;
  const node = treeModel.findNode(id);
  const tag = node?.type === DATABUS_CHAIN_DEF_TYPE ? node?.tag : node?.cmpId;
  if (!tag) return null;
  const info = analyzeSugar(treeModel.toCmpProperty()).get(tag);
  const prevTag = info?.previousTag;
  if (!prevTag) return null;
  return nodes.value.find((n) => n.tag === prevTag) ?? null;
});

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`已复制 ${text}`);
  } catch {
    ElMessage.warning('复制失败，请手动复制');
  }
}
</script>

<style scoped>
.data-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 12px 12px 20px;
  background: var(--db-bg-solid, #fff);
  font-size: var(--db-fs-sm, 12px);
  color: var(--el-text-color-regular);
}

/* —— 分区头 —— */
.dp-section__head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.dp-section__title {
  font-size: var(--db-fs-sm, 12px);
  font-weight: 600;
  color: var(--el-text-color-primary);
  cursor: help;
}

.dp-root {
  padding: 1px 5px;
  border-radius: var(--db-r-xs, 4px);
  background: var(--db-accent-soft, rgba(120, 120, 128, 0.1));
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  line-height: 15px;
  color: var(--el-text-color-secondary);
}

.dp-count {
  margin-left: auto;
  color: var(--el-text-color-secondary);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

/* —— 通用条目行 —— */
.dp-rows,
.dp-node__fields {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.dp-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 5px 7px;
  border: none;
  border-radius: var(--db-r-tag, 7px);
  background: transparent;
  color: var(--el-text-color-primary);
  font-size: var(--db-fs-sm, 12px);
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.dp-row:hover {
  background: var(--db-bg-hover, rgba(120, 120, 128, 0.08));
}

.dp-row__line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.dp-row__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.dp-row__meta {
  flex: none;
  color: var(--el-text-color-secondary);
  font-size: 10.5px;
}

.dp-row__copy {
  flex: none;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  opacity: 0;
  transition: opacity 0.12s ease;
}

.dp-row:hover .dp-row__copy {
  opacity: 1;
  color: var(--el-text-color-primary);
}

.dp-row__sub {
  padding-left: 0;
  color: var(--el-text-color-secondary);
  font-size: 10.5px;
  line-height: 1.4;
}

/* —— 节点产出分组 —— */
.dp-nodes {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dp-node {
  padding: 5px 5px 6px;
  border-radius: var(--db-r-control, 10px);
  background: var(--db-surface-subtle, rgba(120, 120, 128, 0.05));
}

.dp-node--prev {
  padding-top: 6px;
}

.dp-node__head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 2px 3px;
  border: none;
  border-radius: var(--db-r-tag, 7px);
  background: transparent;
  color: var(--el-text-color-primary);
  font-size: var(--db-fs-sm, 12px);
  text-align: left;
  cursor: pointer;
}

.dp-node__head:not(.is-static):hover {
  background: var(--db-bg-hover, rgba(120, 120, 128, 0.06));
}

.dp-node__head.is-static {
  cursor: default;
}

.dp-node__chevron {
  flex: none;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.dp-tag {
  flex: none;
  padding: 1px 5px;
  border-radius: var(--db-r-xs, 4px);
  background: var(--db-bg-solid, #fff);
  box-shadow: inset 0 0 0 0.5px var(--db-rule, rgba(60, 60, 67, 0.16));
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  font-weight: 500;
  line-height: 16px;
  color: var(--el-text-color-primary);
}

.dp-node__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.dp-badge {
  flex: none;
  padding: 0 5px;
  border-radius: var(--db-r-pill, 999px);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 10px;
  line-height: 16px;
}

.dp-node__count {
  flex: none;
  color: var(--el-text-color-secondary);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.dp-node__fields {
  margin-top: 4px;
}

.dp-node__fields .dp-row {
  padding: 4px 7px;
}

.dp-node__fields .dp-row:hover {
  background: var(--db-bg-solid, #fff);
}

/* —— 空态 / 提示 —— */
.dp-empty {
  margin: 0;
  padding: 2px 2px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
  line-height: 1.6;
}

.dp-empty--inline {
  padding: 2px 5px 0;
}

.dp-empty__tip {
  margin-left: 4px;
  vertical-align: -1px;
  cursor: help;
}

.dp-hint {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 10.5px;
  line-height: 1.5;
}
</style>
