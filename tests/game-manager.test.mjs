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

test('unavailable games default off and cannot be enabled or started', async t => {
  const values = new Map();
  globalThis.game = {user:{isGM:true}, settings:{
    register(_mod,key,definition){values.set(key,definition.default);},
    get:(_mod,key)=>values.get(key),
    set:async (_mod,key,value)=>values.set(key,value)
  }};
  t.after(()=>delete globalThis.game);
  const manager=createGameManager([{id:'drawing',title:'Drawing',description:'Needs a sibling module.',isAvailable:()=>false,start:()=>{}}],()=>{});
  manager.init();
  assert.equal(values.get('enabled-drawing'),false);
  assert.equal(manager.isEnabled('drawing'),false);
  await assert.rejects(manager.start('drawing'),/已关闭/);
  await assert.rejects(manager.setEnabled('drawing',true),/依赖模组/);
});

