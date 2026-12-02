import test from 'node:test';
import assert from 'node:assert/strict';
import {allLegalMoves,applyXiangqiMove,createXiangqiState,isInCheck,legalMoves} from '../scripts/features/xiangqi/rules.mjs';

const state=()=>createXiangqiState(['redPlayer','blackPlayer']);
const at=(s,r,c)=>s.board[r*9+c];

test('initial board has all pieces and Red moves first',()=>{
  const s=state();
  assert.equal(s.board.filter(Boolean).length,32);
  assert.equal(s.turn,'red');
  assert.ok(allLegalMoves(s,'red').length>30);
  assert.equal(legalMoves(s,6*9+4).includes(5*9+4),true);
});

test('horse legs block the corresponding L moves',()=>{
  const s=state();
  s.board.fill(null);
  s.board[9*9+4]={type:'general',side:'red'};s.board[0*9+3]={type:'general',side:'black'};
  s.board[5*9+4]={type:'horse',side:'red'};
  s.board[5*9+3]={type:'pawn',side:'red'};
  const moves=legalMoves(s,5*9+4);
  assert.ok(!moves.includes(4*9+2));
  assert.ok(!moves.includes(6*9+2));
  assert.ok(moves.includes(3*9+3));
  assert.ok(moves.includes(7*9+5));
});

test('cannon moves before its screen and captures only beyond one screen',()=>{
  const s=state();s.board.fill(null);
  s.board[9*9+4]={type:'general',side:'red'};s.board[0*9+3]={type:'general',side:'black'};
  s.board[7*9+4]={type:'cannon',side:'red'};
  s.board[5*9+4]={type:'pawn',side:'red'};
  s.board[2*9+4]={type:'rook',side:'black'};
  const moves=legalMoves(s,7*9+4);
  assert.ok(moves.includes(6*9+4));
  assert.ok(!moves.includes(5*9+4));
  assert.ok(!moves.includes(4*9+4));
  assert.ok(moves.includes(2*9+4));
});

test('elephants stay on their own side and advisors remain in palace',()=>{
  const s=state();
  assert.ok(legalMoves(s,9*9+2).every(to=>Math.floor(to/9)>=5));
  assert.ok(legalMoves(s,9*9+3).every(to=>Math.floor(to/9)>=7&&to%9>=3&&to%9<=5));
});

test('facing generals are in check and an intervening piece stops the attack',()=>{
  const s=state();s.board.fill(null);
  s.board[9*9+4]={type:'general',side:'red'};s.board[0*9+4]={type:'general',side:'black'};
  assert.equal(isInCheck(s,'red'),true);
  s.board[4*9+4]={type:'pawn',side:'red'};
  assert.equal(isInCheck(s,'red'),false);
});

test('turns are authenticated by the roster and illegal moves do not mutate state',()=>{
  const s=state(),before=JSON.stringify(s);
  assert.equal(applyXiangqiMove(s,'blackPlayer',{from:54,to:45}),null);
  assert.equal(JSON.stringify(s),before);
  const next=applyXiangqiMove(s,'redPlayer',{from:54,to:45});
  assert.equal(next.turn,'black');
  assert.equal(at(next,5,0).type,'pawn');
  assert.equal(s.turn,'red');
});
