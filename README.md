# Party Animals Web – Backend (Colyseus)

Server multiplayer cho bộ **11 mini-game**, **1–10 người/phòng** (có bot). Mỗi trận bốc ngẫu nhiên 5 game. Node.js + TypeScript + Colyseus 0.15.
Server là **authoritative**: client chỉ gửi input, mọi thứ (vị trí, va chạm, điểm) do server tính.

## Chạy local

```bash
npm install
npm run dev          # http://localhost:2567   (kiểm tra: /health → ok)
npm run build && npm start
```

## Cấu trúc

```
src/
├── index.ts               # express + colyseus, filterBy(code)
├── constants.ts           # số người, điểm theo hạng, số vòng
├── schema/GameState.ts    # Player, Entity (vật thể chung), GameState
├── rooms/GameRoom.ts      # phòng: giai đoạn, vật lý, va chạm, bot, kết quả
└── games/                 # mỗi mini-game một file (cùng interface MiniGame)
    ├── BombGame.ts        # Truyền bom
    ├── RaceGame.ts        # Đường đua (thanh chắn quét, ô tăng tốc)
    ├── MushroomGame.ts    # Nhặt nấm (đỏ +1, vàng +3, tím -2)
    ├── PaintGame.ts       # Sơn sàn (lưới 12×12)
    ├── TilesGame.ts       # Sàn gạch rớt (lưới 10×10)
    ├── BasketGame.ts      # Ném bóng rổ (gần 2đ, xa ≥7m 3đ)
    ├── HillGame.ts        # Chiếm đồi (vòng sáng di chuyển, đông người chia điểm)
    ├── MeteorGame.ts      # Mưa thiên thạch (né vòng đỏ, sóng xung kích hất văng)
    ├── TagGame.ts         # Đuổi bắt (quỷ 😈 truyền cho người khác)
    ├── ColorsGame.ts      # Đổi màu sàn (chạy tới ô đúng màu)
    └── SweeperGame.ts     # Thanh quét khổng lồ (nhảy qua thanh xoay)
```

## Luồng của một phòng

```
lobby ─start→ intro(5s) → countdown(3s) → playing(đếm giờ) → roundEnd(7s) ─┐
                 ▲                                                          │ lặp 5 vòng
                 └──────────────────────────────────────────────────────────┘
                                        ↓ hết vòng cuối
                                     final(12s) → lobby
```

- Phòng **khóa** khi trận bắt đầu, mở lại khi về phòng chờ.
- **Chơi nhanh** dùng `code = "PUBLIC"`; **Tạo phòng** sinh mã 4 ký tự; **Vào phòng** nhập mã.
- Chủ phòng 👑 (người vào đầu tiên) bắt đầu trận, thêm/bớt bot. Bắt đầu khi dưới 4 người sẽ tự thêm bot.
- **Đẩy mạnh:** lực văng ~5m (hằng số `SHOVE_FORCE`, `SHOVE_RANGE` ở đầu `GameRoom.ts`). Các game bom, đua, nấm, sơn, bóng rổ **không có tường**: bị đẩy ra mép là rơi xuống nước (bom: bị loại; đua: hồi sinh lại trên đường sau 1.5s; nấm: −1 điểm; sơn/rổ: hồi sinh sau 2s). Game có tường hay không do `clamp` của từng game, đồng bộ qua `state.walls`.
- Nhân vật **không xuyên nhau**: mỗi tick server tách các cặp bị chồng lên nhau (bán kính 0.6).

## Giao thức

Room name: `game_room`. Options khi vào: `{ name, charId (0..5), code }`.

| Client → Server | Dữ liệu | Ghi chú |
|---|---|---|
| `input` | `{ x, z, jump?, action? }` | gửi ~30 lần/giây; `jump`/`action` được giữ đến khi xử lý |
| `setChar` | `{ charId }` | chỉ trong phòng chờ |
| `start` / `addBot` / `removeBot` | – | chỉ chủ phòng, chỉ trong phòng chờ |

| Server → Client (broadcast) | Ý nghĩa |
|---|---|
| `roundResult` | `{ game, round, totalRounds, rows[] }` bảng kết quả vòng |
| `final` | `{ rows[] }` bảng tổng kết |
| `boom` / `splash` / `basket` / `hit` | hiệu ứng: bom nổ, rơi xuống nước, ghi điểm rổ, trúng đòn đẩy |

State đồng bộ: `players`, `entities` (nấm, bóng, thanh chắn, rổ, vạch đích…), `tiles`, `phase`, `gameId`, `round`, `timer`, `duration`, kích thước sàn…

## Thêm một mini-game mới

1. Tạo `src/games/TenGame.ts` implement `MiniGame` (xem `types.ts`): `setup`, `update`, `isOver`, `isFloor`, `ranking`, `botGoal`…
2. Đăng ký trong `src/games/index.ts` (`GAME_IDS` + `createGame`).
3. Phía client: thêm theme/vật thể trong `world.ts` và mô tả luật trong `config.ts`.

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `PORT` | Cổng (Render tự cấp) |
| `CORS_ORIGINS` | Domain frontend được phép, ngăn cách bằng dấu phẩy |
| `TIME_SCALE` | *(chỉ để test)* ví dụ `0.3` để rút ngắn mọi giai đoạn |
| `ALLOW_DEBUG` | *(chỉ để test)* cho phép client chọn danh sách game bằng `?games=bomb,race` |

## Deploy lên Render

1. Push repo lên GitHub.
2. Render → New → Web Service → Root Directory: `server`
3. Build: `npm install --include=dev && npm run build` · Start: `npm start`
4. Env: `NODE_VERSION=20`, `CORS_ORIGINS=https://<app>.vercel.app` · Health Check Path: `/health`

> Gói Free của Render "ngủ" sau ~15 phút không có truy cập; lần đầu vào có thể chờ ~1 phút.
