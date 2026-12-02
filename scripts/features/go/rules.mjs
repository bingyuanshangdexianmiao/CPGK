export const GO_SIZES=[9,13,19];
const opponent=side=>side==='black'?'white':'black';
const positionKey=board=>board.map(cell=>cell??'.').join('');
const validPlayers=players=>Array.isArray(players)&&players.length===2&&players.every(id=>typeof id==='string'&&id)&&new Set(players).size===2;

export function createGoState(players,form) {
  if(!validPlayers(players))throw new Error('围棋需要两位不同的玩家。');
  const size=Number(form?.get?.('boardSize')??9);
  if(!GO_SIZES.includes(size))throw new Error('棋盘大小必须为 9、13 或 19 路。');
  return {size,board:Array(size*size).fill(null),players:[...players],turn:'black',phase:'playing',winner:null,
    prisoners:{black:0,white:0},passStreak:0,koForbidden:null,komi:6.5,proposals:{},resumeVotes:[],score:null,message:'黑棋先行'};
}
export function neighbors(index,size) {
  const r=Math.floor(index/size),c=index%size,result=[];
  if(r>0)result.push(index-size);if(r<size-1)result.push(index+size);
  if(c>0)result.push(index-1);if(c<size-1)result.push(index+1);return result;
}
export function groupAt(board,size,start) {
  const color=board[start];if(!color)return {stones:[],liberties:new Set()};
  const stones=new Set([start]),liberties=new Set(),stack=[start];
  while(stack.length){
    const i=stack.pop();
    for(const near of neighbors(i,size)){
      if(board[near]===null)liberties.add(near);
      else if(board[near]===color&&!stones.has(near)){stones.add(near);stack.push(near);}
    }
  }
  return {stones:[...stones],liberties};
}
export function placeStone(state,side,index) {
  if(state.phase!=='playing'||side!==state.turn||!Number.isInteger(index)||index<0||index>=state.board.length||state.board[index]!==null)return null;
  const board=[...state.board],before=positionKey(state.board),prisoners={...state.prisoners};
  board[index]=side;const visited=new Set();
  for(const near of neighbors(index,state.size)){
    if(board[near]!==opponent(side)||visited.has(near))continue;
    const group=groupAt(board,state.size,near);group.stones.forEach(stone=>visited.add(stone));
    if(group.liberties.size===0){for(const stone of group.stones)board[stone]=null;prisoners[side]+=group.stones.length;}
  }
  if(groupAt(board,state.size,index).liberties.size===0)return null;
  if(state.koForbidden&&positionKey(board)===state.koForbidden)return null;
  return {...state,board,prisoners,turn:opponent(side),passStreak:0,koForbidden:before,proposals:{},resumeVotes:[],message:(side==='black'?'黑':'白')+'棋落子'};
}
function normalizeDeadGroups(board,size,proposed) {
  if(!Array.isArray(proposed)||proposed.length>board.length)return null;
  const marked=new Set(proposed);
  if([...marked].some(i=>!Number.isInteger(i)||i<0||i>=board.length||!board[i]))return null;
  const checked=new Set();
  for(const i of marked){
    if(checked.has(i))continue;
    const group=groupAt(board,size,i);group.stones.forEach(stone=>checked.add(stone));
    const count=group.stones.filter(stone=>marked.has(stone)).length;
    if(count!==0&&count!==group.stones.length)return null;
  }
  return [...marked].sort((a,b)=>a-b);
}
export function scoreGo(state,dead=[]) {
  const board=[...state.board];for(const i of dead)board[i]=null;
  const visited=new Set();let black=board.filter(color=>color==='black').length;
  let white=board.filter(color=>color==='white').length;
  for(let i=0;i<board.length;i++){
    if(board[i]!==null||visited.has(i))continue;
    const region=new Set([i]),stack=[i],borders=new Set();visited.add(i);
    while(stack.length){
      const current=stack.pop();
      for(const near of neighbors(current,state.size)){
        if(board[near]===null&&!visited.has(near)){visited.add(near);region.add(near);stack.push(near);}
        else if(board[near])borders.add(board[near]);
      }
    }
    if(borders.size===1){
      if(borders.has('black'))black+=region.size;else white+=region.size;
    }
  }
  return {black,white:white+state.komi,komi:state.komi,dead:[...dead],winner:black>white+state.komi?'black':'white'};
}
function finishScoring(state,proposals,players) {
  if(!players.every(id=>Array.isArray(proposals[id])))return null;
  const first=proposals[players[0]],second=proposals[players[1]];
  if(first.length!==second.length||first.some((value,index)=>value!==second[index]))
    return {...state,proposals,score:null,resumeVotes:[],message:'双方标记的死子不同，请协商后重新提交。'};
  const score=scoreGo(state,first);
  return {...state,phase:'finished',winner:score.winner,proposals,score,resumeVotes:[],message:'数子完成'};
}
export function applyGoAction(state,playerId,action,players=state.players) {
  if(!validPlayers(players)||!players.includes(playerId)||!action||typeof action.type!=='string')return null;
  const side=players.indexOf(playerId)===0?'black':'white';
  if(state.phase==='playing'){
    if(action.type==='resign')return {...state,phase:'finished',winner:opponent(side),message:(side==='black'?'黑':'白')+'棋认输'};
    if(side!==state.turn)return null;
    if(action.type==='play')return placeStone(state,side,action.index);
    if(action.type==='pass'){
      const streak=state.passStreak+1,turn=opponent(side);
      return {...state,turn,passStreak:streak,koForbidden:null,proposals:{},resumeVotes:[],
        phase:streak>=2?'scoring':'playing',message:streak>=2?'双方停着，请确认死子并数子':(side==='black'?'黑':'白')+'棋停着'};
    }
    return null;
  }
  if(state.phase==='scoring'){
    if(action.type==='markDead'){
      const dead=normalizeDeadGroups(state.board,state.size,action.dead);if(!dead)return null;
      const proposals={...state.proposals,[playerId]:dead},next={...state,proposals,resumeVotes:[]};
      return finishScoring(next,proposals,players)??{...next,message:'等待另一方提交死子标记'};
    }
    if(action.type==='resume'){
      const votes=state.resumeVotes.includes(playerId)?state.resumeVotes:[...state.resumeVotes,playerId];
      if(players.every(id=>votes.includes(id)))
        return {...state,phase:'playing',passStreak:0,proposals:{},resumeVotes:[],score:null,message:'双方同意继续，黑棋先行'};
      return {...state,resumeVotes:votes,proposals:{},message:'等待另一方同意恢复对局'};
    }
  }
  return null;
}
