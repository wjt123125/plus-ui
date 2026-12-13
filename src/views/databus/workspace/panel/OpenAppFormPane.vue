<!--
  开放应用详情/编辑 pane（kind=open-app-form）。
  形态完全对齐 alert-rule-form（告警规则编辑 tab），不另起视觉：
  头部条（状态点 + 标题 + 应用编码 + 启用开关）+ 居中内容列（全局 .db-pane-inner）+ 底部操作条。

  两个 tab（el-tabs + 全局 db-tabs）：
  - 基本信息：应用编码/名称、鉴权方式、每分钟上限、调用范围、允许链路、IP 白名单、备注；
  - 密钥：行内签发（用途备注必填 + 过期时间 + 签发按钮）+ 一次性令牌条 +
    密钥列表（用途为标题，前缀/时间收进 hover 提示，行尾三点菜单：吊销/重新激活/删除）。
  密钥单独成 tab 而不是再加一层抽屉：它随应用生命周期变化，明文又只在签发响应里出现一次，
  放在详情里原地签发与对账即可，少一层浮层，也不会出现「打开抽屉后看不见应用列表」的割裂。

  红线：无路由依赖、不 import Layout、不自行 router.push；保存/取消一律 emit 上抛。
-->
<template>
  <div class="open-app-form">
    <header class="open-app-form__head">
      <el-tooltip
        :content="form.status === '0' ? '已启用' : '已停用'"
        placement="top"
        :show-after="200"
      >
        <span
          class="open-app-form__dot"
          :class="form.status === '0' ? 'is-enabled' : 'is-disabled'"
          aria-hidden="true"
        />
      </el-tooltip>
      <span class="open-app-form__title">{{ isEdit ? '编辑应用' : '新增应用' }}</span>
      <span v-if="form.appCode" class="open-app-form__code">{{ form.appCode }}</span>
      <span class="open-app-form__spacer" />
      <span v-if="dirty" class="open-app-form__dirty">有未保存的改动</span>
      <el-tooltip content="停用后该应用的全部密钥立即失效" placement="top" :show-after="200">
        <el-switch v-model="form.status" active-value="0" inactive-value="1" size="default" />
      </el-tooltip>
    </header>

    <div class="open-app-form__scroll">
      <!-- 内容列与其它 pane 同口径：全局 .db-pane-inner 限宽居中 -->
      <div v-loading="detailLoading" class="db-pane-inner">
        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-position="top"
          class="open-app-form__body"
        >
          <el-tabs v-model="activeTab" class="open-app-form__tabs db-tabs">
            <el-tab-pane label="基本信息" name="basic">
              <div class="open-app-form__row">
                <el-form-item prop="appCode">
                  <template #label>
                    应用编码
                    <el-tooltip
                      content="外部系统唯一标识，如 erp-sync；仅字母、数字、下划线、短横线，2-64 位"
                      placement="top"
                      :show-after="200"
                    >
                      <SvgIcon icon-class="lucide:info" class="open-app-form__help" />
                    </el-tooltip>
                  </template>
                  <el-input v-model="form.appCode" maxlength="64" />
                </el-form-item>
                <el-form-item label="应用名称" prop="appName">
                  <el-input v-model="form.appName" maxlength="128" />
                </el-form-item>
              </div>

              <div class="open-app-form__row">
                <el-form-item label="鉴权方式" prop="authType">
                  <el-select v-model="form.authType" class="open-app-form__full">
                    <el-option label="API Key（Bearer 头带令牌）" value="API_KEY" />
                    <el-option label="API Key + 签名（预留）" value="HMAC" />
                  </el-select>
                </el-form-item>
                <el-form-item prop="rateLimit">
                  <template #label>
                    每分钟上限
                    <el-tooltip content="按密钥计数，超出返回 429" placement="top" :show-after="200">
                      <SvgIcon icon-class="lucide:info" class="open-app-form__help" />
                    </el-tooltip>
                  </template>
                  <el-input
                    :model-value="form.rateLimit == null ? '' : String(form.rateLimit)"
                    @update:model-value="handleRateLimitUpdate"
                  >
                    <template #suffix><span class="open-app-form__unit">次/分钟</span></template>
                  </el-input>
                </el-form-item>
              </div>

              <el-form-item label="调用范围" prop="scopes">
                <!-- 与「上架物料 · 标签」同一款平铺 chips：点选 toggle，再点取消 -->
                <TagSelect v-model="form.scopes" :options="scopeTagOptions" />
              </el-form-item>

              <div class="open-app-form__row">
                <el-form-item prop="allowedChains">
                  <template #label>
                    允许链路
                    <el-tooltip content="只放行选中的已发布链路；留空表示全部允许" placement="top" :show-after="200">
                      <SvgIcon icon-class="lucide:info" class="open-app-form__help" />
                    </el-tooltip>
                  </template>
                  <ChainSelect
                    :model-value="allowedChainCodes"
                    multiple
                    status="ENABLED"
                    :show-status-tag="false"
                    placeholder="不限制"
                    @update:model-value="onAllowedChainsChange"
                  />
                </el-form-item>
                <el-form-item prop="ipAllowlist">
                  <template #label>
                    IP 白名单
                    <el-tooltip content="IP 逗号分隔；留空表示不限制" placement="top" :show-after="200">
                      <SvgIcon icon-class="lucide:info" class="open-app-form__help" />
                    </el-tooltip>
                  </template>
                  <el-input v-model="form.ipAllowlist" />
                </el-form-item>
              </div>

              <el-form-item prop="remark">
                <template #label>
                  备注
                  <el-tooltip content="用途、对接方、联系人等，方便以后辨认" placement="top" :show-after="200">
                    <SvgIcon icon-class="lucide:info" class="open-app-form__help" />
                  </el-tooltip>
                </template>
                <el-input v-model="form.remark" type="textarea" :rows="4" maxlength="255" />
              </el-form-item>
            </el-tab-pane>

            <el-tab-pane label="密钥" name="keys">
              <div v-if="!isEdit" class="open-app-form__empty">
                <p>密钥挂在已保存的应用下：先填写基本信息并保存，再回来签发密钥。</p>
                <el-button @click="activeTab = 'basic'">去填写基本信息</el-button>
              </div>

              <template v-else>
                <div class="open-app-form__row">
                  <el-form-item required>
                    <template #label>
                      用途备注
                      <el-tooltip
                        content="谁在用，如 ERP 生产环境 · 财务系统调用；列表里按这条用途区分密钥"
                        placement="top"
                        :show-after="200"
                      >
                        <SvgIcon icon-class="lucide:info" class="open-app-form__help" />
                      </el-tooltip>
                    </template>
                    <el-input v-model="keyForm.remark" maxlength="100" />
                  </el-form-item>
                  <el-form-item>
                    <template #label>
                      过期时间
                      <el-tooltip content="留空＝长期有效" placement="top" :show-after="200">
                        <SvgIcon icon-class="lucide:info" class="open-app-form__help" />
                      </el-tooltip>
                    </template>
                    <el-date-picker
                      v-model="keyForm.expiresAt"
                      type="datetime"
                      value-format="YYYY-MM-DDTHH:mm:ss"
                      clearable
                      class="open-app-form__full"
                    />
                  </el-form-item>
                </div>

                <div class="open-app-form__issue">
                  <el-button
                    v-hasPermi="['databus:open:key']"
                    type="primary"
                    :loading="issuing"
                    @click="issueKey"
                  >
                    签发密钥
                  </el-button>
                </div>

                <el-alert
                  v-if="newToken"
                  class="open-app-form__token"
                  type="warning"
                  :closable="false"
                  show-icon
                  title="令牌只显示这一次，关掉后无法再查看，请立即复制保存"
                >
                  <div class="open-app-form__token-value">
                    <span class="db-mono">{{ newToken }}</span>
                    <el-button size="small" text type="primary" @click="copyToken">复制</el-button>
                  </div>
                </el-alert>

                <div class="open-app-form__sub-title">已签发密钥</div>
                <div v-loading="keyLoading" class="open-app-form__keys">
                  <el-empty v-if="!keyLoading && !keys.length" description="还没有密钥" />
                  <ul v-else class="db-list db-list--framed">
                    <li v-for="key in keys" :key="String(key.id)" class="db-row db-float">
                      <span class="db-row__icon open-app-form__key-tile">
                        <SvgIcon icon-class="lucide:key-round" />
                      </span>
                      <div class="db-row__meta">
                        <div class="db-row__line">
                          <StatusDot
                            :tone="key.status === '0' ? 'success' : 'info'"
                            :label="key.status === '0' ? '有效' : '已吊销'"
                          />
                          <span class="db-row__name" :title="key.remark || undefined">
                            {{ key.remark || '未填写用途' }}
                          </span>
                        </div>
                        <div class="db-row__hint db-row__hint--indent">
                          <div class="db-row__summary">
                            <span class="db-mono">{{ key.keyPrefix }}…</span> · 创建
                            {{ fmtTime(key.createTime) }} · 最近使用 {{ fmtTime(key.lastUsedAt) || '未使用' }}
                          </div>
                          <div class="db-row__hint-line db-row__hint-time">
                            过期 {{ fmtTime(key.expiresAt) || '长期' }}
                          </div>
                        </div>
                      </div>
                      <div class="db-row__ops" @click.stop>
                        <el-dropdown
                          trigger="click"
                          placement="bottom-end"
                          popper-class="db-menu-popper"
                          @command="(cmd: string) => onKeyCommand(key, cmd)"
                        >
                          <el-button size="small" text class="db-row__more" aria-label="更多操作">
                            <svg class="db-row__dots" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                              <circle cx="12" cy="5" r="2.4" fill="currentColor" />
                              <circle cx="12" cy="12" r="2.4" fill="currentColor" />
                              <circle cx="12" cy="19" r="2.4" fill="currentColor" />
                            </svg>
                          </el-button>
                          <template #dropdown>
                            <el-dropdown-menu>
                              <el-dropdown-item
                                v-if="key.status === '0'"
                                v-hasPermi="['databus:open:key']"
                                class="db-menu-item is-warning"
                                command="revoke"
                              >
                                <SvgIcon icon-class="lucide:ban" /><span>吊销</span>
                              </el-dropdown-item>
                              <el-dropdown-item
                                v-else
                                v-hasPermi="['databus:open:key']"
                                class="db-menu-item is-success"
                                command="activate"
                              >
                                <SvgIcon icon-class="lucide:rotate-ccw" /><span>重新激活</span>
                              </el-dropdown-item>
                              <el-dropdown-item
                                v-hasPermi="['databus:open:key']"
                                class="db-menu-item is-danger"
                                divided
                                @click.prevent
                              >
                                <DbConfirmBubble
                                  title="删除密钥"
                                  :content="`删除后记录消失，使用「${key.keyPrefix}…」的外部系统立即失效。确认删除？`"
                                  confirm-text="删除"
                                  danger
                                  @confirm="removeKey(key)"
                                >
                                  <span class="db-menu-trigger">
                                    <SvgIcon icon-class="lucide:trash" /><span>删除</span>
                                  </span>
                                </DbConfirmBubble>
                              </el-dropdown-item>
                            </el-dropdown-menu>
                          </template>
                        </el-dropdown>
                      </div>
                    </li>
                  </ul>
                </div>
              </template>
            </el-tab-pane>
          </el-tabs>
        </el-form>
      </div>
    </div>

    <footer class="open-app-form__footer">
      <span class="hint">保存后立即生效，停用应用会让其全部密钥立即失效。</span>
      <span class="open-app-form__spacer" />
      <DbConfirmBubble
        v-if="dirty"
        title="放弃修改"
        content="当前修改尚未保存，离开后本次编辑将丢失。"
        confirm-text="放弃"
        danger
        @confirm="emit('cancel')"
      >
        <el-button>取 消</el-button>
      </DbConfirmBubble>
      <el-button v-else @click="emit('cancel')">取 消</el-button>
      <el-button type="primary" :loading="submitting" @click="handleSubmit">确 定</el-button>
    </footer>
  </div>
