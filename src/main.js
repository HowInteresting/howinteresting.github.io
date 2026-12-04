import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import "@/style/style.scss";
import Home from "@/pages/home.vue";
import Firework from "@/pages/firework.vue";
import Poem from "@/pages/poem.vue";
import Ai from "@/pages/ai.vue";
import GameHub from "@/pages/game.vue";
import GameTeacher from "@/pages/game-teacher.vue";
import GameFluid from "@/pages/game-fluid.vue";
import GameCs from "@/pages/game-cs.vue";
import NotFound from "@/pages/notFound.vue";
import App from "@/App.vue";
// 引入 pinia
import { createPinia } from "pinia";
import piniaPluginPersistedstate from "pinia-plugin-persistedstate";
// swiper
import "swiper/css";

const app = createApp(App);
const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);

const router = createRouter({
  // GitHub Pages 等纯静态托管无法把深链接回退给 SPA，使用 hash 路由彻底避免 404
  history: createWebHashHistory(),
  routes: [
    { path: "/", component: Home },
    { path: "/firework", name: "浪漫烟花", component: Firework },
    { path: "/yanhua", name: "带你看烟花", component: Firework },
    { path: "/poem", name: "黑板诗笺", component: Poem },
    { path: "/ai", name: "AI 助手", component: Ai },
    { path: "/game", name: "游戏中心", component: GameHub },
    { path: "/game-teacher", name: "老师憋不住了", component: GameTeacher },
    { path: "/game-cs", name: "几猫3A大作", component: GameCs },
    { path: "/game-fluid", name: "解压流体模拟", component: GameFluid },
    { path: "/:pathMatch(.*)*", name: "页面走丢了", component: NotFound },
  ],
});

router.beforeEach((to, from, next) => {
  document.title = to.name ? to.name : import.meta.env.VITE_SITE_NAME; // 根据路由名称动态设置标题
  next();
});

app.use(pinia);
app.use(router);
app.mount("#app");

// PWA
navigator.serviceWorker.addEventListener("controllerchange", () => {
  // 弹出更新提醒
  console.log("站点已更新，刷新后生效");
  ElMessage("站点已更新，刷新后生效");
});
