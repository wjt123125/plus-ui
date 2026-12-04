<!--
  连接管理 pane（列表 + 对象两视图，2026-10-20 管理页 tab 化，databus-workspace-tabs.md §10 步骤2）。
  同一组件既是工作台 connection-list / connection-form tab 的内容，也是路由瘦壳（connection/index.vue）
  的内核，故：
    - embedded=true（路由页宿主）：列表↔对象由 pane 内部 activeFormId 切换，取消/保存回列表
    - embedded=false（工作台 tab 宿主）：formId prop 决定对象视图；列表点击/新建统一 emit('open') 开新 tab
  红线：无路由依赖、不 import Layout、不自行 router.push；动作一律 emit 上抛。
  列表视图整体平移自原 connection/index.vue，布局已统一为 databus 行列表基元（.db-list--framed + .db-row）；
  限宽居中骨架统一用全局 .db-pane-inner（2026-10-31 收敛，勿再自写 max-width）。
-->
<template>
  <div class="conn-pane">
    <div v-if="objectId !== undefined" class="conn-pane__form db-pane-gutter">
      <ConnectionFormBody
        :connection-id="objectId"
        :refresh-token="refreshToken"
        @saved="onObjectSaved"
        @cancel="onObjectCancel"
        @dirty-change="(d) => emit('dirty-change', d)"
      />
    </div>

    <div v-else v-loading="loading" class="conn-list">
      <div class="conn-list__scroll">
        <div class="db-pane-inner">
          <!-- 顶部标题栏 -->
          <div class="page-header">
            <div class="page-title-wrap">
              <h2 class="page-title">连接管理</h2>
              <p class="page-subtitle">共 {{ total }} 个连接实例</p>
            </div>
            <button v-hasPermi="['databus:connection:add']" class="add-btn db-float" @click="handleAdd">
              <el-icon><Plus /></el-icon>
              <span>新增连接</span>
            </button>
          </div>

          <!-- 搜索框 -->
          <div class="search-form">
            <div class="search-input-wrapper">
              <el-icon class="search-input-icon"><Search /></el-icon>
              <el-input
                v-model="queryParams.connectionName"
                class="search-input"
                placeholder="搜索连接名称..."
                clearable
                @keyup.enter="handleQuery"
                @clear="handleQuery"
              />
              <button type="button" class="search-submit-btn" @click="handleQuery">搜索</button>
            </div>
          </div>

          <!-- 类型筛选：统一走 DbSeg（全局 .db-seg 轨道 + 滑动滑块） -->
          <div class="filter-bar">
            <DbSeg
              :options="typeOptions"
              :model-value="queryParams.connectorType"
              @change="(v) => changeConnectorType(String(v))"
            />
          </div>

          <!-- 状态筛选 -->
          <DbSeg
            :options="ENABLED_OPTIONS"
            :model-value="queryParams.enabled"
            @change="(v) => changeEnabled(String(v))"
          />

          <!-- 连接列表：框与 16px 留白由 .db-list--framed 提供，行布局与浮起由 .db-row / .db-float 提供
               （见 _primitives.scss），本页不再自写卡片外观。
               行点击＝编辑，沿用原卡片整卡点击的语义；行上只留最高频的启用开关，
               测试/编辑/删除统一收进「更多」——与物料治理同一套动作收纳方式。 -->
          <ul v-if="connectionList.length > 0" class="db-list db-list--framed">
            <li
              v-for="row in connectionList"
              :key="row.id"
              class="db-row db-float is-clickable"
              @click="handleUpdate(row)"
            >
              <span
                class="db-row__icon"
                :class="isBrandIcon(row) ? 'db-brand-icon' : 'conn-tile'"
                :style="{ '--conn-tint': connectorTint(row.connectorType) }"
              >
                <SvgIcon :icon-class="connectorIcon(row)" />
              </span>
              <div class="db-row__meta">
                <div class="db-row__line">
                  <span class="db-row__name">{{ row.connectionName }}</span>
                  <span class="db-row__code db-mono conn-code">#{{ row.connectionId }}</span>
                  <button class="copy-id-btn" title="复制连接ID" @click.stop="copyConnectionId(row)">
                    <el-icon><CopyDocument /></el-icon>
                  </button>
                </div>
                <!-- 元信息只留类型：连接器零内置之后平台不认识任何具体字段，
                     原先平铺的 endpoint/accessKey/超时/重试都是 bpmHttp 专属，不在行上出现。
                     类型只渲染一次：标签与原文相同（未装载）时不再重复画 tag；版本挂在同一个胶囊里。
                     第二行常态折叠（不占位），行内容因此纵向居中；hover 时才展开显示。 -->
                <div class="conn-meta">
                  <span class="conn-badge">{{ typeLabel(row) }}</span>
                  <el-tag v-if="showRawType(row)" size="small" effect="plain" type="info">
                    {{ row.connectorType }}
                  </el-tag>
                </div>
              </div>
              <!-- 启用开关是最高频的状态操作，必须留在行上，不藏进菜单 -->
              <div class="db-row__aside conn-switch" @click.stop>
                <span
                  class="status-dot"
                  :class="statusDotClass(row)"
                  :title="row.enabled === FLAG.YES ? '已启用' : '已禁用'"
                />
                <el-switch
                  v-model="row.enabled"
                  :active-value="FLAG.YES"
                  :inactive-value="FLAG.NO"
                  size="small"
                  :loading="togglingId === row.id"
                  @click.stop
                  @change="() => toggleEnabled(row)"
                />
              </div>
              <div class="db-row__ops" @click.stop>
                <el-dropdown
                  trigger="click"
                  placement="bottom-end"
                  popper-class="db-menu-popper"
                  @command="(cmd: string) => handleMoreCommand(cmd, row)"
                >
                  <el-button size="small" text class="db-row__more" aria-label="更多操作">
                    <!-- 实心竖排三点：直接内联 SVG，不吃图标字体/子集 -->
                    <svg class="db-row__dots" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                      <circle cx="12" cy="5" r="2.4" fill="currentColor" />
                      <circle cx="12" cy="12" r="2.4" fill="currentColor" />
                      <circle cx="12" cy="19" r="2.4" fill="currentColor" />
                    </svg>
                  </el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <!-- 连接器本身不健康（缺驱动 / 未装载 / 未启用）时测试必然失败：
                           直接禁用并把原因挂在 hover 上，比让人点一下再吃一个后端异常强（§4.2.1） -->
                      <el-dropdown-item
                        v-hasPermi="['databus:connection:test']"
                        class="db-menu-item is-success"
                        command="test"
                        :disabled="testingId === row.id || !!testBlockReason(row)"
                        :title="testBlockReason(row)"
                      >
                        <el-icon><Connection /></el-icon>
                        <span>{{ testingId === row.id ? '测试中…' : '测试' }}</span>
                      </el-dropdown-item>
                      <el-dropdown-item
                        v-hasPermi="['databus:connection:edit']"
                        class="db-menu-item is-primary"
                        command="edit"
                      >
                        <el-icon><Edit /></el-icon><span>编辑</span>
                      </el-dropdown-item>
                      <!-- 破坏性动作就地确认：气泡挂在菜单项上，需阻止菜单项自带的收起
                           （@click.prevent 让 el-dropdown-item 不关菜单），确认/取消后点外部自然收起 -->
                      <el-dropdown-item
                        v-hasPermi="['databus:connection:remove']"
                        class="db-menu-item is-danger"
                        @click.prevent
                      >
                        <DbConfirmBubble
                          title="删除连接"
                          :content="`删除连接「${row.connectionName}」后不可恢复。`"
                          confirm-text="删除"
                          danger
                          @confirm="handleDelete(row)"
                        >
                          <span class="db-menu-trigger">
                            <el-icon><Delete /></el-icon><span>删除</span>
                          </span>
                        </DbConfirmBubble>
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </li>
          </ul>
          <el-empty v-else-if="!loading" description="暂无连接数据" />

          <pagination
            v-show="total > 0"
            v-model:page="queryParams.pageNum"
            v-model:limit="queryParams.pageSize"
            :total="total"
            @pagination="getList"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts" name="ConnectionPane">
