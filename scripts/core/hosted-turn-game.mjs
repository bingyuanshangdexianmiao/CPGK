const MODULE_ID = 'CPGK';
const escape = value => foundry.utils.escapeHTML(String(value));
const senderId = sender => typeof sender === 'string' ? sender : sender?.id;

/** GM-hosted, authenticated low-frequency game room shared by turn-based minigames. */
export function createHostedTurnGame({id,title,description,initialState,viewState,applyAction,renderBoard,setupContent=''}) {
  const query = 'CPGK.' + id + '.';
  let enabled = () => false;
  let room = null, clientState = null, app = null, queue = Promise.resolve();
  const storageKey = () => MODULE_ID + '.' + id + ':' + game.world.id + ':' + game.user.id;
  const persist = () => {
    if (!game.user.isGM) return;
    try { sessionStorage.setItem(storageKey(), JSON.stringify(room)); } catch {}
  };
  const viewFor = userId => {
    if (!room || (!room.players.includes(userId) && !game.users.get(userId)?.isGM)) return null;
    return viewState(structuredClone(room.state),userId,[...room.players]);
  };
  const render = () => { if (app?.rendered) void app.render(); };

  function updateClients() {
    if (!room || !enabled()) return;
    for (const userId of room.players) {
      const user = game.users.get(userId), state = viewFor(userId);
      if (!user?.active || !state) continue;
      if (userId === game.user.id) { clientState=state; render(); }
      else void user.query(query + 'sync',{roomId:room.id,players:room.players,state},{timeout:2000}).catch(()=>{});
    }
    if (game.user.isGM) { clientState=viewFor(game.user.id); render(); }
  }
  function syncClient(payload,options={}) {
    const sender=senderId(options.sender);
    if (!enabled() || game.user.isGM || sender!==game.users.activeGM?.id
      || typeof payload?.roomId!=='string' || !Array.isArray(payload.players)
      || payload.players.length!==2 || new Set(payload.players).size!==2
      || !payload.players.includes(game.user.id) || !payload.state) return false;
    clientState=payload.state;
    room={id:payload.roomId,players:[...payload.players]};
    render();
    return true;
  }
  function join(payload,options={}) {
    const sender=senderId(options.sender);
    if (!enabled() || !sender) return false;
    if (game.user.isGM) {
      const user=game.users.get(sender);
      if (payload?.join!==true || !room || !user?.active) return false;
      const state=viewFor(sender);
      return state ? {roomId:room.id,players:room.players,state} : false;
    }
    return syncClient(payload,options);
  }
  function applyRemoteAction(payload,options={}) {
    const sender=senderId(options.sender);
    if (!enabled() || !game.user.isGM || !room || payload?.roomId!==room.id || !sender || !room.players.includes(sender)) return false;
    const run=async()=>{
      if (!enabled() || room?.id!==payload.roomId || !room.players.includes(sender)) return false;
      let next;
      try { next=applyAction(structuredClone(room.state),sender,payload.action,room.players); } catch { return false; }
      if (!next) return false;
      room.state=next; persist(); updateClients(); return true;
    };
    const result=queue.then(run);
    queue=result.catch(()=>{});
    return result;
  }
  function sendAction(action) {
    if (!room || !enabled()) return false;
    const payload={roomId:room.id,action};
    if (game.user.isGM) return applyRemoteAction(payload,{sender:game.user.id});
    return game.users.activeGM?.query(query + 'action',payload,{timeout:3000}).catch(()=>false) ?? Promise.resolve(false);
  }
  async function start() {
    if (!game.user.isGM) throw new Error('只有 GM 可以开始本局。');
    if (!enabled()) throw new Error('此小游戏已关闭。');
    if (['playing','placement','scoring'].includes(room?.state?.phase)) throw new Error('当前对局尚未结束。');
    const users=[...game.users].filter(user=>user.active);
    if (users.length<2) throw new Error('至少需要两个在线账号。');
    let defaults=users.filter(user=>!user.isGM).slice(0,2);
    if (defaults.length<2) defaults=users.slice(0,2);
    const form=await foundry.applications.api.DialogV2.prompt({
      window:{title:title + ' · 选择玩家'},
      content:'<div class="cpgk-dialog-form"><p class="cpgk-dialog-intro">选择本局两位玩家，GM 账号也可以参赛。</p><fieldset><legend>参赛玩家</legend><div class="cpgk-dialog-options">' +
        users.map(user=>'<label class="cpgk-check-row"><input type="checkbox" name="players" value="' + escape(user.id) + '" ' +
          (defaults.includes(user)?'checked':'') + '> <span>' + escape(user.name) + (user.isGM?'（GM）':'') + '</span></label>').join('') +
        '</div></fieldset>' + setupContent + '</div>',
      ok:{label:'开始对局',callback:(_event,button)=>new FormData(button.form)},rejectClose:false
    });
    if (!form || !enabled()) return;
    const players=form.getAll('players').map(id=>game.users.get(id)).filter(user=>user?.active);
    if (players.length!==2) throw new Error('请选择恰好两位在线玩家。');
    const ids=players.map(user=>user.id);
    room={id:foundry.utils.randomID(6),players:ids,state:initialState(ids,form)};
    persist(); void appButton().render({force:true}); updateClients();
  }
  async function requestRoom() {
    if (game.user.isGM || !game.users.activeGM || !enabled()) return;
    try {
      const payload=await game.users.activeGM.query(query + 'join',{join:true},{timeout:3000});
      if (payload?.roomId) syncClient(payload,{sender:game.users.activeGM});
    } catch {}
  }
  function appButton() {
    if (app) return app;
    app=new class HostedTurnGameWindow extends foundry.applications.api.ApplicationV2 {
      static DEFAULT_OPTIONS={id:'cpgk-' + id,window:{title,icon:'fa-solid fa-chess-board',resizable:true},position:{width:600,height:700}};
      async _renderHTML() {
        const root=document.createElement('section');
        root.className='cpgk-board-game cpgk-' + id;
        if (!clientState) {
          const waiting=document.createElement('p');
          waiting.className='cpgk-waiting';
          waiting.textContent=game.user.isGM?'从游戏页面启动一局后，棋盘会显示在这里。':'正在向 GM 请求当前对局……';
          root.append(waiting);
        } else renderBoard(root,{state:clientState,players:room?.players??[],viewerId:game.user.id,roomId:room?.id,sendAction,refresh:()=>this.render()});
        return root;
      }
      _replaceHTML(result,content){content.replaceChildren(result);}
    }();
    return app;
  }
  return {
    id,title,description,start,
    renderPanel(container) {
      const open=document.createElement('button'); open.type='button'; open.className='cpgk-primary-button'; open.textContent='打开棋盘';
      open.addEventListener('click',()=>{void appButton().render({force:true});void requestRoom();});
      container.append(open);
    },
    init(context) {
      enabled=context.isEnabled;
      const queries=globalThis.CONFIG?.queries;
      if (queries) {
        queries[query + 'action']=applyRemoteAction;
        queries[query + 'join']=join;
        queries[query + 'sync']=syncClient;
      }
    },
    ready() {
      if (!globalThis.game?.user?.isGM) return;
      try { room=JSON.parse(sessionStorage.getItem(storageKey())??'null');if(room&&enabled())updateClients(); }
      catch { room=null; }
    },
    onEnabledChange(value) { if (value&&game.user.isGM&&room) updateClients(); }
  };
}
