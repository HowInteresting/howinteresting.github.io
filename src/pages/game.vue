<template>
  <main class="game-hub">
    <header class="hub-head">
      <router-link class="back" to="/">返回首页</router-link>
      <h1>游戏中心</h1>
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
    path: "/game-fluid",
    title: "解压流体模拟",
    tag: "WebGL",
    desc: "拖动或触摸屏幕搅动流体，实时渲染的彩色流体画面。",
    accent: "#6ee7b7",
  },
];
</script>

<style lang="scss" scoped>
.game-hub {
  box-sizing: border-box;
  min-height: 100vh;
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
