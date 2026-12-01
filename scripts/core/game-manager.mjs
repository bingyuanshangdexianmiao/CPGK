const MODULE = 'CPGK';

/** One world setting per game: toggling one never rewrites the other games' values. */
export function createGameManager(features, refresh) {
  const games = new Map();
  for (const f of features) {
    if (!/^[a-z][a-z0-9-]*$/.test(f.id ?? '') || games.has(f.id) || !f.title || !f.description || typeof f.start !== 'function')
      throw new Error(`无效或重复的小游戏定义：${f.id}`);
    games.set(f.id, f);
  }
  const get = id => { if (!games.has(id)) throw new Error(`未知小游戏：${id}`); return games.get(id); };
  const key = id => `enabled-${get(id).id}`;
  const isAvailable = id => get(id).isAvailable?.() !== false;
  const isEnabled = id => isAvailable(id) && game.settings.get(MODULE,key(id));
  const gm = () => { if (!game.user.isGM) throw new Error('只有 GM 可以执行此操作。'); };
  const start = async id => {
    gm(); if (!isEnabled(id)) throw new Error('小游戏已关闭。');
    await get(id).start();
  };
  return {
    isEnabled, start,
    async setEnabled(id,value) {
      gm(); if (typeof value !== 'boolean') throw new TypeError('开关必须是布尔值。');
      if (!isAvailable(id)) throw new Error('缺少此小游戏所需的依赖模组。');
      await game.settings.set(MODULE,key(id),value);
    },
    init() {
      for (const f of games.values()) {
        game.settings.register(MODULE,key(f.id),{name:f.title,scope:'world',config:false,type:Boolean,default:isAvailable(f.id),
          onChange:value => { refresh(); f.onEnabledChange?.(value); }});
        f.init?.({isEnabled:()=>isEnabled(f.id), start:()=>start(f.id)});
      }
    },
    ready() { for (const f of games.values()) f.ready?.(); }
  };
}

