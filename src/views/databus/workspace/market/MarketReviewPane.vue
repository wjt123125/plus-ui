<!--
  物料审核 tab 面板（kind=market-review）：
  三段式——物料信息头（名称/作者/类型/上架说明）→ 内容预览（链路画布节点清单 / 组件关键信息 /
  连接器查看（开连接器包查看 tab，下载原包在该 tab 头部））→ 闭包依赖状态树（依赖上下架状态 + 「查看」跳工作台 tab 看真身）。
  操作栏钉 tab 底部：通过 / 驳回就地完成；禁自审；链路通过前对
  「非 ONLINE 依赖」做未查看知情确认——ONLINE 依赖各有审核单背书豁免；全看过或无依赖走普通确认；
  审完 emit('reviewed') 由宿主关 tab 并刷新市场 pane 的待审核冒泡。
  面板零直连 API：数据与审核动作走 useMarketData。
-->
<template>
  <section class="mrt">
    <div v-loading="loading" class="mrt__scroll">
      <div v-if="detail?.item" class="mrt__inner">
        <!-- 物料信息头 -->
        <header class="mrt__head">
          <SvgIcon
            class="mrt__head-icon"
            :icon-class="itemIcon"
            :style="{ color: itemColor(detail.item) }"
          />
          <div class="mrt__head-meta">
            <div class="mrt__head-name">
              {{ detail.item.name }}
              <el-tag size="small" type="warning" effect="light">待审核</el-tag>
            </div>
            <div class="mrt__head-sub">
              {{ typeLabel }} · {{ detail.item.codeDisplay }} · 上架者
              @{{ detail.item.ownerCode || detail.preview?.author || '-' }}
            </div>
            <div v-if="detail.item.summary" class="mrt__head-summary">{{ detail.item.summary }}</div>
            <!-- 作者重提时的修改说明与上次驳回理由：审核者复核的第一眼上下文 -->
            <div v-if="detail.item.modifyNote" class="mrt__head-note">修改说明：{{ detail.item.modifyNote }}</div>
            <div v-if="detail.item.remark" class="mrt__head-note is-reject">上次驳回理由：{{ detail.item.remark }}</div>
          </div>
        </header>

        <!-- 非待审态提示（他人已审 / 物料被作者删除重提等竞态）：操作栏同步隐藏，只读看现场 -->
        <div v-if="detail.item.status && detail.item.status !== MARKET_STATUS.PENDING" class="mrt__stale">
          该物料已不在待审核状态（当前：{{ statusLabel(detail.item.status) }}），仅可查看。
        </div>

        <!-- 实时扫描结论条（阶段2）：三色计数 + 可展开命中明细 + 提交后变化提示 -->
        <section v-if="liveScan" class="mrt__block">
          <div class="mrt__scan-bar" :class="`is-${(liveScan.verdict || 'PASS').toLowerCase()}`">
            <span class="mrt__scan-verdict">{{ scanVerdictLabel }}</span>
            <span class="mrt__scan-count is-error">错误 {{ scanCounts.ERROR }}</span>
            <span class="mrt__scan-count is-warn">警告 {{ scanCounts.WARN }}</span>
            <span class="mrt__scan-count is-info">提示 {{ scanCounts.INFO }}</span>
            <span class="mrt__scan-ver">规则书 v{{ liveScan.rulebookVersion ?? '-' }}</span>
            <el-button link size="small" type="primary" @click="scanExpanded = !scanExpanded">
              {{ scanExpanded ? '收起明细' : '展开明细' }}
            </el-button>
          </div>
          <div v-if="detail.contentChanged" class="mrt__scan-changed">
            提交后源内容已发生变化，请以实时扫描结论为准。
            <template v-if="changedRuleIdsText">变化规则：{{ changedRuleIdsText }}</template>
          </div>
          <div v-if="scanExpanded" class="mrt__findings">
            <p v-if="!liveScan.findings?.length" class="mrt__empty">无命中项。</p>
            <ul v-else class="mrt__finding-list">
              <li
                v-for="f in liveScan.findings"
                :key="findingKey(f)"
                class="mrt__finding"
                :class="`is-${(f.severity || '').toLowerCase()}`"
              >
                <div class="mrt__finding-head">
                  <span class="mrt__finding-sev">{{ f.severity }}</span>
                  <span class="mrt__finding-rule">{{ f.ruleId }}</span>
                  <span class="mrt__finding-title">{{ f.title }}</span>
                  <span class="mrt__finding-target">{{ f.target }}</span>
                  <el-checkbox
                    v-if="f.severity !== 'ERROR'"
                    :model-value="fpList.includes(findingKey(f))"
                    size="small"
                    @change="(v: boolean) => toggleFp(findingKey(f), v)"
                  >
                    误报
                  </el-checkbox>
                </div>
                <div v-if="f.why" class="mrt__finding-why">{{ f.why }}</div>
                <div v-if="f.evidence" class="mrt__finding-evidence">{{ f.evidence }}</div>
              </li>
            </ul>
          </div>
        </section>

        <!-- 相较上次过审（阶段3）：摘要 + 节点增删改 + 脚本行数 + 新增依赖/能力 -->
        <section v-if="diff && diff.summary?.length" class="mrt__block">
          <h4 class="mrt__h">相较上次过审</h4>
          <ul class="mrt__diff-summary">
            <li v-for="(s, i) in diff.summary" :key="i">{{ s }}</li>
          </ul>
          <div v-if="diff.chainNodesAdded?.length || diff.chainNodesModified?.length || diff.chainNodesRemoved?.length" class="mrt__diff-tags">
            <span v-for="t in diff.chainNodesAdded" :key="'add-' + t" class="mrt__badge is-add">新增 {{ t }}</span>
            <span v-for="t in diff.chainNodesModified" :key="'mod-' + t" class="mrt__badge is-mod">修改 {{ t }}</span>
            <span v-for="t in diff.chainNodesRemoved" :key="'del-' + t" class="mrt__badge is-del">删除 {{ t }}</span>
          </div>
          <div v-if="diff.scriptChanged" class="mrt__diff-line">
            脚本行数：{{ diff.scriptLinesBefore ?? '-' }} → {{ diff.scriptLinesAfter ?? '-' }}
            <span v-if="diff.scriptLinesDelta != null">（{{ diff.scriptLinesDelta >= 0 ? '+' : '' }}{{ diff.scriptLinesDelta }}）</span>
          </div>
          <div v-if="diff.newDependencies?.length" class="mrt__diff-line">
            新增依赖：
            <span v-for="d in diff.newDependencies" :key="d" class="mrt__diff-chip">{{ d }}</span>
          </div>
          <div v-if="diff.newCapabilities?.length" class="mrt__diff-line is-danger">
            新增能力：
            <span v-for="c in diff.newCapabilities" :key="c" class="mrt__diff-chip is-danger">{{ c }}</span>
          </div>
        </section>

        <!-- 内容预览：CHAIN 画布节点清单 / COMPONENT 关键信息（自弹窗原样迁移） -->
        <section class="mrt__block">
          <template v-if="detail.item.resourceType === MARKET_RESOURCE_TYPE.CHAIN">
            <h4 class="mrt__h">
              画布结构预览
              <!-- 跳工作台画布 tab 看链路真身（宿主 openCanvas） -->
              <el-button
                v-if="detail.item.sourceId"
                class="mrt__view"
                size="small"
                text
                type="primary"
                @click="emitOpenSource(MARKET_RESOURCE_TYPE.CHAIN, detail.item.sourceId, null, detail.item.name)"
              >
                查看链路
              </el-button>
            </h4>
            <p v-if="!detail.preview?.nodes?.length" class="mrt__empty">
              源链已删除或画布为空，审核将无法通过（终审 gate 会拒绝）。
            </p>
            <ul v-else class="mrt__nodes">
              <li
                v-for="(n, i) in detail.preview!.nodes"
                :key="i"
                class="mrt__node"
                :class="{ 'is-structure': n.structure }"
              >
                <span class="mrt__node-type">{{ n.type ?? '未定义' }}</span>
                <span v-if="!n.structure" class="mrt__node-code">{{ n.code ?? n.name ?? '' }}</span>
                <span v-if="!n.structure && n.name && n.name !== n.code" class="mrt__node-name">
                  {{ n.name }}
                </span>
                <span v-if="n.structure" class="mrt__node-tag">结构</span>
              </li>
            </ul>
          </template>
          <template v-else-if="detail.item.resourceType === MARKET_RESOURCE_TYPE.CONNECTOR">
            <!-- 连接器审核「看得见」§2.3：查看（开连接器包查看 tab：清单+反编译预览），解盲审。
                 下载原包不在审核页上——收在包查看 tab 头部，看包只此一个入口 -->
            <h4 class="mrt__h">
              连接器关键信息
              <el-button
                v-if="canInspectConnector"
                class="mrt__view"
                size="small"
                text
                type="primary"
                @click="onInspectConnector"
              >
                查看
              </el-button>
            </h4>
            <ul class="mrt__kv">
              <li><span>上架者</span><b>{{ detail.preview?.author || detail.item.ownerCode || '-' }}</b></li>
              <li><span>类型</span><b class="mono">#{{ detail.preview?.code || '-' }}</b></li>
              <li><span>版本</span><b>v{{ detail.preview?.version || '-' }} (build {{ detail.preview?.buildNo ?? 0 }})</b></li>
              <li>
                <span>启用状态</span>
                <b>{{ connectorStatusText }}</b>
              </li>
            </ul>
            <p v-if="!canInspectConnector" class="mrt__empty">
              缺少类型或版本号，只能盲审；建议驳回补齐 manifest。
            </p>
          </template>
          <template v-else>
            <h4 class="mrt__h">
              物料关键信息
              <!-- 按源组件 code 跳工作台组件详情 tab（正本身份是 code） -->
              <el-button
                v-if="detail.preview?.code"
                class="mrt__view"
                size="small"
                text
                type="primary"
                @click="emitOpenSource(MARKET_RESOURCE_TYPE.COMPONENT, detail.item.sourceId!, detail.preview!.code!, detail.item.name)"
              >
                查看组件
              </el-button>
            </h4>
            <ul class="mrt__kv">
              <li><span>上架者</span><b>{{ detail.preview?.author || detail.item.ownerCode || '-' }}</b></li>
              <li><span>版本</span><b>{{ detail.preview?.version || '-' }}</b></li>
              <li><span>脚本语言</span><b>{{ detail.preview?.scriptLang || '-' }}</b></li>
              <li><span>描述</span><b>{{ detail.preview?.description || '-' }}</b></li>
            </ul>
          </template>
        </section>

        <!-- 闭包依赖状态树 -->
        <section class="mrt__block">
          <h4 class="mrt__h">依赖上架状态</h4>
          <p v-if="!detail.dependencies?.length" class="mrt__empty">
            无依赖（组件物料或独立链路）。
          </p>
          <!-- 引用层级树（闭包联审：后端先序展开+depth，前端组装 el-tree 默认全展开；行内容与按钮同原扁平列表） -->
          <el-tree
            v-else
            class="mrt__deps-tree"
            :data="depTree"
            node-key="_key"
            :props="{ label: 'name', children: 'children' }"
            default-expand-all
            :expand-on-click-node="false"
            :highlight-current="false"
          >
            <template #default="{ data: d }">
              <span class="mrt__dep">
                <span class="mrt__dep-type">{{ d.resourceType === MARKET_RESOURCE_TYPE.CHAIN ? '链' : '组件' }}</span>
                <span class="mrt__dep-name">{{ d.name }}</span>
                <span v-if="isNewDep(d)" class="mrt__badge is-add">新增</span>
                <span class="mrt__dep-status" :class="`is-${(d.marketStatus || 'none').toLowerCase()}`">
                  {{ statusLabel(d.marketStatus) }}
                </span>
                <span v-if="d.remark" class="mrt__dep-remark">（{{ d.remark }}）</span>
                <!-- 依赖项同跳工作台 tab（链按 sourceId 开画布、组件按 code 开详情；悬空引用无 id 不显示）。
                     点开即记入已查看集合（非 ONLINE 依赖未查看，通过时弹知情确认） -->
                <el-button
                  v-if="depViewable(d)"
                  class="mrt__view"
                  size="small"
                  text
                  type="primary"
                  @click="onViewDep(d)"
                >
                  查看
                </el-button>
                <!-- 闭包联审（2026-10-24）：依赖单据 PENDING 且非自审且前置清空（blockedBy 空）时行内就地审，
                     审完刷新本详情与待审核冒泡；前置未清时锁按钮只留「需先通过」提示，一层一层审 -->
                <template v-if="depReviewable(d)">
                  <DbConfirmBubble
                    :title="depViewed(d) ? '' : '依赖未查看'"
                    :content="depApproveContent(d)"
                    :confirm-text="depViewed(d) ? '通过' : '确认通过'"
                    @confirm="onApproveDep(d)"
                  >
                    <el-button size="small" text type="success" :loading="actingDepKey === depKey(d)">
                      通过
                    </el-button>
                  </DbConfirmBubble>
                  <el-button
                    size="small"
                    text
                    type="danger"
                    :loading="actingDepKey === depKey(d)"
                    @click="onRejectDep(d)"
                  >
                    驳回
                  </el-button>
                </template>
              </span>
            </template>
          </el-tree>
        </section>

        <!-- 审核记录（阶段3）：轮次 + 结论 + 自动通过标识 -->
        <section v-if="detail.rounds?.length" class="mrt__block">
          <h4 class="mrt__h">审核记录</h4>
          <ul class="mrt__rounds">
            <li v-for="r in detail.rounds" :key="r.roundNo" class="mrt__round">
              <span class="mrt__round-no">第 {{ r.roundNo }} 轮</span>
              <el-tag v-if="r.approveMode === 'AUTO'" size="small" type="success" effect="light">自动通过</el-tag>
              <span class="mrt__round-decision">{{ roundDecisionLabel(r.decision) }}</span>
              <span v-if="r.scanVerdict" class="mrt__round-meta">扫描 {{ r.scanVerdict }}</span>
              <span v-if="r.reviewTime || r.createTime" class="mrt__round-meta">{{ r.reviewTime || r.createTime }}</span>
              <span v-if="r.reason" class="mrt__round-reason">理由：{{ r.reason }}</span>
            </li>
          </ul>
        </section>
      </div>
      <el-empty v-else-if="!loading" description="物料不存在或已删除" :image-size="80" />
    </div>

    <!-- 操作栏钉底部：通过 / 驳回就地完成；禁自审；非待审态只读；
         闭包联审：依赖未全 ONLINE 时锁主链审核按钮（倒逼先就地审依赖，与依赖行 blockedBy 锁同模式） -->
    <footer v-if="detail?.item" class="mrt__ops">
      <span v-if="isSelf" class="mrt__self">禁自审</span>
      <template v-else-if="detail.item.status === MARKET_STATUS.PENDING">
        <span v-if="!depsAllOnline" class="mrt__ops-hint">
          还有 {{ depsBlockingCount }} 项依赖未过审
        </span>
        <template v-else>
          <span class="mrt__ops-hint">
            <template v-if="hasError">存在扫描错误项，请驳回并退回修改。</template>
            <template v-else-if="hasWarn && !ackWarn">存在扫描提醒项，请先勾选「已查看扫描提醒」。</template>
            <template v-else>通过后立即上架，驳回需填写理由。</template>
          </span>
          <el-checkbox v-if="hasWarn && !hasError" v-model="ackWarn" class="mrt__ack">已查看扫描提醒</el-checkbox>
          <DbConfirmBubble
            :title="unviewedDeps.length ? '依赖未查看' : ''"
            :content="approveContent"
            :confirm-text="unviewedDeps.length ? '确认通过' : '通过'"
            @confirm="onApprove"
          >
            <el-button type="primary" :loading="acting" :disabled="hasError || (hasWarn && !ackWarn)">通过</el-button>
          </DbConfirmBubble>
          <el-button type="danger" plain :loading="acting" @click="onReject">驳回</el-button>
        </template>
      </template>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import DbConfirmBubble from '@/views/databus/components/DbConfirmBubble.vue';
