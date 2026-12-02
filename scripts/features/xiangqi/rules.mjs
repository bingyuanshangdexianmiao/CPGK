export const ROWS=10;
export const COLS=9;
const inside=(r,c)=>r>=0&&r<ROWS&&c>=0&&c<COLS;
const palace=(side,r,c)=>c>=3&&c<=5&&(side==='red'?r>=7:r<=2);
const enemy=(a,b)=>Boolean(a&&b&&a.side!==b.side);
const steps=[[-1,0],[1,0],[0,-1],[0,1]];
const diagonal=[[-1,-1],[-1,1],[1,-1],[1,1]];

export function createXiangqiState(players) {
  if(!Array.isArray(players)||players.length!==2||players.some(id=>typeof id!=='string'||!id)||new Set(players).size!==2)
    throw new Error('中国象棋需要两位不同的玩家。');
  const board=Array.from({length:ROWS*COLS},()=>null);
  const put=(r,c,type,side)=>board[r*COLS+c]={type,side};
  const back=['rook','horse','elephant','advisor','general','advisor','elephant','horse','rook'];
  back.forEach((type,c)=>put(0,c,type,'black'));
  put(2,1,'cannon');put(2,7,'cannon');
  for(const c of [0,2,4,6,8])put(3,c,'pawn','black');
  for(const c of [0,2,4,6,8])put(6,c,'pawn','red');
  put(7,1,'cannon','red');put(7,7,'cannon','red');
  back.forEach((type,c)=>put(9,c,type,'red'));
  board[2*COLS+1].side='black';board[2*COLS+7].side='black';
  return {board,players:[...players],turn:'red',phase:'playing',winner:null,check:false,lastMove:null,message:'红方先行'};
}

function pseudoMoves(state,index) {
  const {board}=state,piece=board[index];
  if(!piece)return [];
  const r=Math.floor(index/COLS),c=index%COLS,moves=[];
  const add=(rr,cc)=>{
    if(!inside(rr,cc))return;
    const target=board[rr*COLS+cc];
    if(!target||enemy(piece,target))moves.push(rr*COLS+cc);
  };
  if(piece.type==='general') {
    for(const [dr,dc] of steps){const rr=r+dr,cc=c+dc;if(palace(piece.side,rr,cc))add(rr,cc);}
    for(const dr of [-1,1])for(let rr=r+dr;inside(rr,c);rr+=dr){
      const target=board[rr*COLS+c];if(!target)continue;
      if(target.type==='general'&&enemy(piece,target))moves.push(rr*COLS+c);
      break;
    }
  } else if(piece.type==='advisor') {
    for(const [dr,dc] of diagonal){const rr=r+dr,cc=c+dc;if(palace(piece.side,rr,cc))add(rr,cc);}
  } else if(piece.type==='elephant') {
    for(const [dr,dc] of diagonal){
      const rr=r+dr*2,cc=c+dc*2;
      if(!inside(rr,cc)||(piece.side==='red'?rr<5:rr>4)||board[(r+dr)*COLS+c+dc])continue;
      add(rr,cc);
    }
  } else if(piece.type==='horse') {
    for(const [dr,dc] of [[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[1,-2],[-1,2],[1,2]]){
      const legR=r+(Math.abs(dr)===2?Math.sign(dr):0),legC=c+(Math.abs(dc)===2?Math.sign(dc):0);
      if(board[legR*COLS+legC])continue;
      add(r+dr,c+dc);
    }
  } else if(piece.type==='rook'||piece.type==='cannon') {
    for(const [dr,dc] of steps){
      let screened=false;
      for(let rr=r+dr,cc=c+dc;inside(rr,cc);rr+=dr,cc+=dc){
        const target=board[rr*COLS+cc];
        if(piece.type==='rook'){
          if(!target){moves.push(rr*COLS+cc);continue;}
          if(enemy(piece,target))moves.push(rr*COLS+cc);
          break;
        }
        if(!screened){if(!target)moves.push(rr*COLS+cc);else screened=true;continue;}
        if(target){if(enemy(piece,target))moves.push(rr*COLS+cc);break;}
      }
    }
  } else if(piece.type==='pawn') {
    const forward=piece.side==='red'?-1:1;add(r+forward,c);
    const crossed=piece.side==='red'?r<=4:r>=5;
    if(crossed){add(r,c-1);add(r,c+1);}
  }
  return moves;
}
export function generalIndex(state,side) { return state.board.findIndex(piece=>piece?.type==='general'&&piece.side===side); }
export function isInCheck(state,side) {
  const target=generalIndex(state,side);if(target<0)return true;
  const attacker=side==='red'?'black':'red';
  return state.board.some((piece,index)=>piece?.side===attacker&&pseudoMoves(state,index).includes(target));
}
export function legalMoves(state,from,side=state.turn) {
  const piece=state.board[from];if(!piece||piece.side!==side)return [];
  return pseudoMoves(state,from).filter(to=>{
    const next={...state,board:[...state.board]};next.board[to]=next.board[from];next.board[from]=null;
    return !isInCheck(next,side);
  });
}
export function allLegalMoves(state,side=state.turn) {
  return state.board.flatMap((piece,from)=>piece?.side===side?legalMoves(state,from,side).map(to=>({from,to})):[]);
}
export function applyXiangqiMove(state,playerId,action) {
  if(state.phase!=='playing'||!action||!Number.isInteger(action.from)||!Number.isInteger(action.to))return null;
  const playerIndex=state.players.indexOf(playerId),side=playerIndex===0?'red':playerIndex===1?'black':null;
  if(side!==state.turn||!legalMoves(state,action.from,side).includes(action.to))return null;
  const next={...state,board:[...state.board]},piece=next.board[action.from],captured=next.board[action.to];
  next.board[action.to]=piece;next.board[action.from]=null;
  next.lastMove={from:action.from,to:action.to,piece:piece.type,captured:captured?.type??null,side};
  next.turn=side==='red'?'black':'red';
  const check=isInCheck(next,next.turn),replies=allLegalMoves(next,next.turn);next.check=check;
  if(captured?.type==='general'||replies.length===0){
    next.phase='finished';next.winner=side;
    next.message=captured?.type==='general'?'帅将对方将帅':check?'将死':'困毙';
  } else next.message=check?'将军':(next.turn==='red'?'红':'黑')+'方走棋';
  return next;
}
export const pieceGlyph=piece=>{
  if(!piece)return '';
  const glyphs={general:['帅','将'],advisor:['仕','士'],elephant:['相','象'],horse:['马','马'],rook:['车','车'],cannon:['炮','炮'],pawn:['兵','卒']};
  return glyphs[piece.type]?.[piece.side==='red'?0:1]??'';
};
