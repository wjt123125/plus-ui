import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
/* Layout */
import Layout from '@/layout/index.vue';

/**
 * Note: 路由配置项
 *
 * hidden: true                     // 当设置 true 的时候该路由不会再侧边栏出现 如401，login等页面，或者如一些编辑页面/edit/1
 * alwaysShow: true                 // 当你一个路由下面的 children 声明的路由大于1个时，自动会变成嵌套的模式--如组件页面
 *                                  // 只有一个时，会将那个子路由当做根路由显示在侧边栏--如引导页面
 *                                  // 若你想不管路由下面的 children 声明的个数都显示你的根路由
 *                                  // 你可以设置 alwaysShow: true，这样它就会忽略之前定义的规则，一直显示根路由
 * redirect: noRedirect             // 当设置 noRedirect 的时候该路由在面包屑导航中不可被点击
 * name:'router-name'               // 设定路由的名字，一定要填写不然使用<keep-alive>时会出现各种问题
 * query: '{"id": 1, "name": "ry"}' // 访问路由的默认传递参数
 * roles: ['admin', 'common']       // 访问路由的角色权限
 * permissions: ['a:a:a', 'b:b:b']  // 访问路由的菜单权限
 * meta : {
    noCache: true                   // 如果设置为true，则不会被 <keep-alive> 缓存(默认 false)
    title: 'title'                  // 设置该路由在侧边栏和面包屑中展示的名字
    icon: 'svg-name'                // 设置该路由的图标，对应路径src/assets/icons/svg
    breadcrumb: false               // 如果设置为false，则不会在breadcrumb面包屑中显示
    activeMenu: '/system/user'      // 当路由设置了该属性，则会高亮相对应的侧边栏。
  }
 */

// 公共路由
export const constantRoutes: RouteRecordRaw[] = [
  {
    path: '/redirect',
    component: Layout,
    hidden: true,
    children: [
      {
        path: '/redirect/:path(.*)',
        component: () => import('@/views/redirect/index.vue')
      }
    ]
  },
  {
    path: '/social-callback',
    hidden: true,
    component: () => import('@/layout/components/SocialCallback/index.vue')
  },
  {
    path: '/login',
    component: () => import('@/views/login.vue'),
    hidden: true
  },
  {
    path: '/register',
    component: () => import('@/views/register.vue'),
    hidden: true
  },
  {
    path: '/:pathMatch(.*)*',
    component: () => import('@/views/error/404.vue'),
    hidden: true
  },
  {
    path: '/401',
    component: () => import('@/views/error/401.vue'),
    hidden: true
  },
  {
    // standalone 独立窗体逃生页（databus-workspace-tabs.md §6.3 写法 1）。
    // 走 constantRoutes 静态注册（真脱壳，不挂 Layout），不在 sys_menu、不产生后台菜单。
    // 护栏②：name 全部前缀 DatabusStandalone*，与 dynamic 路由隔离、全局唯一（防 duplicateRouteChecker 404）。
    // 护栏③：子 path 一律相对（丢 standalone 段拼错 URL）。
    // 护栏④：meta.noCache，裸页不做 keep-alive 缓存。
    path: '/databus/standalone',
    component: () => import('@/views/databus/standalone/index.vue'),
    hidden: true,
    redirect: '/databus/standalone/monitor',
    children: [
      {
        path: 'connection/:id?',
        component: () => import('@/views/databus/standalone/connection.vue'),
        name: 'DatabusStandaloneConnection',
        // 工作台派生的独立编辑页，没有监控父级，不套「返回总览」
        meta: { noCache: true, hideBack: true }
      },
      {
        path: 'execution/:id?',
        component: () => import('@/views/databus/standalone/execution.vue'),
        name: 'DatabusStandaloneExecution',
        // 同连接页：工作台派生的独立页，不套「返回总览」
        meta: { noCache: true, hideBack: true }
      },
      {
        path: 'monitor',
        component: () => import('@/views/databus/standalone/monitor.vue'),
        name: 'DatabusStandaloneMonitor',
        meta: { noCache: true }
      },
      {
        // 监控详情页（§4.4）：总览瘦身后四域深挖的独立窗体落点
        path: 'monitor-detail',
        component: () => import('@/views/databus/standalone/monitorDetail.vue'),
        name: 'DatabusStandaloneMonitorDetail',
        // 左下「返回总览」由壳默认提供（除总览外的二级页都有），此处无需声明
        meta: { noCache: true }
      },
      {
        path: 'alert',
        component: () => import('@/views/databus/standalone/alert.vue'),
        name: 'DatabusStandaloneAlert',
        meta: { noCache: true }
      },
      {
        // 告警规则页：工作台 alert-rule-list tab 右键「新窗体」的落点，复用 AlertRulePane 的 embedded 模式
        path: 'alert-rule',
        component: () => import('@/views/databus/standalone/alertRule.vue'),
        name: 'DatabusStandaloneAlertRule',
        meta: { noCache: true }
      },
      {
        // 资源查看器页（2026-11-30）：工作台资源 tab 右键「新窗体」的落点，
        // 复用 ResourceViewerPane；:id 为附件主键，文件名/MIME/大小走 query 仅供展示
        path: 'resource/:id',
        component: () => import('@/views/databus/standalone/resource.vue'),
        name: 'DatabusStandaloneResource',
        meta: { noCache: true }
      },
      {
        // 资产只读分享页（§11 定案#7 编辑器类分享页）：/editor/:kind/:id，kind=detail|canvas
        path: 'editor/:kind/:id',
        component: () => import('@/views/databus/standalone/editor.vue'),
        name: 'DatabusStandaloneEditor',
        meta: { noCache: true }
      }
    ]
  },
  {
    path: '',
    component: Layout,
    redirect: '/databus/workspace',
    children: [
      {
        path: '/index',
        component: () => import('@/views/index.vue'),
        name: 'Index',
        meta: { title: '首页', icon: 'dashboard', affix: true }
      }
    ]
  },
  {
    // 工作台剥壳（§7）：独立应用壳，走 constantRoutes 裸路由承载（不挂 Layout）、hidden 不进后台菜单。
    // 顶级 /databus 动态枝在 §8 / §13.1 整枝剔除，此处先立（URL 即刻剥壳）；name 用 Workbench 防与动态路由撞名。
    path: '/databus/workspace',
    component: () => import('@/views/databus/workspace/index.vue'),
    name: 'Workbench',
    hidden: true,
    meta: { noCache: true }
  },
  {
    path: '/user',
    component: Layout,
    hidden: true,
    redirect: 'noredirect',
    children: [
      {
        path: 'profile',
        component: () => import('@/views/system/user/profile/index.vue'),
        name: 'Profile',
        meta: { title: '个人中心', icon: 'user' }
      }
    ]
  }
];

// 动态路由，基于用户权限动态去加载
export const dynamicRoutes: RouteRecordRaw[] = [];

/**
 * 创建路由
 */
const router = createRouter({
  history: createWebHistory(import.meta.env.VITE_APP_CONTEXT_PATH),
  routes: constantRoutes,
  // 刷新时，滚动条位置还原
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition;
    }
    return { top: 0 };
  }
});

export default router;
