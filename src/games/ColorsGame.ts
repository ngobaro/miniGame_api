import { Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, groupsFromElimination, r1, rnd } from "./types";

const N = 8;
const TS = 3;

/** Đổi màu sàn: chạy tới ô đúng màu trước khi các ô màu khác biến mất. */
export class ColorsGame implements MiniGame {
  id = "colors";
  duration = 70;
  clamp = false;

  private order: string[] = [];
  private round = 0;
  private phase: "show" | "gone" = "show";
  private t = 0;

  constructor(private h: Host) {}

  setup() {
    const s = this.h.state;
    this.h.setBounds(-N * TS / 2, N * TS / 2, -N * TS / 2, N * TS / 2);
    s.gridW = N; s.gridH = N; s.tileSize = TS;
    s.tiles.clear();
    for (let i = 0; i < N * N; i++) s.tiles.push(1);
    this.newRound(true);
    this.h.ring(6);
  }

  private showTime() { return Math.max(1.8, 4.2 - 0.45 * this.round); }

  private newRound(first = false) {
    if (!first) this.round++;
    const s = this.h.state;
    const colors = Math.min(6, 4 + Math.floor(this.round / 2));
    for (let i = 0; i < N * N; i++) s.tiles[i] = 1 + Math.floor(Math.random() * colors);
    const target = 1 + Math.floor(Math.random() * colors);
    // đảm bảo có đủ ô màu đích
    let count = 0;
    for (let i = 0; i < N * N; i++) if (s.tiles[i] === target) count++;
    for (let i = 0; count < 9 && i < 200; i++) {
      const k = Math.floor(Math.random() * N * N);
      if (s.tiles[k] !== target) { s.tiles[k] = target; count++; }
    }
    s.aux = target;
    this.phase = "show";
    this.t = this.showTime();
    s.aux2 = r1(this.t);
  }

  update(dt: number) {
    const s = this.h.state;
    this.t -= dt;
    if (this.phase === "show") {
      s.aux2 = r1(Math.max(0, this.t));
      if (this.t <= 0) {
        for (let i = 0; i < N * N; i++) if (s.tiles[i] !== s.aux) s.tiles[i] = 0;
        this.phase = "gone";
        this.t = 2.2;
        s.aux2 = 0;
      }
    } else if (this.t <= 0) {
      this.newRound();
    }
  }

  private index(x: number, z: number) {
    const s = this.h.state;
    const ix = Math.floor((x - s.minX) / TS), iz = Math.floor((z - s.minZ) / TS);
    if (ix < 0 || iz < 0 || ix >= N || iz >= N) return -1;
    return iz * N + ix;
  }

  isFloor(x: number, z: number) {
    const i = this.index(x, z);
    return i >= 0 && (this.h.state.tiles[i] ?? 0) > 0;
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    p.isAlive = false;
    this.order.push(p.sessionId);
    this.h.broadcast("splash", { x: p.x, z: p.z });
  }

  isOver() { return this.h.alive().length <= 1; }
  ranking() { return groupsFromElimination(this.h.players(), this.order); }

  botGoal(p: Player): BotGoal | null {
    const s = this.h.state;
    const here = this.index(p.x, p.z);
    if (this.phase === "gone") return { x: p.x, z: p.z };
    if (here >= 0 && s.tiles[here] === s.aux) {
      const goal: BotGoal = { x: p.x, z: p.z };
      for (const o of this.h.alive()) {
        if (o !== p && Math.hypot(o.x - p.x, o.z - p.z) < 1.9 && Math.random() < 0.15) goal.action = true;
      }
      return goal;
    }
    let best = -1, bd = 1e9;
    for (let i = 0; i < N * N; i++) {
      if (s.tiles[i] !== s.aux) continue;
      const cx = s.minX + ((i % N) + 0.5) * TS, cz = s.minZ + (Math.floor(i / N) + 0.5) * TS;
      const d = Math.hypot(cx - p.x, cz - p.z) + rnd(0, 1.5);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return { x: 0, z: 0 };
    return { x: s.minX + ((best % N) + 0.5) * TS, z: s.minZ + (Math.floor(best / N) + 0.5) * TS };
  }
}