import { useUserStore } from '@/store/modules/user';
import type {
  MarketItemStatus,
  MarketResourceType,
  MarketReviewDependency,
  MarketReviewDetailVo,
  ScanFinding
} from '@/api/databus/market/types';
import { MARKET_RESOURCE_TYPE, MARKET_STATUS } from '@/constants/databus';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import { useMarketData } from './useMarketData';
import { itemColor, itemIcon as itemIconOf, resourceTypeMeta } from './marketDisplay';
import { usePaneRefresh } from '../composables/usePaneRefresh';

defineOptions({ name: 'MarketReviewPane' });

useLucideSubset();

const props = defineProps<{
  /** 受审物料主键（tab 持久化的字符串，防雪花 id 精度丢失） */
  itemId: string;
  /** 宿主刷新令牌：他处审核/依赖状态变化后自增 */
  refreshToken?: number;
}>();

const emit = defineEmits<{
  /** 「查看」跳工作台 tab：链按 sourceId 开画布、组件按 code 开详情（宿主分发） */
  (e: 'open-source', resourceType: MarketResourceType, sourceId: string | number, code: string | null, title: string): void;
  /** 审核完成（通过或驳回成功）：宿主关本 tab 并刷新市场 pane 待审核冒泡 */
  (e: 'reviewed'): void;
  /** 依赖单据就地审完（闭包联审）：本 tab 不关，宿主只刷新市场 pane 待审核冒泡 */
  (e: 'dep-reviewed'): void;
  /** 连接器行「查看」：打开连接器包查看 tab（kind connector-package，同 type+version 单例） */
  (e: 'open-connector-package', type: string, version: string): void;
}>();

