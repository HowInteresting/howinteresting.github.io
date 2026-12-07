# AGENTS.md

本文件用于约束 AI 助手在本项目（`howinteresting.github.io`）中的开发行为。

## 项目概览

- 技术栈：Vue 3 + Vite + Vue Router + Pinia + Element Plus
- 入口：`src/main.js`（路由注册）、`src/App.vue`
- 页面目录：`src/pages/`
- 静态资源：`public/`
- 开发命令：`npm run dev`；构建：`npm run build`；格式化：`npm run format`

## 现有页面与路由

| 路径                   | 路由名称     | 页面文件                                                                    |
| ---------------------- | ------------ | --------------------------------------------------------------------------- |
| `/`                    | 首页         | `src/pages/home.vue`                                                        |
| `/firework`、`/yanhua` | 浪漫烟花     | `src/pages/firework.vue`                                                    |
| `/poem`                | 黑板诗笺     | `src/pages/poem.vue`                                                        |
| `/ai`                  | AI 助手      | `src/pages/ai.vue`                                                          |
| `/game`                | 小徐的游戏厅 | `src/pages/game.vue`（游戏目录页）                                          |
| `/game-teacher`        | 老师憋不住了 | `src/pages/game-teacher.vue`（内嵌 `public/game.html`）                     |
| `/game-cs`             | 几猫3A大作   | `src/pages/game-cs.vue`（内嵌 `public/cs.html`）                            |
| `/game-fluid`          | 解压流体模拟 | `src/pages/game-fluid.vue`（内嵌 `public/game-fluid/index.html`）           |
| `/game-sheep`          | 鱼了个鱼     | `src/pages/game-sheep.vue`（内嵌 `public/game-sheep/index.html`）           |
| `/game-watermelon`     | 合成大西瓜   | `src/pages/game-watermelon.vue`（内嵌 `public/game-watermelon/index.html`） |
| `/game-hextris`        | 六边形消除   | `src/pages/game-hextris.vue`（内嵌 `public/game-hextris/index.html`）       |
| `/game-2048`           | 数字2048     | `src/pages/game-2048.vue`（内嵌 `public/game-2048/index.html`）             |
| `/game-mahjong`        | 绿色麻将     | `src/pages/game-mahjong.vue`（内嵌 `public/game-mahjong/index.html`）       |
| `/game-cloth`          | 撕裂布料     | `src/pages/game-cloth.vue`（内嵌 `public/game-cloth/index.html`）           |
| `/game-sandboxels`     | 像素沙盒     | `src/pages/game-sandboxels.vue`（内嵌 `public/game-sandboxels/index.html`） |
| `/game-sandspiel`      | 落沙实验室   | `src/pages/game-sandspiel.vue`（内嵌 `public/game-sandspiel/index.html`）   |
| `/game-drysland`       | 旱地孤岛     | `src/pages/game-drysland.vue`（内嵌 `public/game-drysland/index.html`）     |
| `/game-pacman`         | 吃豆人       | `src/pages/game-pacman.vue`（内嵌 `public/game-pacman/index.html`）         |
| `/game-cyber-aquarium` | 赛博养鱼     | `src/pages/game-cyber-aquarium.vue`（内嵌 `public/game-cyber-aquarium/index.html`） |
| `/game-chime-valley`   | 风铃谷的四季 | `src/pages/game-chime-valley.vue`（内嵌 `public/game-chime-valley/index.html`） |
| `/game-car-crash`      | 汽车毁灭实验室 | `src/pages/game-car-crash.vue`（内嵌 `public/roblox-car-destruction/index.html`） |
| `/game-beauty-racing`  | 大美女赛车   | `src/pages/game-beauty-racing.vue`（内嵌 `public/roblox-car-destruction/race/index.html`） |
| 其他                   | 页面走丢了   | `src/pages/notFound.vue`                                                    |

## 强制规则：页面入口必须同步到 404

**每次新增页面、或对现有页面做功能更新时，必须同步更新以下两个 404 页面中的导航链接，二者缺一不可：**

1. `src/pages/notFound.vue` —— 站内路由未匹配时展示的 Vue 页面
2. `public/404.html` —— 静态托管的 404 兜底页

具体要求：

- 新增页面时，在两个 404 页面的导航区都加上新页面入口，链接文案与路由 `name` 保持一致。
- 页面重命名、删除或路径变更时，同步修改两个 404 页面中的链接与文案，避免出现失效入口。
- 两个 404 页面的入口列表必须保持内容一致，不允许只改其中一个。
- 由于站点使用 hash 路由，`public/404.html` 中的站内链接必须写成 `/#/路径` 形式。

## 强制规则：新增游戏必须登记到小徐的游戏厅

`/game` 是游戏目录页，游戏清单维护在 `src/pages/game.vue` 的 `games` 数组（字段：`path`、`title`、`tag`、`desc`、`accent`）。

新增一个游戏时，必须依次完成：

1. 静态资源放到 `public/` 下，保持自包含、无 CDN 依赖。
2. 新建 `src/pages/<游戏名>.vue`，用 `FullIframe` 内嵌对应静态页面。
3. 在 `src/main.js` 注册路由：路径统一用 `/game-` 前缀，`name` 用中文游戏名（同时作为页面标题）。
4. 在 `src/pages/game.vue` 的 `games` 数组中追加一项卡片。
5. 按上面的「强制规则：页面入口必须同步到 404」同步两个 404 页面。
6. 更新本文件「现有页面与路由」表格。

删除游戏或修改路径、名称时，同样要同步上述所有位置。

## 其他约定

- 新增路由需在 `src/main.js` 中注册，并设置中文路由 `name`（同时用于页面标题）。
- 站点部署在 GitHub Pages 等纯静态托管上，路由使用 hash 模式（`createWebHashHistory`）。站内跳转统一用 `router-link` / `router.push`；确需手动拼 URL 时使用 `/#/路径`，不要直接写 `/路径`，否则会落到静态 404 兜底页。
- 需要出现在首页「网站列表」的功能页，同步在 `src/assets/siteLinks.json` 中登记。
- 样式继续沿用现有页面风格（深色背景、圆角胶囊按钮、`scoped` SCSS）。
- 不新增无关文件；改动尽量复用现有组件与 `src/api` 中的接口封装。
- 提交前执行 `npm run build` 确认构建通过。