</template>

<script setup lang="ts" name="OpenAppFormPane">
import { ElMessage, ElMessageBox } from 'element-plus';
import type { FormRules } from 'element-plus';
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import {
  activateOpenKey,
  addOpenApp,
  createOpenKey,
  delOpenKey,
  getOpenApp,
  listOpenKeys,
  OPEN_SCOPE_OPTIONS,
  revokeOpenKey,
  updateOpenApp
} from '@/api/databus/open';
import type {
  OpenAppBo,
  OpenAppStatus,
  OpenAppVo,
  OpenAuthType,
  OpenKeyVo
} from '@/api/databus/open/types';
import DbConfirmBubble from '@/views/databus/components/DbConfirmBubble.vue';
import modal from '@/plugins/modal';
import TagSelect from '@/views/databus/workspace/market/TagSelect.vue';
import ChainSelect from '@/views/databus/editor/components/common/ChainSelect.vue';
import StatusDot from '../components/StatusDot.vue';
import type { OpenAppSaved } from '../workbench.types';

/**
 * 开放应用详情/编辑主体。
 * - appId='new' 即新建；数字为编辑（挂载/令牌变化时按主键 GET 回显，脏态不覆盖用户输入）
 * - 保存成功 emit('saved', payload)，由宿主关 tab / 刷新列表 / 改标题
 * - 表单快照比对上报 dirty-change，供 tab 条脏圆点与关闭确认
 */
