import "dotenv/config";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { GameRoom } from "./rooms/GameRoom";

const app = express();

const origins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
app.use(cors({ origin: origins.length ? origins : true }));
app.use(express.json());

app.get("/", (_req, res) => res.json({ status: "ok", game: "party-animals", room: "game_room", maxPlayers: 10 }));
app.get("/health", (_req, res) => res.send("ok")); // Render health check + "đánh thức" server

const httpServer = createServer(app);

const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer }),
});

// filterBy(code): "Chơi nhanh" dùng code PUBLIC, phòng riêng dùng mã 4 ký tự
gameServer.define("game_room", GameRoom).filterBy(["code"]);

const PORT = Number(process.env.PORT) || 2567;
httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on :${PORT}`);
});
