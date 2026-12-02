import { createHostedTurnGame } from '../../core/hosted-turn-game.mjs';
import { applyBattleshipAction,BOARD_SIZE,FLEET_LENGTHS,createBattleshipState,viewBattleshipState } from './rules.mjs';
let draftRoom=null,draftShips=[],selectedShip=0,horizontal=true;
const name=id=>game.users.get(id)?.name??id;
function send(sendAction,action){void Promise.resolve(sendAction(action)).then(ok=>{if(ok===false)ui.notifications.warn('操作无效或棋局状态已更新。');}).catch(error=>ui.notifications.error('海战棋：'+error.message));}
function control(text,fn){const button=document.createElement('button');button.type='button';button.textContent=text;button.addEventListener('click',fn);return button;}
function makeGrid(className,click,ships=[],shots=[]) {
  const grid=document.createElement('div');grid.className='cpgk-battleship-grid '+className;grid.setAttribute('role','grid');
  const shipCells=new Set((ships??[]).flat()),shotMap=new Map(shots.map(shot=>[shot.index,shot]));
  for(let i=0;i<100;i++){
    const cell=document.createElement('button');cell.type='button';cell.className='cpgk-battleship-cell';cell.setAttribute('role','gridcell');
    cell.setAttribute('aria-label',(Math.floor(i/10)+1)+'行'+(i%10+1)+'列'+(shotMap.has(i)?(shotMap.get(i).hit?' 命中':' 脱靶'):''));
    if(shipCells.has(i))cell.classList.add('is-ship');
    const shot=shotMap.get(i);if(shot)cell.classList.add(shot.hit?'is-hit':'is-miss');
    cell.textContent=shot?(shot.hit?'✕':'·'):shipCells.has(i)?'■':'';
    if(click)cell.addEventListener('click',()=>click(i));
    grid.append(cell);
  }
  return grid;
}
function appendLabeledGrid(container,grid) {
  const area=document.createElement('div');area.className='cpgk-battleship-area';
  const columns=document.createElement('div');columns.className='cpgk-battleship-axis cpgk-battleship-axis-top';columns.setAttribute('aria-hidden','true');
  for(const label of 'ABCDEFGHIJ'){const cell=document.createElement('span');cell.textContent=label;columns.append(cell);}
  const field=document.createElement('div');field.className='cpgk-battleship-playfield';
  const rows=document.createElement('div');rows.className='cpgk-battleship-axis cpgk-battleship-axis-side';rows.setAttribute('aria-hidden','true');
  for(let row=1;row<=10;row++){const cell=document.createElement('span');cell.textContent=String(row);rows.append(cell);}
  field.append(rows,grid);area.append(columns,field);container.append(area);
}
function renderBoard(container,{state,players,viewerId,roomId,sendAction,refresh}) {
  if(draftRoom!==roomId){draftRoom=roomId;draftShips=[];selectedShip=0;horizontal=true;}
  const title=document.createElement('h3');title.className='cpgk-game-title';title.textContent='海战棋';
  const side=players.includes(viewerId)?viewerId:null,opponent=side?players.find(id=>id!==side):null;
  const status=document.createElement('p');status.className='cpgk-game-status';
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  status.classList.add(state.phase==='finished'?'is-finished':state.phase==='placement'?'is-warning':'is-active');
  status.textContent=state.phase==='finished'?(state.winner===viewerId?'你赢了！':state.winner?'对手获胜':'对局结束')
    :state.phase==='placement'?'双方各自部署舰队。'+(state.ownReady?'你的舰队已提交。':'请选择五艘舰船。')+(state.opponentReady?'对手已布舰。':'等待对手布舰。')
    :state.turn===viewerId?'轮到你攻击。':'轮到 '+(opponent?name(opponent):'对手')+' 攻击。';
  container.append(title,status);
  if(state.phase==='placement'&&side){
    if(draftShips.length===0&&state.ownFleet)draftShips=state.ownFleet.map(ship=>[...ship]);
    const fleet=document.createElement('div');fleet.className='cpgk-fleet-controls';
    const select=document.createElement('select');
    FLEET_LENGTHS.forEach((length,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=(index+1)+'. 长度 '+length+(draftShips[index]?'（已部署）':'');select.append(option);});
    select.value=String(selectedShip);select.addEventListener('change',()=>{selectedShip=Number(select.value);});
    fleet.append(select,control(horizontal?'方向：横向':'方向：纵向',()=>{horizontal=!horizontal;void refresh();}));
    const ownGrid=makeGrid('is-own',index=>{
      const length=FLEET_LENGTHS[selectedShip],cells=[];
      for(let offset=0;offset<length;offset++){
        const r=Math.floor(index/10)+(horizontal?0:offset),c=index%10+(horizontal?offset:0);
        if(r>=10||c>=10)return;
        cells.push(r*10+c);
      }
      if(draftShips.some((ship,slot)=>slot!==selectedShip&&ship&&ship.some(cell=>cells.includes(cell)))){ui.notifications.warn('舰船不能重叠。');return;}
      const next=[...draftShips];next[selectedShip]=cells;draftShips=next;
      const empty=FLEET_LENGTHS.findIndex((_len,slot)=>!draftShips[slot]);if(empty>=0)selectedShip=empty;
      void refresh();
    },draftShips,[]);
    appendLabeledGrid(fleet,ownGrid);
    fleet.append(control('撤销最后一艘',()=>{let last=-1;for(let i=draftShips.length-1;i>=0;i--)if(draftShips[i]){last=i;break;}if(last>=0){const next=[...draftShips];next[last]=undefined;draftShips=next;selectedShip=last;void refresh();}}));
    fleet.append(control('提交舰队',()=>{if(draftShips.length!==5||draftShips.some(ship=>!ship)){ui.notifications.warn('请部署全部五艘舰船。');return;}send(sendAction,{type:'placeFleet',ships:draftShips});}));
    container.append(fleet);
  } else if(state.ownId){
    const myTitle=document.createElement('h4');myTitle.textContent='己方海域';container.append(myTitle);
    appendLabeledGrid(container,makeGrid('is-own',()=>{},state.ownFleet??[],state.incomingShots??[]));
    const targetTitle=document.createElement('h4');targetTitle.textContent='对手海域';container.append(targetTitle);
    appendLabeledGrid(container,makeGrid('is-target',index=>{if(state.phase==='playing'&&state.turn===viewerId)send(sendAction,{type:'fire',index});},[],state.outgoingShots??[]));
  } else {const note=document.createElement('p');note.textContent='观战视图不显示舰队位置。';container.append(note);}
  if(state.phase==='playing'&&side)container.append(control('认输',()=>send(sendAction,{type:'resign'})));
  const legend=document.createElement('p');legend.className='cpgk-game-note';
  legend.textContent='舰队由五艘长度为 5、4、3、3、2 的舰船组成；每回合攻击一格，命中也会换边。未被击沉的舰船位置只对所属玩家可见。';
  container.append(legend);
}
export const battleship=createHostedTurnGame({
  id:'battleship',title:'海战棋',description:'两位玩家秘密布舰并轮流攻击对方海域，击沉对方全部舰船获胜。',
  initialState:createBattleshipState,viewState:viewBattleshipState,applyAction:applyBattleshipAction,renderBoard
});
