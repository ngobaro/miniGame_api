import { Player } from "../schema/GameState";
import { BotGoal, Host, MiniGame, groupsByScore, inBounds } from "./types";

const N = 12;
const TS = 2;

/** Sơn sàn: chạy qua ô để sơn màu của bạn, có thể sơn đè người khác. */
export class PaintGame implements MiniGame {
  id = "paint";
  duration = 40;
  clamp = false;

  private counts: number[] = new Array(10).fill(0);

  constructor(private h: Host) {}

  setup() {
    const s = this.h.state;
    this.h.setBounds(-N * TS / 2, N * TS / 2, -N * TS / 2, N * TS / 2);
    s.gridW = N; s.gridH = N; s.tileSize = TS;
    s.tiles.clear();
    for (let i = 0; i < N * N; i++) s.tiles.push(0);
    this.h.ring(8);
  }

  private idx(x: number, z: number) {
    const s = this.h.state;
    const ix = Math.max(0, Math.min(N - 1, Math.floor((x - s.minX) / TS)));
    const iz = Math.max(0, Math.min(N - 1, Math.floor((z - s.minZ) / TS)));
    return iz * N + ix;
  }

  update() {
    const tiles = this.h.state.tiles;
    for (const p of this.h.alive()) {
      if (!p.isGrounded) continue;
      const i = this.idx(p.x, p.z);
      const mine = p.slot + 1;
      if ((tiles[i] ?? 0) !== mine) {
        const prev = tiles[i] ?? 0;
        tiles[i] = mine;
        if (prev > 0) this.counts[prev - 1]--;
        this.counts[p.slot]++;
      }
    }
    for (const p of this.h.players()) p.score = this.counts[p.slot];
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
    const s = this.h.state;
    const mine = p.slot + 1;
    let best = -1, bd = 1e9;
    for (let i = 0; i < N * N; i++) {
      if ((s.tiles[i] ?? 0) === mine) continue;
      const cx = s.minX + ((i % N) + 0.5) * TS;
      const cz = s.minZ + (Math.floor(i / N) + 0.5) * TS;
      const d = Math.hypot(cx - p.x, cz - p.z) + Math.random() * 2.5;
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return { x: 0, z: 0 };
    return { x: s.minX + ((best % N) + 0.5) * TS, z: s.minZ + (Math.floor(best / N) + 0.5) * TS };
  }
}
