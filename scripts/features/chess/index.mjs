import { createHostedTurnGame } from '../../core/hosted-turn-game.mjs';
import { applyChessAction,createChessState,legalMoves,pieceGlyph,positionHash } from './rules.mjs';
let selectedSquare=null,selectedRoom=null;
function send(sendAction,action){void Promise.resolve(sendAction(action)).then(ok=>{if(ok===false)ui.notifications.warn('操作无效或棋局状态已更新。');}).catch(error=>ui.notifications.error('国际象棋：'+error.message));}
function control(text,fn,disabled=false){const button=document.createElement('button');button.type='button';button.textContent=text;button.disabled=disabled;button.addEventListener('click',fn);return button;}
async function promoteAndMove(sendAction,from,to){
  const form=await foundry.applications.api.DialogV2.prompt({
    window:{title:'升变'},content:'<div class="cpgk-dialog-form"><label>选择升变棋子 <select name="promotion"><option value="queen">后</option><option value="rook">车</option><option value="bishop">象</option><option value="knight">马</option></select></label></div>',
    ok:{label:'确认',callback:(_event,button)=>new FormData(button.form)},rejectClose:false
  });
  if(form)send(sendAction,{type:'move',from,to,promotion:form.get('promotion')});
}
function renderBoard(container,{state,players,viewerId,roomId,sendAction}) {
  if(selectedRoom!==roomId){selectedRoom=roomId;selectedSquare=null;}
  const side=players.indexOf(viewerId)===0?'white':players.indexOf(viewerId)===1?'black':null;
  const names=players.map(id=>game.users.get(id)?.name??id);
  const title=document.createElement('h3');title.className='cpgk-game-title';title.textContent='国际象棋';
  const status=document.createElement('p');status.className='cpgk-game-status';
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  status.classList.add(state.phase==='finished'?'is-finished':state.check?'is-warning':'is-active');
  status.textContent=state.phase==='finished'?(state.winner==='draw'?'和棋 · '+state.message:(state.winner==='white'?names[0]:names[1])+' 获胜 · '+state.message):
    state.message+(state.check?'（将军）':'')+' · 白方 '+names[0]+' / 黑方 '+names[1]+(side?' · 你执'+(side==='white'?'白':'黑'):' · 观战');
  const board=document.createElement('div');board.className='cpgk-chess-board';board.setAttribute('role','grid');
  const flipped=side==='black';
  for(let view=0;view<64;view++){
    const square=flipped?63-view:view,piece=state.board[square],cell=document.createElement('button');
    cell.type='button';cell.className='cpgk-chess-square';cell.setAttribute('role','gridcell');
    const row=Math.floor(square/8),col=square%8;cell.classList.add((row+col)%2?'is-dark':'is-light');
    cell.setAttribute('aria-label',String.fromCharCode(97+col)+(8-row)+(piece?' '+piece.side+' '+piece.type:' 空'));
    if(piece){cell.textContent=pieceGlyph(piece);cell.classList.add('piece-'+piece.side);}
    cell.addEventListener('click',()=>{
      if(state.phase!=='playing'||!side||state.turn!==side)return;
      if(selectedSquare===null){if(piece?.side===side){selectedSquare=square;cell.classList.add('is-selected');for(const move of legalMoves(state,square))board.children[flipped?63-move:move].classList.add('is-legal');}return;}
      if(piece?.side===side){board.querySelector('.is-selected')?.classList.remove('is-selected');for(const node of board.querySelectorAll('.is-legal'))node.classList.remove('is-legal');selectedSquare=square;cell.classList.add('is-selected');for(const move of legalMoves(state,square))board.children[flipped?63-move:move].classList.add('is-legal');return;}
      const from=selectedSquare;selectedSquare=null;
      const moving=state.board[from],promotes=moving?.type==='pawn'&&(Math.floor(square/8)===0||Math.floor(square/8)===7);
      if(promotes)void promoteAndMove(sendAction,from,square);else send(sendAction,{type:'move',from,to:square});
    });
    board.append(cell);
  }
  const controls=document.createElement('div');controls.className='cpgk-board-controls';
  if(side&&state.phase==='playing'){
    controls.append(control('认输',()=>send(sendAction,{type:'resign'})));
    const key=positionHash(state),canClaim=side===state.turn&&(state.halfmove>=100||(state.repetitions?.[key]??0)>=3);
    if(canClaim)controls.append(control('申请和棋',()=>send(sendAction,{type:'claim-draw'})));
  }
  const note=document.createElement('p');note.className='cpgk-game-note';
  note.textContent='支持王车易位、吃过路兵、四种升变、将军与将死判定；支持逼和、子力不足以及三次重复或五十回合和棋申请。';
  container.append(title,status,board,controls,note);
}
export const chess=createHostedTurnGame({
  id:'chess',title:'国际象棋',description:'两位玩家进行国际象棋对弈，支持标准特殊走法、将死、逼和及和棋规则。',
  initialState:createChessState,viewState:state=>state,applyAction:applyChessAction,renderBoard
});
