import { Entity, Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, dist, groupsByScore, inBounds, rnd } from "./types";

const HOOP_Y = 3.2;
const RIM = 0.95;
const G = 20;

interface Ball {
  e: Entity;
  vx: number; vy: number; vz: number;
  flying: boolean;
  shooter: string;
  pts: number;
}

/** Ném bóng rổ: nhặt bóng, quay về phía rổ rồi ném. Xa (>=7m) 3 điểm, gần 2 điểm. */
export class BasketGame implements MiniGame {
  id = "basket";
  duration = 50;
  clamp = false;

  private balls = new Map<string, Ball>();
  private hoops: Entity[] = [];
  private spawnT = 2;

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-11, 11, -14, 14);
    this.h.ring(6);
    this.hoops.push(this.h.addEntity("hoop", 0, HOOP_Y, -11, 1));
    this.hoops.push(this.h.addEntity("hoop", 0, HOOP_Y, 11, -1));
    for (let i = 0; i < 4; i++) this.spawnBall(rnd(-5, 5), rnd(-4, 4));
  }

  private spawnBall(x: number, z: number) {
    const e = this.h.addEntity("ball", x, 0.45, z);
    this.balls.set(e.id, { e, vx: 0, vy: 0, vz: 0, flying: false, shooter: "", pts: 0 });
  }

  private carriers() { return this.h.players().filter((p) => p.carrying === 2).length; }

  update(dt: number) {
    const s = this.h.state;

    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 2.5;
      if (this.balls.size + this.carriers() < 4) this.spawnBall(rnd(-6, 6), rnd(-4, 4));
    }

    for (const [id, b] of this.balls) {
      if (!b.flying) {
        // nhặt bóng
        for (const p of this.h.alive()) {
          if (p.carrying === 0 && dist(p.x, p.z, b.e.x, b.e.z) < 1.35) {
            p.carrying = 2;
            this.h.removeEntity(id);
            this.balls.delete(id);
            break;
          }
        }
        continue;
      }

      const prevY = b.e.y;
      b.vy -= G * dt;
      b.e.x += b.vx * dt;
      b.e.y += b.vy * dt;
      b.e.z += b.vz * dt;

      // vào rổ?
      let scored = false;
      for (const hp of this.hoops) {
        if (b.vy < 0 && prevY >= HOOP_Y && b.e.y < HOOP_Y && dist(b.e.x, b.e.z, hp.x, hp.z) < RIM) {
          const shooter = this.h.players().find((p) => p.sessionId === b.shooter);
          if (shooter) shooter.score += b.pts;
          this.h.broadcast("basket", { x: hp.x, z: hp.z, pts: b.pts, id: b.shooter });
          this.h.removeEntity(id);
          this.balls.delete(id);
          scored = true;
          break;
        }
      }
      if (scored) continue;

      if (b.e.y <= 0.45) {
        b.e.y = 0.45;
        b.flying = false;
        b.e.x = Math.max(s.minX + 0.6, Math.min(s.maxX - 0.6, b.e.x));
        b.e.z = Math.max(s.minZ + 0.6, Math.min(s.maxZ - 0.6, b.e.z));
        b.vx = b.vy = b.vz = 0;
      }
    }
  }

  onAction(p: Player): boolean {
    if (p.carrying !== 2) return false;
    const fx = Math.sin(p.rotationY), fz = Math.cos(p.rotationY);

    let best: Entity | null = null, bdot = 0.55;
    for (const hp of this.hoops) {
      const dx = hp.x - p.x, dz = hp.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const dot = (dx / d) * fx + (dz / d) * fz;
      if (dot > bdot) { bdot = dot; best = hp; }
    }

    const e = this.h.addEntity("ball", p.x + fx * 0.6, 1.9, p.z + fz * 0.6);
    const ball: Ball = { e, vx: 0, vy: 0, vz: 0, flying: true, shooter: p.sessionId, pts: 2 };

    if (best) {
      const dx = best.x - e.x, dz = best.z - e.z;
      const d = Math.hypot(dx, dz);
      const T = 0.6 + d * 0.03;
      const spread = 0.16 * d; // càng xa càng khó
      const tx = dx + rnd(-spread, spread);
      const tz = dz + rnd(-spread, spread);
      ball.vx = tx / T;
      ball.vz = tz / T;
      ball.vy = (HOOP_Y - e.y + 0.5 * G * T * T) / T;
      ball.pts = d >= 7 ? 3 : 2;
    } else {
      ball.vx = fx * 6;
      ball.vz = fz * 6;
      ball.vy = 6;
    }
    this.balls.set(e.id, ball);
    p.carrying = 0;
    return true;
  }

  onShoved(target: Player) {
    if (target.carrying === 2) {
      target.carrying = 0;
      this.spawnBall(target.x + rnd(-1, 1), target.z + rnd(-1, 1));
    }
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    this.h.broadcast("splash", { x: p.x, z: p.z });
    this.h.respawnLater(p, 2); // đang cầm bóng thì mất bóng (bóng mới sẽ xuất hiện lại)
  }

  isOver() { return false; }
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  ranking() { return groupsByScore(this.h.players(), (p) => p.score); }

  botGoal(p: Player): BotGoal | null {
    if (p.carrying === 2) {
      let hp = this.hoops[0];
      if (Math.abs(p.z - this.hoops[1].z) < Math.abs(p.z - this.hoops[0].z)) hp = this.hoops[1];
      const dx = hp.x - p.x, dz = hp.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 8) {
        const dot = (dx / d) * Math.sin(p.rotationY) + (dz / d) * Math.cos(p.rotationY);
        return { x: hp.x, z: hp.z, action: dot > 0.85 };
      }
      return { x: hp.x * 0.5 + p.x * 0.5, z: hp.z - (hp.z > 0 ? 7 : -7) };
    }
    let best: Ball | null = null, bd = 1e9;
    for (const b of this.balls.values()) {
      if (b.flying) continue;
      const d = dist(p.x, p.z, b.e.x, b.e.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best ? { x: best.e.x, z: best.e.z } : { x: 0, z: 0 };
  }
}
