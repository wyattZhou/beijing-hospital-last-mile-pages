(() => {
  'use strict';
  const id = name => document.getElementById(name);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const overlays = matchMedia('(min-width:741px) and (prefers-reduced-motion:no-preference)');
  const clamp = x => Math.min(1, Math.max(0,x));
  const smooth = x => (x=clamp(x), x*x*(3-2*x));
  window.storyTrip = {id:'BJ-049', day:'weekday', time:'08:30', station:'北京西站', mode:'metro'};

  // Give the sticky frame its own lead-in. The compositor pins it during the
  // wipe instead of correcting the scroll offset from a later JS frame.
  function attachTrack(still){
    const track=document.createElement('div');
    track.className='stage-track';
    still.before(track);
    track.append(still);
  }
  window.attachStoryTrack=attachTrack;
  // Sticky scenes take their timing from actual layout, not the number of wheel events.
  const reels = [...document.querySelectorAll('.reel')].map(node => {
    const frames = [...node.querySelectorAll('.frame')].flatMap(f=>Array(Number(f.dataset.steps || 1)).fill(f));
    const still = node.firstElementChild;
    const staged=['walk-story','last-walk','ending'].includes(node.id);
    if(staged)attachTrack(still);
    node.style.setProperty('--steps',frames.length-1);
    return {node,still,frames,staged,canvas:node.querySelector('.street'),p:0,active:-1,
            carry:node.classList.contains('carry'),credit:still.querySelector('.source-line')};
  });
  const [intro] = reels;
  // Cover, six lines, overhead route, then the city map.
  const beats=8;
  intro.node.style.setProperty('--steps',beats);
  function span(r) {
    return Math.max(1, r.node.offsetHeight - (r.carry&&(overlays.matches||r===intro&&!motion.matches)?2:1)*r.still.clientHeight);
  }
  const frameY = (r,index) => r.node.getBoundingClientRect().top+scrollY+
    span(r)*index/(r===intro?beats-1:Math.max(1,r.frames.length-1));
  function go(name, {history:record=true,focus=true,instant=false,crossingBeat}={}) {
    const target=id(name);
    if(!target) return false;
    cancelMove();
    const r = reels.find(r=>r.frames.includes(target));
    if(target.matches('details')) target.open=true;
    // Walking a selected route returns to the same step within its frame.
    const resume=r?.node.id==='crossings' && r.frames[crossingBeat]===target;
    const top=r?frameY(r,resume?crossingBeat:r.frames.indexOf(target)):target.getBoundingClientRect().top+scrollY;
    if(record && location.hash!=='#'+name) history.pushState(null,'','#'+name);
    if(focus && !r) {
      if(!target.hasAttribute('tabindex'))target.tabIndex=-1;
      target.focus({preventScroll:true});
    }
    window.scrollTo({top,behavior:instant||motion.matches?'instant':'smooth'});
    document.dispatchEvent(new CustomEvent('story:change',{detail:{id:name}}));
    schedule();
    return true;
  }
  window.CampusStory={go,refresh:schedule};
  document.addEventListener('click',e=>{
    const link=e.target.closest('a[href^="#"]');
    if(link && !e.defaultPrevented && !e.metaKey && !e.shiftKey && !e.ctrlKey && go(link.hash.slice(1))) e.preventDefault();
  });
  document.querySelectorAll('a[href^="http"]').forEach(a=>{a.target='_blank'; a.rel='noopener noreferrer';});
  const dialogue=[
    ['301 医院门口 · 戴眼镜的患者','瞧，对面就是五棵松桥东。咱们刚才坐 1 路，就在那儿下的车。'],
    ['围红围巾的患者','医院门口这站也叫五棵松桥东。回去就在这儿等吧！'],
    ['围红围巾的患者','337、370、624、专 127……'],
    ['戴眼镜的患者','咦？站名一样，怎么没有 1 路？'],
    ['围红围巾的患者','您好，打听一下，往东去的 1 路在哪儿坐啊？'],
    ['路人','您得往西走，过了桥底下那个路口，到五棵松桥西站坐。'],
    ['返程路线示意','']
  ];
  const scene=id('returning');
  let lastPose='';
  function returnAt(progress){
    const p=motion.matches?Math.round(progress):progress;
    const walk=clamp(p-1)+clamp(p-3);
    const lift=clamp(p-5);
    const index=Math.round(p);
    const moving=walk%1!==0||lift>0;
    const pose=[index,walk,lift].join('/');
    if(lastPose===pose)return;
    lastPose=pose;
    const [who,line]=dialogue[index];
    const bubble=id('line-text');
    bubble.classList.toggle('travelling',moving);
    scene.dataset.line=index;
    scene.querySelector('.overlook').setAttribute('aria-hidden',lift<.8);
    id('voice').textContent=moving?'':who;
    bubble.textContent=moving?'':line;
    window.returnScene?.(index,walk,lift);
  }
  returnAt(0);
  // Include every scene, even when two adjacent sections share a sticky screen.
  // Read current geometry: expanding the sources or route planner can move later stops.
  const chapters=[...document.querySelectorAll('#main > section:not(#top)')];
  // Safari rounds scroll positions at different page zoom levels.
  const tolerance=5;
  function nextStop(y,dir){
    const stops=[];
    const bottom=document.documentElement.scrollHeight-innerHeight;
    for(const node of chapters){
      const rect=node.getBoundingClientRect();
      if(!rect.height)continue;
      const top=scrollY+rect.top;
      const r=reels.find(item=>item.node===node);
      if(r){
        const stride=span(r)/Math.max(1,r.frames.length-1);
        r.frames.forEach((_,i)=>stops.push(top+i*stride));
      }else if(node.id==='coverage'){
        // Match coverage.js: return, stop gap, question, city, two campuses.
        const h=node.querySelector('.pop-stage')?.offsetHeight || innerHeight;
        const end=rect.height-h;
        stops.push(top,top+.5*h,top+1.15*h,top+(1.3*h+end)/2,top+end);
      }else{
        stops.push(top);
        // Don't skip text in a tall form or an expanded methods section.
        const extra=rect.height-innerHeight;
        if(extra>8){
          const pages=Math.ceil(extra/(.9*innerHeight));
          for(let i=1;i<=pages;i++)stops.push(top+extra*i/pages);
        }
      }
    }
    if(dir<0)stops.reverse();
    const next=stops.find(stop=>(stop-y)*dir>tolerance);
    return next===undefined ? undefined : Math.min(bottom,next);
  }
  // Keep the opening's original shot durations and animation curves.
  const durations=[0,600,180,3500,180,2650,180,4900,4750];
  const cityY=()=>id('coverage').getBoundingClientRect().top+scrollY;
  const stopY=n=>n===beats?cityY():frameY(intro,n);
  let animation=0,opening=false,queued=0,settle=0;
  function cancelMove(){
    clearTimeout(settle);
    cancelAnimationFrame(animation);
    animation=queued=0;
    opening=false;
  }
  function inOpening(dir){
    const gap=cityY()-scrollY;
    return opening||gap>tolerance||(dir<0&&gap>=-tolerance);
  }
  function move(target,shot=0){
    const from=scrollY,start=performance.now();
    const distance=Math.abs(target()-from);
    const duration=motion.matches?0:shot?durations[shot]:Math.min(760,330+360*distance/innerHeight);
    opening=!!shot;
    function play(now){
      const t=duration&&!document.hidden?clamp((now-start)/duration):1;
      const k=shot>1?t:smooth(t);
      window.scrollTo({top:from+(target()-from)*k,behavior:'instant'});
      if(t<1){animation=requestAnimationFrame(play);return;}
      animation=0;
      opening=false;
      // Accept one deliberate follow-up gesture without accumulating momentum.
      if(queued){
        const dir=queued;
        queued=0;
        advance(dir);
      }
    }
    play(start);
  }
  function advance(dir){
    clearTimeout(settle);
    if(animation){queued=dir;return;}
    if(inOpening(dir)){
      let next=dir>0?0:beats;
      while(next>=0&&next<=beats&&(stopY(next)-scrollY)*dir<=tolerance)next+=dir;
      if(next>=0&&next<=beats)move(()=>stopY(next),dir>0?next:next+1);
      return;
    }
    const target=nextStop(scrollY,dir);
    if(target!==undefined)move(()=>target);
  }
  const controls='input,select,textarea,[contenteditable],.leaflet-container,.maplibregl-map,#campus-list,.trip-list,#trip-layers';
  let lastWheel=-Infinity,consumed=false,delta=0,origin=0;
  addEventListener('wheel',e=>{
    clearTimeout(settle);
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
    const now=performance.now(),dir=Math.sign(e.deltaY);
    const dy=e.deltaY*(e.deltaMode===1?40:e.deltaMode===2?innerHeight:1);
    if(now-lastWheel>160||delta*dir<0){
      consumed=false;delta=0;origin=scrollY;
    }
    lastWheel=now;
    delta+=dy;
    if(consumed||inOpening(dir)){
      e.preventDefault();
      if(!consumed&&Math.abs(delta)>=12){consumed=true;advance(dir);}
      return;
    }
    // Leave wheel and trackpad movement native. After a short flick, complete
    // only the unfinished step. Never reverse or extend a longer free scroll.
    if(animation)cancelMove();
    if(e.deltaY<0&&scrollY+dy<cityY()){
      e.preventDefault();
      window.scrollTo({top:cityY(),behavior:'instant'});
      consumed=true;
      return;
    }
    if(!overlays.matches||Math.abs(delta)<12||e.target.closest(controls))return;
    settle=setTimeout(()=>{
      const target=nextStop(origin,dir);
      if(target!==undefined&&(scrollY-origin)*dir>1&&(target-scrollY)*dir>tolerance)move(()=>target);
    },140);
  },{passive:false});
  const interrupt=()=>{if(!opening)cancelMove();};
  addEventListener('pointerdown',interrupt,{passive:true});
  addEventListener('resize',interrupt);
  let touchStart=null,swiped=false;
  addEventListener('touchstart',e=>{
    touchStart=e.touches.length===1?e.touches[0].clientY:null;
    swiped=false;
  },{passive:true});
  addEventListener('touchmove',e=>{
    if(touchStart===null||e.touches.length!==1)return;
    const dy=touchStart-e.touches[0].clientY;
    if(!swiped&&!inOpening(Math.sign(dy)))return;
    if(e.cancelable)e.preventDefault();
    if(!swiped&&Math.abs(dy)>36){swiped=true;advance(Math.sign(dy));}
  },{passive:false});
  let raf=0,art=0,lastTime=0;
  function streetFrame(r,t) {
    window.drawStreetArt(r.canvas,r.node.id==='window-story'?'window':'stop',
      r.node.id==='ending'?1-r.p:r.p,t);
    r.dirty=false;
  }
  function paintStreet(now){
    art=0;
    if(document.hidden||typeof window.drawStreetArt!=='function')return;
    let running=false;
    for(const r of reels){
      if(!r.canvas||!r.visible||r.occluded)continue;
      if(now-lastTime>32||motion.matches||r.dirty) {
        streetFrame(r,motion.matches?0:now/1000);
      }
      running=true;
    }
    if(now-lastTime>32)lastTime=now;
    if(running&&!motion.matches)art=requestAnimationFrame(paintStreet);
  }
  function countTo(r,target,from,to,decimals=0){
    cancelAnimationFrame(r.counter);
    const start=performance.now();
    const update=t=>{
      const f=(motion.matches||document.hidden)?1:smooth((t-start)/590);
      target.textContent=(from+f*(to-from)).toFixed(decimals);
      if(f<1)r.counter=requestAnimationFrame(update);
    };
    update(start);
  }
  function activate(r,next){
    const {node,frames,credit}=r;
    const prev=r.active;
    if(prev===next)return;
    node.dataset.direction=prev>next?'up':'down';
    node.dataset.beat=next;
    for(const [i,f] of frames.entries()){
      if(i!==frames.indexOf(f))continue;
      const shown=f===frames[next] || (node.id==='green' && i===1 && next===2);
      f.inert=!shown;
      f.classList.toggle('is-on',shown);
    }
    node.querySelectorAll("[data-reveal]").forEach(p=>p.classList.toggle("revealed",next>=Number(p.dataset.reveal)));
    if(node===intro.node) {
      node.querySelector('.pull').inert=next!==0;

      credit.inert=next===0;

    }
    if(node.id==='window-story') {
      const a=credit.firstElementChild;
      a.textContent=next===0?'北京日报客户端':'北京号';
      a.href=next===0?'https://peking.bjd.com.cn/content/s68fb157ee4b02424b0c1fb47.html?innerId=1':'https://xinwen.bjd.com.cn/content/s69142f55d5de1e43099a766d.html';
    }
    if(node.id==='green')credit.hidden=next===3;
    if(node.id==='walk-story')node.querySelector('.distance-diagram').inert=next>1;
    if(node.id==='crossings'){
      id('lift-credit').hidden=frames[next].id!=='lift-and-stairs';
      id('osm-credit').hidden=!['at-the-light','crossing-count'].includes(frames[next].id);
      credit.hidden=next===0;
    }
    if(node.id==='green'&&next===1&&prev===0)countTo(r,id('green-number'),0,76.5,1);
    r.active=next;
    if(prev>=0&&frames[prev]!==frames[next]&&r.visible&&!document.hidden&&!motion.matches&&credit?.animate){
      credit.getAnimations().forEach(a=>a.cancel());
      credit.animate([{opacity:.2},{opacity:.76}],{duration:500,easing:'ease-out'});
    }
  }
  function refresh(){
    raf=0;
    const boxes=reels.map(r=>({box:r.node.getBoundingClientRect(),height:r.still.clientHeight,span:span(r)}));
    for(const [index,r] of reels.entries()){
      const {node,frames,still}=r;
      const {box,height,span:duration}=boxes[index];
      const visible=box.top < innerHeight && box.bottom > 0;
      if(!visible && r.visible===false) continue;
      const limit=frames.length-1;
      const isEnter=visible&&!r.visible;
      r.visible=visible;
      let step=clamp(-box.top/duration)*limit;
      if(r===intro){
        const raw=step*(beats-1);
        const timeline=Math.abs(raw-Math.round(raw))*duration/(beats-1)<=tolerance?Math.round(raw):raw;
        returnAt(Math.max(0,timeline-1));
        step=Math.min(1,timeline);
      }
      if(motion.matches) step=Math.round(step);
      const entering=clamp(1-box.top/height);
      const leaving=r.carry&&overlays.matches?clamp((-box.top-duration)/height):clamp(1-box.bottom/height);
      r.p=limit?step/limit:0;
      r.occluded=leaving>=.999;
      r.dirty=isEnter||motion.matches;
      // A few pixels of trackpad rebound should not restart the caption.
      const hold = r.active>=0 && !motion.matches && Math.abs(step-r.active)<.535;
      activate(r,hold?r.active:Math.round(step));
      if(!visible){
        still.classList.remove('wiping');
        still.style.clipPath='';
        continue;
      }
      if(r.canvas && (isEnter || document.hidden || motion.matches) && window.drawStreetArt){
        streetFrame(r,motion.matches?0:performance.now()/1000);
      }
      const final=node.id==='walk-story'?1-smooth((step-1.36)/.59):node===intro.node ? 0
                                  : smooth((step-limit+.74)/.67);
      // Leave the text column clear while an edge sweeps over it.
      const masked=overlays.matches;
      const incoming=masked && r.staged;
      // Dissolve from the trip grid into the distance question and plot together.
      // A moving clip would slice through columns of people mid-scroll.
      const dissolve=incoming && node.id==='walk-story';
      const inkIn=!incoming ? 1 : dissolve ? smooth((entering-.39)/.17) : smooth((entering-.71)/.23);
      const fadeStart=node.id==='green' ? .25 : .19;
      const inkOut=masked && r.carry?1-smooth((leaving-fadeStart)/.23):1;
      node.style.setProperty('--ink-alpha',(inkIn*inkOut).toFixed(3));
      node.style.setProperty('--final',final.toFixed(4));
      if(node.id==='walk-story'){
        still.style.opacity=dissolve?smooth((entering-.24)/.52):'';
        const plotOut=masked?1-smooth((leaving-.02)/.17):1;
        node.style.setProperty('--plot-out',plotOut.toFixed(3));
      }
      node.style.setProperty('--intro',(1-smooth(step/.42)).toFixed(4));
      node.style.setProperty('--out',motion.matches?0:leaving.toFixed(4));
      node.style.setProperty('--credit',motion.matches?1:Math.min(smooth(entering*2),1-smooth(leaving*2)).toFixed(3));
      // The next full scene physically enters through the side of the bus window.
      if(r.staged){
        const wipe=incoming && !dissolve && entering<1;
        const circle=node.id==='last-walk';
        still.classList.toggle('wiping',wipe);
        if(wipe){
          const reveal=smooth(entering);
          const edge=circle?118*reveal:100-124*reveal;
          still.style.setProperty('--wipe-edge',edge.toFixed(2)+'%');
          still.style.clipPath=circle?'circle('+(135*reveal)+'% at 69% 50%)':
            'inset(0 0 0 '+Math.max(0,edge)+'%)';
        }else still.style.clipPath='none';
        if(circle)still.style.setProperty('--arrive',wipe?smooth((entering-.39)/.24):1);
      }
      if(node.id==='crossings')window.drawCurb?.(step,entering,r.active,motion.matches);
      if(node.id==='walk-story')window.walkIllustration?.(step,motion.matches,r.active);
      if(node.id==='green')window.sceneArt?.crowd(step,masked?leaving:0);
    }
    if(!art&&!document.hidden&&!motion.matches)art=requestAnimationFrame(paintStreet);
  }
  // WebKit can suspend animation frames for an obscured window. Keep a
  // correctly composed still available on first paint and when returning.
  function schedule(){
    if(document.hidden){cancelAnimationFrame(raf);refresh();}
    else if(!raf)raf=requestAnimationFrame(refresh);
  }
  function resume(){
    document.documentElement.classList.toggle('suspended',document.hidden);
    cancelAnimationFrame(raf);cancelAnimationFrame(art);art=0;
    refresh();
  }
  addEventListener('resize',schedule);
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',resume);
  motion.addEventListener?.('change',schedule);
  document.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing||e.defaultPrevented||e.target.closest(controls))return;
    if(e.key===' '&&e.target.closest('button,summary,a'))return;
    const horizontal=intro.active===1&&scrollY<=cityY()+tolerance;
    const dir=horizontal&&e.key==='ArrowRight'?1:horizontal&&e.key==='ArrowLeft'?-1:['ArrowDown','PageDown',' '].includes(e.key)?1:['ArrowUp','PageUp'].includes(e.key)?-1:0;
    if(!dir)return;
    e.preventDefault();
    if(!e.repeat)advance(dir);
  });
  resume();
  document.addEventListener('DOMContentLoaded',resume);
  addEventListener('hashchange',()=>{
    const fragment=location.hash.slice(1);
    if(reels.some(r=>r.frames.some(f=>f.id===fragment)))go(fragment,{history:false,instant:true});
  });
  addEventListener('load',()=>{
    if(location.hash && reels.some(r=>r.frames.some(f=>f.id===location.hash.slice(1))))go(location.hash.slice(1),{history:false,instant:true});
    schedule();
  });
})();
