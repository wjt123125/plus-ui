<!--
  工作区中栏工作面板（单壳，常驻不可折叠）：多 kind tab 混排，pane 按 kind 分发（§2.1）。
  - canvas：链路画布（ChainCanvasPane workbench 宿主，v-show 保活）
  - detail / form / changes：组件详情 / 编辑 / 代码变更（原 WorkPanel 三 pane 平移）
  tab 由宿主传入；v-show 切换不销毁（切走草稿保留）；关闭带脏圆点的 tab 就地气泡确认（中键等无锚点入口走模态）；
  Ctrl+PageDown/PageUp 循环切 tab（焦点在输入区/编辑器内不抢键）。
  空态（tab 全关）由宿主经 #empty 插槽注入导航面板，缺省回退为一句提示。
-->
<template>
  <section
    ref="panelRef"
    class="ws-panel"
    :class="{ 'is-canvas-pane': activeTabKind === 'canvas' }"
    :style="panelStyle"
  >
    <div v-if="tabs.length" class="ws-panel__strip">
      <div ref="tabsRef" class="ws-panel__tabs">
        <div
          v-for="tab in tabs"
          :key="tab.key"
          class="wb-tab"
          :class="{ 'is-active': tab.key === activeKey }"
          :title="tabTitle(tab)"
          @click="emit('update:activeKey', tab.key)"
          @mousedown.middle.prevent="requestClose(tab.key)"
          @contextmenu.prevent="onTabContextMenu(tab, $event)"
        >
          <SvgIcon class="wb-tab__icon" :icon-class="tabIcon(tab.kind)" :color="tabColor(tab.kind)" />
          <span class="wb-tab__title">{{ tab.title }}</span>
          <!-- 关闭位三态（VS Code 同款）：脏时圆点常显，悬停回退成 ×；
               点 × 就地气泡确认（中键无锚点，仍走模态） -->
          <DbConfirmBubble
            v-if="tab.dirty"
            content="内容尚未保存，关闭后修改将丢失。"
            confirm-text="关闭"
            danger
            @confirm="emit('close', tab.key)"
          >
            <span class="wb-tab__tail is-dirty" @click.stop>
              <span class="wb-tab__dirty" aria-label="未保存" />
              <SvgIcon class="wb-tab__close" icon-class="lucide:x" />
            </span>
          </DbConfirmBubble>
          <span v-else class="wb-tab__tail" @click.stop="requestClose(tab.key)">
            <SvgIcon class="wb-tab__close" icon-class="lucide:x" />
          </span>
        </div>

        <!--
          tab 条尾部「+」（Trae 范式，2026-10-31）：常驻开新页入口，
          不再需要「先关闭全部 → 进空态 → 再点卡片」才能换页。
          sticky right:0 —— tab 少时跟在末个 tab 之后，多时被顶到轨道右缘固定不动；
          条目与零 tab 空态卡共用 launcherEntries 清单，只收会真正开 tab 的入口。
        -->
        <!-- show-arrow=false：不画气泡小箭头（Trae 的菜单是无箭头浮层） -->
        <el-dropdown
          class="wb-tab-add-wrap"
          trigger="click"
          placement="bottom-start"
          popper-class="db-menu-popper"
          :show-arrow="false"
          @command="onOpenTool"
        >
          <button type="button" class="wb-tab-add" title="打开新页" aria-label="打开新页">
            <SvgIcon class="wb-tab-add__icon" icon-class="lucide:plus" />
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="entry in openEntries"
                :key="entry.key"
                :command="entry.key"
                :divided="entry.dividerBefore"
              >
                <SvgIcon class="wb-tab-add__menu-icon" :icon-class="entry.icon" :style="{ color: entry.color }" />
                <span>{{ entry.label }}</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>

    <div class="ws-panel__body">
      <slot v-if="!tabs.length" name="empty">
        <div class="db-empty ws-panel__empty">
          <span class="db-empty__icon"><SvgIcon icon-class="lucide:layout-grid" /></span>
          <p class="db-empty__title">没有打开的面板</p>
          <p class="db-empty__hint">点右侧资源树的链路打开画布，点组件打开详情，或用上方入口新建</p>
        </div>
      </slot>
      <template v-for="tab in tabs" :key="tab.key">
        <div v-show="tab.key === activeKey" class="ws-panel__pane">
          <ChainCanvasPane
            v-if="tab.kind === 'canvas' && (tab.chainId != null || tab.previewDraftId != null)"
            :ref="(el) => setCanvasPane(tab.key, el)"
            host="workbench"
            :load-chain-id="tab.chainId ?? null"
            :preview-draft-id="tab.previewDraftId ?? null"
            :active="tab.key === activeKey"
            @dirty-change="(dirty) => emit('dirty-change', tab.key, dirty)"
            @open-chain="(chainId, title) => emit('open-chain', chainId, title)"
            @open-component="(code, name) => emit('open-component', code, name)"
          />
          <DetailPane
            v-else-if="tab.kind === 'detail' && rowOf(tab)"
            :row="rowOf(tab)!"
            @edit="(row) => emit('edit', row)"
            @delete="(row) => emit('delete', row)"
            @changes="(row) => emit('changes', row)"
          />
          <FormPane
            v-else-if="tab.kind === 'form'"
            class="db-pane-gutter"
            :db-id="tab.dbId"
            :tag-suggestions="tagSuggestions"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            :preset="tab.preset"
            @saved="(payload) => emit('saved', tab, payload)"
            @cancel="requestClose(tab.key)"
            @dirty-change="(dirty) => emit('dirty-change', tab.key, dirty)"
            @open-changes="emit('open-changes', tab)"
          />
          <ChangesPane
            v-else-if="tab.kind === 'changes' && tab.dbId != null"
            :db-id="tab.dbId"
            :code="tab.code"
            :current-version="currentVersionOf(tab)"
            @rolled="(result) => emit('rolled', tab, result)"
          />
          <!-- 草稿审阅（切片 5 人点生效）：AI 落下的 DRAFT 行在此看源码/编译产物，人点采纳或拒绝 -->
          <ComponentReviewPane
            v-else-if="tab.kind === 'component-review' && tab.reviewId != null"
            :component-id="tab.reviewId"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @adopted="(payload) => emit('review-adopted', tab, payload)"
            @rejected="(payload) => emit('review-rejected', tab, payload)"
          />
          <!-- 试运行结果（终端「运行」行点详情打开）：结果本体在内存运行流里，刷新即失效 -->
          <PreviewResultPane
            v-else-if="tab.kind === 'preview-result' && tab.previewRunId != null"
            :run-id="tab.previewRunId"
          />
          <!-- 新建向导（2026-10-21 新建入口收敛，decisions §10）：filetype 分段四合一表单体，单例 create tab -->
          <CreatePane
            v-else-if="tab.kind === 'create'"
            :filetype="tab.filetype ?? DATABUS_RESOURCE_TYPE_CHAIN"
            :preset="tab.preset"
            :tag-suggestions="tagSuggestions"
            @saved="(payload: CreateSavedPayload) => emit('create-saved', tab, payload)"
            @cancel="requestClose(tab.key)"
            @dirty-change="(dirty: boolean) => emit('dirty-change', tab.key, dirty)"
            @filetype-change="(filetype: CreateFileType) => emit('create-filetype', tab, filetype)"
          />
          <!-- 物料市场 tab：纯浏览（安装/详情/启停本地副本）；治理与上架在 market-manage tab -->
          <MarketPane
            v-else-if="tab.kind === 'market'"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open-local="
              (id: string | number, type: 'COMPONENT' | 'CHAIN', title: string) =>
                emit('market-open', id, type, title)
            "
            @installed="emit('market-installed')"
            @open-detail="(it: DatabusMarketItemVo) => emit('market-open-detail', it.id, it.name)"
            @open-manage="(s?: MarketScope) => emit('market-open-manage', s)"
            @open-publish="emit('market-open-publish', 'market')"
          />
          <!-- 物料管理 tab（2026-10-30 由 MarketPane 内部 view/scope 提为独立 tab）：
               已装管理 / 我的上架 / 待审核三视角 + 连接器治理 + 上传包；
               视角记在 tab.marketScope 上随会话落盘，刷新后原地恢复 -->
          <MarketManagePane
            v-else-if="tab.kind === 'market-manage'"
            :scope="tab.marketScope"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open-local="
              (id: string | number, type: 'COMPONENT' | 'CHAIN', title: string) =>
                emit('market-open', id, type, title)
            "
            @installed="emit('market-installed')"
            @toggle-local="(id: string | number, enabled: boolean) => emit('market-toggle', id, enabled)"
            @open-detail="(id: string | number, title: string) => emit('market-open-detail', id, title)"
            @open-review="
              (id: string | number, title: string) => emit('market-open-review', id, title)
            "
            @open-connector-package="
              (type: string, version: string, source?: string) =>
                emit('connector-package-open', type, version, source)
            "
            @scope-change="(s: MarketScope) => emit('market-manage-scope', s)"
            @back-to-market="emit('market-open-market')"
            @open-publish="emit('market-open-publish', 'manage')"
          />
          <!-- 物料上架 tab（2026-11-01 由管理 pane 内部弹窗提为独立 tab）：
               提交后原地不动＋内容保留；返回钮按来路（tab.publishFrom）回跳市场/管理 -->
          <MarketPublishPane
            v-else-if="tab.kind === 'market-publish'"
            :from="tab.publishFrom"
            @back="emit('market-publish-back', tab)"
            @published="(info?: MarketPublishedInfo) => emit('market-published', info)"
          />
          <!-- 物料审核 tab（2026-10-24 审核详情弹窗 tab 化）：审完关 tab 并刷市场 pane 冒泡；
               「查看」同市场 pane 口径（链开画布、组件开详情） -->
          <MarketReviewPane
            v-else-if="tab.kind === 'market-review' && tab.marketReviewItemId != null"
            :item-id="tab.marketReviewItemId"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open-source="
              (type: 'COMPONENT' | 'CHAIN', sourceId: string | number, code: string | null, title: string) =>
                emit('market-open-source', type, sourceId, code, title)
            "
            @reviewed="emit('market-reviewed', tab)"
            @dep-reviewed="emit('market-dep-reviewed')"
            @open-connector-package="
              (type: string, version: string) => emit('connector-package-open', type, version)
            "
          />
          <MarketItemPane
            v-else-if="tab.kind === 'market-detail' && tab.marketItemId != null"
            :item-id="tab.marketItemId"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open-local="
              (id: string | number, type: 'COMPONENT' | 'CHAIN', title: string) =>
                emit('market-open', id, type, title)
            "
            @installed="emit('market-installed')"
            @open-market="emit('market-open-market')"
            @open-manage="emit('market-open-manage', 'mine')"
            @open-source-canvas="
              (chainId: string | number, title: string) => emit('market-open-source-canvas', chainId, title)
            "
          />
          <!-- 连接器包查看 tab（2026-10-29 「看包」弹窗 tab 化）：身份是 type+version 二元组，pane 自取数 -->
          <ConnectorPackagePane
            v-else-if="tab.kind === 'connector-package' && tab.connectorType && tab.connectorVersion"
            :type="tab.connectorType"
            :version="tab.connectorVersion"
            :source="tab.connectorSource"
          />
          <!-- 管理页 pane（2026-10-20 tab 化，§10 步骤2）：连接列表 / 连接对象 -->
          <ConnectionPane
            v-else-if="tab.kind === 'connection-list'"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open="(id: number | 'new', title: string) => emit('open-connection', id, title)"
          />
          <ConnectionPane
            v-else-if="tab.kind === 'connection-form'"
            :form-id="tab.formId"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @saved="(payload: ConnectionSaved) => emit('connection-saved', tab, payload)"
            @cancel="requestClose(tab.key)"
            @dirty-change="(dirty: boolean) => emit('dirty-change', tab.key, dirty)"
          />
          <!-- 执行记录详情：结构化正文；tab 内不嵌输入框，要问 AI 用「加入会话」投到 AI 栏 -->
          <ExecutionRecordPane
            v-else-if="tab.kind === 'execution-record' && tab.recordId != null"
            :record-id="tab.recordId"
            :active="tab.key === activeKey"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @rerun="(result: DatabusExecutionResult) => emit('execution-rerun', result)"
            @open-file="(file: DatabusExecutionFileVo) => emit('open-file', file)"
          />
          <!-- 管理页 pane（2026-10-20 tab 化，§10 步骤3）：执行记录列表（点行打开记录详情 tab） -->
          <ExecutionPane
            v-else-if="tab.kind === 'execution-list'"
            :active="tab.key === activeKey"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open="(id: number | string, title?: string) => emit('open-execution', id, title)"
            @open-chain="(id: number | string, title?: string) => emit('open-chain', id, title || '')"
          />
          <!-- 定时调度（2026-12-02 由树右键弹窗改 tab）：单链路一份 cron 配置，pane 自取链路状态 -->
          <SchedulePane
            v-else-if="tab.kind === 'schedule' && tab.chainId != null"
            :chain-id="tab.chainId"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @dirty-change="(dirty: boolean) => emit('dirty-change', tab.key, dirty)"
          />
          <!-- 告警规则表单（kind=alert-rule-form）：新增/编辑各开表单 tab -->
          <AlertRuleFormPane
            v-else-if="tab.kind === 'alert-rule-form'"
            :rule-id="tab.ruleId"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @saved="emit('alert-rule-saved', tab)"
            @close="emit('close', tab.key)"
            @dirty-change="(dirty: boolean) => emit('dirty-change', tab.key, dirty)"
          />
          <!-- 告警规则列表（kind=alert-rule-list，风格对齐连接管理）：新增/编辑仍开表单 tab -->
          <AlertRulePane
            v-else-if="tab.kind === 'alert-rule-list'"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open="(id?: number | string, title?: string) => emit('open-alert-rule', id, title)"
          />
          <!-- 管理页 pane（2026-10-20 tab 化，§10 步骤4）：监控大盘 / 告警记录 / 设置 -->
          <MonitorPane
            v-else-if="tab.kind === 'monitor-overview'"
            :active="tab.key === activeKey"
            @open-alert="emit('open-alert')"
            @open-detail="emit('open-monitor-detail', $event)"
          />
          <!-- 监控详情（2026-12-04，§4.4）：总览瘦身后四域深挖落在这个全局单例 tab -->
          <MonitorDetailPane
            v-else-if="tab.kind === 'monitor-detail'"
            :active="tab.key === activeKey"
          />
          <AlertPane
            v-else-if="tab.kind === 'alert-record'"
            :active="tab.key === activeKey"
            :refresh-token="refreshTokens[tab.key] ?? 0"
          />
          <!-- 运行健康：启动期编译/注册失败件的诊断页（自取数，激活即重取，避免旧快照残留） -->
          <RuntimeHealthPane
            v-else-if="tab.kind === 'runtime-health'"
            :active="tab.key === activeKey"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open-component="(code: string, name: string) => emit('open-component', code, name)"
            @edit="(code: string, name: string) => emit('health-edit', code, name)"
          />
          <!-- 开放应用（2026-12-12）：外部系统接入面（应用/密钥/审计），自取数，激活即重取 -->
          <OpenAppPane
            v-else-if="tab.kind === 'open-app'"
            :active="tab.key === activeKey"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @open="(id: number | string, title: string) => emit('open-open-app', id, title)"
          />
          <!-- 开放应用详情/编辑（2026-12-13 列表内弹窗/抽屉提为 tab）：详情内分「基本信息 / 密钥」两段 -->
          <OpenAppFormPane
            v-else-if="tab.kind === 'open-app-form'"
            :app-id="tab.openAppId ?? 'new'"
            :refresh-token="refreshTokens[tab.key] ?? 0"
            @saved="(payload: OpenAppSaved) => emit('open-app-saved', tab, payload)"
            @cancel="requestClose(tab.key)"
            @dirty-change="(dirty: boolean) => emit('dirty-change', tab.key, dirty)"
          />
          <!-- 资源查看器（2026-11-30）：AI 附件「查看原图/查看文件」与文件卡缩略图共用；
               同附件单例，pane 自己按 attachmentId 走鉴权接口取流，不把文件本体塞进 tab；
               2026-12-07 起兼容执行记录运行文件：来源=databus 时按 fileId 取流 -->
          <ResourceViewerPane
            v-else-if="tab.kind === 'resource-view' && (tab.attachmentId || tab.fileId)"
            :file-origin="tab.fileOrigin"
            :attachment-id="tab.attachmentId"
            :file-id="tab.fileId"
            :file-name="tab.fileName"
            :mime-type="tab.mimeType"
            :file-size="tab.fileSize"
          />
          <SettingsPane v-else-if="tab.kind === 'settings'" />
          <el-empty v-else description="资源已不在台账中" :image-size="80" />
        </div>
      </template>
    </div>

    <TabContextMenu
      :visible="tabMenu.visible"
      :x="tabMenu.x"
      :y="tabMenu.y"
      :index="tabMenu.index"
      :total="tabs.length"
      :can-open-new="tabMenuCanOpenNew"
      @close="tabMenu.visible = false"
      @command="onMenuCommand"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue';
