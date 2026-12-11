import { Entity, Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, dist, groupsFromElimination, inBounds, rnd } from "./types";

const WARN = 1.3;
const SHOCK = 3.4;  // bán kính sóng xung kích
const DIRECT = 1.7; // trúng tâm = bị loại

/** Mưa thiên thạch: né vòng đỏ. Trúng tâm bị loại, sóng xung kích hất văng ra mép. */
export class MeteorGame implements MiniGame {
  id = "meteor";
  duration = 50;
  clamp = false;

  private order: string[] = [];
  private meteors: { e: Entity; t: number }[] = [];
  private acc = 0;
  private elapsed = 0;

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-11, 11, -11, 11);
    this.h.ring(7);
  }

  private eliminate(p: Player) {
    if (!p.isAlive) return;
    p.isAlive = false;
    p.carrying = 0;
    this.order.push(p.sessionId);
  }

  update(dt: number) {
    this.elapsed += dt;
    const progress = Math.min(1, this.elapsed / this.duration);
    const interval = Math.max(0.4, 1.1 - 0.7 * progress);

    this.acc += dt;
    while (this.acc >= interval) {
      this.acc -= interval;
      const alive = this.h.alive();
      let x = rnd(-10, 10), z = rnd(-10, 10);
      if (alive.length && Math.random() < 0.45) {
        const t = alive[Math.floor(Math.random() * alive.length)];
        x = Math.max(-10.5, Math.min(10.5, t.x + rnd(-1.5, 1.5)));
        z = Math.max(-10.5, Math.min(10.5, t.z + rnd(-1.5, 1.5)));
      }
      const e = this.h.addEntity("meteor", x, 0, z, SHOCK, WARN, WARN);
      this.meteors.push({ e, t: WARN });
    }

    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t -= dt;
      m.e.b = Math.max(0, Math.round(m.t * 20) / 20);
      if (m.t > 0) continue;

      for (const p of this.h.alive()) {
        const d = dist(p.x, p.z, m.e.x, m.e.z);
        if (d < DIRECT) {
          this.eliminate(p);
        } else if (d < SHOCK) {
          const body = this.h.body(p.sessionId);
          if (body) {
            body.kx = ((p.x - m.e.x) / d) * 20;
            body.kz = ((p.z - m.e.z) / d) * 20;
            body.vy = Math.max(body.vy, 6);
            p.isGrounded = false;
          }
        }
      }
      this.h.broadcast("boom", { x: m.e.x, z: m.e.z });
      this.h.removeEntity(m.e.id);
      this.meteors.splice(i, 1);
    }
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    this.eliminate(p);
    this.h.broadcast("splash", { x: p.x, z: p.z });
  }

  isOver() { return this.h.alive().length <= 1; }
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  ranking() { return groupsFromElimination(this.h.players(), this.order); }

  botGoal(p: Player): BotGoal | null {
    let fx = 0, fz = 0, danger = false;
    for (const m of this.meteors) {
      const d = dist(p.x, p.z, m.e.x, m.e.z);
      if (d < SHOCK + 1.5) {
        danger = true;
        const k = (SHOCK + 1.5 - d) / (d || 1);
        fx += (p.x - m.e.x) * k;
        fz += (p.z - m.e.z) * k;
      }
    }
    if (danger) {
      const len = Math.hypot(fx, fz) || 1;
      return { x: Math.max(-9, Math.min(9, p.x + (fx / len) * 6)), z: Math.max(-9, Math.min(9, p.z + (fz / len) * 6)) };
    }
    // không có nguy hiểm: tránh đứng sát mép
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 8) return { x: p.x * 0.5, z: p.z * 0.5 };
    return { x: p.x, z: p.z };
  }
}