const market = useMarketData();

const detail = ref<MarketReviewDetailVo | null>(null);
const loading = ref(false);
/** 审核动作进行中（通过/驳回按钮共用 loading，防双击重复提交） */
const acting = ref(false);
/** 依赖行内审核进行中（按 depKey 粒度，防双击；闭包联审） */
const actingDepKey = ref<string>();

/** 拉取/重拉审核详情（依赖就地审完后刷新依赖状态树） */
async function reloadDetail() {
  detail.value = (await market.reviewDetail(props.itemId)) ?? null;
  // 重新扫描后旧勾选作废：WARN 需重新确认，误报按最新命中重标
  ackWarn.value = false;
  fpList.value = [];
}

/* ---------------- 扫描结论 / 变化提示 / 误报 / diff（阶段2+3） ---------------- */

const scanExpanded = ref(false);
/** WARN 确认勾选：未勾选禁止通过 */
const ackWarn = ref(false);
/** 被标记误报的命中键（ruleId@target） */
const fpList = ref<string[]>([]);

const liveScan = computed(() => detail.value?.liveScan ?? null);

const scanCounts = computed(() => {
  const counts = { ERROR: 0, WARN: 0, INFO: 0 };
  for (const f of liveScan.value?.findings ?? []) {
    if (f.severity === 'ERROR') {
      counts.ERROR += 1;
    } else if (f.severity === 'WARN') {
      counts.WARN += 1;
    } else if (f.severity === 'INFO') {
      counts.INFO += 1;
    }
  }
  return counts;
});

