import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLatestStream} from '../scripts/core/realtime-stream.mjs';

test('replace obsolete frames; do not replay disconnects or catch up after a stall', () => {
  let time=0, online=true; const sent=[];
  const stream=createLatestStream({hz:15,maxBytes:16,send:s=>sent.push(JSON.parse(s)),connected:()=>online,now:()=>time});
  stream.offer(1); stream.flush(); stream.offer(2); stream.flush(); stream.offer(3);
  time=70; stream.flush(); online=false; stream.offer(4); stream.flush();
  time=10000; online=true; stream.flush(); stream.offer(5); stream.flush(); stream.offer(6); stream.flush();
  stream.close(); time+=100; stream.offer(7); stream.flush(); assert.deepEqual(sent,[1,3,5]);
});

test('six-seat budget for a simulated minute of continuous movement and projectiles', t => {
  let time=0, bytes=0, count=0;
  const channel=(hz,maxBytes)=>createLatestStream({hz,maxBytes,now:()=>time,connected:()=>true,send:s=>{count++; bytes+=Buffer.byteLength(s)*5;}});
  const snapshots=channel(15,512), inputs=Array.from({length:5},()=>channel(10,64));
  for(let frame=0;frame<3600;frame++) {
    time=frame*1000/60;
    snapshots.offer([1,frame,Array.from({length:6},(_,i)=>[i,(frame+i)%1024,875,255,3]),Array.from({length:12},(_,i)=>[i,988,725,254])]); snapshots.flush();
    inputs.forEach((s,i)=>{s.offer([0,i,frame,15,255]); s.flush();});
  }
  t.diagnostic(`60 simulated seconds: ${count} sends, ${bytes} forwarded UTF-8 payload bytes (5 copies; protocol overhead excluded)`);
  assert.ok(count>3000 && count<=3900); assert.ok(bytes>0 && bytes<=60*5*(15*512 + 5*10*64));
});

test('oversized UTF-8 frames are not sent',()=>{
  const stream=createLatestStream({hz:10,maxBytes:5,connected:()=>true,send:()=>assert.fail()});
  stream.offer('坦克'); assert.throws(()=>stream.flush(),RangeError);
});