import modal from '@/plugins/modal';
import DbConfirmBubble from '@/views/databus/components/DbConfirmBubble.vue';
import { checkPermi } from '@/utils/permission';
import { DATABUS_RESOURCE_TYPE_CHAIN } from '@/constants/databus-common';
import type { ScriptSaveResult } from '@/api/databus/component/types';
import type { DatabusExecutionFileVo, DatabusExecutionResult } from '@/api/databus/execution/types';
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';
import ChainCanvasPane from '@/views/databus/editor/ChainCanvasPane.vue';
import { WORKBENCH_CANVAS_RAIL_KEY } from '@/views/databus/editor/composables/useWorkbenchRail';
import type { ComponentRegistryRow } from '@/views/databus/component/model/registry';
import type { CmpProperty } from '@/api/databus/el/types';
import type { DatabusMarketItemVo } from '@/api/databus/market/types';
import type { MarketPublishedInfo } from '../market/marketDisplay';
import { canvasKey } from '../composables/useWorkspaceTabs';
import type { ComponentSaved, ConnectionSaved, CreateFileType, CreateSavedPayload, LauncherCommand, MarketScope, OpenAppSaved, TabMenuCommand, WorkspaceTab, WorkspaceTabKind } from '../workbench.types';
import { LAUNCHER_ENTRIES } from './launcherEntries';
import DetailPane from './DetailPane.vue';
import FormPane from './FormPane.vue';
import CreatePane from './CreatePane.vue';
import ChangesPane from './ChangesPane.vue';
import ComponentReviewPane from './ComponentReviewPane.vue';
import PreviewResultPane from './PreviewResultPane.vue';
import ConnectionPane from './ConnectionPane.vue';
import ExecutionPane from './ExecutionPane.vue';
import ExecutionRecordPane from './ExecutionRecordPane.vue';
import SchedulePane from './SchedulePane.vue';
import AlertRuleFormPane from './AlertRuleFormPane.vue';
import AlertRulePane from './AlertRulePane.vue';
import MonitorPane from './MonitorPane.vue';
import MonitorDetailPane from './MonitorDetailPane.vue';
import type { MonitorDetailTab } from '../composables/useMonitorWindow';
import AlertPane from './AlertPane.vue';
import RuntimeHealthPane from './RuntimeHealthPane.vue';
import OpenAppPane from './OpenAppPane.vue';
import OpenAppFormPane from './OpenAppFormPane.vue';
import SettingsPane from './SettingsPane.vue';
import TabContextMenu from './TabContextMenu.vue';
import MarketPane from '../market/MarketPane.vue';
import MarketManagePane from '../market/MarketManagePane.vue';
import MarketPublishPane from '../market/MarketPublishPane.vue';
import MarketItemPane from '../market/MarketItemPane.vue';
import MarketReviewPane from '../market/MarketReviewPane.vue';
import ConnectorPackagePane from '../market/ConnectorPackagePane.vue';