const hasWarn = computed(() => scanCounts.value.WARN > 0);

const hasError = computed(() => scanCounts.value.ERROR > 0);

const scanVerdictLabel = computed(() => {
  const verdict = liveScan.value?.verdict ?? 'PASS';
  return (
    ({ PASS: '扫描通过', WARN: '有扫描提醒', ERROR: '存在扫描错误' } as Record<string, string>)[verdict] ??
    verdict
  );
});

const changedRuleIdsText = computed(() => (detail.value?.changedRuleIds ?? []).join('、'));

const diff = computed(() => detail.value?.diff ?? null);

function findingKey(f: ScanFinding): string {
  return `${f.ruleId}@${f.target ?? ''}`;
}

function toggleFp(key: string, checked: boolean) {
  if (checked) {
    if (!fpList.value.includes(key)) {
      fpList.value.push(key);
    }
  } else {
    fpList.value = fpList.value.filter((k) => k !== key);
  }
}

function isNewDep(d: MarketReviewDependency): boolean {
  return (diff.value?.newDependencies ?? []).includes(`${d.resourceType}:${d.code}`);
}

function roundDecisionLabel(decision?: string): string {
  return (
    ({ PENDING: '待审', APPROVED: '已通过', REJECTED: '已驳回' } as Record<string, string>)[decision ?? ''] ??
    decision ??
    '-'
  );
}

