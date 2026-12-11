import { Entity, Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, groupsFromElimination, inBounds } from "./types";

const HALF = 15;   // nửa chiều dài thanh quét (phủ cả góc sàn)
const PI = Math.PI;

/** Thanh quét khổng lồ: nhảy qua thanh đang xoay, trúng là bị hất văng ra mép. */
export class SweeperGame implements MiniGame {
  id = "sweeper";
  duration = 55;
  clamp = false;

  private order: string[] = [];
  private bars: { e: Entity; angle: number; dir: number }[] = [];
  private hitCd = new Map<string, number>();
  private elapsed = 0;

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-11, 11, -11, 11);
    this.h.ring(7);
    this.addBar(1);
  }

  private addBar(dir: number) {
    const e = this.h.addEntity("sweeper", 0, 0, 0, HALF, 0);
    this.bars.push({ e, angle: dir > 0 ? 0 : PI / 2, dir });
  }

  private omega() { return 0.9 + 1.7 * Math.min(1, this.elapsed / this.duration); }

  update(dt: number) {
    this.elapsed += dt;
    if (this.bars.length === 1 && this.elapsed > 18) this.addBar(-1);
    for (const [k, v] of this.hitCd) this.hitCd.set(k, Math.max(0, v - dt));

    const w = this.omega();
    for (const b of this.bars) {
      b.angle += b.dir * w * dt;
      b.e.b = Math.round(((b.angle % (2 * PI)) + 2 * PI) % (2 * PI) * 100) / 100;
    }

    for (const p of this.h.alive()) {
      if ((this.hitCd.get(p.sessionId) ?? 0) > 0 || p.y > 1.9) continue;
      const body = this.h.body(p.sessionId);
      if (!body) continue;
      for (const b of this.bars) {
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        const u = p.x * c + p.z * s;
        const v = -p.x * s + p.z * c;
        if (Math.abs(u) < HALF && Math.abs(v) < 1.15) {
          const sign = v >= 0 ? 1 : -1;
          body.kx = -s * sign * 18;
          body.kz = c * sign * 18;
          body.vy = Math.max(body.vy, 5);
          p.isGrounded = false;
          this.hitCd.set(p.sessionId, 0.6);
          this.h.broadcast("hit", { x: p.x, z: p.z });
          break;
        }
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
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  ranking() { return groupsFromElimination(this.h.players(), this.order); }

  botGoal(p: Player): BotGoal | null {
    const phi = Math.atan2(p.z, p.x);
    const w = this.omega();
    let jump = false;
    for (const b of this.bars) {
      // thời gian còn lại tới khi thanh (đối xứng) quét tới người này
      const raw = b.dir > 0 ? phi - b.angle : b.angle - phi;
      const diff = ((raw % PI) + PI) % PI;
      if (diff / w < 0.3) jump = true;
    }
    // đứng quanh bán kính ~6 theo góc riêng, không chạy lung tung
    const a = p.slot * 0.63;
    return { x: Math.cos(a) * 6, z: Math.sin(a) * 6, jump };
  }
}
