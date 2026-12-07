/**
 * Destruction World Zones & Teleport Table (Contract #7).
 *
 * WORLD COORDINATE & YAW CONVENTION (shared by M1 camera.js, M2A vehicle_mesh.js, M2B arena.js, M3 physics.js):
 * - Right-handed Three.js Y-up space, 480m x 480m world (X, Z in [-240, +240]).
 * - Vehicle local +Z = FRONT, -Z = REAR, +Y = UP, +X = VEHICLE LEFT.
 * - Forward vector from yaw: forward = [Math.sin(yaw), 0, Math.cos(yaw)].
 * - Heading from spawn (sx, sz) to target (tx, tz): yaw = Math.atan2(tx - sx, tz - sz).
 * - Turning LEFT (CCW from +Y) increments yaw (+dYaw); turning RIGHT decrements yaw (-dYaw).
 * - Cardinal values: South (+Z) = 0, East (+X) = Math.PI/2, North (-Z) = Math.PI, West (-X) = -Math.PI/2.
 */

export const WORLD_HALF_SIZE = 240;
export const FORWARD_CONVENTION = '+Z';

export function yawToForward(yaw) {
  return [Math.sin(yaw), 0, Math.cos(yaw)];
}

export const ZONE_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'crushers', label: '碾压设施',         icon: '🔨' }),
  Object.freeze({ id: 'ramps',    label: '坡道与特技',       icon: '🚀' }),
  Object.freeze({ id: 'arenas',   label: '竞技场与中心',     icon: '🏟️' }),
  Object.freeze({ id: 'hazards',  label: '列车与危险区',     icon: '🌋' }),
]);

