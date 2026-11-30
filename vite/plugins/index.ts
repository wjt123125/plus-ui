import vue from '@vitejs/plugin-vue';
import { fileViewerRenderers } from '@file-viewer/vite-plugin';

import createUnoCss from './unocss';
import createAutoImport from './auto-import';
import createComponents from './components';
import createSvgIconsPlugin from './svg-icon';
import createCompression from './compression';
import createSetupExtend from './setup-extend';
import { viteCheckTransitionPlugin } from "./check-transition";

export default (viteEnv: any, isBuild = false): [] => {
  const vitePlugins: any = [];
  vitePlugins.push(vue());
  vitePlugins.push(createUnoCss());
  vitePlugins.push(createAutoImport());
  vitePlugins.push(createComponents());
  vitePlugins.push(createCompression(viteEnv));
  vitePlugins.push(createSvgIconsPlugin());
  vitePlugins.push(createSetupExtend());
  vitePlugins.push(viteCheckTransitionPlugin())
  // 资源查看器（@file-viewer）：worker/wasm/字体复制到 <base>/file-viewer/，否则 Office 预览缺资源。
  // preset 由业务代码显式引入（lite + office），这里不自动注入 import。
  vitePlugins.push(fileViewerRenderers({ inject: false, copyAssets: true }));
  return vitePlugins;
};
