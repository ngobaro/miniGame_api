import { Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, groupsFromElimination } from "./types";

const N = 10;
const TS = 2.4;

/**
 * Sàn gạch rớt: gạch vỡ ngẫu nhiên (cảnh báo đỏ ~1s) và vỡ nếu bạn đứng yên quá lâu.
 * Rơi xuống nước là bị loại. Tốc độ vỡ tăng dần.
 */
export class TilesGame implements MiniGame {
  id = "tiles";
  duration = 60;
  clamp = false;

  private timers: number[] = new Array(N * N).fill(0);
  private order: string[] = [];
  private acc = 0;
  private elapsed = 0;
  private stand = new Map<string, { idx: number; t: number }>(); // thời gian đứng yên trên 1 ô

  constructor(private h: Host) {}

  setup() {
    const s = this.h.state;
    this.h.setBounds(-N * TS / 2, N * TS / 2, -N * TS / 2, N * TS / 2);
    s.gridW = N; s.gridH = N; s.tileSize = TS;
    s.tiles.clear();
    for (let i = 0; i < N * N; i++) s.tiles.push(0);
    this.h.ring(6);
  }

  private index(x: number, z: number): number {
    const s = this.h.state;
    const ix = Math.floor((x - s.minX) / TS);
    const iz = Math.floor((z - s.minZ) / TS);
    if (ix < 0 || iz < 0 || ix >= N || iz >= N) return -1;
    return iz * N + ix;
  }

  private crack(i: number, time: number) {
    const tiles = this.h.state.tiles;
    if (tiles[i] === 0) {
      tiles[i] = 1;
      this.timers[i] = time;
    }
  }

  update(dt: number) {
    const tiles = this.h.state.tiles;
    this.elapsed += dt;

    // đứng yên trên cùng một ô quá lâu thì ô đó nứt
    for (const p of this.h.alive()) {
      if (!p.isGrounded) continue;
      const i = this.index(p.x, p.z);
      if (i < 0) continue;
      const st = this.stand.get(p.sessionId);
      if (!st || st.idx !== i) { this.stand.set(p.sessionId, { idx: i, t: 0 }); continue; }
      st.t += dt;
      if (st.t > 1.3) this.crack(i, 0.9);
    }

    // gạch tự nứt ngẫu nhiên, càng lúc càng nhanh
    const interval = Math.max(0.35, 1.3 - 0.95 * Math.min(1, this.elapsed / this.duration));
    this.acc += dt;
    while (this.acc >= interval) {
      this.acc -= interval;
      const solid: number[] = [];
      for (let i = 0; i < N * N; i++) if ((tiles[i] ?? 0) === 0) solid.push(i);
      if (solid.length) this.crack(solid[Math.floor(Math.random() * solid.length)], 1.2);
    }

    for (let i = 0; i < N * N; i++) {
      if (tiles[i] === 1) {
        this.timers[i] -= dt;
        if (this.timers[i] <= 0) tiles[i] = 2;
      }
    }
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    p.isAlive = false;
    this.order.push(p.sessionId);
    this.h.broadcast("splash", { x: p.x, z: p.z });
  }

  isOver() { return this.h.alive().length <= 1; }

  isFloor(x: number, z: number) {
    const i = this.index(x, z);
    return i >= 0 && (this.h.state.tiles[i] ?? 0) < 2;
  }

  ranking() { return groupsFromElimination(this.h.players(), this.order); }

  botGoal(p: Player): BotGoal | null {
    const s = this.h.state;
    const here = this.index(p.x, p.z);
    const hereState = here >= 0 ? (s.tiles[here] ?? 0) : 2;

    // ô đang đứng còn an toàn: thỉnh thoảng đổi ô để khỏi bị nứt vì đứng yên
    if (hereState === 0 && Math.random() > 0.3) {
      const goal: BotGoal = { x: p.x, z: p.z };
      for (const o of this.h.alive()) {
        if (o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 1.9 && Math.random() < 0.2) goal.action = true;
      }
      return goal;
    }

    let best = -1, bd = 1e9;
    for (let i = 0; i < N * N; i++) {
      if ((s.tiles[i] ?? 0) !== 0 || i === here) continue;
      const cx = s.minX + ((i % N) + 0.5) * TS;
      const cz = s.minZ + (Math.floor(i / N) + 0.5) * TS;
      const edge = Math.max(Math.abs(cx), Math.abs(cz));
      const d = Math.hypot(cx - p.x, cz - p.z) + (edge > 9 ? 2.5 : 0) + Math.random() * 1.2;
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return { x: 0, z: 0 };
    return {
      x: s.minX + ((best % N) + 0.5) * TS,
      z: s.minZ + (Math.floor(best / N) + 0.5) * TS,
    };
  }
}
