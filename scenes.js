(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const clamp=x=>Math.min(1,Math.max(0,x));
  const S=x=>(x=clamp(x),x*x*(3-2*x));
  const fmt=s=>s<60?s+' 秒':Math.floor(s/60)+' 分 '+String(s%60).padStart(2,'0')+' 秒';
  const all=window.CAMPUS_DATA.campuses;
  const stops=window.CAMPUS_STOPS;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function choose(id,start,onSelect){
    const buttons=[...el(id).querySelectorAll('button')];
    const select=i=>{
      buttons.forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
      onSelect(i);
    };
    buttons.forEach((b,i)=>b.onclick=()=>select(i));
    select(start);
  }

  // Keep all 1,000 trips in their cells. The next scene fades over the
  // complete grid so no figure crosses its neighbour or the canvas edge.
  const canvas=el('crowd'),ctx=canvas.getContext('2d');
  const palette=['#ff866d','#87c9ea','#bd9e83','#706d77'];
  const motes=Array.from({length:1000},(_,i)=>({
    col:i%40,row:Math.floor(i/40),kind:i<150?0:i<239?1:i<765?2:3,
    lag:(i%40)/90+Math.floor(i/40)/75, offset:Math.sin(i*29.34)
  }));
  let lastCrowd;
  function crowd(step,out){
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio);
    if(w<1||h<1)return;
    const background=(1-.89*S((step-2.1)/.65))*(1-S(out/.38));
    const state=[w,h,dpr,step.toFixed(4),background.toFixed(4)].join('|');
    if(state===lastCrowd)return;
    lastCrowd=state;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const unit=Math.min(w/40,h/40), u=unit/10;
    const phase=S((step-.03)/.88);

    const travel=S((step-1.14)/.72);
    for(let i=0;i<1000;i++){
      const {col,row,kind,lag,offset}=motes[i];
      const light=i<765?S((phase*1.18-i/765)/.18):0;
      const split=S((travel*1.6-lag)/.86);
      const alpha=kind<2?1:background;
      if(!alpha)break;
      const x=w*.5+(col-19.5)*unit;
      let y=h*.5+(row-12)*unit*1.49;
      y+=light*(-.33*unit)+split*(kind===0?-unit*.75:kind===1?-unit*.22:kind===3?unit*.65:unit*.25);
      const scale=u*(.86+.15*light+.18*Math.sin(light*Math.PI));
      ctx.fillStyle=light<.4?palette[3]:palette[split<.5?2:kind];
      ctx.globalAlpha=alpha*(.72+.28*light);
      ctx.fillRect(x-1.42*scale,y-6.5*scale,2.84*scale,2.84*scale);
      ctx.fillRect(x-2.12*scale,y-2.95*scale,4.24*scale,5.1*scale);
      ctx.fillRect(x-2.05*scale,y+2*scale,1.65*scale,(3.5+offset*light)*scale);
      ctx.fillRect(x+.4*scale,y+2*scale,1.65*scale,(3.5-offset*light)*scale);
    }
    ctx.globalAlpha=1;
  }

  // Grid order is identical on both sides, so the linked highlights always refer
  // to the same campus even when the time budget changes.
  const rows=all.slice().sort((a,b)=>a.walkSec-b.walkSec);
  let picked=rows.findIndex(c=>c.id==='BJ-049');
  function showDot(i){
    const row=rows[i],stop=stops[row.id][0];
    picked=i;
    for(const g of grids)g.forEach((b,j)=>{b.classList.toggle('picked',i===j);b.tabIndex=i===j?0:-1;});
    const info=el('dot-label');
    const name=document.createElement('strong'),detail=document.createElement('span');
    name.textContent=window.CAMPUS_NAMES[row.id].replace(/^(首都医科大学附属|中国医学科学院)/,'');
    detail.textContent=row.station+' '+row.exit+' · '+fmt(row.walkSec)+'　／　'+stop.name+' · '+fmt(stop.walkSec);
    info.replaceChildren(name,document.createElement('br'),detail);
  }
  const grids=['rail-grid','stop-grid'].map((key,k)=>rows.map((row,i)=>{
    const dot=document.createElement('button');
    dot.type='button';
    dot.setAttribute('aria-label',window.CAMPUS_NAMES[row.id]+(k?'公交站步行':'地铁出口步行')+fmt(k?stops[row.id][0].walkSec:row.walkSec));
    dot.style.setProperty('--delay',((i%13)*15+Math.floor(i/13)*20)+'ms');
    for(const ev of ['click','focus','mouseenter'])dot.addEventListener(ev,()=>showDot(i));
    dot.onkeydown=e=>{
      const change={ArrowRight:1,ArrowLeft:-1,ArrowUp:-13,ArrowDown:13}[e.key];
      if(!change)return;
      e.preventDefault();
      grids[k][i+change]?.focus({preventScroll:true});
    };
    el(key).append(dot);
    return dot;
  }));
  function land(node){
    if(document.hidden||reduced.matches||!node.animate||!node.closest('.frame.is-on'))return;
    node.getAnimations().forEach(a=>a.cancel());
    node.animate([{opacity:.16,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],
      {duration:360,delay:185,fill:'backwards',easing:'cubic-bezier(.23,.7,.32,1)'});
  }

  choose('walk-budget',0,i=>{
    const seconds=300*(i+1);
    const totals=[];
    grids.forEach((dots,k)=>{
      let n=0;
      dots.forEach((dot,j)=>{
        const row=rows[j];
        const hit=(k?stops[row.id][0].walkSec:row.walkSec)<=seconds;
        dot.classList.toggle('hit',hit);
        if(hit)n++;
      });
      totals[k]=n;
      el(k?'stop-total':'rail-total').innerHTML=n+' <small>/ 65</small>';
    });
    el('dot-min').textContent=seconds/60;
    el('dot-bus').textContent=totals[1];
    el('dot-rail').textContent=totals[0];
    showDot(picked);
  });

  const itineraries=all.flatMap(c=>Object.values(c.bus).flat()).filter(Boolean);
  const slower=itineraries.filter(b=>b.savedWalkM>0&&b.deltaS>0).length;
  el('transfer-finding').textContent='59 个院区的 '+itineraries.length.toLocaleString('zh-CN')+' 组方案中，有 '+
    (100*slower/itineraries.length).toFixed(1)+'% 的方案换乘公交后少走了路却更晚到。';
  const tt=all.find(c=>c.id==='BJ-049');
  choose('time-switch',1,i=>{
    const slot=tt.bus.weekday[window.CAMPUS_DATA.times.indexOf(i?'08:30':'06:30')];
    for(const [key,seconds] of [['rail-time',tt.walkSec],['bus-time',slot.seconds]]){
      const bar=document.querySelector('.time-figure .'+key);
      bar.querySelector('strong').textContent=fmt(seconds);
      bar.style.setProperty('--length',seconds/780);
    }
    const result=el('time-delta');
    result.textContent=(i?'8 点半出站，':'6 点半出站，')+(slot.deltaS>0?'直接走反而早到 ':'换乘公交能早到 ')+fmt(Math.abs(slot.deltaS))+'。';
    land(result);
  });

  window.sceneArt={crowd};
  window.CampusStory.refresh();
})();
