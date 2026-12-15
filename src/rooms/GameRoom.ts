import { Room, Client } from "colyseus";
import { Entity, GameState, Player } from "../schema/GameState";
import { Body, BotGoal, Host, MiniGame, r1, rnd, shuffle } from "../games/types";
import { GAME_IDS, createGame } from "../games";
import {
  CHAR_COUNT, CHAR_NAMES, DEFAULT_ROUNDS, FALL_Y, GROUND_Y, MAX_PLAYERS, PLAYER_RADIUS, POINTS, ROUND_OPTIONS,
} from "../constants";

interface Input { x: number; z: number; jump: boolean; action: boolean }
interface Brain { think: number; goal: BotGoal | null; wx: number; wz: number; wt: number }

// TIME_SCALE < 1 chỉ để test nhanh
const TS = Number(process.env.TIME_SCALE) || 1;
const T = (s: number) => Math.max(1.2, s * TS);

const MOVE_SPEED = 6;
const JUMP_SPEED = 9;
const GRAVITY = 25;
const LOBBY = { minX: -10, maxX: 10, minZ: -7, maxZ: 7 };
const SHOVE_RANGE = 2.9;
const SHOVE_FORCE = 22; // vận tốc văng ban đầu (m/s); quãng bay ≈ lực / 4.5 ≈ 5m

export class GameRoom extends Room<GameState> implements Host {
  maxClients = MAX_PLAYERS;

  private bodies = new Map<string, Body>();
  private inputs = new Map<string, Input>();
  private brains = new Map<string, Brain>();
  private game: MiniGame | null = null;
  private queue: string[] = [];
  private t = 0;           // đồng hồ của giai đoạn hiện tại
  private seq = 0;
  private botSeq = 0;
  private debugGames: string[] | null = null;

  // ============================================================ vòng đời

