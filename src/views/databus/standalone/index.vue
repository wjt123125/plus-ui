<template>
  <div class="standalone-shell db-app">
  <!--
    standalone 独立窗体父容器（2026-10-20，databus-workspace-tabs.md §6.3 写法 1 · Layout Route）。
    本身不显示业务内容，也不读工作台 tab store（铁律「pane 与壳解耦」）：只有 <router-view/> + 两颗壳层浮钮。
     - 左下「返回」：除总览自身外，二级页默认显示并回监控总览；meta.backTo 改目标、meta.hideBack 关闭；
     - 右下「全屏 / 退出全屏」：覆盖无键盘的挂墙 / 触摸场景，与 F11 共用状态。
    两颗钮都用 el-button primary（主题色 / --db-accent），对称贴底，属于窗口 chrome，不进业务页头。
    不做「返回工作台」：独立窗是从工作台派生出的新标签，主工作台始终还在，返回没有意义。
    不做 kiosk 参数：裸页已无工具栏可隐藏。
    护栏①：100vh 只在这个最外层出现一次；子页 .sa-page 用 absolute inset:0 铺满，自行内层滚动。
    同源同站，localStorage token 自动共享，新窗打开不要求重新登录。
  -->
  <!-- db-app：databus 令牌作用域根（_tokens.scss 铁律），平底色由此统一铺，同 execution/index.vue -->
    <router-view />

    <el-button
      v-if="backTo"
      class="standalone-float standalone-float--left"
      type="primary"
      @click="goBack"
    >
      <el-icon><ArrowLeft /></el-icon>
      <span>{{ backText }}</span>
    </el-button>

    <el-button
      class="standalone-float standalone-float--right"
      type="primary"
      :aria-pressed="fullscreen"
      @click="toggleFullscreen"
    >
      <el-icon><FullScreen /></el-icon>
      <span>{{ fullscreen ? '退出全屏' : '全屏' }}</span>
    </el-button>
  </div>
</template>

<script setup name="DatabusStandalone" lang="ts">
import { ArrowLeft, FullScreen } from '@element-plus/icons-vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

/** 独立窗唯一的「家」：监控总览。二级页默认返回它，新增页面无需逐页声明（避免漏配就没返回）； */
/** 语义不成立的页（如工作台派生的连接/执行独立页）在路由 meta 里显式 hideBack */
const STANDALONE_HOME = '/databus/standalone/monitor';

const backTo = computed(() => {
  if (route.meta.hideBack || route.path === STANDALONE_HOME) {
    return '';
  }
  return (route.meta.backTo as string | undefined) ?? STANDALONE_HOME;
});
const backText = computed(() => (route.meta.backText as string | undefined) ?? '返回');

function goBack() {
  if (!backTo.value) {
    return;
  }
  // replace 而非 back：深链直达子页时也能回到父页，且不在历史里留下子页形成来回循环
  void router.replace(backTo.value);
}

const fullscreen = ref(false);

const syncFullscreen = () => {
  fullscreen.value = document.fullscreenElement != null;
};

/** 全屏切换：浮钮与 F11 共用；文案只认 fullscreenchange，Esc 退出也能回落到「全屏」 */
function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    // 原生 F11 可能已先一步进入全屏，重复请求会 reject；吞掉即可，状态仍由 fullscreenchange 校正
    void document.documentElement.requestFullscreen().catch(() => {});
  }
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'F11') return;
  event.preventDefault();
  toggleFullscreen();
};

onMounted(() => {
  syncFullscreen();
  document.addEventListener('fullscreenchange', syncFullscreen);
  window.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen);
  window.removeEventListener('keydown', onKeydown);
});
</script>

<style scoped lang="scss">
.standalone-shell {
  height: 100vh;
  /* 子页 .sa-page 用 absolute inset:0 定位，这里必须是定位上下文 */
  position: relative;
  overflow: hidden;
  /* 不写 background：本节点自身就是 .db-app 根，平底色由 _tokens.scss 统一铺，
     scoped 权重更高，写了会盖掉平底色（decisions.md §十六） */
}

/* 壳层浮钮：直接复用 el-button--primary（主题色由 --db-accent 桥接，墨黑底 + --db-on-accent 字），
   这里只补定位与浮层阴影，不覆写颜色 / 圆角 / 悬停态，避免与全局按钮样式分叉 */
.standalone-float {
  position: fixed;
  bottom: 20px;
  z-index: 3000;
  margin: 0;
  box-shadow: var(--db-shadow-md);

  &--left {
    left: 20px;
  }

  &--right {
    right: 20px;
  }
}
</style>