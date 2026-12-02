export const BOARD_SIZE=10;
export const FLEET_LENGTHS=[5,4,3,3,2];
const validPlayers=players=>Array.isArray(players)&&players.length===2&&players.every(id=>typeof id==='string'&&id)&&new Set(players).size===2;
const getShips=(state,id)=>state.fleets.find(entry=>entry.player===id)?.ships??null;
export function createBattleshipState(players) {
  if(!validPlayers(players))throw new Error('海战棋需要两位不同的玩家。');
  return {players:[...players],phase:'placement',turn:null,winner:null,fleets:players.map(player=>({player,ships:null})),shots:[],lastShot:null,message:'请双方布置舰队'};
}
export function validateFleet(ships) {
  if(!Array.isArray(ships)||ships.length!==FLEET_LENGTHS.length)return false;
  const occupied=new Set();
  for(let i=0;i<ships.length;i++){
    const cells=ships[i];
    if(!Array.isArray(cells)||cells.length!==FLEET_LENGTHS[i]||cells.some(n=>!Number.isInteger(n)||n<0||n>=100))return false;
    const unique=[...new Set(cells)];if(unique.length!==cells.length)return false;
    const rows=cells.map(n=>Math.floor(n/10)),cols=cells.map(n=>n%10);
    const horizontal=rows.every(r=>r===rows[0])&&cols.every((c,j)=>j===0||Math.abs(c-cols[j-1])===1);
    const vertical=cols.every(c=>c===cols[0])&&rows.every((r,j)=>j===0||Math.abs(r-rows[j-1])===1);
    if(!horizontal&&!vertical)return false;
    for(const cell of cells){if(occupied.has(cell))return false;occupied.add(cell);}
  }
  return true;
}
function sunk(fleet,shots) {
  const hits=new Set(shots.filter(shot=>shot.hit).map(shot=>shot.index));
  return fleet.every(ship=>ship.every(cell=>hits.has(cell)));
}
export function viewBattleshipState(state,viewerId,players=state.players) {
  const own=players.includes(viewerId),opponent=own?players.find(id=>id!==viewerId):null;
  return {
    players:[...players],phase:state.phase,turn:state.turn,winner:state.winner,message:state.message,lastShot:own?state.lastShot:null,
    ownId:own?viewerId:null,opponentId:opponent,
    ownFleet:own?getShips(state,viewerId):null,
    opponentReady:opponent?Boolean(getShips(state,opponent)):state.fleets.every(entry=>Boolean(entry.ships)),
    ownReady:own?Boolean(getShips(state,viewerId)):false,
    incomingShots:opponent?state.shots.filter(shot=>shot.player===opponent).map(({index,hit})=>({index,hit})):[],
    outgoingShots:own?state.shots.filter(shot=>shot.player===viewerId).map(({index,hit})=>({index,hit})):[],
    won:state.winner===viewerId
  };
}
export function applyBattleshipAction(state,playerId,action,players=state.players) {
  if(!Array.isArray(players)||players.length!==2||!players.includes(playerId)||!action)return null;
  if(state.phase==='placement'&&action.type==='placeFleet'){
    if(!validateFleet(action.ships))return null;
    const fleets=state.fleets.map(entry=>entry.player===playerId?{player:playerId,ships:action.ships.map(ship=>[...ship])}:entry);
    const ready=fleets.every(entry=>Boolean(entry.ships));
    return {...state,fleets,phase:ready?'playing':'placement',turn:ready?players[0]:null,message:ready?'舰队就位，开始交战':'舰队已提交，等待另一方布置'};
  }
  if(state.phase==='playing'&&action.type==='fire'&&playerId===state.turn&&Number.isInteger(action.index)&&action.index>=0&&action.index<100){
    if(state.shots.some(shot=>shot.player===playerId&&shot.index===action.index))return null;
    const target=players.find(id=>id!==playerId),fleet=getShips(state,target),hit=fleet.some(ship=>ship.includes(action.index));
    const shots=[...state.shots,{player:playerId,index:action.index,hit}];
    const winner=sunk(fleet,shots.filter(shot=>shot.player===playerId))?playerId:null;
    const nextTurn=target;
    return {...state,shots,turn:winner?null:nextTurn,winner,phase:winner?'finished':'playing',
      lastShot:{player:playerId,index:action.index,hit},message:winner?'舰队全灭，对局结束':hit?'命中！轮到对方':'未命中，轮到对方'};
  }
  if(state.phase==='playing'&&action.type==='resign')
    return {...state,phase:'finished',winner:players.find(id=>id!==playerId),turn:null,message:'玩家认输'};
  return null;
}
