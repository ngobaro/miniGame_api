import { GameState, Player, Entity } from "../schema/GameState";

export interface Body {
  vy: number;
  kx: number;      // vận tốc bị đẩy
  kz: number;
  cd: number;      // hồi chiêu hành động
  anim: number;    // thời gian animation đẩy/ném
  boost: number;   // thời gian tăng tốc còn lại
}

export interface BotGoal {
  x: number;
  z: number;
  action?: boolean;
  jump?: boolean;
}

/** Những gì mini-game cần từ phòng chơi */
export interface Host {
  state: GameState;
  players(): Player[];
  alive(): Player[];
  body(id: string): Body | undefined;
  addEntity(kind: string, x: number, y: number, z: number, a?: number, b?: number, owner?: number): Entity;
  removeEntity(id: string): void;
  setBounds(minX: number, maxX: number, minZ: number, maxZ: number): void;
  teleport(p: Player, x: number, z: number, faceX?: number, faceZ?: number): void;
  ring(radius: number, cx?: number, cz?: number): void;
  /** Ẩn người chơi rồi cho hồi sinh sau delay giây (tại x,z hoặc chỗ ngẫu nhiên) */
  respawnLater(p: Player, delay: number, x?: number, z?: number): void;
  broadcast(type: string, message?: any): void;
}

export interface MiniGame {
  id: string;
  duration: number;
  clamp: boolean;                         // true = có tường chắn quanh sàn
  setup(): void;                          // dựng sàn + xếp người chơi (trước khi đếm ngược)
  begin?(): void;                         // gọi khi bắt đầu chơi thật
  update(dt: number): void;
  isOver(): boolean;                      // kết thúc sớm?
  isFloor(x: number, z: number): boolean; // có sàn dưới chân không
  ranking(): string[][];                  // nhóm đồng hạng, tốt nhất trước
  botGoal(p: Player): BotGoal | null;
  onAction?(p: Player): boolean;          // true = đã xử lý (không đẩy nữa)
  onShoved?(target: Player, by: Player): void;
  onFall?(p: Player): void;
  collides?(p: Player): boolean;
  speedMul?(p: Player): number;           // hệ số tốc độ riêng của người chơi
}

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const r1 = (v: number) => Math.round(v * 10) / 10;
export const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function inBounds(s: GameState, x: number, z: number) {
  return x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ;
}

/** Xếp hạng theo điểm (cao hơn tốt hơn), điểm bằng nhau = đồng hạng */
export function groupsByScore(ps: Player[], f: (p: Player) => number): string[][] {
  const sorted = [...ps].sort((a, b) => f(b) - f(a));
  const out: string[][] = [];
  let last = NaN;
  for (const p of sorted) {
    const v = f(p);
    if (v === last) out[out.length - 1].push(p.sessionId);
    else { out.push([p.sessionId]); last = v; }
  }
  return out;
}

/** Xếp hạng theo thứ tự bị loại: ai còn sống thì đồng hạng nhất, bị loại sau thì cao hơn */
export function groupsFromElimination(all: Player[], order: string[]): string[][] {
  const out: string[][] = [];
  const alive = all.filter((p) => !order.includes(p.sessionId)).map((p) => p.sessionId);
  if (alive.length) out.push(alive);
  for (let i = order.length - 1; i >= 0; i--) {
    if (all.some((p) => p.sessionId === order[i])) out.push([order[i]]);
  }
  return out;
}
