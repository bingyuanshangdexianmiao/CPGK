export const TILE = 32;
export const MAP = [
  '#################',
  '#.....#.........#',
  '#.##..#..##.##..#',
  '#...............#',
  '#..##.####.##...#',
  '#...............#',
  '###..#....#..####',
  '#...............#',
  '#...##.####.##..#',
  '#...............#',
  '#..##..#..##....#',
  '#...............#',
  '#################'
];

const WIDTH = MAP[0].length * TILE;
const HEIGHT = MAP.length * TILE;
const SPAWNS = [[48,48],[WIDTH-48,48],[48,HEIGHT-48],[WIDTH-48,HEIGHT-48],[WIDTH/2,HEIGHT/2]];
const COLORS = ['#ff5b5b','#57b7ff','#ffd34e','#64df9b','#c88cff'];
const wall = (x,y) => {
  const col = Math.floor(x / TILE), row = Math.floor(y / TILE);
  return row < 0 || col < 0 || row >= MAP.length || col >= MAP[0].length || MAP[row][col] === '#';
};

export function createMatch(players, id) {
  if (players.length < 2 || players.length > 5) throw new Error('坦克动荡需要 2 至 5 名玩家。');
  const tanks = Object.fromEntries(players.map((player, index) => {
    const [x,y] = SPAWNS[index];
    return [player.id, {id:player.id,name:player.name,color:COLORS[index],x,y,angle:index*Math.PI/2,hp:1,score:0,alive:true}];
  }));
  return {id,phase:'playing',map:MAP,width:WIDTH,height:HEIGHT,tanks,playerOrder:players.map(player=>player.id),bullets:[],inputs:{},winner:null,tick:0};
}

export function setInput(match, playerId, input, now = Date.now()) {
  if (!match.tanks[playerId]?.alive) return;
  match.inputs[playerId] = {
    up:!!input.up, down:!!input.down, left:!!input.left, right:!!input.right,
    mouse:input.mouse && Number.isFinite(input.mouse.x) && Number.isFinite(input.mouse.y)
      ? {x:Math.max(0,Math.min(match.width,input.mouse.x)),y:Math.max(0,Math.min(match.height,input.mouse.y))} : null,
    mode:input.mode === 'mouse' ? 'mouse' : 'keyboard', receivedAt:now,
    fire:Boolean(input.fire) || Boolean(match.inputs[playerId]?.fire)
  };
}

function moveTank(tank, dx, dy) {
  const radius = 10;
  if (!wall(tank.x + dx + Math.sign(dx)*radius, tank.y)) tank.x += dx;
  if (!wall(tank.x, tank.y + dy + Math.sign(dy)*radius)) tank.y += dy;
}

export function predictTank(source,input,elapsedSeconds) {
  const tank={...source};
  const steps=Math.min(6,Math.max(0,Math.ceil(Math.min(.2,elapsedSeconds)*30)));
  for(let i=0;i<steps;i++) {
    if(input.mode==='mouse'&&input.mouse) {
      const target=Math.atan2(input.mouse.y-tank.y,input.mouse.x-tank.x);
      const delta=Math.atan2(Math.sin(target-tank.angle),Math.cos(target-tank.angle));
      tank.angle+=Math.max(-.075,Math.min(.075,delta));
      if(Math.abs(delta)<.22)moveTank(tank,Math.cos(tank.angle)*2.1,Math.sin(tank.angle)*2.1);
    } else {
      if(input.left)tank.angle-=.055;
      if(input.right)tank.angle+=.055;
      const speed=(input.up?2.2:0)-(input.down?1.5:0);
      if(speed)moveTank(tank,Math.cos(tank.angle)*speed,Math.sin(tank.angle)*speed);
    }
  }
  return tank;
}

function fire(match, tank) {
  if (match.bullets.some(b => b.owner === tank.id && b.cooldown)) return;
  match.bullets.push({x:tank.x+Math.cos(tank.angle)*14,y:tank.y+Math.sin(tank.angle)*14,
    vx:Math.cos(tank.angle)*5,vy:Math.sin(tank.angle)*5,owner:tank.id,bounces:0,cooldown:8});
}

export function stepMatch(source, now = Date.now()) {
  if (source.phase !== 'playing') return source;
  const match = structuredClone(source);
  match.tick++;
  for (const tank of Object.values(match.tanks)) {
    if (!tank.alive) continue;
    const input = match.inputs[tank.id];
    if (!input || now - input.receivedAt > 350) { if(input) input.fire=false; continue; }
    if (input.mode === 'mouse' && input.mouse) {
      const dx = input.mouse.x - tank.x, dy = input.mouse.y - tank.y;
      const target = Math.atan2(dy,dx);
      let delta = Math.atan2(Math.sin(target-tank.angle),Math.cos(target-tank.angle));
      tank.angle += Math.max(-0.075,Math.min(0.075,delta));
      if (Math.abs(delta) < 0.22) moveTank(tank,Math.cos(tank.angle)*2.1,Math.sin(tank.angle)*2.1);
    } else {
      if (input.left) tank.angle -= 0.055;
      if (input.right) tank.angle += 0.055;
      const speed = (input.up ? 2.2 : 0) - (input.down ? 1.5 : 0);
      if (speed) moveTank(tank,Math.cos(tank.angle)*speed,Math.sin(tank.angle)*speed);
    }
    if (input.fire) { fire(match,tank); input.fire=false; }
  }
  const surviving = Object.values(match.tanks).filter(t=>t.alive);
  for (const bullet of match.bullets) {
    if (bullet.cooldown) bullet.cooldown--;
    const nx=bullet.x+bullet.vx, ny=bullet.y+bullet.vy;
    if (wall(nx,bullet.y)) { bullet.vx *= -1; bullet.bounces++; }
    else bullet.x=nx;
    if (wall(bullet.x,ny)) { bullet.vy *= -1; bullet.bounces++; }
    else bullet.y=ny;
    for (const tank of surviving) {
      if (tank.id === bullet.owner || !tank.alive) continue;
      if (Math.hypot(tank.x-bullet.x,tank.y-bullet.y)<15) {
        tank.alive=false;
        if (match.tanks[bullet.owner]) match.tanks[bullet.owner].score++;
        bullet.hit=true;
        break;
      }
    }
  }
  match.bullets=match.bullets.filter(b=>!b.hit && b.bounces<=12 && b.x>=0 && b.y>=0 && b.x<WIDTH && b.y<HEIGHT);
  if (match.bullets.length>80) match.bullets.splice(0,match.bullets.length-80);
  const alive=Object.values(match.tanks).filter(t=>t.alive);
  if (alive.length<=1) { match.phase='finished'; match.winner=alive[0]?.id ?? null; }
  return match;
}
