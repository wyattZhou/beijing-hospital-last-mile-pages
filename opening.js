(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const canvas=el('opening-route'), diagram=el('distance-plot');
  const all=window.CAMPUS_DATA.campuses;
  const meanExtra=all.reduce((sum,c)=>sum+c.walkM-c.straightM,0)/all.length;
  el('extra-m').textContent=Math.round(meanExtra)+' 米';
  el('extra-min').textContent=(meanExtra/75).toFixed(1)+' 分钟';
  const tiantan=all.find(c=>c.id==='BJ-049');
  const route=window.createOpeningRoute(canvas,tiantan);
  // Boarding is approximate, 59 m along the approach. Use the 353 westbound stop for alighting.
  const stop=window.CAMPUS_PAIRS.find(p=>p.id===tiantan.id&&p.name==='花乡桥北'&&p.line==='353路').b.geoPath[0];
  const [lon,lat]=tiantan.geoStart;
  const meter=6371008.8*Math.PI/180;
  const transfer=el('transfer-map');
  const inset=window.createOpeningRoute(transfer,tiantan,[
    [-37,22,'地铁花乡东桥站 · 上车',true,0,20],
    [(stop[0]-lon)*meter*Math.cos(lat*Math.PI/180),(lat-stop[1])*meter,'花乡桥北 · 下车',true,12,3]
  ]);
  inset.render({streets:1,west:1,north:1});
  new ResizeObserver(inset.resize).observe(transfer);
  const range=el('distance-limit'), desc=el('distance-answer'), caption=el('distance-caption');
  const buttons=[...el('distance-kind').querySelectorAll('button')];
  const clamp=t=>Math.min(1,Math.max(0,t));
  const ease=t=>(t=clamp(t),t*t*(3-2*t));
  const NS='http://www.w3.org/2000/svg';
  function svg(name,props,content=''){
    const n=document.createElementNS(NS,name);
    for(const [k,v] of Object.entries(props))n.setAttribute(k,v);
    n.textContent=content;
    diagram.append(n);
    return n;
  }
  // Same horizontal scale, stable rows. The last bin includes all journeys over 2 km.
  const x=d=>36+(d>2000?548:d/2000*511);
  for (const tick of [0,500,1000,1500,2000]) {
    svg('line',{x1:x(tick),x2:x(tick),y1:56,y2:309,class:'track'});
    svg('text',{x:x(tick),y:338,'text-anchor':'middle',class:'axis-label'},tick===2000?'2,000':tick.toLocaleString('zh-CN'));
  }
  svg('text',{x:x(2001),y:357,'text-anchor':'middle',class:'axis-label'},'超 2,000 米');
  const guide=svg('line',{class:'guide',y1:39,y2:313});
  const label=svg('text',{y:24,class:'label','text-anchor':'middle'});
  const sorted=all.slice().sort((a,b)=>a.straightM-b.straightM);
  // Reuse a lane only when both end positions will be visible. Assign
  // crowded pairs first, including the overflow column at the right edge.
  const lanes=Array.from({length:16},()=>[]);
  const laneOf=new Map();
  const clearance=(a,b)=>Math.min(Math.abs(x(a.straightM)-x(b.straightM)),Math.abs(x(a.walkM)-x(b.walkM)));
  const countNear=a=>sorted.filter(b=>clearance(a,b)<15).length;
  const priority=sorted.map(row=>({row,n:countNear(row)})).sort((a,b)=>b.n-a.n);
  priority.forEach(({row},i)=>{
    const score=lane=>Math.min(36,...lane.map(b=>clearance(row,b)))-lane.length*1.5;
    const slot=lanes.reduce((best,_,k)=>{
      const j=(i*7+k)%lanes.length;
      return score(lanes[j])>score(lanes[best])?j:best;
    },(i*7)%lanes.length);
    lanes[slot].push(row);laneOf.set(row,slot);
  });
  const dots=sorted.map((row,i)=>{
    const y=64+laneOf.get(row)*16;
    const group=svg('g',{});
    const path=svg('path',{fill:'none','stroke-width':1.3});
    const dot=svg('circle',{cy:y,r:row===tiantan?7.4:5.6,stroke:'#231d22','stroke-width':1.5});
    group.append(path,dot);
    const name=window.CAMPUS_NAMES[row.id];
    dot.addEventListener('mouseenter',()=>{
      caption.textContent=name+'　直线 '+Math.round(row.straightM)+' 米'+(comparing?' → 步行 '+row.walkM+' 米':'');
    });
    dot.addEventListener('mouseleave',summary);
    return {row,dot,path,i,y};
  });
  let reduced=false, beat=-1, comparing=false, progress=0, frame=0, size='', last=-1;
  const inside=n=>n<=Number(range.value);
  function summary(){
    const a=all.filter(c=>inside(c.straightM)).length;
    const b=all.filter(c=>inside(c.walkM)).length;
    const distance=range.value==='1000'?'1 公里':Number(range.value).toLocaleString('zh-CN')+' 米';
    el('distance-readout').textContent=distance;
    label.textContent=distance;
    desc.innerHTML='按直线算，65 个院区中有 <b>'+a+'</b> 个在 '+distance+'内。<br>沿街走，只有 <b>'+b+'</b> 个。';
    caption.innerHTML=comparing
      ? '<b>'+(a-b)+' 个院区</b>直线距离在上限内，步行距离却超出上限。'
      : '按直线算，65 个院区中有 <b>'+a+' 个</b>离地铁口不超过 '+distance+'。';
    el('distance-guide').textContent=comparing
      ? '每个点代表一个院区。切换两种距离，看看橙色的点怎样越过虚线。'
      : '每个点代表一个院区。点越靠右，所选地铁口离院门越远。';
    diagram.setAttribute('aria-label','距离上限 '+distance+'，直线以内 '+a+' 个'+(comparing?'，步行以内 '+b+' 个':'')+'。');
  }
  function paint(p){
    progress=p;
    const gx=x(+range.value);
    label.setAttribute('x',gx);
    guide.setAttribute('x1',gx); guide.setAttribute('x2',gx);
    for(const {row,dot,path,i,y} of dots) {
      const a=x(row.straightM),b=x(row.walkM);
      const cross=comparing&&inside(row.straightM)&&!inside(row.walkM);
      const f=reduced?p:ease((p-(i%8)*.035)/.755);
      const cx=a+(b-a)*f;
      dot.setAttribute('cx',cx);
      dot.setAttribute('fill',cross?'#ff866d':inside(row.straightM)?'#fff0df':'#897976');
      path.setAttribute('d','M'+a+','+y+' H'+cx);
      path.setAttribute('stroke',cross?'#ff866d8a':'transparent');
    }
  }
  range.oninput=()=>{summary();paint(progress)};
  function showDistance(i,animate){
    cancelAnimationFrame(frame);
    comparing=beat>=1 || i===1;
    el('walk-story').classList.toggle('comparing',comparing);
    range.disabled=!comparing;
    buttons.forEach((button,index)=>button.setAttribute('aria-pressed',index===i));
    summary();
    if(!animate || progress===i){paint(i);return;}
    const start=progress,now=performance.now();
    function tick(t){
      const f=(document.hidden||reduced)?1:clamp((t-now)/700);
      paint(start+(i-start)*f);
      if(f<1)frame=requestAnimationFrame(tick);
    }
    tick(now);
  }
  buttons.forEach((button,i)=>button.onclick=()=>showDistance(i,true));
  showDistance(0,false);
  window.walkIllustration=(step,m,active)=>{
    const dimensions=canvas.clientWidth+'x'+canvas.clientHeight+'@'+devicePixelRatio;
    const resized=size!==dimensions;
    if(resized){size=dimensions;route.resize();}
    reduced=m;
    // Scroll and the two buttons share a single tween. Keep a manual choice
    // until the reader crosses into another shot.
    if(active!==beat){
      const previous=beat;
      beat=active;
      showDistance(beat>=1?1:0,beat===0 || (beat===1 && previous<1));
    }
    // Keep map reveal and both legs of the walk tied to the same scroll position.
    const s=Math.max(0,step-1);
    const phase=clamp((s-1)/1.5)*1.5;
    const mapCredit=el('walk-credit'), hideCredit=s<.8;
    if(mapCredit.hidden!==hideCredit)mapCredit.hidden=hideCredit;
    if(resized||last!==phase){
      route.render({
        streets:ease((phase-.07)/.71),
        west:ease((phase-.56)/.44),
        north:ease((phase-1)/.50)
      });
      last=phase;
    }
    const focus=m?0:ease((s-.12)/.36);
    for(const {row,dot,path} of dots){
      dot.style.opacity=row===tiantan?1:1-.9*focus;
      path.style.opacity=1-focus;
      if(row===tiantan){
        dot.setAttribute('r',7.4+6*focus);
        dot.setAttribute('stroke',focus>.2?'#fff0df':'#231d22');
      }
    }
  };
})();
