import { Entity, Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, dist, groupsByScore, inBounds, rnd } from "./types";

/** Chiếm đồi: đứng trong vòng sáng để ghi điểm (đông người thì chia nhỏ), vòng sáng di chuyển liên tục. */
export class HillGame implements MiniGame {
  id = "hill";
  duration = 45;
  clamp = false;

  private zone!: Entity;
  private target = { x: 0, z: 0 };
  private moveT = 0;
  private acc = new Map<string, number>();

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-12, 12, -12, 12);
    this.h.ring(8);
    this.zone = this.h.addEntity("zone", 0, 0, 0, 4.2);
    this.pick();
  }

  private pick() {
    this.target = { x: rnd(-7, 7), z: rnd(-7, 7) };
    this.moveT = 9;
  }

  update(dt: number) {
    this.moveT -= dt;
    if (this.moveT <= 0) this.pick();

    const dx = this.target.x - this.zone.x, dz = this.target.z - this.zone.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const step = Math.min(d, 2.5 * dt);
      this.zone.x += (dx / d) * step;
      this.zone.z += (dz / d) * step;
    }

    const inside = this.h.alive().filter((p) => dist(p.x, p.z, this.zone.x, this.zone.z) <= this.zone.a);
    const n = inside.length;
    if (n > 0) {
      const gain = (2 * dt) / Math.sqrt(n);
      for (const p of inside) {
        const v = (this.acc.get(p.sessionId) ?? 0) + gain;
        this.acc.set(p.sessionId, v);
        p.score = Math.floor(v);
      }
    }
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    this.h.broadcast("splash", { x: p.x, z: p.z });
    this.h.respawnLater(p, 2);
  }

  isOver() { return false; }
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  ranking() { return groupsByScore(this.h.players(), (p) => p.score); }

  botGoal(p: Player): BotGoal | null {
    const a = p.slot * 1.3;
    const goal: BotGoal = { x: this.zone.x + Math.cos(a) * 1.8, z: this.zone.z + Math.sin(a) * 1.8 };
    for (const o of this.h.alive()) {
      if (o !== p && dist(o.x, o.z, p.x, p.z) < 2.3 && dist(o.x, o.z, this.zone.x, this.zone.z) < this.zone.a && Math.random() < 0.3) {
        goal.action = true;
      }
    }
    return goal;
  }
}