import { Plus, Search, Edit, Delete, CopyDocument, Connection } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import {
  delConnection,
  listConnection,
  testConnection,
  testResultMessage,
  updateConnection
} from '@/api/databus/connection';
import type {
  DatabusConnectionBo,
  DatabusConnectionQuery,
  DatabusConnectionVo
} from '@/api/databus/connection/types';
import { useLoading } from '@/hooks/async/useLoading';
import modal from '@/plugins/modal';
import ConnectionFormBody from './ConnectionFormBody.vue';
import { findMissingRequired } from './connectionSchema';
import { useConnectorOptions, DEFAULT_CONNECTION_ICON } from './useConnectorOptions';
import DbSeg from '@/views/databus/workspace/components/DbSeg.vue';
import DbConfirmBubble from '@/views/databus/components/DbConfirmBubble.vue';
import { versionLabel } from '../market/marketDisplay';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import { isBrandIconName } from '@/views/databus/workbench/composables/useBrandIcons';
import type { ConnectionSaved } from '../workbench.types';
import { FLAG } from '@/constants/databus';

const props = defineProps<{
  /** 对象视图主键（'new' 新建）；embedded 时忽略，改由内部状态驱动 */
  formId?: number | 'new';
  /** true：路由瘦壳宿主，列表↔对象内部切换；false：工作台 tab 宿主，点击开新 tab */
  embedded?: boolean;
  /** 宿主自增触发列表刷新（别处保存/删除后同步） */
  refreshToken?: number;
}>();

