// Import each game from its own directory and list it here in initialization order.
import { undercover } from './undercover/index.mjs';
import { drawingGuessing } from './drawing-guessing/index.mjs';
import { tankTrouble } from './tank-trouble/index.mjs';
import { xiangqi } from './xiangqi/index.mjs';
import { go } from './go/index.mjs';
import { battleship } from './battleship/index.mjs';
import { chess } from './chess/index.mjs';

export const features = [undercover, drawingGuessing, tankTrouble, xiangqi, go, battleship, chess];