const props = withDefaults(
  defineProps<{
    appId: number | string;
    /** 宿主刷新令牌：他处改同一应用后自增（表单已脏时不覆盖用户输入） */
    refreshToken?: number;
  }>(),
  { refreshToken: 0 }
);

const emit = defineEmits<{
  (e: 'saved', payload: OpenAppSaved): void;
  (e: 'cancel'): void;
  (e: 'dirty-change', dirty: boolean): void;
}>();

const detailLoading = ref(false);
const submitting = ref(false);
const formRef = ref<ElFormInstance>();

const isEdit = computed(() => props.appId !== 'new');

/** 当前激活的 tab；载入时重置到「基本信息」，避免上次停在密钥后新增仍停留原地 */
const activeTab = ref<'basic' | 'keys'>('basic');

/** 基本信息 tab 上的字段：校验失败时若命中则切回该 tab（密钥 tab 无受校验字段，不参与切换） */
const BASIC_TAB_FIELDS = new Set([
  'appCode',
  'appName',
  'authType',
  'rateLimit',
  'scopes',
  'allowedChains',
  'ipAllowlist',
  'remark'
]);

interface AppFormModel {
  appCode: string;
  appName: string;
  /** 多选值，提交时拼成逗号串 */
  scopes: string[];
  allowedChains: string;
  rateLimit?: number;
  ipAllowlist: string;
  authType: OpenAuthType;
  status: OpenAppStatus;
  remark: string;
}

