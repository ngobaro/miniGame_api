import { Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, dist, groupsByScore, inBounds, shuffle } from "./types";

/** Đuổi bắt: "quỷ" 😈 chạm người khác để truyền. Mỗi giây chạy tự do được 1 điểm. */
export class TagGame implements MiniGame {
  id = "tag";
  duration = 45;
  clamp = true;

  private immune = new Map<string, number>();
  private noRecv = new Map<string, number>();
  private acc = new Map<string, number>();

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-11, 11, -11, 11);
    this.h.ring(7);
  }

  begin() { this.assign(); }

  private assign() {
    const alive = this.h.alive();
    if (alive.length < 2) return;
    const n = alive.length >= 8 ? 2 : 1;
    for (const p of shuffle(alive).slice(0, n)) {
      p.carrying = 3;
      this.immune.set(p.sessionId, 1.2);
    }
  }

  update(dt: number) {
    for (const m of [this.immune, this.noRecv]) for (const [k, v] of m) m.set(k, Math.max(0, v - dt));

    const alive = this.h.alive();
    const its = alive.filter((p) => p.carrying === 3);
    if (its.length === 0 && alive.length >= 2) this.assign();

    for (const it of its) {
      if ((this.immune.get(it.sessionId) ?? 0) > 0) continue;
      for (const o of alive) {
        if (o === it || o.carrying !== 0 || (this.noRecv.get(o.sessionId) ?? 0) > 0) continue;
        if (dist(it.x, it.z, o.x, o.z) < 1.6) {
          it.carrying = 0;
          o.carrying = 3;
          this.immune.set(o.sessionId, 1);
          this.noRecv.set(it.sessionId, 1.3);
          this.h.broadcast("hit", { x: o.x, z: o.z });
          break;
        }
      }
    }

    for (const p of alive) {
      if (p.carrying === 0) {
        const v = (this.acc.get(p.sessionId) ?? 0) + dt;
        this.acc.set(p.sessionId, v);
        p.score = Math.floor(v);
      }
    }
  }

  speedMul(p: Player) { return p.carrying === 3 ? 1.12 : 1; }

  isOver() { return false; }
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  ranking() { return groupsByScore(this.h.players(), (p) => p.score); }

  botGoal(p: Player): BotGoal | null {
    const others = this.h.alive().filter((o) => o !== p);
    if (p.carrying === 3) {
      let best: Player | null = null, bd = 1e9;
      for (const o of others) {
        if (o.carrying !== 0 || (this.noRecv.get(o.sessionId) ?? 0) > 0) continue;
        const d = dist(p.x, p.z, o.x, o.z);
        if (d < bd) { bd = d; best = o; }
      }
      return best ? { x: best.x, z: best.z } : null;
    }
    let it: Player | null = null, bd = 1e9;
    for (const o of others) {
      if (o.carrying !== 3) continue;
      const d = dist(p.x, p.z, o.x, o.z);
      if (d < bd) { bd = d; it = o; }
    }
    if (!it) return null;
    const dx = p.x - it.x, dz = p.z - it.z;
    const d = Math.hypot(dx, dz) || 1;
    const gx = Math.max(-9.5, Math.min(9.5, p.x + (dx / d) * 6 - p.x * 0.3));
    const gz = Math.max(-9.5, Math.min(9.5, p.z + (dz / d) * 6 - p.z * 0.3));
    return { x: gx, z: gz, action: d < 2.2 };
  }
}
