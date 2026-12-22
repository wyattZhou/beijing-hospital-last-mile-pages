(() => {
  const byId = id => document.getElementById(id);
  const { campuses } = window.CAMPUS_DATA;
  const names = window.CAMPUS_NAMES;
  const stops = window.CAMPUS_STOPS;
  const campusById = new Map(campuses.map(c => [c.id, c]));
  const trip = window.storyTrip ||= { id: 'BJ-049', day: 'weekday', time: '08:30', mode:'metro' };
  const search = byId('campus-search');
  const walkLimit = byId('walk-limit');
  const campusList = byId('campus-list');
  const campusSort = byId('campus-sort');
  let selectedCampus = campusById.get(trip.id) || campuses[0];
  let origin = trip.mode === 'bus' ? 'bus' : 'metro';
  const compactName = id => names[id].replace(/^(首都医科大学附属|中国医学科学院)/, '').replace(/ 本部$|（新院）/g, '');
  const duration = seconds => {
    const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
    return (m ? m + ' 分' : '') + (s ? (m ? ' ' : '') + s + ' 秒' : '');
  };
  const meters = value => Math.round(value).toLocaleString('zh-CN') + ' 米';
  const modeRoute = c => origin === 'bus' ? stops[c.id][0] : c;
  function labeledElement(tag, className, value) {
    const e = document.createElement(tag);
    e.className = className;
    if (value !== undefined) e.textContent = value;
    return e;
  }

  // Offset overlapping dots, keeping short leaders to the projected campus.
  function makeMap(element) {
    const d3 = window.d3;
    const metro = window.BEIJING_METRO_DATA;
    const base=labeledElement('canvas','city-base');
    base.setAttribute('aria-hidden','true');
    element.append(base);
    const svg = d3.select(element).append('svg').attr('role','group').attr('aria-label','北京 65 个样本院区');
    const tag = labeledElement('span','map-tag');
    element.append(tag);
    const geo = campuses.map(c => window.coordtransform.gcj02towgs84(...c.geoEnd));
    const nodes = campuses.map(c => ({ c }));
    const rail = svg.append('g').attr('aria-hidden',true);
    const leaders = svg.append('g').attr('class','leaders').selectAll('line').data(nodes).join('line');
    const groups = svg.append('g').selectAll('g').data(nodes).join('g')
      .attr('class','point').attr('role','button').attr('tabindex','-1')
      .attr('data-campus', n=>n.c.id);
    groups.append('circle').attr('class','hit').attr('r',11);
    groups.append('circle').attr('class','focus').attr('r',10);
    const marks = groups.append('path').attr('class','mark');
    let picked, w, h, project;
    function paintBase() {
      if (!project || !w || !h || !window.BeijingBase) return;
      // Match the overscan and offset of the rail SVG, including its feathered edges.
      const width=w*1.53, height=h*1.30;
      const dpr=Math.min(2,window.devicePixelRatio || 1);
      base.width=Math.round(width*dpr);
      base.height=Math.round(height*dpr);
      const ctx=base.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(base.width/width,0,0,base.height/height,0,0);
      const drawn=window.BeijingBase.draw(ctx,{width,height,labels:false,view:'compare',dark:true,
        project:geo=>{
          const [x,y]=project(geo);
          return [x+w*.18,y+h*.15];
        }});
      element.classList.toggle('has-base',drawn);
    }
    window.addEventListener('beijingbase',paintBase);
    function hover(id) {
      const target = nodes.find(n=>n.c.id===id && !n.off);
      groups.classed('picked', n=>n===target);
      tag.hidden = !target;
      if (!target || !w) return;
      tag.textContent = compactName(id);
      const half=Math.min(150,w*.36,tag.textContent.length*7.5+9);
      tag.style.left = Math.max(half,Math.min(w-half,target.x))+'px';
      tag.style.top = (target.y - 16)+'px';
    }
    function draw() {
      w = element.clientWidth;
      h = element.clientHeight;
      if (!w || !h) return;
      project = d3.geoMercator().fitExtent([[24,58],[w-24,h-32]],{type:'MultiPoint',coordinates:geo});
      paintBase();
      const city = new Map(metro.stations.filter(s=>s.coordinates).map(s=>[s.id,project(s.coordinates)]));
      const lines = metro.lines.flatMap(line => line.paths);
      const path = d3.line().defined(id=>city.has(id)).x(id=>city.get(id)[0]).y(id=>city.get(id)[1]);
      rail.selectAll('path').data(lines).join('path').attr('class','rail').attr('d',path);
      rail.selectAll('circle').data([...city.values()]).join('circle').attr('class','platform')
        .attr('cx',pt=>pt[0]).attr('cy',pt=>pt[1]).attr('r',1.6);
      nodes.forEach((node,i)=>{
        const [x,y] = project(geo[i]);
        Object.assign(node,{x,y,vx:0,vy:0,sx:x,sy:y});
      });
      const sim = d3.forceSimulation(nodes).stop()
        .force('x',d3.forceX(n=>n.sx).strength(.24))
        .force('y',d3.forceY(n=>n.sy).strength(.24))
        .force('space',d3.forceCollide(w<500?7.5:9).iterations(4));
      sim.tick(90);
      const labels=[];
      for (const name of ['天通苑北','安河桥北','北京西站','三元桥','顺义','亦庄桥','通州北苑','新宫','奥林匹克公园','五棵松','宋家庄','西二旗','苹果园','国贸']) {
        if (!city.has(name)) continue;
        const [cx,cy] = city.get(name);
        const width = name.length * 14;
        const offsets = [[-width/2,-22],[-width/2,9],[8,-8],[-width-8,-8]];
        for (const [dx,dy] of offsets) {
          const x=cx+dx, y=cy+dy;
          if (x<0 || x+width>w || y<0 || y+16>h) continue;
          if (nodes.some(n=>n.x>x-12 && n.x<x+width+12 && n.y>y-12 && n.y<y+28)) continue;
          if (labels.some(l=>Math.abs(l.cx-cx)<108 && Math.abs(l.cy-cy)<70)) continue;
          labels.push({name,cx,cy,x,y});break;
        }
      }
      rail.selectAll('text').data(labels).join('text').attr('class','place')
        .attr('x',l=>l.x).attr('y',l=>l.y+12).text(l=>l.name);
      leaders.attr('x1',n=>n.sx).attr('y1',n=>n.sy).attr('x2',n=>n.x).attr('y2',n=>n.y);
      groups.attr('transform',n=>'translate('+n.x+','+n.y+')');
      svg.style('left',(-w*.18)+'px').style('top',(-h*.15)+'px');
      svg.selectAll(':scope > g').attr('transform','translate('+w*.18+','+h*.15+')');
      hover(picked);
    }
    function pick(n) {
      if (n.off) return;
      choose(n.c);
    }
    groups.on('mouseenter focus',(_,n)=>hover(n.c.id))
      .on('mouseleave blur',()=>hover(picked))
      .on('click',(_,n)=>pick(n))
      .on('keydown',(e,n)=>{
        if (e.key==='Enter' || e.key===' ') { e.preventDefault();pick(n);return; }
        if (!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        const list = groups.filter(pt=>!pt.off).nodes();
        const dir = ['ArrowLeft','ArrowUp'].includes(e.key) ? -1 : 1;
        list[(list.indexOf(e.currentTarget)+list.length+dir)%list.length]?.focus();
      });
    new ResizeObserver(draw).observe(element);
    return {
      hover,
      reset:()=>hover(picked),
      update(status,labels) {
        picked = selectedCampus.id;
        nodes.forEach(n=>{
          n.kind = status.get(n.c.id) || 'muted';
          n.off = n.kind==='muted';
        });
        const active = nodes.find(n=>!n.off && n.c.id===picked) || nodes.find(n=>!n.off);
        groups.attr('class',n=>'point '+n.kind+(n.off?' hidden-point':''))
          .attr('aria-label',n=>names[n.c.id]+'，'+(labels[n.kind] || '未入选'))
          .attr('aria-pressed',n=>n.c.id===picked && !n.off)
          .attr('aria-hidden',n=>n.off).attr('tabindex',n=>n===active?'0':'-1');
        const dot='M-5,0a5,5 0 1,0 10,0a5,5 0 1,0 -10,0Z';
        marks.attr('d',n=>n.off?'M-2,0a2,2 0 1,0 4,0a2,2 0 1,0 -4,0Z':dot);
        leaders.attr('opacity',n=>n.off?0:.8);
        hover(picked);
      }
    };
  }
  const filtered = makeMap(byId('filter-map'));
  const atlas=byId('atlas');
  function showFilters(){
    atlas.classList.add('filtering');
    renderList();
    walkLimit.focus({preventScroll:true});
  }
  byId('refilter').onclick=showFilters;
  byId('all-campuses').onclick=showFilters;
  function choose(c) {
    selectedCampus=c;
    atlas.classList.remove('filtering');
    Object.assign(trip,{id:c.id,mode:origin});
    window.dispatchEvent(new CustomEvent('tripchange',{detail:{from:'city'}}));
    byId('refilter').focus({preventScroll:true});
    if(atlas.getBoundingClientRect().top<0)atlas.scrollIntoView({block:'start'});

  }
  const normalize = s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s/g,'');
  const textIndex = new Map(campuses.map(c=>[c.id, normalize([
    names[c.id],window.CAMPUS_DISTRICTS[c.id],c.station,c.exit,c.destination,c.id,c.id.replace('-',''),
    c.id==='BJ-024'?'北医三院 北大三院':'',c.id==='BJ-028'?'301医院':'',
    ...stops[c.id].map(s=>s.name)
  ].join(' '))]));
  const sorters = {
    direct:(a,b)=>a.straightM-b.straightM,
    walk:(a,b)=>a.walkM-b.walkM,
    gap:(a,b)=>(b.walkM-b.straightM)-(a.walkM-a.straightM)
  };
  function renderList() {
    const limit = +walkLimit.value;
    const unlimited = limit === +walkLimit.max;
    const query = search.value.trim().split(/\s+/).map(normalize);
    const matches = campuses.filter(c=>(unlimited || modeRoute(c).walkSec<=limit*60) &&
      query.every(part=>textIndex.get(c.id).includes(part)))
      .sort((a,b)=>sorters[campusSort.value](modeRoute(a),modeRoute(b)));
    byId('limit-value').replaceChildren(labeledElement('strong','',unlimited?'不限':limit),unlimited?'':' 分钟内');
    byId('result-count').replaceChildren(labeledElement('strong','',matches.length),' 个院区');
    walkLimit.setAttribute('aria-valuetext',byId('limit-value').textContent);
    walkLimit.style.setProperty('--filled',100*(limit-walkLimit.min)/(walkLimit.max-walkLimit.min)+'%');
    byId('campus-empty').hidden = !!matches.length;
    byId('walk-mode').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.origin===origin));
    campusList.replaceChildren(...matches.map(c=>{
      const r = modeRoute(c);
      const row = labeledElement('button','city-row');
      row.type='button';
      row.dataset.campus = c.id;
      const who = labeledElement('span','',compactName(c.id));
      const when = labeledElement('span','',duration(r.walkSec));
      who.append(labeledElement('small','',origin==='bus'?r.name+' 公交站':c.station+' '+c.exit));
      const distance = campusSort.value==='direct'?'直线 '+meters(r.straightM):campusSort.value==='gap'?(r.walkM>=r.straightM?'多走 '+meters(r.walkM-r.straightM):'短于直线 '+meters(r.straightM-r.walkM)):meters(r.walkM);
      when.append(labeledElement('small','',distance));
      row.append(who,when);
      row.onmouseenter = row.onfocus = ()=>filtered.hover(c.id);
      row.onmouseleave = row.onblur = filtered.reset;
      row.onclick = ()=>choose(c);
      return row;
    }));
    if(matches.length&&!matches.includes(selectedCampus))selectedCampus=matches[0];
    campusList.scrollTop = 0;
    selectRow();
  }
  function selectRow() {
    const status = new Map();
    for (const row of campusList.children) {
      row.setAttribute('aria-current',row.dataset.campus===selectedCampus.id);
      status.set(row.dataset.campus,'faster');
    }
    filtered.update(status,{faster:'步行可达'});
  }
  window.addEventListener('tripchange',event=>{
    if(event.detail?.from==='city')return;
    selectedCampus=campusById.get(trip.id)||selectedCampus;
    origin=trip.mode==='bus'?'bus':'metro';
    renderList();
  });
  search.oninput = walkLimit.oninput = campusSort.onchange = renderList;
  byId('reset-filters').onclick = ()=>{
    search.value='';
    walkLimit.value = walkLimit.max;
    campusSort.value = 'walk';
    renderList();
  };
  byId('walk-mode').onclick = e=>{
    const button=e.target.closest('[data-origin]');
    if (!button) return;
    origin=button.dataset.origin;
    renderList();
  };
  byId('minute-pick').addEventListener('click',()=>walkLimit.focus({preventScroll:true}));
  renderList();
})();
