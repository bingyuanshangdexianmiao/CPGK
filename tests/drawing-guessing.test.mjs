import test from 'node:test';
import assert from 'node:assert/strict';
import { drawingGuessing } from '../scripts/features/drawing-guessing/index.mjs';

test('text chat is discussion only; final submissions are validated privately', async t => {
  const hooks = {};
  const users = ['drawer', 'guess1', 'guess2', 'GM'].map(id => ({id,name:id,active:true,isGM:id==='GM'}));
  users.get = id => users.find(user => user.id === id);
  const documents = [];
  const patches = [];
  let failUpdate = false;
  const messages = {get:id=>documents.find(message=>message.id===id)}; // No collection scan API.
  const game = {user:users.get('GM'),users,messages,modules:{get:id=>id==='canvas-scribble'?{active:true}:null}};
  game.world={id:'test'};
  const storage=new Map();
  let seq = 0;
  const timers=[];
  Object.assign(globalThis, {
    game,
    Hooks:{on:(name,fn)=>hooks[name]=fn},
    foundry:{utils:{escapeHTML:value=>String(value),randomID:()=>`round-${++seq}`},applications:{api:{DialogV2:{prompt:async()=>{
      const form=new FormData();form.set('mode','text');form.set('drawer','drawer');return form;
    }}}}},
    ChatMessage:{create:async data=>{
      const doc={id:`message-${documents.length}`,author:game.user,whisper:data.whisper??[],flags:data.flags??{},data,update:async patch=>{
        if (failUpdate) throw new Error('failed write');
        patches.push(structuredClone(patch));
        for (const [key,value] of Object.entries(patch)) {
          const path=key.split('.').slice(1);
          let target=doc.flags;
          while(path.length>1){const key=path.shift();target=target[key]??=( {} );}
          target[path[0]]=value;
        }
      },getFlag:(scope,key)=>doc.flags[scope]?.[key]};
      documents.push(doc);return doc;
    }},
    window:{setTimeout:fn=>timers.push(fn),clearTimeout:()=>{}},
    sessionStorage:{setItem:(key,value)=>storage.set(key,value),getItem:key=>storage.get(key)??null,removeItem:key=>storage.delete(key)},
    ui:{notifications:{warn:()=>{},error:()=>{}}}
  });
  t.after(()=>{for(const key of ['game','Hooks','foundry','ChatMessage','window','sessionStorage','ui'])delete globalThis[key];});

  drawingGuessing.init({isEnabled:()=>true});
  await drawingGuessing.start();
  const board=documents.find(message=>message.getFlag('CPGK','drawingGuessing'));
  const secret=documents.find(message=>message.data.whisper?.includes('drawer')).data.content.match(/<h2>(.*?)<\/h2>/)[1];
  const wrong=secret==='猫'?'雨伞':'猫';
  assert.match(board.data.content,/聊天栏可自由讨论/);
  assert.equal(JSON.stringify(board.flags).includes(secret),false);
  const key='CPGK.drawing-guessing:test:GM';
  assert.equal(JSON.parse(storage.get(key)).word,secret);
  drawingGuessing.onEnabledChange(false);
  assert.ok(JSON.parse(storage.get(key)).pausedAt);
  drawingGuessing.onEnabledChange(true);
  assert.equal(Object.hasOwn(JSON.parse(storage.get(key)),'pausedAt'),false);
  const submit=async (sender,answer,{author=sender,whisper=['GM'],id=`round-${seq}`}={})=>{
    hooks.createChatMessage({author:{id:author},whisper,getFlag:(scope,key)=>scope==='CPGK'&&key==='drawingGuessingRequest'?{id,answer}:null},{},sender);
    await new Promise(resolve=>setImmediate(resolve));
    await new Promise(resolve=>setImmediate(resolve));
  };

  hooks.createChatMessage({user:'guess1',content:'火箭',getFlag:()=>null}, {}, 'guess1');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(board.getFlag('CPGK','drawingGuessing').submitted,[]);
  await Promise.all([
    submit('drawer',secret), submit('guess1',secret,{author:'guess2'}),
    submit('guess1',secret,{whisper:[]}), submit('guess1',secret,{id:'old-round'})
  ]);
  assert.equal(patches.length,0);
  failUpdate=true;
  await submit('guess1',wrong);
  assert.deepEqual(JSON.parse(storage.get(key)).submitted,[]);
  failUpdate=false;
  await Promise.all([submit('guess1',wrong),submit('guess1',secret)]);
  assert.deepEqual(board.getFlag('CPGK','drawingGuessing').submitted,['guess1']);
  assert.equal(patches.length,1);
  const staleSave=storage.get(key);
  await Promise.all([submit('guess2',`${secret}！`),submit('guess2',secret)]);
  assert.deepEqual(patches[1],{'flags.CPGK.drawingGuessing.submitted':['guess1','guess2'],'flags.CPGK.drawingGuessing.status':'solved'});
  assert.equal(patches.length,2);
  assert.equal(board.getFlag('CPGK','drawingGuessing').status,'solved');
  assert.equal(storage.has(key),false);
  assert.ok(documents.some(message=>message.data.whisper?.includes('guess1')));
  assert.equal(documents.filter(message=>message.data.content.includes('猜对了')).length,1);
  storage.set(key,staleSave); // Reload after the board commit but before local cleanup.
  drawingGuessing.ready();
  assert.equal(storage.has(key),false);

  const starts=await Promise.allSettled([drawingGuessing.start(),drawingGuessing.start()]);
  assert.deepEqual(starts.map(result=>result.status),['fulfilled','rejected']);
  const secondSecret=JSON.parse(storage.get(key)).word;
  const secondBoard=documents.at(-1);
  timers[0](); // A stale timer must not close the new round.
  await Promise.all([submit('guess1','wrong'),submit('guess2','wrong')]);
  assert.equal(secondBoard.getFlag('CPGK','drawingGuessing').status,'missed');
  assert.equal(patches.length,4);
  assert.equal(patches[3]['flags.CPGK.drawingGuessing.status'],'missed');
  assert.equal(JSON.stringify(patches).includes(secondSecret),false);
  assert.equal(documents.filter(message=>message.data.content.includes('所有玩家都已提交')).length,1);
  assert.equal(documents.filter(message=>message.data.content.includes('时间到')).length,0);

  await drawingGuessing.start();
  const timeoutBoard=documents.at(-1);
  drawingGuessing.ready(); // Restore an active board and reschedule its timer.
  timers.at(-1)();
  timers.at(-1)();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(timeoutBoard.getFlag('CPGK','drawingGuessing').status,'timeout');
  assert.equal(patches.length,5);
  assert.equal(documents.filter(message=>message.data.content.includes('时间到')).length,1);
  assert.equal(storage.has(key),false);
});

