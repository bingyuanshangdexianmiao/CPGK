export const SIZE=8;
export const PROMOTIONS=['queen','rook','bishop','knight'];
const sides=['white','black'];
const opponent=side=>side==='white'?'black':'white';
const inside=(r,c)=>r>=0&&r<SIZE&&c>=0&&c<SIZE;
const idx=(r,c)=>r*SIZE+c;
const sideIndex=players=>players.indexOf;
const validPlayers=players=>Array.isArray(players)&&players.length===2&&players.every(id=>typeof id==='string'&&id)&&new Set(players).size===2;
const positionKey=state=>state.board.map(piece=>piece?piece.side[0]+({king:'k',queen:'q',rook:'r',bishop:'b',knight:'n',pawn:'p'}[piece.type]):'.').join('')+'|'+state.turn+'|'+
  ['white','black'].map(side=>(state.castling[side].king?'K':'')+(state.castling[side].queen?'Q':'')).join('|')+'|'+(state.enPassant??'-');

export function createChessState(players) {
  if(!validPlayers(players))throw new Error('国际象棋需要两位不同的玩家。');
  const board=Array(64).fill(null),back=['rook','knight','bishop','queen','king','bishop','knight','rook'];
  back.forEach((type,c)=>{board[c]={type,side:'black'};board[56+c]={type,side:'white'};});
  for(let c=0;c<8;c++){board[8+c]={type:'pawn',side:'black'};board[48+c]={type:'pawn',side:'white'};}
  const state={board,players:[...players],turn:'white',phase:'playing',winner:null,castling:{white:{king:true,queen:true},black:{king:true,queen:true}},
    enPassant:null,halfmove:0,fullmove:1,repetitions:{},lastMove:null,check:false,message:'白方先行'};
  state.repetitions[positionKey(state)]=1;return state;
}
function attacked(state,target,bySide) {
  const tr=Math.floor(target/8),tc=target%8;
  for(let from=0;from<64;from++){
    const piece=state.board[from];if(piece?.side!==bySide)continue;
    const r=Math.floor(from/8),c=from%8,dr=tr-r,dc=tc-c;
    if(piece.type==='pawn'){
      const forward=bySide==='white'?-1:1;if(dr===forward&&Math.abs(dc)===1)return true;
    } else if(piece.type==='knight'){
      if((Math.abs(dr)===2&&Math.abs(dc)===1)||(Math.abs(dr)===1&&Math.abs(dc)===2))return true;
    } else if(piece.type==='king'){
      if(Math.max(Math.abs(dr),Math.abs(dc))===1)return true;
    } else {
      const diagonal=Math.abs(dr)===Math.abs(dc),straight=(dr===0)!==(dc===0);
      if((piece.type==='bishop'&&!diagonal)||(piece.type==='rook'&&!straight)||
        (piece.type==='queen'&&!diagonal&&!straight)||(!diagonal&&!straight))continue;
      const sr=Math.sign(dr),sc=Math.sign(dc);let rr=r+sr,cc=c+sc,blocked=false;
      while(rr!==tr||cc!==tc){if(state.board[idx(rr,cc)]){blocked=true;break;}rr+=sr;cc+=sc;}
      if(!blocked)return true;
    }
  }
  return false;
}
export function isInCheck(state,side) {
  const king=state.board.findIndex(piece=>piece?.type==='king'&&piece.side===side);
  return king<0||attacked(state,king,opponent(side));
}
function pseudoMoves(state,from,includeCastle=true) {
  const piece=state.board[from];if(!piece)return [];
  const side=piece.side,r=Math.floor(from/8),c=from%8,moves=[];
  const push=(rr,cc)=>{
    if(!inside(rr,cc))return false;
    const target=state.board[idx(rr,cc)];
    if(!target){moves.push(idx(rr,cc));return true;}
    if(target.side!==side&&target.type!=='king')moves.push(idx(rr,cc));
    return false;
  };
  if(piece.type==='pawn'){
    const d=side==='white'?-1:1,one=idx(r+d,c);
    if(inside(r+d,c)&&!state.board[one]){
      moves.push(one);
      const start=side==='white'?6:1;
      if(r===start&&!state.board[idx(r+2*d,c)])moves.push(idx(r+2*d,c));
    }
    for(const dc of [-1,1])if(inside(r+d,c+dc)){
      const to=idx(r+d,c+dc);
      if(state.board[to]?.side===opponent(side)||state.enPassant===to)moves.push(to);
    }
  } else if(piece.type==='knight'){
    for(const [dr,dc] of [[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]])push(r+dr,c+dc);
  } else if(piece.type==='bishop'||piece.type==='rook'||piece.type==='queen'){
    const dirs=[];
    if(piece.type!=='rook')dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
    if(piece.type!=='bishop')dirs.push([-1,0],[1,0],[0,-1],[0,1]);
    for(const [dr,dc] of dirs)for(let rr=r+dr,cc=c+dc;inside(rr,cc);rr+=dr,cc+=dc)if(!push(rr,cc))break;
  } else if(piece.type==='king'){
    for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(dr||dc)push(r+dr,c+dc);
    if(includeCastle&&c===4&&r===(side==='white'?7:0)&&!isInCheck(state,side)){
      const rights=state.castling[side],rookRow=r;
      if(rights.king&&state.board[idx(rookRow,7)]?.type==='rook'&&state.board[idx(rookRow,7)]?.side===side
        &&!state.board[idx(r,5)]&&!state.board[idx(r,6)]&&!attacked(state,idx(r,5),opponent(side))&&!attacked(state,idx(r,6),opponent(side)))moves.push(idx(r,6));
      if(rights.queen&&state.board[idx(rookRow,0)]?.type==='rook'&&state.board[idx(rookRow,0)]?.side===side
        &&!state.board[idx(r,1)]&&!state.board[idx(r,2)]&&!state.board[idx(r,3)]
        &&!attacked(state,idx(r,3),opponent(side))&&!attacked(state,idx(r,2),opponent(side)))moves.push(idx(r,2));
    }
  }
  return moves;
}
function executeBoardMove(state,from,to,promotion) {
  const board=[...state.board],piece=board[from],captured=board[to];
  let epCapture=null;
  if(piece.type==='pawn'&&state.enPassant===to&&!captured){epCapture=to+(piece.side==='white'?8:-8);board[epCapture]=null;}
  board[to]=piece;board[from]=null;
  let promoted=null;
  if(piece.type==='pawn'&&(Math.floor(to/8)===0||Math.floor(to/8)===7)){
    if(!PROMOTIONS.includes(promotion))return null;
    promoted=promotion;board[to]={type:promotion,side:piece.side};
  }
  if(piece.type==='king'&&Math.abs(to-from)===2){
    if(to>from){board[from+1]=board[from+3];board[from+3]=null;}
    else {board[from-1]=board[from-4];board[from-4]=null;}
  }
  const castling={white:{...state.castling.white},black:{...state.castling.black}};
  if(piece.type==='king'){castling[piece.side].king=false;castling[piece.side].queen=false;}
  const rookCorners=[{square:56,side:'white',wing:'queen'},{square:63,side:'white',wing:'king'},
    {square:0,side:'black',wing:'queen'},{square:7,side:'black',wing:'king'}];
  for(const corner of rookCorners)if((from===corner.square||to===corner.square)&&
    (piece.type==='rook'&&piece.side===corner.side||captured?.type==='rook'&&captured.side===corner.side))castling[corner.side][corner.wing]=false;
  const enPassant=piece.type==='pawn'&&Math.abs(to-from)===16?(from+to)/2:null;
  return {board,captured:captured??(epCapture!==null?{type:'pawn',side:opponent(piece.side)}:null),epCapture,promoted,castling,enPassant,piece};
}
export function legalMoves(state,from) {
  const piece=state.board[from];if(state.phase!=='playing'||piece?.side!==state.turn)return [];
  return pseudoMoves(state,from).filter(to=>{
    const move=executeBoardMove(state,from,to,'queen');if(!move)return false;
    const next={...state,board:move.board};return !isInCheck(next,piece.side);
  });
}
export function allLegalMoves(state,side=state.turn) {
  if(state.phase!=='playing')return [];
  const copy={...state,turn:side};
  return state.board.flatMap((piece,from)=>piece?.side===side?
    pseudoMoves(copy,from).filter(to=>{const move=executeBoardMove(copy,from,to,'queen');return move&&!isInCheck({...copy,board:move.board},side);}).map(to=>({from,to})):[]);
}
function insufficientMaterial(board) {
  const minor=[];
  for(let square=0;square<64;square++){
    const piece=board[square];if(!piece||piece.type==='king')continue;
    if(piece.type==='pawn'||piece.type==='rook'||piece.type==='queen')return false;
    minor.push({type:piece.type,color:(Math.floor(square/8)+square%8)%2});
  }
  if(minor.length<=1)return true;
  return minor.length===2&&minor.every(piece=>piece.type==='bishop')&&minor[0].color===minor[1].color;
}
export function applyChessAction(state,playerId,action,players=state.players) {
  if(state.phase!=='playing'||!players||players.length!==2||!action||!players.includes(playerId))return null;
  const side=players.indexOf(playerId)===0?'white':'black';
  if(action.type==='resign')return {...state,phase:'finished',winner:opponent(side),message:(side==='white'?'白':'黑')+'方认输'};
  if(action.type==='claim-draw'){
    if(side!==state.turn)return null;
    const key=positionKey(state),count=state.repetitions[key]??0;
    if(state.halfmove<100&&count<3)return null;
    return {...state,phase:'finished',winner:'draw',message:'和棋（五十回合规则或三次重复局面）'};
  }
  if(action.type!=='move'||side!==state.turn||!Number.isInteger(action.from)||!Number.isInteger(action.to)
    ||!legalMoves(state,action.from).includes(action.to))return null;
  const move=executeBoardMove(state,action.from,action.to,action.promotion);if(!move)return null;
  const next={...state,board:move.board,castling:move.castling,enPassant:move.enPassant,
    halfmove:move.piece.type==='pawn'||move.captured?0:state.halfmove+1,
    fullmove:state.fullmove+(side==='black'?1:0),turn:opponent(side),
    lastMove:{from:action.from,to:action.to,piece:move.piece.type,captured:move.captured?.type??null,promotion:move.promoted,side}};
  const key=positionKey(next),repetitions={...state.repetitions,[key]:(state.repetitions[key]??0)+1};next.repetitions=repetitions;
  const check=isInCheck(next,next.turn),replies=allLegalMoves(next,next.turn);next.check=check;
  if(replies.length===0){
    next.phase='finished';next.winner=check?side:'draw';next.message=check?'将死':'逼和';
  } else if(repetitions[key]>=5||next.halfmove>=150||insufficientMaterial(next.board)){
    next.phase='finished';next.winner='draw';next.message='和棋（五次重复、七十五回合或子力不足）';
  } else next.message=check?'将军':(next.turn==='white'?'白':'黑')+'方走棋';
  return next;
}
export function pieceGlyph(piece) {
  if(!piece)return '';
  return ({white:{king:'♔',queen:'♕',rook:'♖',bishop:'♗',knight:'♘',pawn:'♙'},
    black:{king:'♚',queen:'♛',rook:'♜',bishop:'♝',knight:'♞',pawn:'♟'}})[piece.side]?.[piece.type]??'';
}
export function positionHash(state){return positionKey(state);}