const emit = defineEmits<{
  (e: 'open', id: number | 'new', title: string): void;
  (e: 'saved', payload: ConnectionSaved): void;
  (e: 'cancel'): void;
  (e: 'dirty-change', dirty: boolean): void;
}>();

/** embedded 模式内部对象主键（undefined = 列表视图） */
const activeFormId = ref<number | 'new' | undefined>(undefined);
/** 对象视图主键：工作台 tab 由 prop 驱动，路由页由内部状态驱动 */
const objectId = computed<number | 'new' | undefined>(() =>
  props.embedded ? activeFormId.value : props.formId
);

const connectionList = ref<DatabusConnectionVo[]>([]);
const { loading, withLoading } = useLoading(true);
const total = ref(0);
const togglingId = ref<number | undefined>();
const testingId = ref<number | undefined>();

/* 连接器清单：动态 defs（唯一来源，§15.7），筛选 tab / label / configSchema 共用 */
const {
  options: connectorOptions,
  loadConnectorOptions,
  connectorLabelOf,
  defOf,
  defById,
  schemaOf,
  healthOf,
  connectionIconOf
} = useConnectorOptions();

const queryParams = ref<DatabusConnectionQuery>({
  pageNum: 1,
  pageSize: 10,
  connectionId: '',
  connectionName: '',
  connectorType: '',
  enabled: ''
});

/** 连接器类型段选项：全部类型 + 后端字典（字典为空时只剩全部） */
const typeOptions = computed(() => [
  { value: '', label: '全部类型' },
  ...connectorOptions.value.map((item) => ({ value: item.value, label: item.label }))
]);

const ENABLED_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: FLAG.YES, label: '启用' },
  { value: FLAG.NO, label: '禁用' }
];

/** 连接器类型值转展示文案，未知类型原样显示 */
const connectorTypeLabel = (value?: string) => connectorLabelOf(value);

/** 行上锁定的 def 行：优先 connectorDefId 精确命中，历史连接（未锁版本）按 type 兜底 */
const rowDef = (row: DatabusConnectionVo) =>
  defById(row.connectorDefId) ?? defOf(row.connectorType);

/** 行上的类型胶囊：类型标签 + 该行锁定的连接器版本（同 type 可多版本共存，版本随行走） */
const typeLabel = (row: DatabusConnectionVo) => {
  const label = connectorTypeLabel(row.connectorType);
  const ver = versionLabel(rowDef(row)?.version);
  return ver ? `${label} · ${ver}` : label;
};

/** 原文 type 只在标签与它不同时才画：未装载时 label 回退成原文，再画一遍就是纯重复 */
const showRawType = (row: DatabusConnectionVo) =>
  connectorTypeLabel(row.connectorType) !== row.connectorType;

