import { createHostedTurnGame } from '../../core/hosted-turn-game.mjs';
import { applyGoAction,createGoState,groupAt,GO_SIZES } from './rules.mjs';
let deadDraft=new Set(),draftRoom=null,draftPhase=null;
const name=id=>game.users.get(id)?.name??id;
function actionButton(text,fn,disabled=false){const button=document.createElement('button');button.type='button';button.textContent=text;button.disabled=disabled;button.addEventListener('click',fn);return button;}
function send(sendAction,action){void Promise.resolve(sendAction(action)).then(ok=>{if(ok===false)ui.notifications.warn('操作无效或棋局状态已更新。');}).catch(error=>ui.notifications.error('围棋：'+error.message));}
function renderBoard(container,{state,players,viewerId,roomId,sendAction,refresh}) {
  const phaseKey=state.phase==='scoring'?'scoring':'other';
  if(draftRoom!==roomId||draftPhase!==phaseKey){draftRoom=roomId;draftPhase=phaseKey;deadDraft=new Set(state.proposals?.[viewerId]??[]);}
  const title=document.createElement('h3');title.className='cpgk-game-title';title.textContent='围棋 · '+state.size+' 路';
  const side=players.indexOf(viewerId)===0?'black':players.indexOf(viewerId)===1?'white':null;
  const status=document.createElement('p');status.className='cpgk-game-status';
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  status.classList.add(state.phase==='finished'?'is-finished':state.phase==='scoring'?'is-warning':'is-active');
  status.textContent=state.phase==='finished'
    ? state.message+' · '+(state.winner==='black'?name(players[0]):name(players[1]))+' 获胜'
    : state.message+' · 黑棋 '+name(players[0])+' / 白棋 '+name(players[1])+(side?' · 你执'+(side==='black'?'黑':'白'):' · 观战');
  const board=document.createElement('div');board.className='cpgk-go-board';board.style.setProperty('--go-size',state.size);board.setAttribute('role','grid');
  const active=state.phase==='playing'&&side===state.turn;
  for(let i=0;i<state.board.length;i++){
    const cell=document.createElement('button');cell.type='button';cell.className='cpgk-go-point';cell.setAttribute('role','gridcell');
    const row=Math.floor(i/state.size)+1,col=i%state.size+1,stone=state.board[i];
    cell.setAttribute('aria-label',row+'行'+col+'列'+(stone?' '+(stone==='black'?'黑子':'白子'):' 空'));
    if(stone)cell.classList.add('is-'+stone);
    if(deadDraft.has(i))cell.classList.add('is-dead');
    if(active&&!stone)cell.classList.add('is-playable');
    cell.addEventListener('click',()=>{
      if(state.phase==='playing'&&active&&!stone){send(sendAction,{type:'play',index:i});return;}
      if(state.phase==='scoring'&&stone&&side){
        const group=groupAt(state.board,state.size,i).stones,allMarked=group.every(index=>deadDraft.has(index));
        for(const index of group)if(allMarked)deadDraft.delete(index);else deadDraft.add(index);
        void refresh();
      }
    });
    board.append(cell);
  }
  const controls=document.createElement('div');controls.className='cpgk-board-controls';
  if(state.phase==='playing'){
    controls.append(actionButton('停着',()=>send(sendAction,{type:'pass'}),!active));
    controls.append(actionButton('认输',()=>send(sendAction,{type:'resign'}),!side));
  } else if(state.phase==='scoring'){
    controls.append(actionButton('提交死子标记',()=>send(sendAction,{type:'markDead',dead:[...deadDraft].sort((a,b)=>a-b)}),!side));
    controls.append(actionButton('请求继续下棋',()=>send(sendAction,{type:'resume'}),!side||state.resumeVotes?.includes(viewerId)));
  }
  const note=document.createElement('p');note.className='cpgk-game-note';
  note.textContent='黑棋先行，提子与简单劫争有效；双方连续停着后协商死子，双方标记一致才按子数结算。白棋贴 6.5 子。';
  container.append(title,status,board,controls,note);
  if(state.phase==='finished'&&state.score){const result=document.createElement('p');result.textContent='黑方 '+state.score.black+' 目 · 白方 '+state.score.white+' 目（含贴目）';container.append(result);}
}
export const go=createHostedTurnGame({
  id:'go',title:'围棋',description:'双人围棋，支持 9、13 或 19 路棋盘、提子、简单劫争、停着及协商数子。',
  setupContent:'<label>棋盘大小 <select name="boardSize">'+GO_SIZES.map(size=>'<option value="'+size+'">'+size+' 路</option>').join('')+'</select></label>',
  initialState:createGoState,viewState:state=>state,applyAction:applyGoAction,renderBoard
});
