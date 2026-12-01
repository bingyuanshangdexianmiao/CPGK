import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameManager} from '../scripts/core/game-manager.mjs';

test('world toggles are independent and guard launch and settings independently of UI', async t => {
  const values = new Map(), defs = new Map(), contexts = {}, calls = [];
  globalThis.game = {user:{isGM:true}, settings:{
    register(mod,k,def){ assert.equal(mod,'CPGK'); assert.equal(def.scope,'world'); defs.set(k,def); values.set(k,def.default); },
    get:(_,k)=>values.get(k), set:async (_,k,v)=>{values.set(k,v);defs.get(k).onChange(v);}
  }};
  t.after(()=>delete globalThis.game);
  const games=['one','two'].map(id=>({id,title:id,description:id,start:()=>calls.push(id),init:ctx=>contexts[id]=ctx}));
  let refresh=0;
  const m=createGameManager(games,()=>refresh++); m.init();
  await m.setEnabled('one',false); assert.equal(refresh,1);
  assert.equal(contexts.one.isEnabled(),false); assert.equal(contexts.two.isEnabled(),true);
  await assert.rejects(contexts.one.start()); await contexts.two.start();
  game.user.isGM=false; await assert.rejects(m.start('two')); await assert.rejects(m.setEnabled('one',true));
  game.user.isGM=true; await m.setEnabled('one',true); await contexts.one.start();
  assert.deepEqual(calls,['two','one']); assert.throws(()=>createGameManager([games[0],games[0]],()=>{}));
});
