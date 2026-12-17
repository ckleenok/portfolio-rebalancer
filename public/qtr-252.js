(function(){
  const ID='qtr252Panel';
  let data=null, qoi=null, busy=false, error='';
  const number=x=>Number.isFinite(x)?x.toFixed(4):'—';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const css='display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px;margin:12px 0';
  function chart(history){
    const rows=history.slice(-252);if(rows.length<2)return '';
    const w=640,h=180,l=50,r=16,t=14,b=28;
    const low=Math.min(1,...rows.map(x=>x.ratio))*.97, high=Math.max(1,...rows.map(x=>x.ratio))*1.03;
    const x=i=>l+(w-l-r)*i/(rows.length-1), y=v=>t+(h-t-b)*(high-v)/(high-low);
    const path=rows.map((p,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(p.ratio).toFixed(2)).join(' ');
    return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="최근 252거래일 QTR 추이와 1.0 기준선" style="width:100%;display:block"><line x1="'+l+'" x2="'+(w-r)+'" y1="'+y(1)+'" y2="'+y(1)+'" stroke="#78838b" stroke-dasharray="5 4"/><text x="8" y="'+(y(1)+4)+'" font-size="12" fill="currentColor">1.0</text><path d="'+path+'" fill="none" stroke="#147c72" stroke-width="2"/>'+rows.map((p,i)=>p.downCross?'<circle cx="'+x(i)+'" cy="'+y(p.ratio)+'" r="3" fill="#b45309"><title>'+esc(p.date)+'</title></circle>':'').join('')+'<text x="'+l+'" y="'+(h-6)+'" font-size="11" fill="currentColor">'+esc(rows[0].date)+'</text><text x="'+(w-r)+'" y="'+(h-6)+'" font-size="11" text-anchor="end" fill="currentColor">'+esc(rows.at(-1).date)+'</text></svg>';
  }
  function render(){
    const root=document.getElementById(ID);if(!root)return;
    const latest=data?.latest, comparable=latest&&qoi?.complete===true&&Number.isFinite(qoi.score)&&qoi.components?.d_usd?.date===latest.date&&!data.stale;
    const both=comparable&&qoi.score>=60&&latest.ratio<=1;
    const status=!comparable?'동일 거래일 전체 QOI 확인 필요':both?'두 조건 충족':'조건 미충족';
    root.innerHTML='<div class="band-heading"><h3>QTR-252 · QQQ/TQQQ 상대수익비</h3><button id="refreshQtr" class="ghost-button" type="button" '+(busy?'disabled':'')+'>'+(busy?'조회 중…':'QTR 새로고침')+'</button></div>'+
      (latest?'<div style="'+css+'"><div><small>현재 QTR-252</small><h2 style="margin:4px 0;color:#147c72">'+number(latest.ratio)+'</h2><small>'+esc(latest.date)+' 미국 종가'+(data.stale?' · 이전 저장값':'')+'</small></div><div><small>교차 조건 (QOI ≥60, QTR ≤1)</small><h4 style="margin:6px 0">'+esc(status)+'</h4><small>QOI '+(Number.isFinite(qoi?.score)?qoi.score.toFixed(1):'—')+' · 매수액에는 영향 없음</small></div><div><small>하향 돌파</small><h4 style="margin:6px 0">'+(latest.downCross?'오늘 새 신호':esc(data.latestDownCross||'없음'))+'</h4><small>'+ (latest.ratio<=1?'1.0 이하 상태':'1.0 초과 상태')+'</small></div></div>'+chart(data.history)+'<p class="band-footnote">동일 252거래일 배당·분할 조정종가 누적수익배수 비율. 점은 하향 교차. '+(data.persisted?'일별 저장 완료.':'일별 영구 저장 미확인.')+' 신호는 바닥 예측이나 자동매수 추천이 아닙니다.</p>':'<p>'+esc(error||'미국 확정 종가 조회 중…')+'</p>')+
      (error&&latest?'<p class="band-footnote">'+esc(error)+'</p>':'');
    root.querySelector('#refreshQtr')?.addEventListener('click',()=>load(true));
  }
  async function load(force=false){
    if(busy)return;busy=true;error='';render();
    try{
      // Never recalculate QOI independently; read existing snapshot only.
      const [a,b]=await Promise.allSettled([fetch('/api/qtr-252',{method:force?'POST':'GET',cache:'no-store'}).then(r=>{if(!r.ok)throw Error('QTR 조회 실패');return r.json()}),fetch('/api/qoi-kr',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('QOI 조회 실패');return r.json()})]);
      if(a.status==='fulfilled')data=a.value;else throw a.reason;
      if(b.status==='fulfilled')qoi=b.value;else qoi=null;
    }catch(e){error=e.message;if(data)data={...data,stale:true};}
    finally{busy=false;render();}
  }
  function mount(){
    const qoiPanel=document.getElementById('qoiPanel');if(!qoiPanel)return;
    if(!document.getElementById(ID)){const el=document.createElement('section');el.id=ID;el.className='band-section';qoiPanel.after(el);render();load();}
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest?.('#refreshQoi'))return;
    // Existing QOI button controls the original logic. Wait until it finishes rendering.
    const timer=setInterval(()=>{const b=document.getElementById('refreshQoi');if(b&&!b.disabled){clearInterval(timer);load(true);}},700);
    setTimeout(()=>clearInterval(timer),95000);
  });
  new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});mount();
})();
