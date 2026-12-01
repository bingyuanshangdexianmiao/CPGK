import test from 'node:test';
import assert from 'node:assert/strict';
import { undercover } from '../scripts/features/undercover/index.mjs';

// Exercise the Foundry boundary without connecting to or modifying a live world.
test('host sends individual clues and accepts only current authenticated actions on the board', async t => {
  const hooks = {}, messages = new Map(), storage = new Map(), errors = [];
  const users = ['A','B','C','GM'].map(id => ({id,name:id,active:true,isGM:id==='GM'}));
  users.get = id => users.find(u=>u.id===id);
  let packet, visible;
  const form = new FormData();
  for (const id of ['A','B','C']) form.append('players',id);
  form.append('civilian','雪梨'); form.append('spy','苹果');
  Object.assign(globalThis, {
    game:{user:users.get('GM'),users,world:{id:'test'},messages},
    Hooks:{on:(event,fn)=>hooks[event]=fn}, ui:{notifications:{error:e=>errors.push(e)}},
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    foundry:{applications:{api:{DialogV2:{prompt:async()=>form}}}},
    ChatMessage:{createDocuments:async docs=>{packet=docs;},create:async data=>{
      visible=data; const msg={id:'board1',update:async patch=>{visible.content=patch.content;visible.flags.CPGK.undercoverBoard=patch['flags.CPGK.undercoverBoard'];}};
      messages.set(msg.id,msg);return msg;
    }}
  });
  t.after(()=>{for(const key of ['game','Hooks','ui','sessionStorage','foundry','ChatMessage']) delete globalThis[key];});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  let enabled = true;
  undercover.init({isEnabled:()=>enabled,start:()=>undercover.start()}); assert.equal(hooks.chatMessage(null,'/卧底'),false); await flush();
  assert.deepEqual(packet.map(d=>d.whisper),[['A'],['B'],['C']]);
  assert.equal(packet.filter(d=>d.content.includes('苹果')).length,1);
  assert.doesNotMatch(JSON.stringify(visible),/苹果|雪梨|civilianWord|spyWord/);
  const board=()=>visible.flags.CPGK.undercoverBoard;
  const request=async (sender,action,target,override={})=>{
    const {round,phase,turn}=board();
    hooks.createChatMessage({author:{id:sender},whisper:['GM'],getFlag:()=>({id:'board1',action,round,phase,turn,target,...override})},{},sender);
    await flush();
  };
  enabled = false; await request('A','advance'); assert.equal(board().turn,0);
  enabled = true;
  await request('C','advance');assert.equal(board().turn,0);
  await request('A','advance');await request('GM','advance',null,{turn:0});assert.equal(board().turn,1);
  await request('B','advance');await request('C','advance');assert.equal(board().phase,'voting');
  await request('A','vote','A');assert.deepEqual(board().voted,[]);
  await request('A','vote','B');await request('A','vote','C');assert.deepEqual(board().voted,['A']);
  await request('B','vote','A');await request('C','vote','B');
  assert.equal(board().phase,'finished');assert.match(visible.content,/胜利/);assert.deepEqual(errors,[]);
});
