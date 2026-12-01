import test from 'node:test';
import assert from 'node:assert/strict';
import { undercover } from '../scripts/features/undercover/index.mjs';

// Exercise the Foundry boundary without connecting to or modifying a live world.
for (const mode of ['text','voice']) test(`${mode}: turn validation, private clues and optional elimination whisper`, async t => {
  const hooks = {}, messages = new Map(), storage = new Map(), errors = [];
  const users = ['A','B','C','GM'].map(id => ({id,name:id,active:true,isGM:id==='GM'}));
  users.get = id => users.find(u=>u.id===id);
  let packet, visible; const reveals=[], patches=[];
  const boardKey='flags.CPGK.undercoverBoard';
  const form = new FormData();
  for (const id of ['A','B','C']) form.append('players',id);
  form.append('mode',mode); form.append('civilian','雪梨'); form.append('spy','苹果');
  Object.assign(globalThis, {
    game:{user:users.get('GM'),users,world:{id:'test'},messages},
    Hooks:{on:(event,fn)=>hooks[event]=fn}, ui:{notifications:{error:e=>errors.push(e)}},
    document:{createElement:()=>({addEventListener(_event,fn){this.click=fn;}})},
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    foundry:{applications:{api:{DialogV2:{prompt:async()=>form, confirm:async()=>mode === 'voice'}}}},
    ChatMessage:{createDocuments:async docs=>{packet=docs;},create:async data=>{
      if (data.whisper) { reveals.push(data); return; }
      visible=data; const msg={id:'board1',author:users.get('GM'),getFlag:(mod,key)=>visible.flags[mod][key],update:async patch=>{
        patches.push(structuredClone(patch));
        if ('content' in patch) visible.content=patch.content;
        if (boardKey in patch) visible.flags.CPGK.undercoverBoard=patch[boardKey];
        if (`${boardKey}.voted` in patch) visible.flags.CPGK.undercoverBoard={...board(),voted:patch[`${boardKey}.voted`]};
      }};
      messages.set(msg.id,msg);return msg;
    }}
  });
  t.after(()=>{for(const key of ['game','Hooks','ui','sessionStorage','foundry','ChatMessage','document']) delete globalThis[key];});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  let enabled = true;
  undercover.init({isEnabled:()=>enabled,start:()=>undercover.start()}); assert.equal(hooks.chatMessage(null,mode === 'text' ? '<p>/卧底</p>' : '/卧底'),false); await flush();
  assert.deepEqual(packet.map(d=>d.whisper),[['A'],['B'],['C']]);
  assert.equal(packet.filter(d=>d.content.includes('苹果')).length,1);
  assert.doesNotMatch(JSON.stringify(visible),/苹果|雪梨|civilianWord|spyWord/);
  const board=()=>visible.flags.CPGK.undercoverBoard;
  const render=()=>{
    const nodes=[];
    hooks.renderChatMessageHTML(messages.get('board1'),{querySelector:()=>({append:n=>nodes.push(n)})});
    return nodes;
  };
  const hostClick=()=>render().find(n=>n.click).click();
  const request=async (sender,action,target,override={})=>{
    const {round,phase,turn}=board();
    hooks.createChatMessage({author:{id:sender},whisper:['GM'],getFlag:()=>({id:'board1',action,round,phase,turn,target,...override})},{},sender);
    await flush();
  };
  enabled = false; await request('A','advance'); assert.equal(board().turn,0);
  enabled = true;
  const skip={id:'board1',action:'advance',round:1,phase:'speaking',turn:0};
  for (const [author,recipient] of [['C','GM'],['GM','other']]) {
    hooks.createChatMessage({author:{id:author},whisper:[recipient],getFlag:()=>skip},{},'GM');
  }
  await flush(); assert.equal(patches.length,0);
  await request('C','advance');assert.equal(board().turn,0);
  if (mode === 'text') { await request('A','advance'); assert.equal(board().turn,0); await request('A','speak',null,{text:'<热带>'+'果'.repeat(396)}); assert.match(visible.content,/&lt;热带&gt;/); } else await request('A','advance');
  await request('GM','advance',null,{turn:0});assert.equal(board().turn,1);
  // Same GM, different tab: no matching private session, so a targeted request is required.
  const [saved]=storage.entries(); storage.clear();
  await hostClick(); assert.equal(reveals.length,1); assert.deepEqual(reveals.pop().whisper,['GM']);
  assert.equal(board().turn,1); storage.set(...saved);
  await hostClick(); await hostClick(); assert.equal(reveals.length,0); assert.equal(board().phase,'voting');
  if (mode === 'voice') { // Simulate a persisted pre-upgrade voting card.
    delete board().liveProgress; visible.content += '<p>已收到 0/3 票。</p>';
  }
  const ballotStart=patches.length;
  await request('A','vote','A');assert.deepEqual(board().voted,[]);
  await request('A','vote','B');await request('A','vote','C');assert.deepEqual(board().voted,['A']);
  assert.equal(patches.length,ballotStart+1);
  if (mode === 'text') assert.deepEqual(patches.at(-1),{[`${boardKey}.voted`]:['A']});
  else assert.doesNotMatch(visible.content,/已收到/); // old static count was removed
  assert.equal(render()[0].textContent,'已收到 1/3 票。');
  await request('GM','abstain','B');assert.deepEqual(board().voted,['A']); // still online
  if (mode === 'voice') {
    users.get('B').active = false;
    await request('C','abstain','B');assert.deepEqual(board().voted,['A']); // not the host
    foundry.applications.api.DialogV2.prompt=async()=> 'B';
    await hostClick(); assert.equal(reveals.length,0); assert.deepEqual(board().voted,['A','B']);
  } else await request('B','vote','A');
  assert.deepEqual(patches.at(-1),{[`${boardKey}.voted`]:['A','B']});
  assert.equal(patches.length,ballotStart+2);
  const partialBytes=Buffer.byteLength(JSON.stringify(patches.at(-1)));
  assert.ok(partialBytes < 64);
  if (mode === 'text') assert.ok(partialBytes * 20 < Buffer.byteLength(visible.content)); // excludes even the old flag overhead
  await request('C','vote','B');
  assert.equal(board().phase,'finished');assert.match(visible.content,/胜利/);assert.deepEqual(errors,[]);
  assert.doesNotMatch(JSON.stringify(visible),/雪梨|苹果/);
  assert.deepEqual(reveals.map(m=>m.whisper), mode === 'voice' ? [['B']] : []);
  if (reveals.length) assert.match(reveals[0].content,/A：.*B：.*C：/);
});