onMounted(async () => {
  loading.value = true;
  try {
    /* market.reviewDetail 已返回业务 Vo（useMarketData 内做过 axios 解构），再解构 .data 会得 undefined（曾致弹窗空白） */
    await reloadDetail();
  } catch {
    detail.value = null; // 拦截器已提示；空态展示
  } finally {
    loading.value = false;
  }
});

// 令牌刷新：静默重拉审核详情（不显示整页 loading，依赖状态树就地更新）
usePaneRefresh(props, async () => {
  try {
    await reloadDetail();
  } catch {
    // 拦截器已提示；保留现有内容，避免刷新把已展示的详情打成空态
  }
}, { immediate: false });

/* ---------------- 禁自审（decisions §七-7.1，与待审核列表行同口径） ---------------- */
const userStore = useUserStore();
const currentUserId = computed(() => userStore.userId);
const isSelf = computed(() => detail.value?.item?.ownerId === currentUserId.value);

/* ---------------- 展示辅助（自弹窗原样迁移） ---------------- */

const itemIcon = computed(() => (detail.value?.item ? itemIconOf(detail.value.item) : 'lucide:box'));

const typeLabel = computed(() => resourceTypeMeta(detail.value?.item?.resourceType).label);

/* ---------------- 连接器审核「看得见」（§2.3）：查看包 ---------------- */

/** 连接器类型键（preview.code 在 CONNECTOR 分支＝def 行 type） */
function connectorTypeOf(): string | null {
  return detail.value?.preview?.code ?? null;
}

/** 连接器包版本号 */
function connectorVersionOf(): string | null {
  return detail.value?.preview?.version ?? null;
}

/** 能否查看包（类型与版本都齐才有包可定位；缺失走盲审提示） */
const canInspectConnector = computed(() => Boolean(connectorTypeOf() && connectorVersionOf()));

function onInspectConnector(): void {
  const t = connectorTypeOf();
  const v = connectorVersionOf();
  if (!t || !v) {
    ElMessage.warning('缺类型编码或版本号，无法查看包');
    return;
  }
  emit('open-connector-package', t, v);
}

/* ---------------- 连接器启停（通过审核的前提） ---------------- */

/** 连接器启用状态文案（def.status） */
const CONNECTOR_STATUS_TEXT: Record<string, string> = {
  PENDING: '待启用',
  ENABLED: '已启用',
  DISABLED: '已停用',
  DEPRECATED: '已废弃'
};

const connectorStatusText = computed(
  () => CONNECTOR_STATUS_TEXT[detail.value?.preview?.connectorStatus ?? ''] ?? '-'
);

/** 依赖市场状态展示标签（null/未上架 → 未上架） */
function statusLabel(status?: MarketItemStatus | null): string {
  if (!status) {
    return '未上架';
  }
  return (
    {
      ONLINE: '已上架',
      PENDING: '待审',
      REJECTED: '已驳回',
      OFFLINE: '已下架'
    } as Record<string, string>
  )[status] ?? status;
}

/** 依赖项「查看」按钮可见性（链需 sourceId、组件需 code；悬空引用缺实体不可跳） */
function depViewable(d: MarketReviewDependency): boolean {
  if (d.resourceType === MARKET_RESOURCE_TYPE.CHAIN) {
    return d.sourceId != null;
  }
  return Boolean(d.code);
}

/** 「查看」上抛宿主开工作台 tab（审核者不隔玻璃审货） */
function emitOpenSource(
  resourceType: MarketResourceType,
  sourceId: string | number,
  code: string | null,
  title: string
) {
  emit('open-source', resourceType, sourceId, code, title);
}

/* ---------------- 依赖未查看知情确认 ---------------- */

/** 会话内已查看的依赖 key：tab 内一物一实例，key 只需依赖身份（源 id，悬空退化编码）。
 *  组件实例随 tab 存活（v-show 保活），刷新丢失＝只多弹一次确认，行为安全方向 */
