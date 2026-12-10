import { Entity, Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, groupsByScore, inBounds, dist } from "./types";

/** Đường đua: chạy tới vạch đích, nhảy qua thanh chắn, dẫm ô xanh để tăng tốc. */
export class RaceGame implements MiniGame {
  id = "race";
  duration = 55;
  clamp = false; // bị đẩy ra mép đường là rơi xuống nước, hồi sinh lại trên đường

  private readonly FINISH_Z = -70;
  private bars: { e: Entity; phase: number; speed: number }[] = [];
  private boosts: Entity[] = [];
  private order: string[] = [];
  private hitCd = new Map<string, number>();
  private t = 0;

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-8, 8, -76, 12);
    const ps = this.h.players();
    ps.forEach((p, i) => {
      const row = Math.floor(i / 5), col = i % 5;
      const x = -6 + col * 3;
      this.h.teleport(p, x, 9 - row * 2.5, x, -100);
    });

    for (let i = 0; i < 7; i++) {
      const z = -8 - i * 9;
      const e = this.h.addEntity("bar", 0, 0, z, 3, 0);
      this.bars.push({ e, phase: Math.random() * 6, speed: 1.0 + (i % 3) * 0.35 });
    }
    [[-4, -4], [3, -22], [-3, -40], [4, -56], [0, -64]].forEach(([x, z]) => {
      this.boosts.push(this.h.addEntity("boost", x, 0, z, 1.7));
    });
    this.h.addEntity("finish", 0, 0, this.FINISH_Z, 16);
  }

  update(dt: number) {
    this.t += dt;
    for (const b of this.bars) b.e.x = 5 * Math.sin(this.t * b.speed + b.phase);
    for (const [k, v] of this.hitCd) this.hitCd.set(k, Math.max(0, v - dt));

    for (const p of this.h.alive()) {
      if (p.finished) continue;
      const body = this.h.body(p.sessionId);
      if (!body) continue;

      for (const b of this.bars) {
        if (Math.abs(p.x - b.e.x) < 3.6 && Math.abs(p.z - b.e.z) < 1.1 && p.y < 1.9 &&
            (this.hitCd.get(p.sessionId) ?? 0) <= 0) {
          body.kz += 13;
          body.kx += (p.x >= b.e.x ? 1 : -1) * 6;
          this.hitCd.set(p.sessionId, 0.7);
        }
      }
      for (const pad of this.boosts) {
        if (dist(p.x, p.z, pad.x, pad.z) < 1.9) body.boost = 1.5;
      }
      if (p.z < this.FINISH_Z) {
        p.finished = true;
        this.order.push(p.sessionId);
        p.score = this.order.length; // hạng về đích
      }
    }
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    const s = this.h.state;
    this.h.broadcast("splash", { x: p.x, z: p.z });
    const z = Math.max(s.minZ + 3, Math.min(s.maxZ - 3, p.z));
    this.h.respawnLater(p, 1.5, 0, z);
  }

  isOver() { return this.h.players().every((p) => p.finished); }
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  collides(p: Player) { return !p.finished; }

  ranking(): string[][] {
    const ps = this.h.players();
    const out: string[][] = [];
    for (const id of this.order) if (ps.some((p) => p.sessionId === id)) out.push([id]);
    const rest = ps.filter((p) => !p.finished);
    for (const grp of groupsByScore(rest, (p) => -p.z)) out.push(grp);
    return out;
  }

  botGoal(p: Player): BotGoal | null {
    if (p.finished) return { x: p.x, z: p.z };
    let gx = Math.max(-6.5, Math.min(6.5, p.x + Math.sin(this.t * 0.7 + p.slot) * 1.5));
    let jump = false;
    for (const b of this.bars) {
      const ahead = p.z - b.e.z;
      if (ahead > 0 && ahead < 7 && Math.abs(p.x - b.e.x) < 4.4) {
        gx = Math.max(-7, Math.min(7, p.x + (p.x >= b.e.x ? 6 : -6)));
        if (ahead < 3.4 && Math.abs(p.x - b.e.x) < 3.8) jump = true;
      }
    }
    return { x: gx, z: p.z - 10, jump };
  }
}