function emptyForm(): AppFormModel {
  return {
    appCode: '',
    appName: '',
    scopes: [],
    allowedChains: '',
    rateLimit: 60,
    ipAllowlist: '',
    authType: 'API_KEY',
    status: '0',
    remark: ''
  };
}

const form = ref<AppFormModel>(emptyForm());

/** 允许链路：库里存逗号串，选择器吃数组；空与 * 都表示不限制 */
const allowedChainCodes = computed<string[]>(() => {
  const raw = form.value.allowedChains.trim();
  if (!raw || raw === '*') return [];
  return raw.split(',').map((c) => c.trim()).filter(Boolean);
});

function onAllowedChainsChange(codes: (string | number)[] | string | number) {
  const list = Array.isArray(codes) ? codes : codes === '' ? [] : [codes];
  form.value.allowedChains = list.map(String).join(',');
}

/** 调用范围候选：直接复用接口范围常量，落地为 TagSelect 的 chips */
const scopeTagOptions = OPEN_SCOPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }));

const rules: FormRules = {
  appCode: [
    { required: true, message: '请输入应用编码', trigger: 'blur' },
    {
      pattern: /^[A-Za-z0-9_-]{2,64}$/,
      message: '仅字母、数字、下划线与短横线，2-64 位',
      trigger: 'blur'
    }
  ],
  appName: [{ required: true, message: '请输入应用名称', trigger: 'blur' }],
  rateLimit: [{ required: true, message: '请输入每分钟上限', trigger: 'blur' }]
};

/** 数值输入：空串回落 undefined（必填校验提示），其余转数字 */
function handleRateLimitUpdate(value: string) {
  if (value === '') {
    form.value.rateLimit = undefined;
    return;
  }
  const num = Number(value);
  form.value.rateLimit = Number.isNaN(num) ? undefined : num;
}