const viewedDepKeys = ref(new Set<string>());

function depKey(d: MarketReviewDependency): string {
  return `${d.resourceType}:${d.sourceId ?? d.code}`;
}

/** el-tree 节点（扁平先序列表 + depth 组装；_key 复用 depKey 口径供 node-key） */
interface DepTreeNode extends MarketReviewDependency {
  _key: string;
  children?: DepTreeNode[];
}

/**
 * 扁平先序列表 → 树（depth 父栈法：depth=d 的节点挂在栈顶最近一个 depth=d-1 节点下；
 * 后端已按引用树先序排好序，这里只做结构还原，不重排顺序）
 */
const depTree = computed<DepTreeNode[]>(() => {
  const roots: DepTreeNode[] = [];
  const stack: DepTreeNode[] = [];
  for (const d of detail.value?.dependencies ?? []) {
    const node: DepTreeNode = { ...d, _key: depKey(d) };
    const depth = d.depth ?? 1;
    while (stack.length >= depth) {
      stack.pop();
    }
    if (stack.length) {
      (stack[stack.length - 1].children ??= []).push(node);
    } else {
      roots.push(node);
    }
    stack.push(node);
  }
  return roots;
});

/** 依赖「查看」：记入已查看集合再跳工作台 tab（主体按钮不走此路径，主体不参与依赖确认） */
function onViewDep(d: MarketReviewDependency) {
  viewedDepKeys.value.add(depKey(d));
  emitOpenSource(d.resourceType!, d.sourceId!, d.code ?? null, d.name ?? '');
}

/** 主链审核按钮锁（闭包联审）：闭包依赖全 ONLINE 才解锁——倒逼审核者先就地审依赖；
 *  组件物料无依赖（空列表）天然解锁。口径与终审 gate 一致：未上架/悬空引用（marketStatus 空）同样挡 */
const depsAllOnline = computed(() => {
  const deps = detail.value?.dependencies;
  return !deps?.length || deps.every((d) => d.marketStatus === MARKET_STATUS.ONLINE);
});

/** 未 ONLINE 依赖计数（锁定提示里的进度数字） */
const depsBlockingCount = computed(
  () => (detail.value?.dependencies ?? []).filter((d) => d.marketStatus !== MARKET_STATUS.ONLINE).length
);

/* ---------------- 闭包联审（2026-10-24）：依赖单据行内就地审 ---------------- */

/** 依赖行审核按钮可见性：有单据且 PENDING 且非自审（禁自审同主体口径，§七-7.1），
 *  且前置已清空（blockedBy 非空=闭包内还有未 ONLINE 成员，锁按钮只留提示——
 *  一层一层审：叶子清了父亲才解锁，不再靠 gate 报错试错） */
function depReviewable(d: MarketReviewDependency): boolean {
  return (
    d.marketStatus === MARKET_STATUS.PENDING &&
    d.marketItemId != null &&
    d.ownerId !== currentUserId.value &&
    !d.blockedBy?.length
  );
}

/** 依赖是否已在本次会话点开看过（未查看过的通过要先知情） */
function depViewed(d: MarketReviewDependency): boolean {
  return viewedDepKeys.value.has(depKey(d));
}

/** 依赖就地通过的气泡文案：未查看先告知，查看过走普通确认 */
function depApproveContent(d: MarketReviewDependency): string {
  return depViewed(d)
    ? `通过「${d.name}」？`
    : `「${d.name}」尚未查看，确认通过？`;
}

/** 依赖就地通过：未「查看」过的气泡先告知知情，查看过走普通确认；
 *  审完刷新本详情（依赖状态树变 ONLINE）并通知宿主刷待审核冒泡，本 tab 不关 */
async function onApproveDep(d: MarketReviewDependency) {
  if (actingDepKey.value) {
    return;
  }
  actingDepKey.value = depKey(d);
  try {
    await market.review(d.marketItemId!, { approved: true });
    ElMessage.success(`依赖「${d.name}」已通过`);
    await reloadDetail();
    emit('dep-reviewed');
  } catch {
    /* 拦截器已提示 */
  } finally {
    actingDepKey.value = undefined;
  }
}

/** 依赖就地驳回：必填理由（写该依赖单据的 remark），审完同通过路径刷新 */
async function onRejectDep(d: MarketReviewDependency) {
  if (actingDepKey.value) {
    return;
  }
  let reason = '';
  try {
    const res = await ElMessageBox.prompt(`驳回依赖「${d.name}」，请填写驳回理由：`, '驳回上架', {
      confirmButtonText: '驳回',
      cancelButtonText: '取消',
      inputType: 'textarea',
      inputPlaceholder: '必填：说明驳回原因，便于作者修改',
      inputValidator: (v: string) => (v && v.trim() ? true : '请填写驳回理由')
    });
    reason = String(res.value ?? '').trim();
  } catch {
    return; // 用户取消
  }
  actingDepKey.value = depKey(d);
  try {
    await market.review(d.marketItemId!, { approved: false, reason });
    ElMessage.success(`依赖「${d.name}」已驳回`);
    await reloadDetail();
    emit('dep-reviewed');
  } catch {
    /* 拦截器已提示 */
  } finally {
    actingDepKey.value = undefined;
  }
}

