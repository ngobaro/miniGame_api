import { Host, MiniGame } from "./types";
import { BombGame } from "./BombGame";
import { RaceGame } from "./RaceGame";
import { MushroomGame } from "./MushroomGame";
import { PaintGame } from "./PaintGame";
import { TilesGame } from "./TilesGame";
import { BasketGame } from "./BasketGame";

export const GAME_IDS = ["bomb", "race", "mushroom", "paint", "tiles", "basket"];

export function createGame(id: string, h: Host): MiniGame {
  switch (id) {
    case "bomb": return new BombGame(h);
    case "race": return new RaceGame(h);
    case "mushroom": return new MushroomGame(h);
    case "paint": return new PaintGame(h);
    case "tiles": return new TilesGame(h);
    case "basket": return new BasketGame(h);
    default: throw new Error("Unknown game " + id);
  }
}
