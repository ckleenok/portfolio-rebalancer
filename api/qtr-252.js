'use strict';
const WINDOW=252, STORE='qtr-252:v1:history', DAY=86400;
const nyDate = ts => new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ts*1000));
const finite = x => typeof x==='number' && Number.isFinite(x) && x>0;
function prices(payload, now=Date.now()/1000) {
  const result=payload?.chart?.result?.[0], ts=result?.timestamp, adj=result?.indicators?.adjclose?.[0]?.adjclose;
  if(!Array.isArray(ts)||!Array.isArray(adj)||ts.length!==adj.length) throw Error('Adjusted close unavailable');
  const meta=result.meta||{}, rows=new Map();
  const today=nyDate(now), currentEnd=meta.currentTradingPeriod?.regular?.end;
  for(let i=0;i<ts.length;i++){
    const date=nyDate(ts[i]);
    // An intraday bar is not an official daily closing price.
    if(date>today || (date===today && (!finite(currentEnd)||now<currentEnd+15*60))) continue;
    rows.set(date,finite(adj[i])?adj[i]:null);
  }
  return rows;
}
function calculate(q,t) {
  const qDates=[...q.keys()].sort(), tDates=[...t.keys()].sort();
  if(qDates.at(-1)!==tDates.at(-1)) throw Error('QQQ/TQQQ latest sessions do not match');
  const start=Math.max(Date.parse(qDates[0]),Date.parse(tDates[0]));
  const dates=qDates.filter(d=>Date.parse(d)>=start);
  if(dates.length<WINDOW+1) throw Error('Insufficient common trading sessions');
  if(dates.some(d=>!t.has(d)||!finite(q.get(d))||!finite(t.get(d)))||tDates.filter(d=>Date.parse(d)>=start).length!==dates.length) throw Error('Missing or mismatched adjusted closing prices');
  let previous=null;
  return dates.slice(WINDOW).map((date,i)=>{
    const baseDate=dates[i], qqqReturn=q.get(date)/q.get(baseDate), tqqqReturn=t.get(date)/t.get(baseDate);
    const ratio=tqqqReturn/qqqReturn;
    const row={date,baseDate,ratio,qqqReturn:qqqReturn-1,tqqqReturn:tqqqReturn-1,downCross:previous!==null&&previous>1&&ratio<=1};
    previous=ratio;return row;
  });
}
async function yahoo(symbol){
  const url='https://query1.finance.yahoo.com/v8/finance/chart/'+symbol+'?range=5y&interval=1d&events=div%2Csplits';
  const response=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(12000)});
  if(!response.ok) throw Error('Yahoo Finance '+symbol+' HTTP '+response.status);
  return response.json();
}
async function kv(command){
  const url=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL;
  const token=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN;
  if(!url||!token) throw Error('KV not configured');
  const res=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(8000)});
  if(!res.ok) throw Error('KV write/read failed');
  const body=await res.json(); if(body.error)throw Error('KV command failed'); return body.result;
}
async function save(rows){
  // Hash fields are dates: atomic upsert, no duplicate trading day and no shared QOI-KR keys.
  const args=rows.flatMap(r=>[r.date,JSON.stringify(r)]);
  for(let i=0;i<args.length;i+=200) await kv(['HSET',STORE,...args.slice(i,i+200)]);
}
async function stored(){
  const raw=await kv(['HGETALL',STORE]);if(!raw)return [];
  const vals=Array.isArray(raw)?raw.filter((_,i)=>i%2===1):Object.values(raw);
  return vals.map(x=>JSON.parse(x)).sort((a,b)=>a.date.localeCompare(b.date));
}
function result(rows,extra={}){
  const latest=rows.at(-1);
  return {...extra,latest,previous:rows.at(-2)||null,latestDownCross:rows.filter(r=>r.downCross).at(-1)?.date||null,history:rows,window:WINDOW,source:'Yahoo Finance adjusted close'};
}
async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'&&req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
  const cron=req.url?.includes('/api/cron/qtr-252');
  if(cron&&process.env.CRON_SECRET&&req.headers.authorization!=='Bearer '+process.env.CRON_SECRET)return res.status(401).json({error:'Unauthorized'});
  try{
    const [q,t]=await Promise.all(['QQQ','TQQQ'].map(yahoo));
    const rows=calculate(prices(q),prices(t));
    let persisted=false;
    try{await save(rows);persisted=true;}catch{}
    return res.status(200).json(result(rows,{persisted,stale:false,fetchedAt:new Date().toISOString()}));
  }catch(e){
    try{const rows=await stored();if(rows.length)return res.status(200).json(result(rows,{persisted:true,stale:true,error:'Live data unavailable'}));}catch{}
    return res.status(502).json({error:'QTR-252 data unavailable'});
  }
}
module.exports=handler;
module.exports.calculate=calculate;module.exports.prices=prices;module.exports.result=result;
