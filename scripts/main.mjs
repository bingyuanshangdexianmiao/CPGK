import { registerLifecycle } from './core/lifecycle.mjs';
import { createGameManager } from './core/game-manager.mjs';
import { features } from './features/index.mjs';
import { installPanel, refreshPanel } from './ui/panel.mjs';

const manager = createGameManager(features, refreshPanel);
registerLifecycle(Hooks, [manager, { init: () => installPanel(features, manager) }]);