defineOptions({ name: 'WorkspaceWorkPanel' });

// 资源查看器整包（viewer 内核 + 两个 preset + 样式）按需异步加载：
// 只有点开「查看原图/查看文件」才拉，工作台首屏不背这部分体积
const ResourceViewerPane = defineAsyncComponent(() => import('./ResourceViewerPane.vue'));

/**
 * tab 图标与配色（图标一律走 lucide，离线注入，不用 @element-plus/icons-vue）。
 * 色板对齐 launcherEntries（同一入口在「+」菜单与 tab 上同色，只维护一份口径）；
 * 未出现在入口清单的 kind（画布/详情/变更/看包等）按同色系补齐。
 */
const TAB_META: Record<WorkspaceTabKind, { icon: string; color: string }> = {
  canvas: { icon: 'lucide:spline', color: '#4F8EF7' },
  detail: { icon: 'lucide:file-text', color: '#22B8CF' },
  form: { icon: 'lucide:file-pen', color: '#2DD288' },
  changes: { icon: 'lucide:file-diff', color: '#F59E0B' },
  // 草稿审阅（切片 5 人点生效）：file-check＝待人工确认；保留 Amber 示「待拍板」
  'component-review': { icon: 'lucide:file-check', color: '#F59E0B' },
  // 试运行结果（终端行「详情」开 tab，2026-11-16）：terminal 图标＝执行语义同源
  'preview-result': { icon: 'lucide:terminal', color: '#4F8EF7' },
  market: { icon: 'lucide:store', color: '#4F8EF7' },
  // 物料管理（2026-10-30 由 MarketPane 内部视图提为独立 tab）；2026-11-01 进 launcher 清单后
  // 与「设置」入口在菜单/空态卡必同屏，故换独立图标色（对齐 launcherEntries 同入口同色口径）
  'market-manage': { icon: 'lucide:layout-grid', color: '#F59E0B' },
  // 物料上架（2026-11-01 由管理 pane 内部弹窗提为独立 tab）；send＝提交进待审的动作语义
  'market-publish': { icon: 'lucide:send', color: '#2DD288' },
  'market-detail': { icon: 'lucide:package', color: '#22B8CF' },
  // 物料审核（2026-10-24 审核详情弹窗 tab 化）
  'market-review': { icon: 'lucide:file-check', color: '#F59E0B' },
  // 连接器包查看（2026-10-29 「看包」弹窗 tab 化）；与 market-detail 的 package 错开，同屏两 tab 可辨
  'connector-package': { icon: 'lucide:box', color: '#A371F7' },
  // 管理页 tab（2026-10-20 扩展，§4.1）；图标一律取自 lucide 子集现有 key（见 useLucideSubset）
  'connection-list': { icon: 'lucide:database', color: '#22B8CF' },
  'connection-form': { icon: 'lucide:file-pen', color: '#2DD288' },
  // 执行记录详情：gauge 与执行列表 play 区分，同色表示同一执行语义
  'execution-record': { icon: 'lucide:gauge', color: '#4F8EF7' },
  'execution-list': { icon: 'lucide:play', color: '#4F8EF7' },
  // 定时调度（2026-12-02 由树右键弹窗改 tab）：alarm-clock＝按 cron 定时触发的语义
  schedule: { icon: 'lucide:alarm-clock', color: '#A371F7' },
  // 告警规则表单：与告警记录同色系，circle-alert＝规则语义
  'alert-rule-form': { icon: 'lucide:circle-alert', color: '#FF8A5B' },
  // 告警规则列表：bell 与 launcher 入口同图标同色
  'alert-rule-list': { icon: 'lucide:bell', color: '#F59E0B' },
  'monitor-overview': { icon: 'lucide:layout-grid', color: '#A371F7' },
  // 监控详情：与总览同色系，chart-line＝深挖指标语义
  'monitor-detail': { icon: 'lucide:chart-line', color: '#A371F7' },
  'alert-record': { icon: 'lucide:circle-alert', color: '#FF8A5B' },
  // 运行健康（2026-11-26）：启动期失败件诊断页，与告警记录同色系但图标区分（gauge＝运行状态）
  'runtime-health': { icon: 'lucide:gauge', color: '#FF8A5B' },
  // 开放应用（2026-12-12）：外部系统接入面，钥匙＝凭据语义
  'open-app': { icon: 'lucide:key-round', color: '#E879A6' },
  // 开放应用详情/编辑（2026-12-13）：与列表同色系，file-pen＝可编辑对象
  'open-app-form': { icon: 'lucide:file-pen', color: '#E879A6' },
  // 资源查看器（2026-11-30）：AI 附件图片/文档共用，图标取照片语义，与详情 tab 的文档语义错开
  'resource-view': { icon: 'lucide:image', color: '#22B8CF' },
  settings: { icon: 'lucide:settings', color: '#2DD288' },
  // 新建向导（2026-10-21 新建入口收敛，decisions §10）
  create: { icon: 'lucide:file-plus', color: '#2DD288' }
};

