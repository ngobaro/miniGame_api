import { Host, MiniGame } from "./types";
import { BombGame } from "./BombGame";
import { RaceGame } from "./RaceGame";
import { MushroomGame } from "./MushroomGame";
import { PaintGame } from "./PaintGame";
import { TilesGame } from "./TilesGame";
import { BasketGame } from "./BasketGame";
import { HillGame } from "./HillGame";
import { MeteorGame } from "./MeteorGame";
import { TagGame } from "./TagGame";
import { ColorsGame } from "./ColorsGame";
import { SweeperGame } from "./SweeperGame";

export const GAME_IDS = [
  "bomb", "race", "mushroom", "paint", "tiles", "basket",
  "hill", "meteor", "tag", "colors", "sweeper",
];

export function createGame(id: string, h: Host): MiniGame {
  switch (id) {
    case "bomb": return new BombGame(h);
    case "race": return new RaceGame(h);
    case "mushroom": return new MushroomGame(h);
    case "paint": return new PaintGame(h);
    case "tiles": return new TilesGame(h);
    case "basket": return new BasketGame(h);
    case "hill": return new HillGame(h);
    case "meteor": return new MeteorGame(h);
    case "tag": return new TagGame(h);
    case "colors": return new ColorsGame(h);
    case "sweeper": return new SweeperGame(h);
    default: throw new Error("Unknown game " + id);
  }
}