/** 行图标与对话面板、AI 节点属性共用一套解析：连接器品牌图标 → 供应商识别 → 数据库圆柱兜底 */
const connectorIcon = (row: DatabusConnectionVo) =>
  connectionIconOf(row, rowDef(row), DEFAULT_CONNECTION_ICON);

/** 品牌彩色图标（logos:）：自带配色，行图标不再叠哈希底色/着色 */
const isBrandIcon = (row: DatabusConnectionVo) => isBrandIconName(connectorIcon(row));

/** 兜底识别色板：按 type 哈希取色，稳定且不硬编码任何数据库类型；顺序即权重，首位为主色 */
const TINT_KEYS = ['--db-accent', '--db-green', '--db-orange', '--db-purple', '--db-red'];

/** 类型 → 图标底色。包声明品牌色后从这里优先返回即可，未声明时按 type 哈希稳定取色 */
const connectorTint = (value?: string) => {
  const key = value ?? '';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) % 997;
  }
  return `var(${TINT_KEYS[hash % TINT_KEYS.length]})`;
};

/**
 * 连接器不可用时的人话原因（可用返回空串）：测试按钮据此禁用并说明为什么（§4.2.1）。
 * 健康是运行态、随时会变，故每次渲染现算，不缓存。
 */
const testBlockReason = (row: DatabusConnectionVo) => {
  const health = healthOf(row.connectorType, rowDef(row)?.version);
  return health.usable ? '' : `${health.label}：${health.reason}`;
};

/** enabled → 状态圆点 class（绿=启用 / 灰=禁用） */
const statusDotClass = (row: DatabusConnectionVo) =>
  row.enabled === FLAG.YES ? 'status-online' : 'status-offline';

/** 查询连接分页列表 */
const getList = async () => {
  await withLoading(async () => {
    const res = await listConnection(queryParams.value);
    connectionList.value = res.data?.rows ?? [];
    total.value = res.data?.total ?? 0;
  });
};

/** 搜索按钮操作 */
const handleQuery = () => {
  queryParams.value.pageNum = 1;
  getList();
};

/** 切换 connector 类型筛选 */
const changeConnectorType = (value: string) => {
  queryParams.value.connectorType = value;
  handleQuery();
};

/** 切换启用状态筛选 */
const changeEnabled = (value: string) => {
  queryParams.value.enabled = value;
  handleQuery();
};

/** 新增：embedded 切内部对象视图，否则上抛开新 tab */
const handleAdd = () => {
  if (props.embedded) {
    activeFormId.value = 'new';
    return;
  }
  emit('open', 'new', '新建连接');
};

/** 编辑（点行主体或「更多」菜单里的编辑）：embedded 切内部对象视图，否则上抛开新 tab */
const handleUpdate = (row: Partial<DatabusConnectionVo>) => {
  if (row.id == null) {
    return;
  }
  if (props.embedded) {
    activeFormId.value = row.id;
    return;
  }
  emit('open', row.id, row.connectionName ?? '编辑连接');
};

/** 对象视图保存成功：embedded 回列表并刷新；否则上抛宿主 */
const onObjectSaved = (payload: ConnectionSaved) => {
  if (props.embedded) {
    activeFormId.value = undefined;
    void getList();
    return;
  }
  emit('saved', payload);
};

/** 对象视图取消：embedded 回列表；否则上抛宿主（关 tab） */
const onObjectCancel = () => {
  if (props.embedded) {
    activeFormId.value = undefined;
    return;
  }
  emit('cancel');
};

/**
 * 启用/禁用切换：el-switch v-model 已先把 row.enabled 翻转，
 * 这里发请求，失败则回滚到上一状态。
 */
const toggleEnabled = async (row: DatabusConnectionVo) => {
  if (!row.id || togglingId.value === row.id) {
    return;
  }
  const nextEnabled = row.enabled;
  const prevEnabled = nextEnabled === FLAG.YES ? FLAG.NO : FLAG.YES;
  togglingId.value = row.id;
  try {
    const bo: DatabusConnectionBo = { ...row, enabled: nextEnabled };
    await updateConnection(bo);
    modal.msgSuccess(nextEnabled === FLAG.YES ? '已启用' : '已禁用');
  } catch (e) {
    row.enabled = prevEnabled;
    throw e;
  } finally {
    togglingId.value = undefined;
  }
};