/** 非 ONLINE 且未查看过的依赖（通过前知情确认的计数对象） */
const unviewedDeps = computed(() =>
  (detail.value?.dependencies ?? []).filter(
    (d) => d.marketStatus !== MARKET_STATUS.ONLINE && !viewedDepKeys.value.has(depKey(d))
  )
);

/** 主链通过气泡文案：有未查看依赖先告知数量，否则普通确认 */
const approveContent = computed(() => {
  const n = unviewedDeps.value.length;
  return n
    ? `有 ${n} 个依赖未查看，确认通过？`
    : `通过「${detail.value?.item?.name ?? ''}」？`;
});

/** 通过：直接上线。非 ONLINE 依赖（ONLINE 豁免，各有审核单背书）有未点开看的先气泡告知；
 *  全看过或无依赖走普通确认。依赖树即本 tab 已加载的详情（审核动作在 tab 内，树就是审核现场），
 *  详情缺失（拉取失败）退化为普通确认——真未上线依赖仍被终审 gate 拒，兜底安全。
 *  查看清单留痕跟嵌套审核交互分期一起做，本期未动。 */
async function onApprove() {
  const item = detail.value?.item;
  if (!item || acting.value) {
    return;
  }
  acting.value = true;
  try {
    await market.review(item.id, {
      approved: true,
      ackWarnings: ackWarn.value,
      falsePositiveKeys: [...fpList.value]
    });
    ElMessage.success('已通过');
    emit('reviewed');
  } catch {
    /* 拦截器已提示 */
  } finally {
    acting.value = false;
  }
}

/** 驳回：必填理由（写入 remark） */
async function onReject() {
  const item = detail.value?.item;
  if (!item || acting.value) {
    return;
  }
  let reason = '';
  try {
    const res = await ElMessageBox.prompt(`驳回「${item.name}」，请填写驳回理由：`, '驳回上架', {
      confirmButtonText: '驳回',
      cancelButtonText: '取消',
      inputType: 'textarea',
      inputPlaceholder: '必填：说明驳回原因，便于作者修改',
      inputValidator: (v: string) => (v && v.trim() ? true : '请填写驳回理由')
    });
    reason = String(res.value ?? '').trim();
  } catch {
    return; // 用户取消
  }
  acting.value = true;
  try {
    await market.review(item.id, {
      approved: false,
      reason,
      falsePositiveKeys: [...fpList.value]
    });
    ElMessage.success('已驳回');
    emit('reviewed');
  } catch {
    /* 拦截器已提示 */
  } finally {
    acting.value = false;
  }
}
</script>

<style lang="scss" scoped>
/* 样式自审核详情弹窗（.mkt-detail）平移：弹窗 max-height 滚动改为整 tab 滚动 */
.mrt {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* 透明：底色由工作台面板 .ws-panel 统一铺，pane 自身透明（decisions.md §十六） */
  background: transparent;
}

.mrt__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 20px;
}

/* 内容限宽居中：审核以读为主，过宽行长伤可读性 */
.mrt__inner {
  max-width: 860px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.mrt__head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.mrt__head-icon {
  flex-shrink: 0;
  font-size: 26px;
  margin-top: 2px;
}

.mrt__head-meta {
  min-width: 0;
  flex: 1;
}

.mrt__head-name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.mrt__head-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.mrt__head-summary {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
}

.mrt__head-note {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-color-warning);

  &.is-reject {
    color: var(--el-color-danger);
  }
}

/* 非待审态提示（竞态兜底）：操作栏同步隐藏，只读看现场 */
.mrt__stale {
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);
}

.mrt__block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* —— 扫描结论条（阶段2） —— */
.mrt__scan-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  background: var(--el-fill-color-light, #f5f7fa);

  &.is-error {
    background: var(--el-color-danger-light-9);
  }

  &.is-warn {
    background: var(--el-color-warning-light-9);
  }

  &.is-pass {
    background: var(--el-color-success-light-9);
  }
}

.mrt__scan-verdict {
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.mrt__scan-count {
  &.is-error {
    color: var(--el-color-danger);
  }

  &.is-warn {
    color: var(--el-color-warning);
  }

  &.is-info {
    color: var(--el-color-info);
  }
}

.mrt__scan-ver {
  color: var(--el-text-color-secondary);
}

.mrt__scan-changed {
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);
}