useLucideSubset();

const props = defineProps<{
  tabs: WorkspaceTab[];
  activeKey: string;
  /** 台账全量行，按 code 解析 tab 对应的最新数据 */
  rows: ComponentRegistryRow[];
  tagSuggestions: string[];
  /** tab key → 重载令牌，宿主自增触发面板刷新 */
  refreshTokens: Record<string, number>;
}>();

const emit = defineEmits<{
  (e: 'update:activeKey', key: string): void;
  (e: 'close', key: string): void;
  (e: 'tab-action', cmd: TabMenuCommand, key: string): void;
  /** tab 条尾部「+」选了某个入口：宿主分发到既有 onLauncherCommand */
  (e: 'open-tool', cmd: LauncherCommand): void;
  (e: 'dirty-change', key: string, dirty: boolean): void;
  (e: 'open-chain', chainId: number | string, title: string): void;
  (e: 'open-component', code: string, name: string): void;
  (e: 'saved', tab: WorkspaceTab, payload: ComponentSaved): void;
  (e: 'rolled', tab: WorkspaceTab, result: ScriptSaveResult): void;
  (e: 'open-changes', tab: WorkspaceTab): void;
  (e: 'edit', row: ComponentRegistryRow): void;
  (e: 'delete', row: ComponentRegistryRow): void;
  (e: 'changes', row: ComponentRegistryRow): void;
  /** 草稿审阅：采纳成功（宿主关审阅 tab、刷台账/树，并开详情 tab） */
  (e: 'review-adopted', tab: WorkspaceTab, payload: { id: number | string; componentCode: string; componentName: string; version?: number }): void;
  /** 草稿审阅：拒绝成功（草稿行已删，宿主关 tab、清最近访问并刷台账/树） */
  (e: 'review-rejected', tab: WorkspaceTab, payload: { id: number | string; componentCode: string }): void;
  /** 物料市场：打开本地副本（使用）/ 安装卸载后刷树 / 启停本地组件副本 */
  (e: 'market-open', localResourceId: string | number, resourceType: 'COMPONENT' | 'CHAIN', title: string): void;
  (e: 'market-installed'): void;
  (e: 'market-toggle', localResourceId: string | number, enabled: boolean): void;
  /** 市场浏览卡片点主体：打开物料详情 tab；物料详情页请求回到市场 tab */
  (e: 'market-open-detail', itemId: string | number, title: string): void;
  /** 审核详情「详情」按钮：打开物料审核 tab（kind market-review，同 id 单例） */
  (e: 'market-open-review', itemId: string | number, title: string): void;
  /** 「查看」连接器包：打开包查看 tab（kind connector-package，同 type+version 单例） */
  (e: 'connector-package-open', type: string, version: string, source?: string): void;
  /** 物料审核完成（通过/驳回成功）：宿主关审核 tab 并刷新市场 pane 待审核冒泡 */
  (e: 'market-reviewed', tab: WorkspaceTab): void;
  /** 依赖单据就地审完（闭包联审）：审核 tab 不关，宿主只刷新市场 pane 待审核冒泡 */
  (e: 'market-dep-reviewed'): void;
  /** 审核「查看」——链按 sourceId 开画布、组件按 code 开详情（宿主分发，市场审核 tab 共用） */
  (e: 'market-open-source', resourceType: 'COMPONENT' | 'CHAIN', sourceId: string | number, code: string | null, title: string): void;
  (e: 'market-open-market'): void;
  /** 去物料管理 tab（kind market-manage，全局单例）；带 scope＝顺便切到那个视角 */
  (e: 'market-open-manage', scope?: MarketScope): void;
  /** 管理 pane 内切视角：宿主回写 tab.marketScope（随会话落盘，刷新后原地恢复） */
  (e: 'market-manage-scope', scope: MarketScope): void;
  /** 上架入口（管理页头/我的上架空态/市场空态）：开物料上架 tab（kind market-publish，全局单例）；from＝来路（返回钮回跳用） */
  (e: 'market-open-publish', from: 'market' | 'manage'): void;
  /** 上架 tab 返回钮：宿主按来路聚焦市场/管理 tab（上架 tab 不关，表单内容保留） */
  (e: 'market-publish-back', tab: WorkspaceTab): void;
  /** 上架 tab 提交成功：宿主广播市场刷新令牌；连接器提交带新物料 id，宿主切「我的上架」并高亮 */
  (e: 'market-published', info?: MarketPublishedInfo): void;
  /** 市场物料详情「实现」页：打开源链路只读画布（未安装也能看编排） */
  (e: 'market-open-source-canvas', chainId: string | number, title: string): void;
  /** 连接管理：列表点卡片/新增开新对象 tab；对象保存回报宿主（关 tab / 刷列表 / 改标题） */
  (e: 'open-connection', id: number | 'new', title: string): void;
  (e: 'connection-saved', tab: WorkspaceTab, payload: ConnectionSaved): void;
  /** 开放应用：列表点新增/编辑开详情 tab；对象保存回报宿主（关 tab / 刷列表 / 改标题） */
  (e: 'open-open-app', id: number | string, title: string): void;
  (e: 'open-app-saved', tab: WorkspaceTab, payload: OpenAppSaved): void;
  /** 新建向导：保存回报宿主派发后续动作（开画布/刷树/刷列表，向导 tab 保留）；切段确认后同步 tab.filetype */
  (e: 'create-saved', tab: WorkspaceTab, payload: CreateSavedPayload): void;
  (e: 'create-filetype', tab: WorkspaceTab, filetype: CreateFileType): void;
  /** 执行记录：列表点行 / 终端详情打开结构化记录详情 tab */
  (e: 'open-execution', recordId: number | string, title?: string): void;
  /** 执行记录详情「重跑」：宿主开新记录 tab 并刷新执行列表 */
  (e: 'execution-rerun', result: DatabusExecutionResult): void;
  /** 执行记录里点「查看文件/查看原图」：宿主开运行文件预览 tab */
  (e: 'open-file', file: DatabusExecutionFileVo): void;
  /** 告警规则新增/编辑：宿主开 alert-rule-form tab（不带 id＝新增） */
  (e: 'open-alert-rule', ruleId?: number | string, title?: string): void;
  /** 告警规则保存成功：宿主关表单 tab 并刷新 alert-rule-list tab */
  (e: 'alert-rule-saved', tab: WorkspaceTab): void;
  /** 监控大盘「告警中」卡片：开告警记录 tab（路由壳下由宿主自己跳转，不在此 emit 语义内） */
  (e: 'open-alert'): void;
  /** 监控总览「查看详情 / 异常摘要」：开 monitor-detail 单例 tab，并指定落地页签 */
  (e: 'open-monitor-detail', tab: MonitorDetailTab): void;
  /** 运行健康：去修复（宿主按 code 找台账行开编辑 tab，找不到则退化为详情） */
  (e: 'health-edit', code: string, name: string): void;
}>();