export const ZONES = Object.freeze([
  Object.freeze({
    id: 'hub_lab',
    name: '拆迁实验室中心',
    category: 'arenas',
    color: '#43a047',
    description: '中央环岛、#101 拉力赛车转台，以及装满可击碎玻璃的拆迁实验室。',
    spawnPos: Object.freeze([0, 0.5, 14]),
    spawnYaw: Math.PI,
    smashTarget: Object.freeze([0, 0, -22]),
    smashSpeed: 36,
    padCenter: Object.freeze([0, 0, 0]),
    padRadius: 32,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
  Object.freeze({
    id: 'hydraulic_press',
    name: '液压机车间',
    category: 'crushers',
    color: '#fdd835',
    description: '上下左右一起压！开进黄黑车间，把爱车压成铁饼。',
    spawnPos: Object.freeze([78, 0.5, -42]),
    spawnYaw: Math.PI,
    smashTarget: Object.freeze([78, 0, -68]),
    smashSpeed: 24,
    padCenter: Object.freeze([78, 0, -68]),
    padRadius: 22,
    hasManualTrigger: true,
    triggerLabel: '启动压机',
  }),
  Object.freeze({
    id: 'wrecking_balls',
    name: '摆锤破拆球',
    category: 'crushers',
    color: '#fb8c00',
    description: '两颗巨型钢球在双车道高架上来回摆动，专治各种不服。',
    spawnPos: Object.freeze([74, 0.5, 8]),
    spawnYaw: Math.PI / 2,
    smashTarget: Object.freeze([104, 0, 8]),
    smashSpeed: 38,
    padCenter: Object.freeze([104, 0, 8]),
    padRadius: 24,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
  Object.freeze({
    id: 'spinning_hammers',
    name: '旋转橙锤',
    category: 'crushers',
    color: '#ff5722',
    description: '四条旋转的橙色破拆臂，把小轿车抛着玩，把货车掀翻。',
    spawnPos: Object.freeze([76, 0.5, 52]),
    spawnYaw: 0,
    smashTarget: Object.freeze([76, 0, 82]),
    smashSpeed: 30,
    padCenter: Object.freeze([76, 0, 82]),
    padRadius: 24,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
  Object.freeze({
    id: 'nail_hammer',
    name: '钉锤打击区',
    category: 'crushers',
    color: '#fbc02d',
    description: '把车停进“打击区”圆圈，让巨型黑色钉锤从天而降。',
    spawnPos: Object.freeze([-78, 0.5, -10]),
    spawnYaw: -Math.PI / 2,
    smashTarget: Object.freeze([-104, 0, -10]),
    smashSpeed: 24,
    padCenter: Object.freeze([-104, 0, -10]),
    padRadius: 22,
    hasManualTrigger: true,
    triggerLabel: '落下钉锤',
  }),
  Object.freeze({
    id: 'giant_hammer',
    name: '巨锤塔',
    category: 'crushers',
    color: '#8d6e63',
    description: '高高的木质桁架“空投区”，掉下一枚巨大的铁链桶锤。',
    spawnPos: Object.freeze([-82, 0.5, -54]),
    spawnYaw: Math.PI,
    smashTarget: Object.freeze([-82, 0, -82]),
    smashSpeed: 24,
    padCenter: Object.freeze([-82, 0, -82]),
    padRadius: 24,
    hasManualTrigger: true,
    triggerLabel: '落下巨锤',
  }),
  Object.freeze({
    id: 'spike_drop',
    name: '尖刺空投区',
    category: 'hazards',
    color: '#455a64',
    description: '把车停进危险框，天降一整片带刺的海军水雷。',
    spawnPos: Object.freeze([-82, 0.5, 48]),
    spawnYaw: 0,
    smashTarget: Object.freeze([-82, 0, 74]),
    smashSpeed: 24,
    padCenter: Object.freeze([-82, 0, 74]),
    padRadius: 22,
    hasManualTrigger: true,
    triggerLabel: '投放地雷',
  }),
  Object.freeze({
    id: 'train_crossing',
    name: '铁路道口',
    category: 'hazards',
    color: '#1e88e5',
    description: '校车能拦下疾驰的柴油货运列车吗？上铁轨试试就知道！',
    spawnPos: Object.freeze([0, 0.5, -122]),
    spawnYaw: Math.PI,
    smashTarget: Object.freeze([0, 0, -150]),
    smashSpeed: 26,
    padCenter: Object.freeze([0, 0, -150]),
    padRadius: 28,
    hasManualTrigger: true,
    triggerLabel: '召唤列车',
  }),
  Object.freeze({
    id: 'shredder_tunnels',
    name: 'RGB 粉碎隧道',
    category: 'crushers',
    color: '#e53935',
    description: '红、绿、橙三条“员工专用”隧道，塞满旋转的带刺钢鼓。',
    spawnPos: Object.freeze([178, 0.5, -76]),
    spawnYaw: Math.PI,
    smashTarget: Object.freeze([178, 0, -110]),
    smashSpeed: 34,
    padCenter: Object.freeze([178, 0, -110]),
    padRadius: 30,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
  Object.freeze({
    id: 'ski_jump',
    name: '巨型跳台（50-1500）',
    category: 'ramps',
    color: '#00acc1',
    description: '沿山坡跑道加速，冲过 50 到 1500 格的标记，做出超远特技！',
    spawnPos: Object.freeze([-185, 24.5, -168]),
    spawnYaw: 0,
    smashTarget: Object.freeze([-185, 7, -124]),
    smashSpeed: 48,
    padCenter: Object.freeze([-185, 0, -135]),
    padRadius: 38,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
  Object.freeze({
    id: 'mega_ramp',
    name: '巨型坡道与 360° 回环',
    category: 'ramps',
    color: '#8e24aa',
    description: '巨型起跳坡、360° 银色回环、彩虹墙，还有一路可吃的现金圈。',
    spawnPos: Object.freeze([0, 0.5, 122]),
    spawnYaw: 0,
    smashTarget: Object.freeze([0, 8, 162]),
    smashSpeed: 46,
    padCenter: Object.freeze([0, 0, 160]),
    padRadius: 34,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
  Object.freeze({
    id: 'derby_arena',
    name: '倾斜德比与汽车足球',
    category: 'arenas',
    color: '#e91e63',
    description: '彩色瓷砖碗形德比场，和 AI 对手混战，还能踢汽车足球！',
    spawnPos: Object.freeze([160, 0.5, 138]),
    spawnYaw: 0,
    smashTarget: Object.freeze([160, 0, 168]),
    smashSpeed: 35,
    padCenter: Object.freeze([160, 0, 168]),
    padRadius: 38,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
  Object.freeze({
    id: 'crash_c4_wall',
    name: '碰撞测试与 C4 墙',
    category: 'hazards',
    color: '#d32f2f',
    description: '沿蓝色标线高速冲刺，一头撞进 C4 炸药砖墙。',
    spawnPos: Object.freeze([152, 0.5, 35]),
    spawnYaw: Math.PI / 2,
    smashTarget: Object.freeze([185, 0, 35]),
    smashSpeed: 42,
    padCenter: Object.freeze([185, 0, 35]),
    padRadius: 26,
    hasManualTrigger: true,
    triggerLabel: '引爆 C4',
  }),
  Object.freeze({
    id: 'lava_obby',
    name: '岩浆池与岩浆跑酷',
    category: 'hazards',
    color: '#ff3d00',
    description: '开车走岩浆跑酷桥：左边 ✓ 安全，右边 ☠ 会被弹飞！',
    spawnPos: Object.freeze([-165, 0.5, 125]),
    spawnYaw: 0,
    smashTarget: Object.freeze([-165, 0, 155]),
    smashSpeed: 30,
    padCenter: Object.freeze([-165, 0, 155]),
    padRadius: 32,
    hasManualTrigger: false,
    triggerLabel: '',
  }),
]);

const ZONE_BY_ID = new Map(ZONES.map((z) => [z.id, z]));

/**
 * O(1) zone lookup; falls back cleanly to 'hub_lab' for unknown/empty ids.
 *
 * @param {string} id
 */
export function getZoneById(id) {
  if (typeof id === 'string' && ZONE_BY_ID.has(id)) {
    return ZONE_BY_ID.get(id);
  }
  return ZONES[0];
}
