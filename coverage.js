(() => {
  'use strict';
  const section=document.getElementById('coverage');
  const data=window.WALK_COVERAGE, art=window.coverageArt;
  if(!section||!data||!art)return;
  const {stats,sites}=data;
  const gapCount=new Set(window.CAMPUS_PAIRS.filter(p=>p.gapM>=100).map(p=>p.id)).size;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=v=>Math.max(0,Math.min(1,v));
  const smooth=(a,b,p)=>{const x=clamp((p-a)/(b-a));return x*x*(3-2*x);};
  const people=n=>Math.round(n).toLocaleString('zh-CN');
  const wan=item=>(item.population/10000).toFixed(2);
  const credit='<a href="https://doi.org/10.5258/SOTON/WP00839" target="_blank" rel="noopener noreferrer">WorldPop</a>、<a href="https://openrouteservice.org/" target="_blank" rel="noopener noreferrer">openrouteservice</a>、© OpenStreetMap 贡献者';
  const side=label=>'<figure class="pop-site"><div class="pop-picker"><span aria-hidden="true"></span><select aria-label="'+label+'院区，按覆盖人口从高到低排列"></select></div>'+
    '<canvas role="img"></canvas><figcaption aria-live="polite"></figcaption></figure>';
  section.innerHTML=`
    <div class="pop-stage">
      <div class="pop-world">
        <div class="pop-words">
          <div>
            <p>看完病后，这两位患者还得从医院门口走约 <span style="white-space:nowrap">300 米</span>，才能坐上回程的 1 路公交车。</p>
            <p class="return-gap">65 个院区里，有 <b>${gapCount} 个院区</b>至少有一对同名公交站，坐同一路车，方向一换，走到院门就相差 <b>100 米以上</b>。</p>
            <h2 id="coverage-title">那么在北京，有多少人可以免去乘车的麻烦，直接从家里走到医院去？</h2>
            <p>我们选取了北京 65 个三甲医院院区，根据周边的步行路网，估算有多少人从家出发，15 分钟内就能走到其中一个院区。</p>
          </div>
          <div class="pop-result">
            <p>约有 ${wan(stats.covered)} 万人从家出发，步行 15 分钟就能到达至少一个样本院区，约占全市人口的</p>
            <p class="pop-big">${stats.covered.share_pct.toFixed(2)}%</p>
            <p>近 <b>90%</b> 的居民住在这 65 个步行圈之外。</p>
            <p>在这 65 个院区中，协和医院西单院区的步行圈覆盖人口最多，地坛医院顺义院区最少。</p>
          </div>
        </div>
        <figure class="pop-atlas"><canvas role="img" aria-label="北京人口分布与 65 个院区的步行覆盖地图"></canvas>
          <figcaption><span>亮度表示居住人口密度，橙点代表 65 个样本院区</span><span>橙色为 15 分钟步行范围</span></figcaption>
        </figure>
      </div>
      <div class="pop-duet" inert>
        <div class="pop-compare">
          <h2>同样步行 15 分钟，医院周边住着多少人？</h2>
          <div class="pop-sites">${side('左侧')}${side('右侧')}</div>
          <p class="pop-key">橙色区域为 15 分钟步行范围，格子越亮，居住人口越多。</p>
          <p class="pop-gap" aria-live="polite">两个院区的步行覆盖人口相差 <strong></strong> 人。</p>
        </div>
      </div>
      <p class="source-line">数据来源：北京市交通委、高德地图、${credit}</p>
    </div>`;
  const find=s=>section.querySelector(s);
  const stage=find('.pop-stage');
  window.attachStoryTrack(stage);
  const map=find('.pop-atlas canvas');
  const duet=find('.pop-duet');
  const panels=[...section.querySelectorAll('.pop-site')];

  const source=find('.source-line');
  const wordsLayer=find('.pop-words');
  const words=[...section.querySelectorAll('.pop-words>div')];
  const legends=[...section.querySelectorAll('.pop-atlas figcaption span')];
  const active=[sites[0],sites[sites.length-1]];
  function updateSite(i,animate=false) {
    const site=active[i],figure=panels[i];
    const c=figure.querySelector('canvas');
    c.setAttribute('aria-label',site.name+' 15 分钟步行可达范围');
    art.drawDetail(c,site.id);
    figure.querySelector('.pop-picker span').textContent=site.name.replace(' · ',' ·\n');
    const label=site.rank===1?'覆盖最多':site.rank===sites.length?'覆盖最少':'第 '+site.rank+' 位';
    figure.querySelector('figcaption').innerHTML=
      '<div><strong>'+people(site.pop)+'</strong> 人</div>'+site.district+' · '+label;
    find('.pop-gap strong').textContent=people(Math.abs(active[0].pop-active[1].pop));
    if(animate&&!document.hidden&&!motion.matches&&c.animate){
      c.getAnimations().forEach(a=>a.cancel());
      c.animate([{opacity:.42,transform:'scale(.978)'},{opacity:1,transform:'none'}],{duration:420,easing:'cubic-bezier(.18,.8,.24,1)'});
    }
  }
  for (const [i,figure] of panels.entries()) {
    const menu=figure.querySelector('select');
    for (const s of sites) menu.add(new Option(s.name,s.id));
    menu.value=active[i].id;
    menu.addEventListener('change',()=>{
      active[i]=sites.find(s=>s.id===menu.value);
      updateSite(i,true);
    });
  }

  let previous='',pairReady=false,caption=-1;
  function render(progress,reduced,approach) {
    const p=reduced?Math.round(progress*2)/2:progress;
    const zoom=smooth(.075,.36,p);
    const reveal=smooth(.60,.81,p);
    const pose=[zoom,reveal,approach].map(n=>n.toFixed(4)).join('/');
    source.style.opacity=.72;
    if(pose===previous)return;
    previous=pose;
    const current=zoom>.5?1:0;
    if(current!==caption){
      caption=current;
      for(let i=0;i<words.length;i++){
        for(const node of [words[i],legends[i]]){
          node.classList.toggle('current',i===current);
          node.classList.toggle('past',i<current);
          node.setAttribute('aria-hidden',i!==current);
        }
      }
    }
    if(reveal<1)art.drawCity(map,zoom,0,approach);
    if(!pairReady){updateSite(0);updateSite(1);pairReady=true;}
    duet.style.visibility=reveal?'visible':'hidden';
    duet.style.clipPath=reveal>=1?'none':'circle('+(100*reveal)+'% at 63% 49%)';
    duet.inert=reveal<.98;
    find('.pop-world').setAttribute('aria-hidden',reveal>.5);
  }
  // Keep the illustrated street opaque as it contracts onto the 301 marker.
  const street=document.getElementById('return-art');
  const lens=document.createElement('canvas');
  lens.setAttribute('aria-hidden','true');
  lens.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
  stage.append(lens);
  function pullOut(enter){
    lens.hidden=enter>=.8;
    if(lens.hidden)return;
    const w=stage.clientWidth,h=stage.clientHeight;
    if(lens.width!==w||lens.height!==h){lens.width=w;lens.height=h;}
    const g=lens.getContext('2d');
    const p=smooth(0,.8,enter), k=Math.pow(.001,p);
    const box=map.getBoundingClientRect(), frame=stage.getBoundingClientRect();
    const x=box.left-frame.left+box.width*map.dataset.ax;
    const y=box.top-frame.top+box.height*map.dataset.ay;
    g.clearRect(0,0,w,h);
    g.save();
    g.translate((x-.8*w)*(1-k),(y-.79*h)*(1-k));
    g.translate(.8*w,.79*h);
    g.scale(k,k);
    g.translate(-.8*w,-.79*h);
    // Continue the two roads and pixel rooftops beyond the original camera.
    const rect=(x,y,a,b,color)=>{g.fillStyle=color;g.fillRect(x*w,y*h,a*w,b*h);};
    for(let i=-16;i<=16;i++)for(let j=-15;j<=15;j++){
      const d=Math.hypot(i,j*.66);
      if(d>10+Math.sin(i*4+j*3)*1.6)continue;
      const a=.34+i*.31,b=.425+j*.42;
      const seed=Math.abs(Math.sin(i*31+j*57));
      const size=1-.88*smooth(2,10,d+seed*1.5);
      rect(a-.001,b-.001,.313,.423,'#1b1921');
      g.save();
      g.translate((a+.155)*w,(b+.21)*h);
      g.scale(size,size);
      g.translate(-(a+.155)*w,-(b+.21)*h);
      const rows=seed>.72?2:1, cols=seed<.45?2:1;
      for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
        const left=a+.012+c*.29/cols,top=b+.02+r*.39/rows;
        const width=.29/cols-.024,height=.39/rows-.04;
        rect(left,top,width,height,seed>.88?'#263336':'#382a39');
        rect(left+.006,top+.01,width-.012,height*.72,seed>.88?'#354644':seed>.5?'#553749':'#493448');
        rect(left+.012,top+.02,width-.024,.009,'#9a6259');
        for(let n=0;n<6/cols;n++)rect(left+.014+n*.04,top+height*.84,.016,.023,(i+j+n)%3?'#825056':'#efad78');
      }
      g.restore();
    }
    rect(-5,.347,10,.157,'#352e40');
    rect(-5,.421,10,.008,'#de9069');
    rect(.276,-6,.128,12,'#453746');
    rect(.339,-6,.003,12,'#cd886c');
    g.imageSmoothingEnabled=k<.36;
    g.drawImage(street,0,0,w,h);
    g.restore();
  }
  let raf=0;
  function tick() {
    raf=0;
    const rect=section.getBoundingClientRect();
    if(rect.bottom<=0||rect.top>=innerHeight){
      stage.style.clipPath=''; // Restore the track's closed state on reverse scroll.
      return;
    }
    const h=stage.offsetHeight;
    const enter=motion.matches?1:clamp(1-rect.top/h);
    const travel=-rect.top/h;
    const settle=smooth(.74,1,enter);
    stage.style.clipPath='none';
    stage.style.opacity=enter>0?1:0;
    stage.style.setProperty('--city-ink',smooth(.50,1,settle));

    stage.style.setProperty('--spread',1-settle);
    stage.style.pointerEvents=enter<.66?'none':'auto';
    wordsLayer.inert=settle<.55;
    stage.classList.toggle('show-gap',travel>=.25);
    stage.classList.toggle('show-question',travel>=.85);
    render(clamp((travel-1.3)/Math.max(1,rect.height/h-2.3)),motion.matches,1-smooth(.18,.69,enter));
    if(enter<.58)source.style.opacity=0;
    pullOut(clamp(enter/.8));
  }
  function schedule(){
    if(document.hidden){cancelAnimationFrame(raf);tick();}
    else if(!raf)raf=requestAnimationFrame(tick);
  }
  function resize(){previous='';pairReady=false;schedule();}
  const warmCity=()=>{
    if(document.hidden)return;
    const prep=()=>{
      art.prepare();
      if(!pairReady){updateSite(0);updateSite(1);pairReady=true;}
    };
    if(window.requestIdleCallback)requestIdleCallback(prep,{timeout:2200});
    else setTimeout(prep,280);
  };
  addEventListener('beijingbase',()=>{art.invalidateBase();resize();warmCity();});
  if(window.BeijingBase?.ready)warmCity();
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',resize);
  addEventListener('pageshow',resize);
  document.addEventListener('visibilitychange',resize);
  motion.addEventListener?.('change',resize);
  if('ResizeObserver' in window)new ResizeObserver(resize).observe(stage);
  if('IntersectionObserver' in window){
    const warm=new IntersectionObserver(entries=>{
      if(!entries[0].isIntersecting)return;
      art.prepare();warm.disconnect();
    },{rootMargin:'100% 0px'});
    warm.observe(section);
  }
  schedule();
})();
