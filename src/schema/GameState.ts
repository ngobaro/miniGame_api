import { Schema, type, MapSchema, ArraySchema } from "@colyseus/schema";

export class Player extends Schema {
  @type("string") sessionId: string = "";
  @type("string") name: string = "";
  @type("number") charId: number = 0;   // 0..5 loại con vật
  @type("number") slot: number = 0;     // 0..9 màu của người chơi
  @type("boolean") isBot: boolean = false;

  @type("number") x: number = 0;
  @type("number") y: number = 1;
  @type("number") z: number = 0;
  @type("number") rotationY: number = 0;

  @type("boolean") isAlive: boolean = true;     // false = bị loại trong vòng này
  @type("boolean") isGrounded: boolean = true;
  @type("boolean") isPunching: boolean = false;

  @type("number") score: number = 0;     // điểm trong vòng hiện tại
  @type("number") total: number = 0;     // tổng điểm cả trận
  @type("number") carrying: number = 0;  // 0 không, 1 bom, 2 bóng rổ
  @type("number") rank: number = 0;
  @type("boolean") finished: boolean = false;
}

/** Vật thể chung: nấm, bóng, thanh chắn, rổ, vạch đích... */
export class Entity extends Schema {
  @type("string") id: string = "";
  @type("string") kind: string = "";
  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("number") z: number = 0;
  @type("number") a: number = 0;
  @type("number") b: number = 0;
  @type("number") owner: number = 0;
}

export class GameState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: Entity }) entities = new MapSchema<Entity>();
  @type(["number"]) tiles = new ArraySchema<number>();

  @type("string") phase: string = "lobby"; // lobby | intro | countdown | playing | roundEnd | final
  @type("string") gameId: string = "lobby";
  @type("number") round: number = 0;
  @type("number") totalRounds: number = 0;
  @type("number") timer: number = 0;       // giây còn lại của giai đoạn hiện tại
  @type("number") duration: number = 0;    // tổng thời gian của vòng đang chơi
  @type("string") hostId: string = "";
  @type("number") planRounds: number = 5;          // số game của trận: 3 / 5 / 7
  @type(["string"]) plan = new ArraySchema<string>(); // các game đã chọn (còn thiếu thì random)
  @type("string") roomCode: string = "";

  // Kích thước sàn
  @type("number") minX: number = -10;
  @type("number") maxX: number = 10;
  @type("number") minZ: number = -7;
  @type("number") maxZ: number = 7;

  // Lưới gạch (game Sơn sàn / Sàn gạch rớt)
  @type("number") gridW: number = 0;
  @type("number") gridH: number = 0;
  @type("number") tileSize: number = 0;

  @type("number") aux: number = 0; // số phụ (ví dụ: thời gian ngòi bom)
  @type("number") aux2: number = 0; // số phụ thứ hai (ví dụ: đếm ngược đổi màu sàn)
  @type("boolean") walls: boolean = true; // có tường chắn quanh sàn không (false = bị đẩy ra mép là rơi)
}
