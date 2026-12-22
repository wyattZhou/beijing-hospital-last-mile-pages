(() => {
  'use strict';
  const id=name=>document.getElementById(name);
  const chapter=id('crossings'), chart=id('road-stripes');
  const formats=[
    {key:'ground',kind:'crosswalk',label:'地面过街'},
    {key:'bridge',kind:'footbridge',label:'人行天桥'},
    {key:'tunnel',kind:'underpass',label:'地下过街'}
  ];
  const campuses=new Map(window.CAMPUS_DATA.campuses.map(c=>[c.id,c]));
  const rows=window.CROSSING_ROUTES.map((survey,index)=>{
    const base=campuses.get(survey.id);
    const route=survey.idx?base.otherExits[survey.idx-1]:base;
    const exit=window.WALK_BARRIERS[base.id].exits.find(e=>e.id===survey.poi);
    const modes=formats.filter(m=>survey[m.key]);
    const hospital=window.CAMPUS_NAMES[base.id].replace(/^(首都医科大学附属|中国医学科学院)/,'').replace(/ 本部$/,'');
    const from=base.station+' '+route.exit;
    return {survey,index,base,route,modes,from,hospital,events:exit.events,
      mask:formats.reduce((n,m,i)=>n+(survey[m.key]?1<<i:0),0)};
  });
  const shortest=rows.reduce((a,b)=>a.route.walkM<b.route.walkM?a:b);
  const sample=(idx)=>rows.find(r=>r.base.id==='BJ-005' && r.survey.idx===idx);
  const examples=[shortest,sample(3),sample(0)];
  id('short-meters').textContent=shortest.route.walkM;
  id('curb-meters').textContent=shortest.route.walkM-shortest.survey.points[0].meters;
  id('curb-total').textContent=rows.length;
  id('cross-count').textContent=rows.filter(r=>r.mask).length;
  id('multi-count').textContent=rows.filter(r=>r.modes.length>1).length;
  const heroButton=id('at-the-light').querySelector('button');
  const walkButton=id('cross-inspector').querySelector('button');
  heroButton.dataset.curbWalk=shortest.index;

  // Use the same north-up projection at both scales. Only paint streets
  // under the route. The working layer used to classify roads stays offline.
  function streets(route,w,h,x,y,k,labels=false){
    const [lng,lat]=route.geoStart;
    const sy=k*6371008.8*Math.PI/180, sx=sy*Math.cos(lat*Math.PI/180);
    return window.BeijingBase?.routeLayer(w,h,([u,v])=>[x+(u-lng)*sx,y+(lat-v)*sy],true,labels);
  }
  const map=id('curb-map'),trace=id('curb-trace');
  const scale=5.9, x0=510, y0=374;
  const path=shortest.route.path.map(([x,y])=>[x0+x*scale,y0+y*scale]);
  trace.setAttribute('d','M'+path.join(' L'));
  const hit=trace.getPointAtLength(trace.getTotalLength()*shortest.survey.points[0].at);
  for(const [name,point] of [['start',path[0]],['finish',path.at(-1)],['point',[hit.x,hit.y]]]){
    id('curb-'+name).setAttribute('transform','translate('+point+')');
  }
  map.style.transformOrigin=hit.x/7+'% '+hit.y/5.1+'%';
  function drawStreets(){
    if(!window.BeijingBase?.ready || map.querySelector('canvas'))return;
    const base=streets(shortest.route,700,510,x0,y0,scale);
    if(base)map.prepend(base);
  }

  // One cell per exit / campus pair. Group by number of crossing modes,
  // then by combination and distance. Keep cells fixed throughout the story.
  const field=id('strip-field'),mini=id('cross-mini');
  const tileOrder=[];
  const modeLabel=(r,m)=>m.key==='tunnel'?(r.survey.metro?'地铁通道过街':'地下通道'):m.label;
  const label=r=>r.modes.map(m=>modeLabel(r,m)).join('、')||'无需过街';
  function swatch(m){
    const dot=document.createElement('i');
    dot.className='ink-'+m.key;
    return dot;
  }
  for(const m of formats){
    const item=document.createElement('span'),count=document.createElement('b');
    count.textContent=rows.filter(r=>r.survey[m.key]).length;
    item.append(swatch(m),m.label,count);
    id('cross-key').append(item);
  }
  const columns=32;
  const emptyCount=rows.filter(r=>!r.mask).length;
  field.style.setProperty('--cols',columns);
  field.style.setProperty('--empty',emptyCount);
  let startLine=0;
  for(const [size,title] of [[1,'一种方式'],[2,'两种方式'],[3,'三种方式'],[0,'无需过街']]){
    const group=document.createElement('div'),head=document.createElement('div'),cells=document.createElement('div');
    group.className='cross-group ways-'+size;
    head.className='cross-heading';
    cells.className='cross-cells';
    const list=rows.filter(r=>r.modes.length===size).sort((a,b)=>a.mask-b.mask||a.route.walkM-b.route.walkM);
    const count=document.createElement('span');
    count.textContent=list.length+' 条';
    head.append(title,count);
    list.forEach((r,i)=>{
      const button=r.button=document.createElement('button');
      button.type='button';
      button.tabIndex=-1;
      button.dataset.row=r.index;
      button.setAttribute('aria-pressed','false');
      button.setAttribute('aria-label',r.from+'到'+r.hospital+'，'+r.route.walkM+' 米，'+label(r));
      const tile=document.createElement('span');
      for(const m of r.modes)tile.append(swatch(m));
      button.append(tile);
      cells.append(button);
      r.column=size===0?columns-emptyCount+i:i%columns;
      r.line=startLine+Math.floor(i/columns);
      tileOrder.push(r);
    });
    if(size===1||size===2)startLine+=Math.ceil(list.length/columns);
    group.append(head,cells);
    field.append(group);
  }

  // Both maps retain every localised crossing and every inferred interval.
  // The film plays one representative ground scene, not one per carriageway.
  const cache=new Map();
  function drawMini(r){
    const w=mini.clientWidth,h=mini.clientHeight;
    if(!w||!h||!window.WalkPixels)return;
    const ratio=Math.min(2,devicePixelRatio||1);
    const key=[r.index,w,h,ratio,window.BeijingBase?.ready].join('/');
    if(cache.has(key)){mini.replaceChildren(cache.get(key));return;}
    const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    g.scale(ratio,ratio);
    const {route}=r;
    const xs=route.path.map(p=>p[0]),ys=route.path.map(p=>p[1]);
    const x=Math.min(...xs),y=Math.min(...ys),dx=Math.max(...xs)-x,dy=Math.max(...ys)-y;
    const k=Math.min(.78*w/Math.max(1,dx),.75*h/Math.max(1,dy));
    const ox=(w-dx*k)/2-x*k,oy=(h-dy*k)/2-y*k;
    const base=streets(route,w,h,ox,oy,k,true);
    if(base)g.drawImage(base,0,0,w,h);
    const pts=route.path.map(([u,v])=>[ox+u*k,oy+v*k]);
    const lengths=[0];
    for(let i=1;i<pts.length;i++){
      lengths.push(lengths.at(-1)+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
    }
    function at(f){
      const d=f*lengths.at(-1);
      const j=Math.max(1,lengths.findIndex(n=>n>=d));
      const t=(d-lengths[j-1])/(lengths[j]-lengths[j-1]);
      return pts[j].map((v,i)=>pts[j-1][i]*(1-t)+v*t);
    }
    const bg='#1b1a21',cream='#fff0d9';
    g.lineCap=g.lineJoin='round';
    function stroke(a,b,color,width){
      g.beginPath();g.moveTo(...at(a));
      lengths.forEach((d,i)=>{const f=d/lengths.at(-1);if(f>a&&f<b)g.lineTo(...pts[i]);});
      g.lineTo(...at(b));g.lineWidth=width;g.strokeStyle=color;g.stroke();
    }
    function pin(x,y,radius,color,border){
      g.beginPath();g.arc(x,y,radius,0,2*Math.PI);
      g.fillStyle=color;g.fill();g.lineWidth=2;g.strokeStyle=border;g.stroke();
    }
    stroke(0,1,bg,5.5);stroke(0,1,cream,2.7);
    const {markers}=window.WalkPixels.plan({crossing:r.survey,walkEvents:r.events},route.walkM).sample(0);
    const css=getComputedStyle(chapter);
    const ground=css.getPropertyValue('--ground').trim();
    for(const range of r.survey.ranges){
      stroke(range.start,range.end,bg,9);
      stroke(range.start,range.end,ground,5.5);
    }
    const radius=r.survey.points.length>3?3.7:5;
    for(const p of r.survey.points)pin(...at(p.at),radius+1,ground+'48',bg);
    for(const p of r.survey.points)pin(...at(p.at),radius,ground,'transparent');
    for(const m of markers){
      if(m.kind==='crosswalk')continue;
      const mode=formats.find(t=>t.kind===m.kind);
      if(!mode)continue;
      const color=css.getPropertyValue('--'+mode.key).trim();
      const [px,py]=at(m.at);
      pin(px,py,11,color+'45','transparent');
      pin(px,py,5.7,color,bg);
    }
    pin(...pts[0],4.5,bg,cream);
    const [u,v]=pts.at(-1);
    g.fillStyle=cream;g.fillRect(u-6,v-6,12,12);
    g.fillStyle=bg;g.fillRect(u-4,v-1,8,2);g.fillRect(u-1,v-4,2,8);
    cache.set(key,canvas);
    if(cache.size>14)cache.delete(cache.keys().next().value);
    mini.replaceChildren(canvas);
  }
  let current,locked=false,painting=0,beat=-1;
  function lockRoute(value){
    locked=value;
    field.classList.toggle('pinned',locked);
    id('cross-help').querySelector('span').textContent=locked?'已固定，再点一次取消。':'悬停查看，点击固定。';
  }
  function updateMap(){
    cancelAnimationFrame(painting);
    if(current)painting=requestAnimationFrame(()=>drawMini(current));
  }
  function select(r){
    if(!r)return;
    overview.classList.toggle('exploring',r!==examples[beat-2]);
    if(r===current)return;
    if(current){
      current.button.tabIndex=-1;
      current.button.setAttribute('aria-pressed','false');
    }
    current=r;
    r.button.setAttribute('aria-pressed','true');
    r.button.tabIndex=0;
    const length=document.createElement('span');
    length.textContent=r.route.walkM.toLocaleString('zh-CN')+' 米';
    id('cross-from').replaceChildren(r.from,length);
    id('cross-to').textContent=r.hospital;
    id('cross-modes').replaceChildren(...r.modes.map(m=>{
      const line=document.createElement('span');
      line.append(swatch(m),modeLabel(r,m));
      return line;
    }));
    if(!r.mask)id('cross-modes').textContent='无需过街';
    walkButton.dataset.curbWalk=r.index;
    updateMap();
  }
  function rowAt(e){return rows[e.target.closest('button')?.dataset.row];}
  let mouseX,mouseY;
  field.addEventListener('pointermove',e=>{
    // WebKit can return zero movementX/Y even as the mouse moves to a new cell.
    if(e.pointerType!=='mouse'||(mouseX===e.clientX && mouseY===e.clientY))return;
    mouseX=e.clientX;mouseY=e.clientY;
    if(!locked)select(rowAt(e));
  });
  field.addEventListener('click',e=>{
    const r=rowAt(e);
    if(!r)return;
    lockRoute(!(locked&&current===r));
    select(r);
  });
  field.addEventListener('keydown',e=>{
    const r=rowAt(e);
    if(!r)return;
    const d={ArrowLeft:-1,ArrowRight:1,ArrowDown:1,ArrowUp:-1}[e.key];
    if(e.key==='Escape'){lockRoute(false);return;}
    if(!d)return;
    e.preventDefault();
    const next=['ArrowLeft','ArrowRight'].includes(e.key)?tileOrder[tileOrder.indexOf(r)+d]:
      tileOrder.filter(t=>t.line===r.line+d).sort((a,b)=>Math.abs(a.column-r.column)-Math.abs(b.column-r.column))[0];
    if(next){select(next);next.button.focus({preventScroll:true});}
  });
  window.addEventListener('beijingbase',()=>{updateMap();window.CampusStory.refresh();},{once:true});
  window.addEventListener('resize',updateMap);
  const clamp=n=>Math.max(0,Math.min(1,n));
  const smooth=n=>(n=clamp(n),n*n*(3-2*n));
  const curb=id('curb-scene'), ctx=curb.getContext('2d');
  const question=chapter.querySelector('.curb-question'),example=chapter.querySelector('.curb-example');
  const overview=id('crossing-count');
  let lastPaint='';
  function scene(step,entering,active,still){
    if(!window.WalkPixels)return;
    const street=1-smooth((step-.12)/.49), lift=smooth((step-.21)/.52);
    const arrival=still?1:smooth((entering-.40)/.55);
    const fade=smooth((step-1.19)/.47),spread=smooth((step-1.32)/.50);
    const exit=smooth((step-4.25)/.46);
    question.style.opacity=arrival*(1-smooth((step-.18)/.32));
    question.style.transform='translateY('+(-lift*16)+'px)';
    example.style.opacity=smooth((step-.39)/.35)*(1-fade);
    example.style.transform='translateY('+((1-lift-fade)*14)+'px)';
    example.inert=active!==1;
    question.inert=active!==0;
    map.style.opacity=lift*(1-fade);
    if(lift>0 && fade<1){
      drawStreets();
      map.style.transform='perspective(950px) rotateX('+(1-lift)*34+'deg) scale('+(1+(1-lift)*.38-fade*.15)+')';
      trace.style.strokeDashoffset=1-smooth((step-.42)/.51);
      id('curb-point').style.opacity=smooth((step-.76)/.12);
      id('curb-finish').style.opacity=smooth((step-.86)/.11);
    }
    overview.style.opacity=spread*(1-exit);
    if(spread && !exit)chart.style.transform='translateY('+((1-spread)*14)+'px) scale('+(.965+.035*spread)+')';
    if(active!==beat || overview.hasAttribute('data-resume')){
      beat=active;
      if(active>=2 && active<=4){
        const returning=overview.dataset.resume;
        select(returning!==undefined?rows[Number(returning)]:examples[active-2]);
        delete overview.dataset.resume;
        lockRoute(returning!==undefined);
      }else if(active===1){
        select(shortest);
      }
    }
    // Five beats precede the unchanged stairs and bridge sequence.
    const next=step-3;
    const alpha=street*arrival+smooth((next-1.32)/.53);
    curb.style.opacity=alpha;
    curb.style.transform=street?'translateY('+(-lift*10)+'%) scale('+(1-.18*lift)+')':'';
    if(!alpha)return;
    const w=Math.round(270*curb.clientWidth/Math.max(1,curb.clientHeight));
    if(w<1)return;
    const stamp=[step.toFixed(3),w,entering.toFixed(2)].join('/');
    if(stamp===lastPaint)return;
    lastPaint=stamp;
    if(curb.width!==w||curb.height!==270){curb.width=w;curb.height=270}
    const local=street?step:next;
    function layer(kind,f,opacity=1){
      if(!opacity)return;
      ctx.save();
      ctx.globalAlpha=opacity;
      window.WalkPixels.render(ctx,w,270,{story:true},{
        amount:.6,seconds:1.25+local*.75+entering*.59,
        shot:{kind,f:clamp(f),blend:1,signal:true,whatIf:true}
      });
      ctx.restore();
    }
    if(street){layer('crosswalk',.74+.07*step);return}
    const below=smooth((next-2.40)/.18),above=smooth((next-2.72)/.18);
    if(below<1)layer('stairs',(next-1.53)*.9);
    if(above<1)layer('underpass',(next-2.40)*2,below);
    layer('footbridge',(next-2.72)*1.8,above);
  }
  window.drawCurb=scene;
  // The closing shot takes the two passengers back onto the bus.
  const home=id('homeward'), canvas=id('home-art');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let raf=0, visible=false, start=0;
  function homeFrame(t){
    raf=0;
    if(!visible)return;
    const elapsed=reduce.matches||document.hidden ? 3.6 : Math.max(0,t-start)/1000;
    canvas.dataset.departure=smooth((elapsed-1.05)/4.6);
    window.drawStreetArt(canvas,'stop',0,elapsed);
    if(elapsed<7.6 && !document.hidden&&!reduce.matches)raf=requestAnimationFrame(homeFrame);
  }
  function change(active){
    if(active && !visible)start=performance.now();
    visible=active;
    home.classList.toggle('present',visible);
    cancelAnimationFrame(raf);homeFrame(performance.now());
  }
  const visibility=new IntersectionObserver(([e])=>change(e.intersectionRatio>.09),{threshold:[0,.1]});
  visibility.observe(home);
  addEventListener('resize',()=>change(visible));
  document.addEventListener('visibilitychange',()=>change(visible));
  reduce.addEventListener?.('change',()=>change(visible));
  document.addEventListener('DOMContentLoaded',()=>window.CampusStory.refresh());
})();