/** 删除（单行）：确认由「更多」菜单项上的就地气泡完成 */
const handleDelete = async (row: Partial<DatabusConnectionVo>) => {
  await delConnection(row.id as number);
  await getList();
  modal.msgSuccess('删除成功');
};

/** 行尾「更多」菜单：测试、编辑。删除在菜单项上走就地气泡确认，不经 command。 */
const handleMoreCommand = (cmd: string, row: DatabusConnectionVo) => {
  if (cmd === 'test') {
    void handleTest(row);
    return;
  }
  if (cmd === 'edit') {
    handleUpdate(row);
  }
};

/**
 * 测试连接：直传当前列表行数据（列表行已含 config 明文列），后端按 BO 实测。
 * 前置校验走该连接器的 configSchema（万物皆包：平台不认识任何具体字段）；
 * 行数据是已落库的记录，故按编辑态判定——敏感字段后端不回显，留空由
 * mergeMissingSensitive 从库中补齐，不参与必填校验。
 * 成功返回体形态由连接器决定（String 或结构化 Map），一律经 testResultMessage 取文案。
 */
const handleTest = async (row: DatabusConnectionVo) => {
  if (!row.id || testingId.value === row.id) {
    return;
  }
  const schema = schemaOf(row.connectorType, rowDef(row)?.version);
  const config = row.config ?? {};
  if (Object.keys(schema).length > 0) {
    const missing = findMissingRequired(schema, config, true);
    if (missing) {
      ElMessage.warning(`该连接未配置${missing}，无法测试`);
      return;
    }
  } else if (Object.keys(config).length === 0) {
    ElMessage.warning('该连接未配置连接参数，无法测试');
    return;
  }
  testingId.value = row.id;
  try {
    const bo: DatabusConnectionBo = { ...row };
    const { data } = await testConnection(bo);
    ElMessage.success(testResultMessage(data));
  } catch {
    // 错误提示由 request 拦截器统一处理，此处不重复弹窗
  } finally {
    testingId.value = undefined;
  }
};

/**
 * 复制连接ID：组件层引用此值，复制到剪贴板方便粘贴到组件配置。
 */
const copyConnectionId = async (row: DatabusConnectionVo) => {
  if (!row.connectionId) {
    return;
  }
  try {
    await navigator.clipboard.writeText(row.connectionId);
    ElMessage.success(`已复制连接ID：${row.connectionId}`);
  } catch {
    ElMessage.warning('复制失败，请手动选择文本复制');
  }
};

/* 行图标走离线 lucide 子集，否则内网环境图标空白（详见 useLucideSubset） */
useLucideSubset();

onMounted(() => {
  getList();
  void loadConnectorOptions();
});

/** 宿主请求刷新列表（别处保存/删除后同步） */
watch(
  () => props.refreshToken,
  () => {
    if (objectId.value === undefined) {
      getList();
    }
  }
);
</script>

<style lang="scss" scoped>
.conn-pane {
  height: 100%;
  min-width: 0;
  overflow: hidden;
  /* 透明：底色由工作台面板 .ws-panel 统一铺，pane 自身透明（decisions.md §十六） */
  background: transparent;
}

/* 对象视图（编辑/新建连接）：挂全局 .db-pane-gutter 撑出与列表同比的两侧留白（此前表单直接贴容器两边） */
.conn-pane__form {
  height: 100%;
}