/** scopes 以逗号字符串落库，前端拆成多选值 */
function splitScopes(scopes?: string | null): string[] {
  return (scopes ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function applyDetail(app: OpenAppVo) {
  form.value = {
    appCode: app.appCode ?? '',
    appName: app.appName ?? '',
    scopes: splitScopes(app.scopes),
    allowedChains: app.allowedChains ?? '',
    rateLimit: app.rateLimit ?? 60,
    ipAllowlist: app.ipAllowlist ?? '',
    authType: app.authType ?? 'API_KEY',
    status: app.status ?? '0',
    remark: app.remark ?? ''
  };
}

/* ------------------------------ 脏态 ------------------------------ */

/** 脏状态基线：与当前快照不等即为脏；密钥签发/吊销不进快照（不算表单改动） */
const dirty = ref(false);
/** null=尚未完成初次基线（mount 初始化期间不上报，避免瞬时脏误报闪跳） */
let baseline: string | null = null;

function snapshot(): string {
  return JSON.stringify(form.value);
}

function markBaseline() {
  baseline = snapshot();
  dirty.value = false;
  emit('dirty-change', false);
}

watch(
  () => snapshot(),
  (val) => {
    if (baseline === null) {
      return;
    }
    const next = val !== baseline && !detailLoading.value;
    if (next !== dirty.value) {
      dirty.value = next;
      emit('dirty-change', next);
    }
  }
);

/** 复位为新增表单并（编辑态）拉详情回显 */
async function load() {
  // 复位期间置空基线：watch 跳过上报，避免旧基线对比新表单造成脏点闪跳
  baseline = null;
  newToken.value = '';
  keyForm.remark = '';
  keyForm.expiresAt = null;
  activeTab.value = 'basic';
  if (!isEdit.value) {
    form.value = emptyForm();
    keys.value = [];
    await nextTick();
    markBaseline();
    return;
  }
  detailLoading.value = true;
  try {
    const { data } = await getOpenApp(props.appId);
    applyDetail(data ?? { appCode: '', appName: '' });
    await nextTick();
    markBaseline();
    await loadKeys();
  } catch {
    // 错误提示由 request 拦截器统一弹出
  } finally {
    detailLoading.value = false;
  }
}

onMounted(load);

watch(() => [props.appId, props.refreshToken], load);

/* ------------------------------ 保存 ------------------------------ */

function handleSubmit() {
  formRef.value?.validate(async (valid: boolean, invalidFields?: Record<string, unknown>) => {
    if (!valid) {
      // 错误字段可能在非当前 tab，按第一个失败字段切过去让用户看见
      const firstField = Object.keys(invalidFields ?? {})[0];
      if (firstField && BASIC_TAB_FIELDS.has(firstField)) {
        activeTab.value = 'basic';
      }
      return;
    }
    const payload: OpenAppBo = {
      id: isEdit.value ? props.appId : undefined,
      appCode: form.value.appCode.trim(),
      appName: form.value.appName.trim(),
      scopes: form.value.scopes.join(','),
      allowedChains: form.value.allowedChains.trim() || null,
      rateLimit: form.value.rateLimit ?? 60,
      ipAllowlist: form.value.ipAllowlist.trim() || null,
      authType: form.value.authType,
      status: form.value.status,
      remark: form.value.remark.trim() || null
    };
    submitting.value = true;
    try {
      if (isEdit.value) {
        await updateOpenApp(payload);
      } else {
        await addOpenApp(payload);
      }
      modal.msgSuccess(isEdit.value ? '修改成功' : '新增成功');
      markBaseline();
      emit('saved', { appCode: payload.appCode, appName: payload.appName, isNew: !isEdit.value });
    } finally {
      submitting.value = false;
    }
  });
}

/* ------------------------------ 密钥 ------------------------------ */

const keys = ref<OpenKeyVo[]>([]);
const keyLoading = ref(false);
const issuing = ref(false);
const newToken = ref('');
const keyForm = reactive<{ remark: string; expiresAt: string | null }>({ remark: '', expiresAt: null });

async function loadKeys() {
  if (!isEdit.value) {
    return;
  }
  keyLoading.value = true;
  try {
    const res = await listOpenKeys(props.appId);
    keys.value = res.data ?? [];
  } finally {
    keyLoading.value = false;
  }
}

async function issueKey() {
  if (!isEdit.value) {
    return;
  }
  const remark = keyForm.remark.trim();
  if (!remark) {
    ElMessage.warning('请填写密钥用途，之后才能认出是谁在用');
    return;
  }
  issuing.value = true;
  try {
    const res = await createOpenKey(props.appId, {
      remark,
      expiresAt: keyForm.expiresAt || undefined
    });
    newToken.value = res.data?.token ?? '';
    keyForm.remark = '';
    keyForm.expiresAt = null;
    ElMessage.success('密钥已签发');
    await loadKeys();
  } finally {
    issuing.value = false;
  }
}

function onKeyCommand(key: OpenKeyVo, command: string) {
  if (command === 'revoke') {
    revokeKey(key);
    return;
  }
  if (command === 'activate') {
    activateKey(key);
  }
}

async function revokeKey(key: OpenKeyVo) {
  await ElMessageBox.confirm(`吊销后该密钥立即失效，确认吊销「${key.keyPrefix}…」？`, '吊销密钥', {
    type: 'warning',
    confirmButtonText: '吊销',
    cancelButtonText: '取消'
  });
  await revokeOpenKey(key.id);
  ElMessage.success('已吊销');
  await loadKeys();
}

async function activateKey(key: OpenKeyVo) {
  await activateOpenKey(key.id);
  ElMessage.success('已重新激活');
  await loadKeys();
}

async function removeKey(key: OpenKeyVo) {
  await delOpenKey(key.id);
  ElMessage.success('已删除');
  await loadKeys();
}

/** 复制到剪贴板：令牌只在本次响应可见，复制失败时提示手动选择 */
async function copyToken() {
  try {
    await navigator.clipboard.writeText(newToken.value);
    ElMessage.success('令牌已复制');
  } catch {
    ElMessage.warning('复制失败，请手动选择文本');
  }
}

/** ISO 时间 → 本地可读（后端返回 yyyy-MM-ddTHH:mm:ss） */
function fmtTime(value?: string | null): string {
  return value ? value.replace('T', ' ').slice(0, 19) : '';
}
</script>

<style lang="scss" scoped>
/* pane 壳与 alert-rule-form 同口径：头部条 + 居中内容列 + 底部操作条 */
.open-app-form {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.open-app-form__head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--el-border-color-lighter, #ebeef5);
}

.open-app-form__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary, #1d2129);
  white-space: nowrap;
}

.open-app-form__code {
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.open-app-form__spacer {
  flex: 1;
}

.open-app-form__dirty {
  font-size: 12px;
  color: var(--el-color-warning, #e6a23c);
}

/* 状态点两句分开写（不做嵌套 &），与 alert-rule-form 一致 */
.open-app-form__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
  transition:
    background-color 0.2s ease,
    box-shadow 0.2s ease;
}

.open-app-form__dot.is-enabled {
  background-color: var(--el-color-success);
  box-shadow: 0 0 0 3px var(--el-color-success-light-9);
}

.open-app-form__dot.is-disabled {
  background-color: var(--el-text-color-placeholder);
  box-shadow: 0 0 0 3px var(--el-fill-color);
}

.open-app-form__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.open-app-form__footer {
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

.open-app-form {
  &__body {
    :deep(.el-form-item) {
      margin-bottom: 18px;
    }

    /* 校验反馈只留红框：错误文案不占位、不叠加，保持表单简洁 */
    :deep(.el-form-item__error) {
      display: none;
    }

    :deep(.el-form-item__label) {
      padding-bottom: 4px;
      font-weight: 500;
      color: var(--el-text-color-primary);
      line-height: 1.5;
    }

    :deep(.el-form-item__content) {
      line-height: 1.5;
    }
  }

  /* 两列一行（同告警规则表单）：短字段不再各占一行 */
  &__row {
    display: flex;
    align-items: flex-start;
    gap: 16px;

    > .el-form-item {
      flex: 1 1 0;
      min-width: 0;
    }
  }

  /* 说明收进 label 旁的细线 ⓘ：hover 才出现，不抢 label 的注意力 */
  &__help {
    margin-left: 5px;
    font-size: 12px;
    color: var(--el-text-color-placeholder);
    cursor: help;
    transition: color 0.15s;

    &:hover {
      color: var(--el-text-color-secondary);
    }
  }

  &__full {
    width: 100%;
  }

  /* 单位作为 suffix 收进同一个输入框，不另起灰块 */
  &__unit {
    padding-left: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    line-height: 1;
  }

  &__hint {
    margin-top: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    line-height: 1.4;
  }

  /* 页签胶囊样式统一走全局 .db-tabs（databus-tabs） */
  &__tabs {
    :deep(.el-tab-pane) {
      padding: 0 2px;

      .el-form-item:last-child {
        margin-bottom: 0;
      }
    }
  }

  /* ---------------- 密钥 tab ---------------- */

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
    padding: 16px 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);

    p {
      margin: 0;
    }
  }

  &__issue {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }

  &__token {
    margin-bottom: 18px;
  }

  &__token-value {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
    word-break: break-all;
  }

  &__sub-title {
    padding-bottom: 8px;
    font-weight: 500;
    color: var(--el-text-color-primary);
    line-height: 1.5;
  }

  &__keys {
    min-height: 120px;
  }

  &__key-tile {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    justify-content: center;
    font-size: 15px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
  }
}
</style>
