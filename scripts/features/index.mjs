// Import each game from its own directory and list it here in initialization order.
import { undercover } from './undercover/index.mjs';
import { drawingGuessing } from './drawing-guessing/index.mjs';

export const features = [undercover, drawingGuessing];

