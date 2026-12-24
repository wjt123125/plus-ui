<!--
  数据空间表单项：schema 叶子 / switchRoute / 脚本三个表单共用。
  改名校验与全树路径引用联动内聚在本件；切换节点时从 ElNode.cmpId 同步。
  hint/placeholder 随宿主场景不同（脚本 nodeId 语义）由 props 覆盖。
-->
<template>
  <el-form-item required :error="spaceError || undefined">
    <template #label>
      <span class="cmp-label">
        数据空间
        <el-tooltip :content="hintText" placement="top" :show-after="200">
          <el-icon class="cmp-label__help"><QuestionFilled /></el-icon>
        </el-tooltip>
      </span>
    </template>
    <el-input
      v-model="name"
      :placeholder="placeholderText"
      clearable
      @change="onChange"
    />
  </el-form-item>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElFormItem, ElIcon, ElInput, ElMessage, ElTooltip } from 'element-plus';
import { QuestionFilled } from '@element-plus/icons-vue';
import { useElTreeModelInject } from '../../../composables/useElTreeModel';
import { SPACE_NAME_RE } from './constants';
import { usePropsContext } from './usePropsContext';

defineOptions({ name: 'DataSpaceField' });

const props = withDefaults(
  defineProps<{
    placeholder?: string;
    /** 脚本叶子：hint 换成 nodeId 即数据空间名 + output(字段, 值) 写出写法的说明 */
    scriptHint?: boolean;
    /** CHAIN 子流程：读写 ElNode.tag（子链出参挂载名），hint 换成出参挂载说明 */
    chain?: boolean;
  }>(),
  {
    placeholder: '',
    scriptHint: false,
    chain: false
  }
);

const emit = defineEmits<{ (e: 'data-change'): void }>();

const ctx = usePropsContext();
const treeModel = useElTreeModelInject();

const name = ref('');
const spaceError = ref('');

/** 占位文案：宿主显式传入优先，否则按普通节点 / CHAIN 场景兜底 */
const placeholderText = computed(
  () =>
    props.placeholder ||
    (props.chain
      ? '如 chain1（字母开头，字母数字下划线）'
      : '如 httpRequest1（字母开头，字母数字下划线）')
);

/** 说明文案随当前输入实时拼出数据空间路径；脚本/CHAIN 场景整句不同 */
const hintText = computed(() => {
  const space = name.value || '数据空间名';
  if (props.scriptHint) {
    return `脚本 nodeId 即数据空间名（画布唯一）；脚本内用 output(字段, 值) 写出，引用路径为 $.nodes.${space}.<字段>`;
  }
  if (props.chain) {
    return `子链出参挂在 $.nodes.${space}.<出参> 下；画布内唯一，改名会联动更新引用`;
  }
  return `组件产出挂在 $.nodes.${space}.<字段> 下；画布内唯一，改名会联动更新引用`;
});

// 分支组件互斥渲染，切节点即重建；immediate 同步当前叶子的数据空间名（叶子 cmpId / CHAIN tag）
watch(
  () => [
    ctx.elNode.value?.id,
    props.chain ? ctx.elNode.value?.tag : ctx.elNode.value?.cmpId
  ] as const,
  () => {
    const n = ctx.elNode.value;
    name.value = (props.chain ? n?.tag : n?.cmpId) ?? '';
    spaceError.value = '';
  },
  { immediate: true }
);

/** 数据空间改名：校验 → renameDataSpace 联动替换全树路径引用 → 重投影 */
function onChange() {
  const n = ctx.elNode.value;
  if (!n) return;
  const newName = name.value.trim();
  const oldName = (props.chain ? n.tag : n.cmpId) ?? '';
  if (newName === oldName) {
    spaceError.value = '';
    name.value = oldName;
    return;
  }
  if (!SPACE_NAME_RE.test(newName)) {
    spaceError.value = '字母开头，只能含字母、数字、下划线';
    ElMessage.error('数据空间名不合法：字母开头，只能含字母、数字、下划线');
    name.value = oldName;
    return;
  }
  if (treeModel.isDataSpaceNameTaken(newName, n.id)) {
    spaceError.value = '数据空间名已被其他组件占用';
    ElMessage.error(`数据空间名「${newName}」已被占用，画布内必须唯一`);
    name.value = oldName;
    return;
  }
  const updated = treeModel.renameDataSpace(n.id, newName);
  spaceError.value = '';
  name.value = newName;
  if (updated > 0) {
    ElMessage.success(`数据空间已改名，联动更新了 ${updated} 处路径引用`);
  }
  // 改名可能改动了其他叶子的 data，统一走 commit 重投影 + 刷新 EL 预览
  emit('data-change');
}
</script>

<style scoped>
.cmp-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cmp-label__help {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  cursor: help;
}

.cmp-label__help:hover {
  color: var(--el-color-primary);
}
</style>
