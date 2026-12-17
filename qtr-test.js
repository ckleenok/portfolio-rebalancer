'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs');
const {calculate,prices,result}=require('./api/qtr-252');
const dates=Array.from({length:255},(_,i)=>new Date(Date.UTC(2020,0,i+1)).toISOString().slice(0,10));
const q=new Map(dates.map(d=>[d,100])),t=new Map(dates.map((d,i)=>[d,i===252?110:i===253?100:i===254?98:100]));
const rows=calculate(q,t);
assert.equal(rows.length,3);assert.equal(rows[0].ratio,1.1);assert.equal(rows[1].ratio,1);assert.equal(rows[1].downCross,true);assert.equal(rows[2].downCross,false);
assert.throws(()=>calculate(q,new Map([...t].slice(0,-1))),/latest/);
assert.throws(()=>calculate(q,new Map([...t].filter((_,i)=>i!==12))),/Missing/);
assert.throws(()=>calculate(new Map([...q].slice(0,200)),new Map([...t].slice(0,200))),/Insufficient/);
const fixture=(symbol)=>JSON.parse(fs.readFileSync(process.argv[2]+'/'+symbol+'.json','utf8'));
if(process.argv[2]){
  const actual=calculate(prices(fixture('QQQ'),Date.parse('2026-12-17T09:00:00Z')/1000),prices(fixture('TQQQ'),Date.parse('2026-12-17T09:00:00Z')/1000));
  assert.equal(actual.at(-1).date,'2026-12-16');assert.ok(Math.abs(actual.at(-1).ratio-0.837175587281403)<1e-10);
  assert.equal(result(actual).latestDownCross,'2026-10-30');
  console.log('Verified actual QQQ/TQQQ:',actual.at(-1), 'latest cross:', result(actual).latestDownCross);
}
console.log('QTR tests passed');