function rowOf(tab: WorkspaceTab): ComponentRegistryRow | undefined {
  return props.rows.find((r) => r.code === tab.code);
}

/* ---------------- canvas pane 句柄（AI 重画/回滚重建的统一入口） ---------------- */

/** ChainCanvasPane 对宿主暴露的两个动作（defineExpose 见该组件） */
type CanvasPaneExpose = {
  applyAgentCanvas: (
    payload: { cmpProperty?: CmpProperty | null; updateTime?: string | null; revealNodeId?: string | null }
  ) => void;
  reloadFromServer: () => Promise<void>;
};

/** tab.key → pane 实例；v-show 保活，卸载（关 tab）时置空 */
const canvasPanes = new Map<string, CanvasPaneExpose>();

function setCanvasPane(key: string, el: unknown) {
  if (el) {
    canvasPanes.set(key, el as CanvasPaneExpose);
  } else {
    canvasPanes.delete(key);
  }
}

function canvasPaneOf(chainId: number | string): CanvasPaneExpose | undefined {
  return canvasPanes.get(canvasKey(chainId));
}

defineExpose({
  /** 按 AI 推来的全量快照重画该链路画布；返回 false 表示这条链的画布没开着 */
  applyAgentCanvas(
    chainId: number | string,
    payload: { cmpProperty?: CmpProperty | null; updateTime?: string | null; revealNodeId?: string | null }
  ): boolean {
    const pane = canvasPaneOf(chainId);
    pane?.applyAgentCanvas(payload);
    return Boolean(pane);
  },
  /** 回滚后按服务端结构重建该链路画布；返回 false 表示没开着 */
  async reloadCanvas(chainId: number | string): Promise<boolean> {
    const pane = canvasPaneOf(chainId);
    if (!pane) {
      return false;
    }
    await pane.reloadFromServer();
    return true;
  }
});

/** 代码变更 tab 的当前版本：台账行最新值优先（编辑保存/回滚后随刷新变化） */
function currentVersionOf(tab: WorkspaceTab): number | null {
  return rowOf(tab)?.db?.version ?? tab.version ?? null;
}