  onCreate(options: any) {
    this.setState(new GameState());
    this.state.roomCode = String(options?.code || Math.random().toString(36).slice(2, 6).toUpperCase());
    this.setMetadata({ code: this.state.roomCode });
    if (process.env.ALLOW_DEBUG && typeof options?.games === "string") {
      this.debugGames = options.games.split(",").filter((g: string) => GAME_IDS.includes(g));
    }
    this.applyConfig(options?.rounds, options?.plan);
    this.setLobbyBounds();

    this.onMessage("input", (client, msg) => {
      const inp = this.inputs.get(client.sessionId);
      if (!inp || typeof msg !== "object" || msg === null) return;
      inp.x = this.clamp(Number(msg.x) || 0, -1, 1);
      inp.z = this.clamp(Number(msg.z) || 0, -1, 1);
      if (msg.jump) inp.jump = true;
      if (msg.action || msg.punch) inp.action = true;
    });

    this.onMessage("setChar", (client, msg) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || this.state.phase !== "lobby") return;
      p.charId = this.clamp(Math.floor(Number(msg?.charId) || 0), 0, CHAR_COUNT - 1);
    });

    // chủ phòng đổi thiết lập trận: { rounds: 3|5|7, plan: string[] }
    this.onMessage("setConfig", (client, msg) => {
      if (client.sessionId === this.state.hostId && this.state.phase === "lobby") {
        this.applyConfig(msg?.rounds, msg?.plan);
      }
    });

    this.onMessage("start", (client) => {
      if (client.sessionId === this.state.hostId && this.state.phase === "lobby") this.startMatch();
    });

    // ai trong phòng cũng thêm/bớt bot được (chỉ khi đang ở phòng chờ)
    this.onMessage("addBot", () => {
      if (this.state.phase === "lobby") this.addBot();
    });
    this.onMessage("removeBot", () => {
      if (this.state.phase !== "lobby") return;
      const bots = this.players().filter((p) => p.isBot);
      if (bots.length) this.removePlayer(bots[bots.length - 1].sessionId);
    });

    this.setSimulationInterval((ms) => this.update(Math.min(ms / 1000, 0.05)), 1000 / 60);
    console.log("Room created", this.roomId, this.state.roomCode);
  }

  onJoin(client: Client, options: any) {
    if (this.state.players.size >= MAX_PLAYERS) {
      const bot = this.players().find((p) => p.isBot);
      if (bot) this.removePlayer(bot.sessionId);
    }
    const p = this.createPlayer(
      client.sessionId,
      this.sanitizeName(options?.name) || `Người chơi ${client.sessionId.slice(0, 3)}`,
      Number(options?.charId) || 0,
      false
    );
    this.state.players.set(client.sessionId, p);
    this.resetBody(client.sessionId);
    if (!this.state.hostId) this.state.hostId = client.sessionId;
    console.log(`+ ${p.name} (${this.clients.length} người)`);
  }

  onLeave(client: Client) {
    this.removePlayer(client.sessionId);
    if (this.state.hostId === client.sessionId) {
      this.state.hostId = this.clients.find((c) => c.sessionId !== client.sessionId)?.sessionId ?? "";
    }
  }

  onDispose() { console.log("Room disposed", this.roomId); }

  // ============================================================ Host API cho mini-game

  players(): Player[] {
    const out: Player[] = [];
    this.state.players.forEach((p) => out.push(p));
    return out;
  }
  alive(): Player[] { return this.players().filter((p) => p.isAlive); }
  body(id: string) { return this.bodies.get(id); }

  addEntity(kind: string, x: number, y: number, z: number, a = 0, b = 0, owner = 0): Entity {
    const e = new Entity();
    e.id = "e" + ++this.seq;
    e.kind = kind; e.x = x; e.y = y; e.z = z; e.a = a; e.b = b; e.owner = owner;
    this.state.entities.set(e.id, e);
    return e;
  }
  removeEntity(id: string) { this.state.entities.delete(id); }

  setBounds(minX: number, maxX: number, minZ: number, maxZ: number) {
    const s = this.state;
    s.minX = minX; s.maxX = maxX; s.minZ = minZ; s.maxZ = maxZ;
  }

  teleport(p: Player, x: number, z: number, faceX?: number, faceZ?: number) {
    p.x = x; p.y = GROUND_Y; p.z = z;
    p.isGrounded = true;
    if (faceX !== undefined && faceZ !== undefined) p.rotationY = Math.atan2(faceX - x, faceZ - z);
    const b = this.bodies.get(p.sessionId);
    if (b) { b.vy = 0; b.kx = 0; b.kz = 0; }
  }

  respawnLater(p: Player, delay: number, x?: number, z?: number) {
    const id = p.sessionId;
    const round = this.state.round;
    p.isAlive = false;
    p.carrying = 0;
    this.clock.setTimeout(() => {
      const q = this.state.players.get(id);
      const s = this.state;
      if (!q || s.round !== round || s.phase !== "playing") return;
      this.teleport(q, x ?? rnd(s.minX + 2, s.maxX - 2), z ?? rnd(s.minZ + 2, s.maxZ - 2));
      q.isAlive = true;
    }, delay * 1000);
  }

  ring(radius: number, cx = 0, cz = 0) {
    const ps = this.players();
    ps.forEach((p, i) => {
      const a = (i / ps.length) * Math.PI * 2;
      this.teleport(p, cx + Math.cos(a) * radius, cz + Math.sin(a) * radius, cx, cz);
    });
  }

  // ============================================================ người chơi / bot

  private createPlayer(id: string, name: string, charId: number, isBot: boolean): Player {
    const p = new Player();
    p.sessionId = id;
    p.name = name;
    p.isBot = isBot;
    p.charId = this.clamp(Math.floor(charId), 0, CHAR_COUNT - 1);
    const used = new Set(this.players().map((o) => o.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    p.slot = slot;
    this.placeInLobby(p);
    return p;
  }

  private resetBody(id: string) {
    this.bodies.set(id, { vy: 0, kx: 0, kz: 0, cd: 0, anim: 0, boost: 0 });
    this.inputs.set(id, { x: 0, z: 0, jump: false, action: false });
  }

  private addBot() {
    if (this.state.players.size >= MAX_PLAYERS) return;
    const id = `bot_${++this.botSeq}`;
    // ưu tiên loại con vật chưa ai dùng
    const used = new Set(this.players().map((o) => o.charId));
    const free = CHAR_NAMES.map((_, i) => i).filter((i) => !used.has(i));
    const pool = free.length ? free : CHAR_NAMES.map((_, i) => i);
    const charId = pool[Math.floor(Math.random() * pool.length)];
    const p = this.createPlayer(id, `Bot ${this.botSeq}`, charId, true);
    this.state.players.set(id, p);
    this.resetBody(id);
    this.brains.set(id, { think: 0, goal: null, wx: 0, wz: 0, wt: 0 });
  }

  private removePlayer(id: string) {
    this.state.players.delete(id);
    this.bodies.delete(id);
    this.inputs.delete(id);
    this.brains.delete(id);
  }

  private placeInLobby(p: Player) {
    p.x = rnd(LOBBY.minX + 2, LOBBY.maxX - 2);
    p.z = rnd(LOBBY.minZ + 2, LOBBY.maxZ - 2);
    p.y = GROUND_Y;
    p.isGrounded = true;
    p.isAlive = true;
    p.rotationY = rnd(-3, 3);
  }

  // ============================================================ luồng trận đấu

  /** Số game (3/5/7) + các game đã chọn theo thứ tự; phần còn thiếu sẽ random khi bắt đầu */
  private applyConfig(rounds: any, plan: any) {
    const r = ROUND_OPTIONS.includes(Number(rounds)) ? Number(rounds) : DEFAULT_ROUNDS;
    const ids: string[] = Array.isArray(plan)
      ? plan.filter((g: any) => typeof g === "string" && GAME_IDS.includes(g))
      : [];
    const uniq = [...new Set(ids)].slice(0, r);
    this.state.planRounds = r;
    this.state.plan.clear();
    uniq.forEach((g) => this.state.plan.push(g));
  }

  private startMatch() {
    // Chỉ khi phòng có đúng 1 người mới tự thêm 1 bot (cần tối thiểu 2 người để chơi).
    // Từ 2 người trở lên thì giữ nguyên, không tự thêm bot.
    if (this.state.players.size < 2) this.addBot();
    if (this.state.players.size < 2) return;

    this.lock();
    let ids: string[];
    if (this.debugGames?.length) ids = this.debugGames;
    else {
      const chosen = this.state.plan.toArray();
      const rest = shuffle(GAME_IDS.filter((g) => !chosen.includes(g)));
      ids = [...chosen, ...rest].slice(0, this.state.planRounds);
    }
    this.queue = ids;
    this.state.totalRounds = ids.length;
    this.state.round = 0;
    for (const p of this.players()) { p.total = 0; p.rank = 0; }
    this.nextRound();
  }

  private nextRound() {
    const s = this.state;
    s.round++;
    s.entities.clear();
    s.tiles.clear();
    s.gridW = 0; s.gridH = 0; s.tileSize = 0; s.aux = 0; s.aux2 = 0;

    for (const p of this.players()) {
      p.isAlive = true; p.score = 0; p.carrying = 0; p.finished = false; p.rank = 0;
      p.isPunching = false;
      this.resetBody(p.sessionId);
    }

    s.gameId = this.queue[s.round - 1];
    this.game = createGame(s.gameId, this);
    this.game.setup();
    s.walls = this.game.clamp;

    s.phase = "intro";
    this.t = T(5);
    s.timer = r1(this.t);
  }

  private update(dt: number) {
    this.tickPhase(dt);
    this.updateBots(dt);
    this.stepPlayers(dt);
    this.separatePlayers();
  }

  private tickPhase(dt: number) {
    const s = this.state;
    if (s.phase === "lobby") return;
    this.t -= dt;
    s.timer = r1(Math.max(0, this.t));

    switch (s.phase) {
      case "intro":
        if (this.t <= 0) { s.phase = "countdown"; this.t = 3; s.timer = 3; }
        break;
      case "countdown":
        if (this.t <= 0) {
          s.phase = "playing";
          const d = Math.max(6, this.game!.duration * TS);
          this.t = d; s.timer = r1(d); s.duration = r1(d);
          this.game!.begin?.();
        }
        break;
      case "playing":
        this.game!.update(dt);
        if (this.game!.isOver() || this.t <= 0) this.endRound();
        break;
      case "roundEnd":
        if (this.t <= 0) {
          if (s.round >= s.totalRounds) this.finalResults();
          else this.nextRound();
        }
        break;
      case "final":
        if (this.t <= 0) this.backToLobby();
        break;
    }
  }

  private endRound() {
    const s = this.state;
    const g = this.game!;
    const byId = new Map(this.players().map((p) => [p.sessionId, p]));
    const rows: any[] = [];
    let pos = 0;
    for (const grp of g.ranking()) {
      const pts = POINTS[Math.min(pos, POINTS.length - 1)];
      for (const id of grp) {
        const p = byId.get(id);
        if (!p) continue;
        p.rank = pos + 1;
        p.total += pts;
        rows.push({ id, name: p.name, charId: p.charId, slot: p.slot, score: p.score, rank: p.rank, pts, total: p.total, isBot: p.isBot });
      }
      pos += grp.length;
    }
    this.broadcast("roundResult", { game: g.id, round: s.round, totalRounds: s.totalRounds, rows });
    s.phase = "roundEnd";
    this.t = T(7);
    s.timer = r1(this.t);
  }

  private finalResults() {
    const s = this.state;
    const ps = this.players().sort((a, b) => b.total - a.total);
    const rows: any[] = [];
    let rank = 0, last = NaN;
    ps.forEach((p, i) => {
      if (p.total !== last) { rank = i + 1; last = p.total; }
      rows.push({ id: p.sessionId, name: p.name, charId: p.charId, slot: p.slot, rank, total: p.total, isBot: p.isBot });
    });
    this.broadcast("final", { rows });
    s.phase = "final";
    this.t = T(12);
    s.timer = r1(this.t);
  }

  private backToLobby() {
    const s = this.state;
    this.game = null;
    s.entities.clear();
    s.tiles.clear();
    s.gridW = 0; s.gridH = 0; s.tileSize = 0; s.aux = 0; s.aux2 = 0;
    s.phase = "lobby";
    s.gameId = "lobby";
    s.round = 0; s.timer = 0; s.duration = 0;
    s.walls = true;
    this.setLobbyBounds();
    for (const p of this.players()) {
      p.isAlive = true; p.carrying = 0; p.finished = false; p.score = 0;
      this.placeInLobby(p);
      this.resetBody(p.sessionId);
    }
    this.unlock();
  }

  private setLobbyBounds() { this.setBounds(LOBBY.minX, LOBBY.maxX, LOBBY.minZ, LOBBY.maxZ); }

  // ============================================================ bot

  private updateBots(dt: number) {
    const s = this.state;
    const playing = s.phase === "playing" && this.game;
    for (const p of this.players()) {
      if (!p.isBot || !p.isAlive) continue;
      const br = this.brains.get(p.sessionId);
      const inp = this.inputs.get(p.sessionId);
      if (!br || !inp) continue;

      br.think -= dt;
      if (br.think <= 0) {
        br.think = 0.12 + Math.random() * 0.15;
        if (playing) {
          br.goal = this.game!.botGoal(p);
        } else if (s.phase === "lobby") {
          br.wt -= 0.2;
          if (br.wt <= 0 || !br.goal) {
            br.wt = 2 + Math.random() * 3;
            br.goal = { x: rnd(LOBBY.minX + 1, LOBBY.maxX - 1), z: rnd(LOBBY.minZ + 1, LOBBY.maxZ - 1), jump: Math.random() < 0.3 };
          }
        } else br.goal = null;

        const g = br.goal;
        if (g) {
          const dx = g.x - p.x, dz = g.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.4) { inp.x = (dx / d) * 0.88; inp.z = (dz / d) * 0.88; }
          else { inp.x = 0; inp.z = 0; }
          if (g.jump) inp.jump = true;
          if (g.action) inp.action = true;
        } else { inp.x = 0; inp.z = 0; }
      }
    }
  }

  // ============================================================ vật lý

  private isFloor(x: number, z: number) {
    const s = this.state;
    if (this.game) return this.game.isFloor(x, z);
    return x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ;
  }

  private stepPlayers(dt: number) {
    const s = this.state;
    const canMove = s.phase === "lobby" || s.phase === "playing";
    const clampOn = this.game ? this.game.clamp : true;

    for (const p of this.players()) {
      if (!p.isAlive) continue;
      const b = this.bodies.get(p.sessionId);
      const inp = this.inputs.get(p.sessionId);
      if (!b || !inp) continue;

      b.cd = Math.max(0, b.cd - dt);
      b.anim = Math.max(0, b.anim - dt);
      b.boost = Math.max(0, b.boost - dt);
      p.isPunching = b.anim > 0;

      let ix = 0, iz = 0;
      if (canMove) {
        ix = inp.x; iz = inp.z;
        const len = Math.hypot(ix, iz);
        if (len > 1) { ix /= len; iz /= len; }
      }
      const mul = (b.boost > 0 ? 1.6 : 1) * (this.game?.speedMul?.(p) ?? 1);
      p.x += (ix * MOVE_SPEED * mul + b.kx) * dt;
      p.z += (iz * MOVE_SPEED * mul + b.kz) * dt;
      if (Math.hypot(ix, iz) > 0.05) p.rotationY = Math.atan2(ix, iz);

      const decay = Math.exp(-4.5 * dt);
      b.kx *= decay; b.kz *= decay;

      if (inp.jump) {
        if (canMove && p.isGrounded) { b.vy = JUMP_SPEED; p.isGrounded = false; }
        inp.jump = false;
      }

      const floor = this.isFloor(p.x, p.z);
      if (p.isGrounded && !floor) p.isGrounded = false;
      if (!p.isGrounded) {
        const prevY = p.y;
        b.vy -= GRAVITY * dt;
        p.y += b.vy * dt;
        if (floor && prevY >= GROUND_Y - 0.01 && p.y <= GROUND_Y && b.vy <= 0) {
          p.y = GROUND_Y; b.vy = 0; p.isGrounded = true;
        }
      }

      if (clampOn) this.clampPos(p);

      if (p.y < FALL_Y) {
        if (this.game?.onFall) this.game.onFall(p);
        else if (this.game) this.respawnLater(p, 2);
        else this.teleport(p, rnd(-4, 4), rnd(-3, 3));
        continue;
      }

      if (inp.action) {
        inp.action = false;
        if (canMove && b.cd <= 0) this.doAction(p, b);
      }
    }
  }

  private clampPos(p: Player) {
    const s = this.state, m = PLAYER_RADIUS;
    p.x = this.clamp(p.x, s.minX + m, s.maxX - m);
    p.z = this.clamp(p.z, s.minZ + m, s.maxZ - m);
  }

  private doAction(p: Player, b: Body) {
    b.cd = 0.5;
    if (this.game?.onAction?.(p)) { b.anim = 0.25; return; }

    b.anim = 0.22;
    p.isPunching = true;
    const fx = Math.sin(p.rotationY), fz = Math.cos(p.rotationY);
    for (const t of this.players()) {
      if (t === p || !t.isAlive) continue;
      const dx = t.x - p.x, dz = t.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > SHOVE_RANGE || d < 0.0001) continue;
      if ((dx / d) * fx + (dz / d) * fz < 0.2) continue;
      const tb = this.bodies.get(t.sessionId);
      if (!tb) continue;
      // văng thẳng ra xa theo hướng đẩy (khoảng ~5m), hất nhẹ lên không
      tb.kx = (dx / d) * SHOVE_FORCE;
      tb.kz = (dz / d) * SHOVE_FORCE;
      tb.vy = Math.max(tb.vy, 5);
      t.isGrounded = false;
      this.broadcast("hit", { x: t.x, z: t.z });
      this.game?.onShoved?.(t, p);
    }
  }

  /** Không cho nhân vật xuyên qua nhau */
  private separatePlayers() {
    const ps = this.players().filter((p) => p.isAlive && (this.game?.collides?.(p) ?? true));
    if (ps.length < 2) return;
    const min = PLAYER_RADIUS * 2;
    const clampOn = this.game ? this.game.clamp : true;

    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) {
          const a = ps[i], c = ps[j];
          if (Math.abs(a.y - c.y) > 1.6) continue;
          let dx = c.x - a.x, dz = c.z - a.z;
          let d = Math.hypot(dx, dz);
          if (d >= min) continue;
          if (d < 0.0001) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz) || 1; }
          const push = (min - d) / 2;
          const nx = dx / d, nz = dz / d;
          a.x -= nx * push; a.z -= nz * push;
          c.x += nx * push; c.z += nz * push;
        }
      }
      if (clampOn) for (const p of ps) this.clampPos(p);
    }
  }

  // ============================================================ tiện ích

  private sanitizeName(name?: string) {
    if (typeof name !== "string") return "";
    return name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 14);
  }

  private clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
}
