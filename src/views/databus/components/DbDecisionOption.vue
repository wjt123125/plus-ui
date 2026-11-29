<!--
  决定型菜单的一行（databus 通用件）：图标 + 主文案 + 灰说明 + 当前项勾标。

  它只负责「长什么样」，命令、禁用、键盘由外层 el-dropdown-item 负责；
  外层浮层挂 popper-class="db-scope db-decision-popper"（样式见
  assets/styles/databus/_element.scss），会话审批卡与输入坞配置卡的下拉（工作区 / 审批模式）共用。

  用法：
    <el-dropdown-item command="auto" :class="{ 'is-escalation': false }">
      <DbDecisionOption
        icon="lucide:repeat-2"
        label="自动审批"
        desc="纯只读的链路直接跑"
        :checked="mode === 'AUTO'"
      />
    </el-dropdown-item>
-->
<template>
  <div class="db-decision">
    <span class="db-decision__icon"><SvgIcon :icon-class="icon" /></span>
    <span class="db-decision__text">
      <span class="db-decision__label">{{ label }}</span>
      <span v-if="desc" class="db-decision__desc">{{ desc }}</span>
    </span>
    <SvgIcon v-if="checked" icon-class="lucide:check" class="db-decision__check" />
  </div>
</template>

<script setup lang="ts">
import { useLucideSubset } from '@/views/databus/workbench/composables/useLucideSubset';

defineOptions({ name: 'DbDecisionOption' });

useLucideSubset();

withDefaults(
  defineProps<{
    /** lucide 图标名（需在 useLucideSubset 子集里，离线也能渲染） */
    icon: string;
    label: string;
    /** 一句话说明「选它会怎样」，不传则只显示主文案 */
    desc?: string;
    /** 当前生效项：右侧打勾 */
    checked?: boolean;
  }>(),
  { desc: '', checked: false }
);
</script>