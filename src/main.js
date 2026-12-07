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
import GameSheep from "@/pages/game-sheep.vue";
import GameWatermelon from "@/pages/game-watermelon.vue";
import GameHextris from "@/pages/game-hextris.vue";
import Game2048 from "@/pages/game-2048.vue";
import GameMahjong from "@/pages/game-mahjong.vue";
import GameCloth from "@/pages/game-cloth.vue";
import GameSandboxels from "@/pages/game-sandboxels.vue";
import GameSandspiel from "@/pages/game-sandspiel.vue";
import GameDrysland from "@/pages/game-drysland.vue";
import GamePacman from "@/pages/game-pacman.vue";
import GameCyberAquarium from "@/pages/game-cyber-aquarium.vue";
import GameChimeValley from "@/pages/game-chime-valley.vue";
import GameCarCrash from "@/pages/game-car-crash.vue";
import GameBeautyRacing from "@/pages/game-beauty-racing.vue";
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
    { path: "/game", name: "小徐的游戏厅", component: GameHub },
    { path: "/game-teacher", name: "老师憋不住了", component: GameTeacher },
    { path: "/game-cs", name: "几猫3A大作", component: GameCs },
    { path: "/game-fluid", name: "解压流体模拟", component: GameFluid },
    { path: "/game-sheep", name: "鱼了个鱼", component: GameSheep },
    { path: "/game-watermelon", name: "合成大西瓜", component: GameWatermelon },
    { path: "/game-hextris", name: "六边形消除", component: GameHextris },
    { path: "/game-2048", name: "数字2048", component: Game2048 },
    { path: "/game-mahjong", name: "绿色麻将", component: GameMahjong },
    { path: "/game-cloth", name: "撕裂布料", component: GameCloth },
    { path: "/game-sandboxels", name: "像素沙盒", component: GameSandboxels },
    { path: "/game-sandspiel", name: "落沙实验室", component: GameSandspiel },
    { path: "/game-drysland", name: "旱地孤岛", component: GameDrysland },
    { path: "/game-pacman", name: "吃豆人", component: GamePacman },
    { path: "/game-cyber-aquarium", name: "赛博养鱼", component: GameCyberAquarium },
    { path: "/game-chime-valley", name: "风铃谷的四季", component: GameChimeValley },
    { path: "/game-car-crash", name: "汽车毁灭实验室", component: GameCarCrash },
    { path: "/game-beauty-racing", name: "大美女赛车", component: GameBeautyRacing },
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