/* 列表视图：滚动区吃满 pane 高度（内层滚动，外层不出现双滚动条） */
.conn-list {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.conn-list__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  background: transparent;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.page-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.page-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: var(--el-text-color-primary, #1d2129);
}

.page-subtitle {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.add-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 20px;
  border: none;
  border-radius: 9999px;
  background: linear-gradient(
    135deg,
    var(--el-color-primary) 0%,
    var(--el-color-primary-light-3) 100%
  );
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
  /* 浮起（位移/缩放/阴影/过渡）统一由 .db-float 提供（见 _primitives.scss），
     本页不再自写 transform / 阴影 / transition。 */
  --db-zoom: 1.015;
}

/* 搜索框 */
.search-form {
  width: 100%;
}

.search-input-wrapper {
  display: flex;
  align-items: center;
  gap: 0;
  background: var(--el-bg-color, #fff);
  border: 2px solid var(--el-border-color, #e8eaec);
  border-radius: 12px;
  padding: 4px 4px 4px 14px;
  transition: all 0.2s ease;
}

.search-input-icon {
  color: var(--el-text-color-secondary);
  font-size: 16px;
}

.search-input {
  flex: 1;

  :deep(.el-input__wrapper) {
    box-shadow: none !important;
    background: transparent !important;
    padding: 0 8px;
  }

  :deep(.el-input__inner) {
    border: none;
    outline: none;
    background: transparent;
    font-size: 14px;
    height: 32px;
  }
}

.search-submit-btn {
  border: none;
  background: var(--el-color-primary);
  color: #fff;
  padding: 8px 22px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.2s ease;

  &:hover {
    background: var(--el-color-primary-light-3);
  }
}

/* 筛选条 */
.filter-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

/* 筛选分段样式由全局 .db-seg / .db-seg__item 提供（databus-tabs），此处不再自造 tab 外观 */

/* 行内视觉细节：行布局/浮起/外框都来自基元（.db-row / .db-float / .db-list--framed），
   这里只处理本页特有的着色与排布，勿再在这里写行高、内边距或卡片外观。 */
/* 行图标：彩色圆角方块。颜色由 type 哈希稳定得出；形状取包声明的 icon，
   未声明时兜底数据库圆柱——即「色块 + 图形」的识别方式，但不内置任何数据库品牌表
   （零内置约束，见 useConnectorOptions）。品牌彩色图标（logos:）不走这个方块，
   由基元的 .db-brand-icon 以 40px 裸图展示（见 _primitives.scss）。 */
.conn-tile {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  justify-content: center;
  font-size: 16px;
  color: var(--conn-tint, var(--db-ink-muted));
  background: color-mix(in srgb, var(--conn-tint, var(--db-ink-muted)) 14%, transparent);
}

/* 连接ID与名称同一行：基元的 __code 默认是第三行，这里去掉上边距 */
.conn-code {
  margin-top: 0;
  flex-shrink: 0;
}

.conn-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  /* 常态折叠为 0 高：不占第二行，名称行在行内纵向居中；hover / 键盘聚焦时展开 */
  max-height: 0;
  margin-top: 0;
  opacity: 0;
  overflow: hidden;
  transition: opacity 0.15s ease, max-height 0.15s ease, margin-top 0.15s ease;
}

.db-row:hover .conn-meta,
.db-row:focus-within .conn-meta {
  max-height: 22px;
  margin-top: 3px;
  opacity: 1;
}

/* 触屏没有 hover：元信息直接展开，避免永远看不到类型/版本 */
@media (hover: none) {
  .conn-meta {
    max-height: 22px;
    margin-top: 3px;
    opacity: 1;
  }
}

.conn-badge {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 500;
  background: var(--db-accent-soft);
  color: var(--db-accent);
}

/* 状态点 + 开关：基元的 __aside 是竖排，这里按一行排 */
.conn-switch {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.copy-id-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  opacity: 0;
  transition: all 0.15s ease;
  flex-shrink: 0;

  .el-icon {
    font-size: 12px;
  }

  &:hover {
    background: var(--db-accent-soft);
    color: var(--db-accent);
    opacity: 1;
  }

  /* 父行 hover 时才显现，常态隐藏避免视觉噪音 */
  .db-row:hover & {
    opacity: 0.7;
  }
}

/* 状态彩色圆点（不用文字标签） */
.status-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.8);
  transition: transform 0.15s ease;
  cursor: help;

  &:hover {
    transform: scale(1.3);
  }

  &.status-online {
    background: var(--el-color-success, #10b981);
  }

  &.status-offline {
    background: var(--el-color-info, #9ca3af);
  }
}
</style>