function tabTitle(tab: WorkspaceTab): string {
  if (tab.kind === 'canvas') {
    return tab.title;
  }
  if (tab.kind === 'changes') {
    return `代码变更 · ${tab.code}`;
  }
  return tab.code ? `${tab.title}（${tab.code}）` : tab.title;
}

/** 未知/已下线 kind 的兜底样式：旧会话恢复的脏数据不能把渲染打崩 */
const FALLBACK_TAB_META = { icon: 'lucide:file-text', color: '#4F8EF7' };

function tabIcon(kind: WorkspaceTabKind): string {
  return (TAB_META[kind] ?? FALLBACK_TAB_META).icon;
}

function tabColor(kind: WorkspaceTabKind): string {
  return (TAB_META[kind] ?? FALLBACK_TAB_META).color;
}

/* ---------------- tab 条：无滚动条横滚 / 右键菜单 / 激活入视 ---------------- */

/** 面板根节点：滚轮监听挂这里（tab 条会随 tab 数增减挂载/卸载，根节点常驻） */
const activeTabKind = computed(() => props.tabs.find((tab) => tab.key === props.activeKey)?.kind);

// 内嵌画布左检查器占宽（由激活的 ChainCanvasPane 上报）：
// tab 条按它让出左缘，检查器上顶到卡片顶缘后不会盖住 tab 条；
// 展开时右侧画布卡片与检查器卡片之间留 8px 灰色间隙
const canvasRailWidth = ref(0);
const panelStyle = computed(() => ({
  '--ws-canvas-rail-w': `${canvasRailWidth.value}px`,
  '--ws-canvas-rail-gap': canvasRailWidth.value > 0 ? '8px' : '0px',
}));
provide(WORKBENCH_CANVAS_RAIL_KEY, canvasRailWidth);
watch(
  activeTabKind,
  (kind) => {
    if (kind !== 'canvas') canvasRailWidth.value = 0;
  },
  { immediate: true }
);

const panelRef = ref<HTMLElement>();
/** tab 滚动容器（.ws-panel__tabs）：滚轮横滚与激活入视的基准 */
const tabsRef = ref<HTMLElement>();
/** tab 右键菜单浮层状态（锚点 key 留宿主，菜单只收序号/总数） */
const tabMenu = reactive({ visible: false, x: 0, y: 0, key: '', index: 0, kind: '' as WorkspaceTabKind | '' });

/**
 * 是否有 standalone 逃生页（§6.4）：只给「大屏 / 查看器 / 可分享列表」类 kind。
 * 编辑态表单（connection-form、alert-rule-form）与纯偏好设置（settings）不提供，
 * 右键「新窗体」置灰；需要时从对应列表 standalone 页内切换。
 */
const STANDALONE_KINDS: WorkspaceTabKind[] = [
  'connection-list',
  'execution-list',
  // 记录详情裸页 /databus/standalone/execution/:id，便于单独放大排查
  'execution-record',
  'monitor-overview',
  // 详情页也提供裸页（?tab= 保留当前域），便于单独放大/上大屏
  'monitor-detail',
  'alert-record',
  'alert-rule-list',
  // 资源查看器：裸页 /databus/standalone/resource/:id，只带附件身份，同源免登录
  'resource-view'
];
const tabMenuCanOpenNew = computed(() => STANDALONE_KINDS.includes(tabMenu.kind as WorkspaceTabKind));

/**
 * 滚轮横滚（VS Code/Trae 范式）：竖向滚轮折算进 scrollLeft，代替拖滚动条。
 * 用缓动滑行而非一次跳到位，跟手感和连续滚动的手势更接近；横向滚轮（触控板横扫）交浏览器原生处理。
 */
const GLIDE_EASE = 0.2; // 每帧向目标逼近的比例，越小越「滑」
let glideTarget = 0;
let glideRaf = 0;
/** 本轮滑行停稳后是否要按滚动位置同步激活 tab */
let pendingActivateSync = false;
/** 指针在 tab 条上的最新横坐标：滑行时 tab 从指针底下划过，停稳后以指针压住的那一格为准 */
let pointerX = 0;
/** 由滚轮滑行引起的激活：跳过「激活入视」，否则会和滑行位置互相拽 */
let suppressEnsure = false;

function stopGlide(el: HTMLElement) {
  if (glideRaf) {
    cancelAnimationFrame(glideRaf);
    glideRaf = 0;
  }
  pendingActivateSync = false;
  glideTarget = el.scrollLeft;
}

function glideTo(el: HTMLElement, target: number) {
  glideTarget = target;
  if (glideRaf) {
    return;
  }
  const settle = () => {
    el.scrollLeft = glideTarget;
    glideRaf = 0;
    if (pendingActivateSync && tabsRef.value === el) {
      pendingActivateSync = false;
      syncActiveFromScroll(el);
    }
  };
  const tick = () => {
    const current = el.scrollLeft;
    const diff = glideTarget - current;
    // 容差 1px：浏览器对 scrollLeft 按整像素取整，最后残差会稳定在 1px，更小的逼近量会被抹平
    if (Math.abs(diff) <= 1) {
      settle();
      return;
    }
    const next = current + diff * GLIDE_EASE;
    if (Math.abs(next - current) < 1) {
      settle(); // 递增量已被取整抹平，再算也是原地，直接收尾
      return;
    }
    el.scrollLeft = next;
    glideRaf = requestAnimationFrame(tick);
  };
  glideRaf = requestAnimationFrame(tick);
}

/** 滑行停稳后按「指针位置」选 tab：指针压在哪个 tab 上，页面就切到哪个 */
function syncActiveFromScroll(el: HTMLElement) {
  const tabs = Array.from(el.querySelectorAll<HTMLElement>('.wb-tab'));
  if (!tabs.length) {
    return;
  }
  // 以「指针落在哪个 tab 上」为准：滑行时是 tab 从指针底下划过，用户眼睛盯的就是指针那一格
  let hit = -1;
  let hitDist = Infinity;
  for (let i = 0; i < tabs.length; i++) {
    const rect = tabs[i].getBoundingClientRect();
    const dist = pointerX < rect.left ? rect.left - pointerX : pointerX > rect.right ? pointerX - rect.right : 0;
    if (dist === 0) {
      hit = i;
      break;
    }
    if (dist < hitDist) {
      hitDist = dist;
      hit = i;
    }
  }
  const key = props.tabs[hit]?.key;
  if (!key || key === props.activeKey) {
    return;
  }
  suppressEnsure = true;
  emit('update:activeKey', key);
}

