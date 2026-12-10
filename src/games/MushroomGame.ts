import { Entity, Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, dist, groupsByScore, inBounds, rnd } from "./types";

const VALUES = [1, 3, -2]; // thường, vàng, độc

/** Nhặt nấm: đỏ +1, vàng +3, tím độc -2. */
export class MushroomGame implements MiniGame {
  id = "mushroom";
  duration = 45;
  clamp = false;

  private mush = new Map<string, { e: Entity; life: number }>();
  private spawnT = 0;

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-12, 12, -12, 12);
    this.h.ring(8);
    for (let i = 0; i < 8; i++) this.spawn();
  }

  private spawn() {
    const r = Math.random();
    const type = r < 0.68 ? 0 : r < 0.82 ? 1 : 2;
    const e = this.h.addEntity("mush", rnd(-10.5, 10.5), 0, rnd(-10.5, 10.5), type);
    this.mush.set(e.id, { e, life: type === 1 ? 8 : type === 2 ? 12 : 16 });
  }

  update(dt: number) {
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.mush.size < 12) {
      this.spawn();
      this.spawnT = 0.45;
    }

    for (const [id, m] of this.mush) {
      m.life -= dt;
      if (m.life <= 0) { this.h.removeEntity(id); this.mush.delete(id); continue; }
      for (const p of this.h.alive()) {
        if (dist(p.x, p.z, m.e.x, m.e.z) < 1.3) {
          p.score = Math.max(0, p.score + VALUES[m.e.a]);
          this.h.removeEntity(id);
          this.mush.delete(id);
          break;
        }
      }
    }
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    p.score = Math.max(0, p.score - 1); // rơi xuống nước mất 1 điểm
    this.h.broadcast("splash", { x: p.x, z: p.z });
    this.h.respawnLater(p, 2);
  }

  isOver() { return false; }
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  ranking() { return groupsByScore(this.h.players(), (p) => p.score); }

  botGoal(p: Player): BotGoal | null {
    let best: Entity | null = null, bv = 0;
    for (const m of this.mush.values()) {
      const v = VALUES[m.e.a];
      if (v <= 0) continue;
      const score = v / (dist(p.x, p.z, m.e.x, m.e.z) + 2);
      if (score > bv) { bv = score; best = m.e; }
    }
    return best ? { x: best.x, z: best.z } : { x: 0, z: 0 };
  }
}