.mrt__findings {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mrt__finding-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mrt__finding {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 12px;
  background: var(--el-fill-color-light, #f5f7fa);
  border-left: 3px solid var(--el-color-info);

  &.is-error {
    border-left-color: var(--el-color-danger);
  }

  &.is-warn {
    border-left-color: var(--el-color-warning);
  }
}

.mrt__finding-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.mrt__finding-sev {
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.mrt__finding-rule {
  font-family: var(--el-font-family-mono, monospace);
  color: var(--el-color-primary);
}

.mrt__finding-title {
  color: var(--el-text-color-primary);
}

.mrt__finding-target {
  color: var(--el-text-color-secondary);
}

.mrt__finding-why {
  color: var(--el-text-color-secondary);
  line-height: 1.5;
}

.mrt__finding-evidence {
  font-family: var(--el-font-family-mono, monospace);
  color: var(--el-text-color-regular);
  word-break: break-all;
}

/* —— 相较上次过审（阶段3） —— */
.mrt__diff-summary {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--el-text-color-regular);
}

.mrt__diff-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mrt__diff-line {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-regular);

  &.is-danger {
    color: var(--el-color-danger);
  }
}

.mrt__diff-chip {
  display: inline-block;
  margin: 0 4px 2px 0;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--el-fill-color-light, #f5f7fa);
  color: var(--el-text-color-primary);

  &.is-danger {
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }
}

.mrt__badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  font-size: 11px;
  border-radius: 4px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-light, #f5f7fa);

  &.is-add {
    color: var(--el-color-success);
    background: var(--el-color-success-light-9);
  }

  &.is-mod {
    color: var(--el-color-warning);
    background: var(--el-color-warning-light-9);
  }

  &.is-del {
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }
}

/* —— 审核记录（阶段3：自动通过标识） —— */
.mrt__rounds {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mrt__round {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  background: var(--el-fill-color-light, #f5f7fa);
}

.mrt__round-no {
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.mrt__round-decision {
  color: var(--el-text-color-regular);
}

.mrt__round-meta {
  color: var(--el-text-color-secondary);
}

.mrt__round-reason {
  color: var(--el-color-danger);
}

.mrt__ack {
  margin-right: 4px;
}

.mrt__h {
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  padding-bottom: 6px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

/* 「查看」跳工作台 tab 按钮：标题行右侧小字按钮 */
.mrt__view {
  font-size: 12px;
  font-weight: 400;
}

.mrt__empty {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

/* —— 画布节点清单（CHAIN） —— */
.mrt__nodes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mrt__node {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 6px;
  background: var(--el-fill-color-light, #f5f7fa);
  font-size: 12px;

  &.is-structure {
    background: var(--el-color-primary-light-9);
  }
}

.mrt__node-type {
  font-weight: 600;
  color: var(--el-text-color-primary);
  min-width: 64px;
}

.mrt__node-code {
  font-family: var(--el-font-family-mono, monospace);
  color: var(--el-color-primary);
}

.mrt__node-name {
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mrt__node-tag {
  font-size: 11px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  padding: 0 6px;
  border-radius: 4px;
}

/* —— 关键信息键值列表（COMPONENT / CONNECTOR 共用） —— */
.mrt__kv {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;

  li {
    display: flex;
    gap: 12px;

    span {
      flex-shrink: 0;
      width: 72px;
      color: var(--el-text-color-secondary);
    }

    b {
      font-weight: 500;
      color: var(--el-text-color-primary);
      word-break: break-all;

      /* 类型编码等等宽渲染，与连接器包查看 tab 口径一致 */
      &.mono {
        font-family: var(--el-font-family-mono, monospace);
      }
    }
  }
}

/* —— 闭包依赖状态树 —— */
.mrt__deps-tree {
  background: transparent;
}

.mrt__deps-tree :deep(.el-tree-node__content) {
  height: auto;
  padding: 2px 0;
}

.mrt__deps-tree :deep(.el-tree-node__content:hover) {
  background: transparent;
}

.mrt__dep {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 6px;
  background: var(--el-fill-color-light, #f5f7fa);
  font-size: 12px;
  /* 行高归一：行内文本盒紧凑，杜绝继承行高导致徽标/按钮视觉中线错开 */
  line-height: 1;
}

.mrt__dep-type {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  height: 18px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  background: var(--el-bg-color);
  padding: 0 6px;
  border-radius: 4px;
}

.mrt__dep-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.mrt__dep-status {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  height: 18px;
  font-size: 11px;
  padding: 0 8px;
  border-radius: 999px;

  &.is-online {
    color: var(--el-color-success);
    background: var(--el-color-success-light-9);
  }

  &.is-pending {
    color: var(--el-color-warning);
    background: var(--el-color-warning-light-9);
  }

  &.is-rejected {
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }

  &.is-none {
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light, #f5f7fa);
  }
}

.mrt__dep-remark {
  flex-shrink: 0;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-secondary);
}

/* —— 操作栏钉 tab 底部（通过/驳回就地完成） —— */
.mrt__ops {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 12px 20px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color, #fff);
}

.mrt__ops-hint {
  margin-right: auto;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.mrt__self {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-light, #f5f7fa);
  padding: 2px 10px;
  border-radius: 999px;
}
</style>