/** 只有指针落在 tab 条上才接管滚轮，其余区域（内容区等）保持页面原有滚动 */
function onStripWheel(event: WheelEvent) {
  const el = tabsRef.value;
  if (!el || !(event.target instanceof Node) || !el.contains(event.target)) {
    return;
  }
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
    return;
  }
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 0) {
    return; // tab 全部装得下，没有可滚的，放行页面滚动
  }
  event.preventDefault();
  pointerX = event.clientX;
  // deltaMode：0=像素 1=行 2=页
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientWidth : 1;
  const next = glideTarget + event.deltaY * unit;
  pendingActivateSync = true; // 停稳后同步激活（滑行期间不切，避免页面连续抖动）
  glideTo(el, Math.min(max, Math.max(0, next)));
}

/** 滑行途中移动指针也要更新锚点，停稳时按「最后停留的那一格」激活 */
function onStripMouseMove(event: MouseEvent) {
  const el = tabsRef.value;
  if (el && event.target instanceof Node && el.contains(event.target)) {
    pointerX = event.clientX;
  }
}

function onTabContextMenu(tab: WorkspaceTab, event: MouseEvent) {
  tabMenu.visible = true;
  tabMenu.x = event.clientX;
  tabMenu.y = event.clientY;
  tabMenu.key = tab.key;
  tabMenu.index = props.tabs.findIndex((t) => t.key === tab.key);
  tabMenu.kind = tab.kind;
}

/** 菜单命令：关闭走本地脏确认；其余关闭族语义上抛宿主（useWorkspaceTabs 承接） */
function onMenuCommand(cmd: TabMenuCommand) {
  const key = tabMenu.key;
  tabMenu.visible = false;
  if (cmd === 'close') {
    void requestClose(key);
    return;
  }
  emit('tab-action', cmd, key);
}

/* ---------------- tab 条尾部「+」：开新页入口 ---------------- */

/** 按权限过滤后的入口清单（与零 tab 空态卡同一份 launcherEntries） */
const openEntries = computed(() => LAUNCHER_ENTRIES.filter((e) => !e.perm || checkPermi(e.perm)));

/** 选入口：只抛命令，开什么 tab 由宿主 onLauncherCommand 分发（本组件零业务） */
function onOpenTool(cmd: LauncherCommand) {
  emit('open-tool', cmd);
}

/** 激活 tab 自动滚入可视区（只动横向，不碰纵向与页面滚动） */
watch(
  () => props.activeKey,
  () => {
    void nextTick(() => {
      if (suppressEnsure) {
        suppressEnsure = false; // 滚轮滑行定位的激活：位置已经是目标位置，不再二次滚动
        return;
      }
      const el = tabsRef.value;
      const active = el?.querySelector<HTMLElement>('.wb-tab.is-active');
      if (!el || !active) {
        return;
      }
      stopGlide(el); // 切 tab 的直接定位优先于滚轮滑行，先掐掉进行中的动画
      const box = el.getBoundingClientRect();
      const tab = active.getBoundingClientRect();
      const margin = 4;
      /**
       * 右缘预留：tab 溢出时「+」靠 sticky 钉在轨道右缘，会压住末屏 tab 的尾巴，
       * 故入视判定要给加号（24px + 间距 + 左侧渐隐 12px）让出宽度。
       */
      const rightReserve = 34;
      if (tab.left < box.left) {
        el.scrollLeft -= box.left - tab.left + margin;
      } else if (tab.right > box.right - rightReserve) {
        el.scrollLeft += tab.right - (box.right - rightReserve) + margin;
      }
    });
  },
  { immediate: true }
);

/** 关闭请求：脏 tab 无锚点（中键、表单取消）时走模态确认，其余直接关 */
async function requestClose(key: string) {
  const tab = props.tabs.find((t) => t.key === key);
  if (!tab) {
    return;
  }
  if (!tab.dirty) {
    emit('close', key);
    return;
  }
  try {
    await modal.confirm(`「${tab.title}」内容尚未保存，关闭后将丢失修改，确定关闭吗？`, { customClass: 'db-scope' });
    emit('close', key);
  } catch {
    /* 用户取消，tab 保留 */
  }
}

/** 输入区/代码编辑器内的按键不抢（避免打断输入与 CodeMirror 自带快捷键） */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    target.isContentEditable ||
    !!target.closest('.cm-editor')
  );
}

function onKeydown(event: KeyboardEvent) {
  if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) {
    return;
  }
  if (isTypingTarget(event.target)) {
    return;
  }
  if (event.key === 'PageDown') {
    event.preventDefault();
    step(1);
  } else if (event.key === 'PageUp') {
    event.preventDefault();
    step(-1);
  }
}

function step(delta: 1 | -1) {
  const len = props.tabs.length;
  if (len <= 1) {
    return;
  }
  const idx = props.tabs.findIndex((t) => t.key === props.activeKey);
  if (idx < 0) {
    return;
  }
  emit('update:activeKey', props.tabs[(idx + delta + len) % len].key);
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  /**
   * 显式注册成非被动监听，保证 preventDefault 一定生效（否则页面会跟着滚）。
   * 挂在常驻的面板根节点上，指针落在 tab 条内时由 onStripWheel 判断接管。
   */
  panelRef.value?.addEventListener('wheel', onStripWheel, { passive: false });
  panelRef.value?.addEventListener('mousemove', onStripMouseMove, { passive: true });
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  panelRef.value?.removeEventListener('wheel', onStripWheel);
  panelRef.value?.removeEventListener('mousemove', onStripMouseMove);
  if (glideRaf) {
    cancelAnimationFrame(glideRaf);
    glideRaf = 0;
  }
});
</script>

