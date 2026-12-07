<template>
  <main class="game-hub">
    <header class="hub-head">
      <router-link class="back" to="/">返回首页</router-link>
      <h1>小徐的游戏厅</h1>
      <p class="sub">收录在这里的小游戏，点开即玩</p>
    </header>

    <section class="grid">
      <router-link v-for="game in games" :key="game.path" class="card" :to="game.path">
        <span class="tag" :style="{ color: game.accent, borderColor: game.accent + '66' }">
          {{ game.tag }}
        </span>
        <h2>{{ game.title }}</h2>
        <p class="desc">{{ game.desc }}</p>
        <span class="go" :style="{ color: game.accent }">开始游玩 →</span>
      </router-link>
    </section>
  </main>
</template>

<script setup>
// 游戏清单：新增游戏时在这里追加一项，并同步 src/main.js 路由与 AGENTS.md
const games = [
  {
    path: "/game-car-crash",
    title: "汽车毁灭实验室",
    tag: "3D 物理",
    desc: "开着十二种载具冲进报废实验室，被液压机压扁、被巨锤砸飞、冲上跳台翻滚，越撞越解压。",
    accent: "#f97316",
  },
  {
    path: "/game-beauty-racing",
    title: "大美女赛车",
    tag: "3D 竞速",
    desc: "四条暴力赛道，摩托或汽车随时换；路上随机刷小车、货车、巴士和行人，大车能把小车直接碾碎撞飞；炸药开路，怒气满了直接狂暴，抢在六个疯子前面冲线。",
    accent: "#ff6b2c",
  },
  {
    path: "/game-drysland",
    title: "旱地孤岛",
    tag: "解谜",
    desc: "旋转六边形地块，修复河流的走向，让干旱的岛屿重获生机。",
    accent: "#38bdf8",
  },
  {
    path: "/game-fluid",
    title: "解压流体模拟",
    tag: "WebGL",
    desc: "拖动或触摸屏幕搅动流体，实时渲染的彩色流体画面。",
    accent: "#6ee7b7",
  },
  {
    path: "/game-cloth",
    title: "撕裂布料",
    tag: "物理",
    desc: "拖拽一张柔软布料，鼠标右键或双指滑动就能把它切开，手感解压。",
    accent: "#c084fc",
  },
  {
    path: "/game-hextris",
    title: "六边形消除",
    tag: "消除",
    desc: "旋转六边形接住下落的方块，三个同色相连即可消除。",
    accent: "#fbbf24",
  },
  {
    path: "/game-sandspiel",
    title: "落沙实验室",
    tag: "创造",
    desc: "把沙子、水、植物与火焰撒进画布，看它们自然流动与生长。",
    accent: "#60a5fa",
  },
  {
    path: "/game-sandboxels",
    title: "像素沙盒",
    tag: "模拟",
    desc: "五百多种材质的落沙模拟，燃烧、爆炸、化学反应随心实验。",
    accent: "#fbbf24",
  },
  {
    path: "/game-pacman",
    title: "吃豆人",
    tag: "街机",
    desc: "经典街机吃豆人，吃掉豆子躲开幽灵，一关关闯下去。",
    accent: "#facc15",
  },
  {
    path: "/game-cyber-aquarium",
    title: "赛博养鱼",
    tag: "养成",
    desc: "在赛博霓虹鱼缸里养鱼，投喂、清洁、购置新鱼，慢慢经营你的水族箱。",
    accent: "#38bdf8",
  },
  {
    path: "/game-chime-valley",
    title: "风铃谷的四季",
    tag: "经营",
    desc: "复古风像素小游戏，回到山谷老屋，种田、钓鱼、结识村民、收集四季精灵，过一段慢节奏的田园生活。",
    accent: "#a3e635",
  },
  {
    path: "/game-teacher",
    title: "老师憋不住了",
    tag: "3D 对战",
    desc: "课堂上的血压保卫战，点选熊孩子出手，看老师还能憋多久。",
    accent: "#f5b942",
  },
  {
    path: "/game-cs",
    title: "几猫3A大作",
    tag: "射击任务",
    desc: "几猫突击小队出击，在几猫港区完成中继任务，解除封锁。",
    accent: "#ff6b6b",
  },
  {
    path: "/game-sheep",
    title: "鱼了个鱼",
    tag: "三消",
    desc: "低配版羊了个羊，六种难度层层加码，看你能闯到第几关。",
    accent: "#7dd3fc",
  },
  {
    path: "/game-watermelon",
    title: "合成大西瓜",
    tag: "物理合成",
    desc: "投放水果，相同水果碰撞合并，向着一颗大西瓜进发。",
    accent: "#4ade80",
  },
  {
    path: "/game-2048",
    title: "数字 2048",
    tag: "数字",
    desc: "滑动合并相同数字，一步步拼出 2048 方块。",
    accent: "#f97316",
  },
  {
    path: "/game-mahjong",
    title: "绿色麻将",
    tag: "休闲",
    desc: "经典麻将连连看，找出成对牌面，清空整个牌桌。",
    accent: "#34d399",
  },
];
</script>

<style lang="scss" scoped>
.game-hub {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: clamp(32px, 6vw, 72px) 24px 64px;
  background: #101014;
  background-image: radial-gradient(
    70vw 60vw at 50% -10%,
    rgba(255, 255, 255, 0.07),
    transparent 70%
  );
  color: #e8e8ea;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;

  .hub-head {
    max-width: 960px;
    margin: 0 auto 28px;

    .back {
      display: inline-block;
      font-size: 13px;
      color: #8f8f9c;
      text-decoration: none;
      transition: color 0.2s;

      &:hover {
        color: #e8e8ea;
      }
    }

    h1 {
      margin: 18px 0 0;
      font-size: clamp(26px, 4vw, 34px);
      font-weight: 600;
      letter-spacing: 0.02em;
      background: linear-gradient(180deg, #ffffff, #9d9daa);
      background-clip: text;
      -webkit-background-clip: text;
      color: transparent;
    }

    .sub {
      margin: 10px 0 0;
      font-size: 14px;
      color: #8f8f9c;
    }
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 16px;
    max-width: 960px;
    margin: 0 auto;
  }

  .card {
    display: flex;
    flex-direction: column;
    padding: 22px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.03);
    color: inherit;
    text-decoration: none;
    transition:
      transform 0.2s,
      border-color 0.2s,
      background 0.2s,
      box-shadow 0.2s;

    &:hover {
      transform: translateY(-3px);
      border-color: rgba(255, 255, 255, 0.24);
      background: rgba(255, 255, 255, 0.06);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
    }

    .tag {
      align-self: flex-start;
      padding: 3px 10px;
      font-size: 11px;
      letter-spacing: 0.06em;
      border: 1px solid;
      border-radius: 999px;
    }

    h2 {
      margin: 16px 0 0;
      font-size: 19px;
      font-weight: 600;
    }

    .desc {
      flex: 1;
      margin: 8px 0 20px;
      font-size: 13px;
      line-height: 1.7;
      color: #8f8f9c;
    }

    .go {
      font-size: 13px;
      font-weight: 500;
    }
  }
}
</style>
