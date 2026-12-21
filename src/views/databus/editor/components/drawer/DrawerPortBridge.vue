<!--
  检查器名片 inject 桥：属性子组件（cmp-props/*、EdgeProps）与数据面板按契约
  inject treeModel / canvasController / variables。本组件用名片上的原始实例重新 provide 这三个 key；
  父级以 :key="port.uid" 强制本组件随切画布重建，保证 inject 始终指向当前画布。
-->
<template>
  <slot />
</template>

<script setup lang="ts">
import { provide } from 'vue';
import { EL_TREE_KEY } from '../../composables/useElTreeModel';
import { CANVAS_CTRL_KEY } from '../../composables/useCanvasController';
import { CHAIN_VARIABLES_KEY } from '../schema-form/widgets/dataSources';
import type { DrawerPort } from '../../composables/useDrawerPort';

const props = defineProps<{
  port: DrawerPort;
}>();

provide(EL_TREE_KEY, props.port.treeModel);
provide(CANVAS_CTRL_KEY, props.port.controller);
provide(CHAIN_VARIABLES_KEY, props.port.variables);
</script>