<style lang="scss" scoped>
.ws-panel {
  /* tab 条占高（上下 2px 外边距 + 34px 本体）：内嵌画布检查器按它上顶对齐卡片顶缘 */
  --ws-panel-strip-h: 38px;

  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  /* 中栏面板底色＝白（--el-bg-color），tab 条与内容区都吃这一层。
     不要换成 --db-bg（#f2f2f7）：会从白变淡灰，2026-11-01 用户反馈「颜色不正」（decisions.md §十六） */
  background: var(--el-bg-color, #fff);
}

/* 激活的是画布 tab：中栏改为灰色工作底，左侧检查器与右侧画布各自成为独立白卡（与资源树抽屉同语言） */
.ws-panel.is-canvas-pane {
  position: relative;
  background: var(--db-bg-sunken, #f4f4f5);
}

/* 右侧白卡：包住 tab 条 + 画布；左缘让出检查器宽度和 8px 间隙 */
.ws-panel.is-canvas-pane::before {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: calc(var(--ws-canvas-rail-w, 0px) + var(--ws-canvas-rail-gap, 0px));
  z-index: 0;
  background: var(--el-bg-color, #fff);
  border-radius: var(--db-r-card);
  pointer-events: none;
}

.ws-panel__strip {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  /* 34px + 无上外边距：tab 条与顶部 header、AI 栏头、资源树头齐成一条线 */
  height: 34px;
  margin: 2px 4px;
  padding: 0 4px;
  border-radius: var(--db-r-card);
  background: var(--wb-tab-track-bg);
  /* 内嵌画布左检查器上顶后占住卡片左缘：tab 条左缘让出检查器宽度 + 灰色间隙 + 4px 间距 */
  position: relative;
  z-index: 1;
  margin-left: calc(4px + var(--ws-canvas-rail-w, 0px) + var(--ws-canvas-rail-gap, 0px));
  transition: margin-left 0.2s ease;
  /* 原先这里挂着 backdrop-filter，但它的 backdrop 是父面板的不透明白底——糊纯色等于没糊（decisions.md §十六-1/5）。
     等 tab 条真做吸顶改造、背后有内容流过了再加回来。 */
}

/* 拖拽调整检查器宽度时关掉 tab 条让位的过渡，避免拖拽滞后 */
.ws-panel:has(.databus-editor.is-inspector-resizing) .ws-panel__strip {
  transition: none;
}

.ws-panel__tabs {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  overflow-y: hidden;
  /* 无可见滚动条（VS Code/Trae 范式）：溢出靠 hover 滚轮横滚，不占视觉 */
  scrollbar-width: none;
  -ms-overflow-style: none;
  min-width: 0;
  padding: 3px 0;

  &::-webkit-scrollbar {
    display: none;
  }
}

.wb-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  /* 可压缩（Trae 一阶降级）：内容宽为基准、上限 200px，超出容器先压到 128px 才轮到横滚 */
  flex: 0 1 auto;
  min-width: 128px;
  height: 24px;
  padding: 0 6px 0 10px;
  max-width: 200px;
  border-radius: var(--db-r-control);
  background: var(--wb-tab-bg);
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;

  &:hover {
    background: var(--wb-tab-hover-bg);
  }

  &.is-active {
    background: var(--wb-tab-card-bg);
    color: var(--el-text-color-primary, #1d2129);
    font-weight: 600;
    box-shadow: var(--wb-tab-card-shadow);
  }

  /* 图标保留按 kind 的多色区分，只做透明度降噪：未激活略收，激活/hover 提亮 */
  &__icon {
    font-size: 14px;
    flex-shrink: 0;
    opacity: 0.85;
    transition: opacity 0.15s ease;

    .wb-tab:hover &,
    .wb-tab.is-active & {
      opacity: 1;
    }
  }

  /*
    标题吃掉剩余宽度：tab 有 128px 最小宽，短标题（如「设置」）时不设 flex 会把
    关闭位顶到文字后头、剩下一截空胶囊，所以让标题撑满，× 才贴在胶囊右内缘。
    min-width:0 保证 ellipsis 能生效（flex 子项默认不被压缩）。
  */
  &__title {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* 关闭位（VS Code 同款三态）：干净态仅 hover/激活淡显 ×；脏态圆点常显，hover 回退 × */
  &__tail {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    border-radius: 4px;
    transition: background-color 0.15s ease;

    &:hover {
      background: var(--el-fill-color, #e9e9eb);
    }

    &.is-dirty .wb-tab__close {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
    }
  }

  &__dirty {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--el-color-warning, #e6a23c);
    transition: opacity 0.15s ease;
  }

  &__close {
    font-size: 12px;
    opacity: 0;
    transition: opacity 0.15s ease;

    .wb-tab:hover & {
      opacity: 1;
    }
  }

  &.is-active &__close {
    opacity: 0.6;
  }

  &.is-active:hover &__close {
    opacity: 1;
  }

  /* 脏态：× 只在 hover 出现，覆盖掉激活态的 0.6 淡显，避免与圆点叠在一起 */
  &__tail.is-dirty &__close {
    opacity: 0;
  }

  &:hover &__tail.is-dirty &__close {
    opacity: 1;
  }

  &:hover &__dirty {
    opacity: 0;
  }
}

/*
  tab 条「+」的 sticky 挂在 el-dropdown 外壳上，而不是里面的 button：
  sticky 元素只能在自己父盒内偏移，壳默认 inline-block 且与按钮同宽，
  按钮自身 sticky 没有可偏移空间，溢出时只会跟着 tab 一起滚走。
*/
.ws-panel__tabs .wb-tab-add-wrap {
  position: sticky;
  right: 0;
  z-index: 3;
  display: inline-flex;
  flex-shrink: 0;
  margin-left: 2px;
}

/*
  tab 条「+」按钮本体：定位与钉边由外层壳承担，这里只管方块视觉。
  底色与轨道同构（轨道色叠在面板底上，两层与 .ws-panel__strip 完全一致），所以视觉上
  看不出一个方块；最底层是不透明面板色，滚到加号底下的 tab 仍然被挡住。
  （旧版用比轨道亮一档的实色 + 12px 左渐隐，末个 tab 与「+」之间留出一条灰块显得脏，
   2026-11-01 用户反馈后改为同色、去掉渐隐。）
*/
.wb-tab-add {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  /* 方形小圆角（Trae 同款）：24px 见方配 6px，再大就成圆点/胶囊 */
  border-radius: 6px;
  background:
    linear-gradient(var(--wb-tab-track-bg), var(--wb-tab-track-bg)),
    var(--el-bg-color, #fff);
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: color 0.15s ease;

  &:hover {
    /* 半透明叠加层压在不透明底上：保住轨道质感，又不会让底下滚过的 tab 透出来 */
    background:
      linear-gradient(var(--wb-tab-hover-bg), var(--wb-tab-hover-bg)),
      linear-gradient(var(--wb-tab-track-bg), var(--wb-tab-track-bg)),
      var(--el-bg-color, #fff);
    color: var(--el-text-color-primary, #1d2129);
  }

  &__icon {
    font-size: 15px;

    /* lucide 默认 2px 描边在小尺寸下偏细，加粗一档才显得精致 */
    :deep(g) {
      stroke-width: 2.2;
    }
  }

  /* 下拉项图标：继承 launcherEntries 的每项一色（与空态卡视觉一致） */
  &__menu-icon {
    margin-right: 10px;
    font-size: 16px;

    :deep(g) {
      stroke-width: 2.4;
    }
  }
}

/* tab 条「+」下拉统一走全局 .db-menu-popper（行高 / 圆角 / hover 与其它菜单一致），
   不再单独维护 wb-tab-add-popper 一套尺寸 */

.ws-panel__body {
  flex: 1;
  min-height: 0;
  position: relative;
  /* 置于 tab 条之上：内嵌画布检查器可上顶越过 tab 条高度（tab 条左缘已让位） */
  z-index: 1;
  /* 不再自铺底色：吃父层 .ws-panel 的白底 */
}

.ws-panel__pane {
  position: absolute;
  inset: 0;
  min-width: 0;
}

/* 全部 tab 关掉后的引导空态（统一 .db-empty 基元，仅覆盖占满高度） */
.ws-panel__empty {
  height: 100%;
  justify-content: center;
}
</style>
