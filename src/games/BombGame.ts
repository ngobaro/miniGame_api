import { Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, dist, groupsFromElimination, inBounds, r1, shuffle } from "./types";

/** Truyền bom: chạm người khác để chuyền. Bom nổ trên tay ai người đó bị loại. */
export class BombGame implements MiniGame {
  id = "bomb";
  duration = 70;
  clamp = false; // không có tường: bị đẩy rơi khỏi sàn là bị loại

  private order: string[] = [];
  private fuse = 0;
  private pause = 0;
  private explosions = 0;
  private immune = new Map<string, number>(); // người vừa nhận bom chưa chuyền được
  private noRecv = new Map<string, number>(); // người vừa chuyền chưa nhận lại được

  constructor(private h: Host) {}

  setup() {
    this.h.setBounds(-11, 11, -11, 11);
    this.h.ring(7);
  }

  begin() { this.assign(); }

  private assign() {
    const alive = this.h.alive();
    if (alive.length < 2) return;
    const n = alive.length >= 6 ? 2 : 1;
    for (const p of shuffle(alive).slice(0, n)) {
      p.carrying = 1;
      this.immune.set(p.sessionId, 1);
    }
    this.fuse = Math.max(5, 9 - this.explosions);
    this.h.state.aux = r1(this.fuse);
  }

  update(dt: number) {
    for (const m of [this.immune, this.noRecv]) {
      for (const [k, v] of m) m.set(k, Math.max(0, v - dt));
    }

    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) this.assign();
      return;
    }

    const alive = this.h.alive();
    const holders = alive.filter((p) => p.carrying === 1);
    if (holders.length === 0) {
      if (alive.length >= 2) this.assign();
      return;
    }

    // chuyền bom khi chạm nhau
    for (const hd of holders) {
      if ((this.immune.get(hd.sessionId) ?? 0) > 0) continue;
      for (const o of alive) {
        if (o === hd || o.carrying !== 0 || (this.noRecv.get(o.sessionId) ?? 0) > 0) continue;
        if (dist(hd.x, hd.z, o.x, o.z) < 1.6) {
          hd.carrying = 0;
          o.carrying = 1;
          this.immune.set(o.sessionId, 1);
          this.noRecv.set(hd.sessionId, 1.2);
          break;
        }
      }
    }

    this.fuse -= dt;
    this.h.state.aux = r1(Math.max(0, this.fuse));
    if (this.fuse <= 0) {
      for (const hd of alive.filter((p) => p.carrying === 1)) {
        hd.isAlive = false;
        hd.carrying = 0;
        this.order.push(hd.sessionId);
        this.h.broadcast("boom", { x: hd.x, z: hd.z });
      }
      this.explosions++;
      this.pause = 1.8;
      this.h.state.aux = 0;
    }
  }

  onFall(p: Player) {
    if (!p.isAlive) return;
    p.isAlive = false;
    p.carrying = 0;
    this.order.push(p.sessionId);
    this.h.broadcast("splash", { x: p.x, z: p.z });
  }

  isOver() { return this.h.alive().length <= 1; }
  isFloor(x: number, z: number) { return inBounds(this.h.state, x, z); }
  ranking() { return groupsFromElimination(this.h.players(), this.order); }

  botGoal(p: Player): BotGoal | null {
    const alive = this.h.alive().filter((o) => o !== p);
    if (p.carrying === 1) {
      let best: Player | null = null, bd = 1e9;
      for (const o of alive) {
        if (o.carrying !== 0 || (this.noRecv.get(o.sessionId) ?? 0) > 0) continue;
        const d = dist(p.x, p.z, o.x, o.z);
        if (d < bd) { bd = d; best = o; }
      }
      return best ? { x: best.x, z: best.z } : null;
    }
    let hd: Player | null = null, bd = 1e9;
    for (const o of alive) {
      if (o.carrying !== 1) continue;
      const d = dist(p.x, p.z, o.x, o.z);
      if (d < bd) { bd = d; hd = o; }
    }
    if (!hd) return null;
    const dx = p.x - hd.x, dz = p.z - hd.z;
    const d = Math.hypot(dx, dz) || 1;
    // chạy xa người cầm bom, hơi hướng về giữa sàn để khỏi kẹt góc
    let gx = p.x + (dx / d) * 6 - p.x * 0.35;
    let gz = p.z + (dz / d) * 6 - p.z * 0.35;
    gx = Math.max(-9.5, Math.min(9.5, gx));
    gz = Math.max(-9.5, Math.min(9.5, gz));
    return { x: gx, z: gz, action: d < 2.2 };
  }
}
