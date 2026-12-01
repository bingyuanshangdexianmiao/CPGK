// Foundry hooks are synchronous: init registers settings and ready can access world data.
export function registerLifecycle(hooks, features) {
  for (const phase of ['init', 'ready']) {
    hooks.once(phase, () => {
      for (const feature of features) feature[phase]?.();
    });
  }
}
