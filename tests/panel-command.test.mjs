import test from 'node:test';
import assert from 'node:assert/strict';
import { installPanel } from '../scripts/ui/panel.mjs';

test('panel opens for v14 plain and rich-text commands without posting to chat', async t => {
  let opens = 0;
  const hooks = {}, commands = {};
  globalThis.CONFIG = {ui:{chat:{CHAT_COMMANDS:commands}}};
  globalThis.Hooks = {on:(event, callback)=>hooks[event]=callback};
  globalThis.foundry = {applications:{api:{ApplicationV2:class { async render(){ opens++; } }}}};
  t.after(()=>{for(const key of ['CONFIG','Hooks','foundry']) delete globalThis[key];});
  installPanel([],{});
  for(const text of ['/cpgk','<p>/CPGK</p>']) assert.equal(hooks.chatMessage(null,text), false);
  assert.equal(hooks.chatMessage(null,'<p>/cpgk extra</p>'),undefined);
  assert.equal(commands.cpgk.rgx.test('/cpgk'),true);
  assert.equal(await commands.cpgk.fn(),false);
  assert.equal(opens,3);
});
