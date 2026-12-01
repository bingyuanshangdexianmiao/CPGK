import { registerLifecycle } from './core/lifecycle.mjs';
import { features } from './features/index.mjs';

registerLifecycle(Hooks, features);
