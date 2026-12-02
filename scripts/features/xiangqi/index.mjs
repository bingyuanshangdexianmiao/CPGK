import { createHostedTurnGame } from '../../core/hosted-turn-game.mjs';
import { allLegalMoves,applyXiangqiMove,createXiangqiState,legalMoves,pieceGlyph } from './rules.mjs';
let selectedSquare=null,selectedRoom=null;
function button(text,fn,disabled=false){
  const item=document.createElement('button');item.type='button';item.textContent=text;item.disabled=disabled;
  item.addEventListener('click',fn);return item;
}
function renderBoard(container,{state,players,viewerId,roomId,sendAction}) {
  if(selectedRoom!==roomId){selectedRoom=roomId;selectedSquare=null;}
  const title=document.createElement('h3');title.className='cpgk-game-title';title.textContent='楚河汉界';
  const names=players.map(id=>game.users.get(id)?.name??id);
  const viewerSide=players.indexOf(viewerId)===0?'red':players.indexOf(viewerId)===1?'black':null;
  const status=document.createElement('p');status.className='cpgk-game-status';
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  status.classList.add(state.phase==='finished'?'is-finished':state.check?'is-warning':'is-active');
  status.textContent=state.phase==='finished'
    ? state.winner==='red'?'红方获胜 · '+state.message:'黑方获胜 · '+state.message
    : state.message+(state.check?'（被将军）':'')+' · 红方 '+(names[0]??'')+' / 黑方 '+(names[1]??'')+(viewerSide?' · 你执'+(viewerSide==='red'?'红':'黑'):' · 观战');
  const board=document.createElement('div');board.className='cpgk-xiangqi-board';board.setAttribute('role','grid');
  for(let square=0;square<90;square++){
    const piece=state.board[square],cell=document.createElement('button');
    cell.type='button';cell.className='cpgk-xiangqi-square';cell.setAttribute('role','gridcell');
    const row=Math.floor(square/9),col=square%9;
    cell.setAttribute('aria-label',(row+1)+'行'+(col+1)+'列'+(piece?' '+(piece.side==='red'?'红':'黑')+pieceGlyph(piece):' 空'));
    if(piece){cell.textContent=pieceGlyph(piece);cell.classList.add('is-'+piece.side);}
    cell.addEventListener('click',()=>{
      if(state.phase!=='playing'||!viewerSide||state.turn!==viewerSide)return;
      if(selectedSquare===null){if(piece?.side===viewerSide){selectedSquare=square;cell.classList.add('is-selected');for(const to of legalMoves(state,square))board.children[to].classList.add('is-legal');}return;}
      if(piece?.side===viewerSide){board.querySelector('.is-selected')?.classList.remove('is-selected');for(const node of board.querySelectorAll('.is-legal'))node.classList.remove('is-legal');selectedSquare=square;cell.classList.add('is-selected');for(const to of legalMoves(state,square))board.children[to].classList.add('is-legal');return;}
      const from=selectedSquare;selectedSquare=null;
      void Promise.resolve(sendAction({from,to:square})).then(ok=>{if(ok===false)ui.notifications.warn('此着法无效或棋局状态已更新。');}).catch(error=>ui.notifications.error('中国象棋：'+error.message));
    });
    board.append(cell);
  }
  const river=document.createElement('p');river.className='cpgk-xiangqi-river';river.textContent='楚河　　　　　　　　　汉界';
  const rules=document.createElement('p');rules.className='cpgk-xiangqi-help';rules.textContent='点击己方棋子，再点击目标位置。程序拒绝非法走子、送将和将帅照面；无合法着法的一方判负。';
  container.append(title,status,board,river,rules);
}
export const xiangqi=createHostedTurnGame({
  id:'xiangqi',title:'中国象棋',
  description:'两位玩家在九路十行棋盘上对弈。遵循象棋走子与将军规则，困毙或将死对手获胜。',
  initialState:createXiangqiState,viewState:state=>state,applyAction:applyXiangqiMove,renderBoard
});
export {allLegalMoves,legalMoves};
