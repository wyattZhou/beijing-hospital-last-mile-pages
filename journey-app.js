(() => {
  const metro = window.BeijingMetro;
  const campuses = window.CAMPUS_DATA?.campuses ?? [];
  const get = (id) => document.getElementById(id);
  const atlasSection = get('atlas');
  const mapContainer = get('atlas-map');
  const summary = get('atlas-summary');
  const originInput = get('atlas-station');
  const campusInput = get('atlas-campus');
  const departureInput = get('atlas-time');
  const modeInput = get('atlas-range-mode');
  const limitButtons = Array.from(document.querySelectorAll('.atlas-limits [data-limit]'));
  const watch = get('atlas-watch');
  const play = get('journey-play');
  const skipTrain = get('journey-skip-train');
  const skipAll = get('journey-skip-all');

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const isServer = false; // Static edition, no local API.
  const config = isServer ? getJson('./api/config').catch(() => ({})) : Promise.resolve({});
  const catchments = new Map((window.WALK_COVERAGE?.sites ?? []).map(site=>[site.id,site]));
  const campusById = new Map(campuses.map((campus) => [campus.id, campus]));
  if (!metro?.stations?.length || !campuses.length) {
    summary.textContent = '地铁站点数据未能加载。';
    return;
  }

  let station = metro.find('北京西站') || metro.find('北京西') || metro.stations[0];
  let campus = campusById.get('BJ-049') ?? campuses[0];
  let journey;
  let departure = departureInput.value;
  let rangeMode = 'samples';
  let limit = 45;
  let reaches = {};
  let reachOrigin = '';
  let calculating = false;
  let journeyRequest = 0;
  let atlas;
  let renderedAtlasState;
  let atlasWasNear = false;
  const atlasMargin = 300;
  let film;
  let filmInputChanged = true;
  let playing = false;
  let phase = 'empty';

  const times = window.CAMPUS_DATA.times;
  const trip = window.storyTrip ||= {id:campus.id, station:station.name, day:'weekday', time:'08:30', mode:'metro'};
  const section = get('journey');
  const slot = get('trip-slot');
  const day = get('trip-day');
  const slotDay = get('trip-slot-day');
  for (const option of slotDay.options) {
    const date = window.CAMPUS_DATA.dates[option.value];
    option.textContent=date.slice(5).replace('-',' 月 ')+' 日　'+option.textContent;
  }
  const stopInput = get('trip-stop');
  const directions = get('trip-direction');
  const travelButtons = Array.from(section.querySelectorAll('[data-travel]'));
  const allNames = window.CAMPUS_NAMES ?? {};
  const fullName = (item) => allNames[item.id] || item.name + ' ' + item.station;
  const displayName = (item) => fullName(item).replace(/^(首都医科大学附属|中国医学科学院)/,'').replace('（新院）','').replace(/ 本部$/, '');
  const stops = () => window.CAMPUS_STOPS?.[campus.id] ?? [];
  const selectedStop = () => stops()[Number(stopInput.value)] || stops()[0];
  const mins = t => Number(t.slice(0,2)) * 60 + Number(t.slice(3));
  const duration = s => [s >= 60 ? Math.floor(s / 60) + ' 分' : '', s % 60 ? (s % 60) + ' 秒' : ''].filter(Boolean).join(' ') || '0 秒';
  const direction = line => line.replace(/^(.+?)[（(].*--(.+)[)）]$/, '$1 往 $2');
  let busOnly = false;
  let chosen = 'walk';
  let userStarted = false;
  let returnFrame = 'crossings';
  // A walk opened from the matrix is independent of the reader's itinerary.
  let previewWalk=null;
  const assignedWalks=new Map(window.CROSSING_ROUTES.filter(r=>r.idx===0).map(r=>[r.id,r]));
  let liveAvailable = false;
  slot.replaceChildren(...times.map(t=>new Option(t,t)));
  slot.value = trip.time;
  day.value = slotDay.value = trip.day;
  config.then(({ amapJsKey, amapMetro }) => {
    liveAvailable = Boolean(amapMetro);
    get('trip-live').hidden = busOnly || !liveAvailable;
    if (!amapJsKey) for (const mode of ['subway','transit']) modeInput.querySelector('option[value='+mode+']').hidden = true;
  });

  function publish() {
    Object.assign(trip, {id:campus.id, station:station.name, day:slotDay.value, time:slot.value, mode:busOnly?'bus':'metro'});
    window.dispatchEvent(new CustomEvent('tripchange',{detail:{from:'journey'}}));
  }
  async function getJson(url) {
    const response = await fetch(url, { cache: 'no-store',signal: window.AbortSignal?.timeout?.(url.includes('config')?3000:12000) });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || '地图服务暂时无法返回数据');
    return data;
  }

  function getOffboardStation(item) {
    return metro.find(item.station);
  }

  function minutesLabel(value) {
    return value === 0 ? '0' : String(Math.ceil(value));
  }

  function calculateSamples() {
    const key = `${station.id}:${departure}:${day.value}`;
    if (key === reachOrigin) return;
    reachOrigin = key;
    calculating = true;
    reaches = {};
    const originId = station.id;
    const at = departure;
    const totals = {};
    const travelTimes = new Map([[originId, 0]]);

    let index=0;
    function calculateBatch() {
      if (reachOrigin !== key) return;
      const deadline=performance.now()+6;
      while(index<campuses.length) {
        const item=campuses[index++];
        const stop = getOffboardStation(item);
        if (!stop) continue;
        if (!travelTimes.has(stop.id)) travelTimes.set(stop.id, metro.route(originId, stop.id, at, {day: day.value})?.minutes);
        const rail = travelTimes.get(stop.id);
        if (Number.isFinite(rail)) totals[item.id] = rail + item.walkSec / 60;
        if(performance.now()>deadline && index<campuses.length){
          window.setTimeout(calculateBatch,0);
          return;
        }
      }
      reaches = totals;
      calculating = false;
      renderRange();
      syncMap();
    }
    window.setTimeout(calculateBatch, 0);
  }

  function atlasIsNear() {
    if (atlasSection.classList.contains("filtering") || atlasSection.hidden) return false;
    const bounds = atlasSection.getBoundingClientRect();
    return bounds.height > 0 && bounds.bottom >= -atlasMargin && bounds.top <= window.innerHeight + atlasMargin;
  }

  function syncMap({ force = false, refresh = false } = {}) {
    if (!atlas || (!force && !atlasIsNear())) return;
    const state = { campus, station, journey, limit, reaches, rangeMode,
      catchment:rangeMode==='walk' ? catchments.get(campus.id) : null, otherStops:null, selectStop:null };
    if (busOnly && selectedStop()) {
      const stop = selectedStop();
      Object.assign(state, {station:{id:'bus-'+stop.id,name:stop.name,coordinates:trackPoint(stop.geo)},
        otherStops:stops(),selectStop:i=>{
          stopInput.value=String(i);updateDirection();selectRoute(station,campus);
        },
        campus:{...campus,geoPath:stop.geoPath||[]},journey:null,rangeMode:'samples',catchment:null,reaches:{}});
    }
    if (!renderedAtlasState || Object.keys(state).some((key) => state[key] !== renderedAtlasState[key])) {
      atlas.update(state);
      renderedAtlasState = state;
    } else if (refresh) {
      atlas.refresh();
    }
  }

  function routeMessage(extra = '', live=false) {
    const stop = selectedStop();
    const source=atlasSection.querySelector('.trip-plan > .source-line');
    if (source) source.textContent=busOnly||live
      ? '数据来源：高德地图' : '数据来源：高德地图、Beijing-Subway-Tools';
    summary.textContent = busOnly ? (stop ? `${stop.name}下车，再走 ${stop.walkM} 米，约 ${duration(stop.walkSec)}。` : '还没有这个院区的公交站位。')
      : journey ? `${station.name} → ${campus.station} ${campus.exit}，${journey.minutes ? '地铁约 ' + minutesLabel(journey.minutes) + ' 分钟。' : ''}出站后步行 ${campus.walkM} 米。${extra}`
      : '这个时刻没有可用的地铁方案，试试换个出发时间。'+extra;
    watch.disabled = busOnly ? !stop : !journey;
    watch.textContent = busOnly ? '从这里下车　→' : '出发　→';
  }

  function renderRange() {
    const walk = rangeMode==='walk';
    get('trip-layers').querySelector('.atlas-limits').hidden = walk;
    if (walk) {
      const site=catchments.get(campus.id);
      get('atlas-cover-count').textContent=site
        ? `${displayName(campus)}的 15 分钟步行范围内，估计居住着 ${Math.round(site.pop).toLocaleString('zh-CN')} 人。`
        : '暂无该院区的步行范围。';
      return;
    }
    limitButtons.forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.limit)===limit)));
    const count = Object.values(reaches).filter((time) => time <= limit).length;
    get('atlas-cover-count').textContent = rangeMode === 'samples'
      ? calculating ? '正在按本站的地铁时刻表比较 65 个院区。'
        : `约 ${limit} 分钟内有 ${count} 个样本院区。`
        : `从 ${station.name} 出发，查询 ${limit} 分钟公共交通范围。`;
  }

  function loadAtlas({ force = false, refresh = false } = {}) {
    if (atlasSection.classList.contains("filtering") || atlasSection.hidden || (!force && !atlasIsNear())) return;
    if (!atlas && window.createCampusAtlas) {
      atlas = window.createCampusAtlas(mapContainer, {
        campuses, stations: metro.stations,
        onCampusClick: (item) => selectRoute(station, item),
        onStationPick: (item) => { if (!busOnly) selectRoute(item, campus); },
      });
    }
    if (!busOnly) calculateSamples();
    renderRange();
    syncMap({ force, refresh });
  }

  function observeAtlasPosition() {
    const near = atlasIsNear();
    if (near && !atlasWasNear) loadAtlas({ refresh: true });
    atlasWasNear = near;
  }

  function trackPoint(point) {
    if (!Array.isArray(point) || !window.coordtransform) return point;
    return window.createCampusAtlas.fromGCJ(point);
  }

  function loadOfflineJourney() {
    const stop = getOffboardStation(campus);
    if (!stop) return null;
    if (stop.id === station.id) {
      return { minutes: 0, stops: [], source: '已在下车站，直接从地面出口开始' };
    }
    return metro.route(station.id, stop.id, departure,{day:day.value});
  }


  modeInput.addEventListener('change', () => {
    rangeMode = modeInput.value;
    renderRange();
    syncMap();
  });
  limitButtons.forEach((button) => button.addEventListener('click', () => {
    limit = Number(button.dataset.limit);
    renderRange();
    syncMap();
  }));
  get('atlas-overview').addEventListener('click', () => atlas?.overview());
  function combo(input, list, entries, choose) {
    const clean = value => value.replace(/\s/g,'').toLowerCase();
    let options = [], cursor = -1;
    const current = () => input === originInput ? station.name : displayName(campus);
    function placeList() {
      if (list.hidden) return;
      const rect = input.getBoundingClientRect();
      const below = innerHeight - rect.bottom - 14;
      const above = rect.top - 14;
      const flip = below < Math.min(185,innerHeight*.28) && above > below;
      list.classList.toggle('above', flip);
      list.style.setProperty('--list-room', Math.max(60,flip?above:below)+'px');
    }
    window.addEventListener('resize',placeList);
    function close() {
      list.hidden = true;
      input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
      cursor = -1;
    }
    function commit(entry) {
      close();
      if (!entry) return;
      choose(entry.item);
      input.blur();
    }
    function fill(all) {
      input.setCustomValidity('');
      const q = all ? '' : clean(input.value);
      options = q ? entries.filter(entry=>entry.match.includes(q) || clean(entry.label).includes(q))
        .sort((a,b)=>Number(clean(b.label)===q)-Number(clean(a.label)===q)) : entries;
      cursor = -1;
      input.removeAttribute('aria-activedescendant');
      list.replaceChildren(...options.map(({label},i)=>{
        const row = document.createElement('div');
        row.id = list.id + '-' + i;
        row.setAttribute('role','option');
        row.textContent = label;
        row.addEventListener('mousedown',e=>e.preventDefault());
        row.addEventListener('click',()=>commit(options[i]));
        return row;
      }));
      if (!options.length) {
        const empty=document.createElement('div');
        empty.className='trip-empty';
        empty.setAttribute('role','option');
        empty.setAttribute('aria-disabled','true');
        empty.textContent=input===originInput?'没有匹配的地铁站':'没有匹配的院区';
        list.append(empty);
        input.setCustomValidity(empty.textContent);
      }
      list.hidden=false;
      placeList();
      list.scrollTop = 0;
      input.setAttribute('aria-expanded','true');
    }
    input.addEventListener('focus', () => {fill(true); input.select();});
    input.addEventListener('click',()=>{if (list.hidden) fill(input.value===current());});
    input.addEventListener('input',()=>fill(false));
    input.addEventListener('blur',close);
    input.addEventListener('change',()=>{
      const q=clean(input.value);
      if (!q) return;
      const exact=entries.find(entry=>clean(entry.label)===q);
      const matches=entries.filter(entry=>entry.match.includes(q));
      const found=exact||(matches.length===1?matches[0]:null);
      if (found && found.item!==(input===originInput?station:campus)) choose(found.item);
    });
    input.addEventListener('keydown',e=>{
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); input.value=current(); input.setCustomValidity(''); close(); return; }
      if (e.key==='Enter' && !list.hidden && options.length) {
        e.preventDefault();
        const exact=options.find(item=>clean(item.label)===clean(input.value));
        commit(cursor<0 ? (exact||options[0]) : options[cursor]);
        return;
      }
      if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      if (list.hidden) fill(false);
      if (!options.length) return;
      list.children[cursor]?.setAttribute('aria-selected','false');
      cursor = cursor<0 ? (e.key==='ArrowDown'?0:options.length-1)
        : (cursor + options.length + (e.key==='ArrowDown' ? 1 : -1)) % options.length;
      const row = list.children[cursor];
      row.setAttribute('aria-selected','true');
      input.setAttribute('aria-activedescendant',row.id);
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
      else if (row.offsetTop+row.offsetHeight > list.scrollTop+list.clientHeight)
        list.scrollTop = row.offsetTop+row.offsetHeight-list.clientHeight;
    });
    return value => entries.find(e=>clean(e.label)===clean(value))?.item ||
      entries.find(e=>e.match.includes(clean(value)))?.item;
  }

  const findCampus = combo(campusInput,get('atlas-campuses'),campuses.map(item=>({
    item, label: displayName(item), match: (fullName(item)+item.station+(item.name==='北京大学第三医院'?'北医三院':'')).replace(/\s/g,'').toLowerCase()
  })),item=>selectRoute(station,item));
  const findStation = combo(originInput,get('atlas-stations'),metro.stations.map(item=>({
    item,label:item.name,match:[item.name,...(item.aliases||[])].join('|').toLowerCase()
  })),item=>selectRoute(item,campus));

  function updateDirection() {
    const lines = selectedStop()?.lines ?? [];
    directions.replaceChildren(...lines.map(line=>new Option(direction(line),line)));
    directions.hidden = !lines.length;
  }

  function nearestTime() {
    let at = mins(departure) + (journey?.minutes || 0);
    if (at >= 1440) at = 1439;
    return times.reduce((best,t)=>Math.abs(mins(t)-at)<Math.abs(mins(best)-at)?t:best);
  }

  function selectRoute(nextStation, nextCampus, {sync = true, keepTime=false} = {}) {
    journeyRequest++;
    const changedCampus = campus.id !== nextCampus.id;
    campus = nextCampus;
    station = nextStation;
    departure = departureInput.value || '08:06';
    originInput.value = station.name;
    campusInput.value = displayName(campus);
    originInput.setCustomValidity('');
    campusInput.setCustomValidity('');
    if (changedCampus || !stopInput.options.length) {
      stopInput.replaceChildren(...stops().map((s,i)=>new Option(s.name + '　'+s.walkM+' 米',String(i))));
      updateDirection();
    }
    get('trip-train-fields').hidden = busOnly;
    get('trip-bus-fields').hidden = !busOnly;
    originInput.disabled = departureInput.disabled = busOnly;
    get('trip-layers').hidden = busOnly;
    get('trip-live').hidden = busOnly || !liveAvailable;
    get('trip-rail').setAttribute('aria-pressed',String(!busOnly));
    get('trip-bus').setAttribute('aria-pressed',String(busOnly));
    journey = busOnly ? null : loadOfflineJourney();
    slotDay.value=day.value;
    if (!busOnly && !keepTime) slot.value=nearestTime();
    resetFilm();
    routeMessage();
    if (atlas && atlasIsNear()) loadAtlas();
    if (sync) publish();
  }

  get('trip-live').addEventListener('click', async () => {
    const stop = getOffboardStation(campus);
    if (!stop || station.id===stop.id) return;
    const request = ++journeyRequest;
    summary.textContent = '正在查询今天的地铁路线…';
    try {
      const query = new URLSearchParams({origin:station.name,destination:stop.name,time:departure});
      const result = await getJson('./api/metro?'+query);
      if (journeyRequest!==request) return;
      result.stops=result.stops.map(s=>({...s,coordinates:trackPoint(s.coordinates)}));
      result.coordinates=result.coordinates?.map(trackPoint)??[];
      journey=result;
      slot.value = nearestTime();
      routeMessage('高德今日规划',true);
      resetFilm(); syncMap(); publish();
    } catch {
      if(request===journeyRequest) routeMessage('高德暂时不可用，沿用时刻表。');
    }
  });
  for (const mode of ['rail','bus']) get('trip-'+mode).addEventListener('click',()=>{
    if (busOnly===(mode==='bus')) return;
    busOnly=mode==='bus';
    const panel=get(busOnly?'trip-bus-fields':'trip-train-fields');
    selectRoute(station,campus);
    slideIn(panel);
  });
  // Carry the reader's choice into the sample Beijing West trip, while
  // keeping any itinerary they have already edited.
  let customPlan=false;
  const keepPlan=()=>{customPlan=true;};
  get('atlas-form').addEventListener('input',keepPlan);
  get('atlas-form').addEventListener('submit',keepPlan);
  get('atlas-map').addEventListener('click',keepPlan);
  get('time-switch').addEventListener('click',event=>{
    const b=event.target.closest('button');
    if(!b || customPlan || busOnly || campus.id!=='BJ-049' || day.value!=='weekday')return;
    departureInput.value=b.textContent.trim().slice(0,2)+':06';
    selectRoute(station,campus);
  });
  day.addEventListener('change',()=>selectRoute(station,campus));
  departureInput.addEventListener('change',()=>{ if(departureInput.value) selectRoute(station,campus); });
  stopInput.addEventListener('change',()=>{updateDirection(); selectRoute(station,campus);});
  directions.addEventListener('change',()=>resetFilm());

  function choices() {
    if(previewWalk){
      const c=previewWalk.campus;
      return {walk:{kind:'walk',label:'步行',meters:c.walkM,seconds:c.walkSec,
        route:c.station+' '+c.exit+' → '+displayName(c),difference:''}};
    }
    if (busOnly) {
      const stop=selectedStop();
      return {walk:stop && {kind:'walk',label:'步行',illustrated:!stop.path?.length,meters:stop.walkM,seconds:stop.walkSec,
        route: direction(directions.value)+'　'+stop.name+'下车',difference:''}};
    }
    const plan=campus.bus?.[slotDay.value]?.[times.indexOf(slot.value)];
    const walk=plan?.walkM ?? plan?.segments.reduce((sum,s)=>sum+(s.kind==='walk'?s.meters:0),0);
    const delta=plan?.seconds-campus.walkSec;
    const meters=campus.walkM-walk;
    return {
      walk:{kind:'walk',label:'步行',meters:campus.walkM,seconds:campus.walkSec,
        route:campus.station+' '+campus.exit+' → '+displayName(campus), difference:''},
      bike:{kind:'bike',label:'骑行',illustrated:true,meters:campus.bikeM,seconds:campus.bikeSec,
        route:campus.station+' '+campus.exit+' → '+displayName(campus),difference:''},
      bus:plan && {kind:'bus',label:'公交接驳',illustrated:true,meters:plan.meters,seconds:plan.seconds,
        route:plan.segments.map(s=>s.kind==='walk'?'走 '+s.meters+' 米':
          s.lines[0].from+' 乘 '+direction(s.lines[0].name)+' 至 '+s.lines[0].to).join(' → '),
        difference: '步行共 '+walk+' 米。与直接走相比，'+(delta===0?'用时相同':delta>0?'多用 '+delta+' 秒':'节省 '+(-delta)+' 秒')+
          '，'+(meters>=0?'少走 ':'多走 ')+Math.abs(meters)+' 米'}
    };
  }

  function renderDecision() {
    const choice=choices()[chosen];
    const stop=previewWalk?.campus || (busOnly ? selectedStop() : campus);
    if (!stop) return;
    get('trip-location').textContent=previewWalk ? (phase==='arrived'?'抵达'+displayName(stop):'从'+stop.station+' '+stop.exit+' 出发') :
      !busOnly && !journey && phase==='decision' ? '从'+campus.station+' '+campus.exit+' 出发' : phase==='arrived'?'抵达'+displayName(campus):
      busOnly?stop.name+'，下车了。':campus.station+' '+campus.exit+'，出站了。';
    get('trip-distances').textContent='直线 '+Math.round(stop.straightM)+' 米，沿路要走 '+stop.walkM+' 米。';
    get('trip-actions').hidden=busOnly||!!previewWalk;
    film?.preview(choice||{kind:chosen});
    travelButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.travel===chosen)));
    get('trip-reference').hidden=chosen!=='bus';
    get('trip-outcome').textContent=choice?choice.meters.toLocaleString('zh-CN')+' 米　预计 '+duration(choice.seconds):'这个时刻暂无合适的公交方案';
    get('trip-route').textContent=choice?.route||'换个时刻试试。';
    get('trip-difference').textContent=choice?.difference||'';
    get('trip-difference').hidden=!choice?.difference;
    const verb=({walk:'走一遍',bike:'骑一遍',bus:'坐一程'})[chosen];
    get('trip-go').textContent=phase==='arrived'?'再来一遍　↻':verb+'　→';
    get('trip-go').disabled=!choice;
  }

  function controls() {
    section.dataset.stage=phase;
    section.dataset.ground=chosen;
    const onward=get('trip-compare');
    onward.href='#'+returnFrame;
    onward.textContent=returnFrame==='crossings'?'再看沿途的路口　↓':'回到刚才的路口　↓';
    const back=section.querySelector('.trip-back');
    back.href=previewWalk?'#'+previewWalk.frame:'#atlas';
    back.textContent=previewWalk?'←　回到所选路线':'←　重新选择';
    if(previewWalk){
      onward.href=back.getAttribute('href');
      onward.textContent='回到所选路线　↓';
    }
    play.textContent=playing?'暂停':'播放';
    skipTrain.hidden=phase!=='train' && phase!=='exit';
    skipAll.hidden=phase!=='walk';
    if (phase==='decision'||phase==='arrived') renderDecision();
  }

  function resetFilm() {
    previewWalk=null;
    filmInputChanged=true;
    playing=false;
    chosen='walk';
    userStarted=false;
    if (film) loadFilm();
  }
  function loadFilm() {
    if (!film) {
      film=window.createJourneyFilm({
        canvas:get('journey-canvas'),status:get('journey-status'),clock:get('journey-clock'),
        onPhase(next){
          const hadFocus=section.contains(document.activeElement) && document.activeElement!==section;
          phase=next;
          const paused=phase==='decision'||phase==='arrived';
          if (paused) playing=false;
          controls();
          if(hadFocus && !document.activeElement?.getClientRects().length) {
            const target=paused?get('trip-go'):play;
            target.focus({preventScroll:true});
          }
        }
      });
    }
    if (filmInputChanged) {
      const walking=previewWalk?.campus || campus;
      const stop=!previewWalk && busOnly && selectedStop();
      const markers=window.WALK_BARRIERS[walking.id];
      const frameCampus={...walking,shortName:displayName(walking),fromBus:!!stop,
        walkEvents:stop ? markers.stops[stop.id]||[] : previewWalk?.events || markers.events,
        crossing:stop ? null : previewWalk?.survey || assignedWalks.get(walking.id),
        platformLabel:stop?stop.name+'　下车':walking.station+'　'+walking.exit+'　↗'};
      if(stop) Object.assign(frameCampus,{path:stop.path||null,walkM:stop.walkM,walkSec:stop.walkSec});
      film.load({campus:frameCampus,station:previewWalk?walking.station:station,journey:previewWalk?null:journey,departure});
      filmInputChanged=false;
    }
    controls();
  }
  function startRail() {
    loadFilm();
    if(phase!=='train'||userStarted) return;
    userStarted=true;
    playing=true;
    film.play();
    controls();
  }
  function slideIn(node) {
    if(document.hidden || reduced.matches || !node.animate) return;
    node.getAnimations().forEach(a=>a.cancel());
    node.animate([{opacity:.3,transform:'translateX(-10px)'},{opacity:1,transform:'none'}],
      {duration:340,easing:'cubic-bezier(.2,.72,.25,1)'});
  }

  // Move the viewport only while both door leaves cover the frame. Keep
  // ordinary scrolling, history and reduced-motion navigation unmodified.
  let crossing=false;
  async function passage(name,whenInside,crossingBeat) {
    if(crossing) return;
    const jump=()=>{
      if (!window.CampusStory?.go(name,{instant:true,crossingBeat})) get(name).scrollIntoView({behavior:'instant'});
      whenInside?.();
    };
    if(document.hidden || reduced.matches || !Element.prototype.animate) { jump(); return; }
    crossing=true;
    const doors=document.createElement('div');
    doors.className='trip-doors';
    doors.setAttribute('aria-hidden','true');
    doors.append(document.createElement('i'),document.createElement('i'));
    document.body.append(doors);
    const leaves=Array.from(doors.children);
    const slide=(closing)=>Promise.all(leaves.map((leaf,i)=>{
      const away='translate3d('+(i?101:-101)+'%,0,0)';
      const frames=[{transform:away},{transform:'translate3d(0,0,0)'}];
      return leaf.animate(closing?frames:frames.reverse(),{duration:closing?310:490,
        fill:'forwards',easing:closing?'cubic-bezier(.6,.05,.43,.96)':'cubic-bezier(.16,.68,.22,1)'}).finished;
    }));
    try {
      await slide(true);
      jump();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await slide(false);
    } finally {
      doors.remove();
      crossing=false;
    }
  }
  document.querySelectorAll('[data-curb-walk]').forEach(button=>button.addEventListener('click',()=>{
    if(crossing)return;
    const index=Number(button.dataset.curbWalk);
    const survey=window.CROSSING_ROUTES[index];
    const base=campusById.get(survey.id);
    const walk=survey.idx?{...base,...base.otherExits[survey.idx-1]}:base;
    const events=window.WALK_BARRIERS[base.id].exits.find(e=>e.id===survey.poi).events;
    const frame=button.closest('.frame').id,beat=Number(get('crossings').dataset.beat);
    passage('journey',()=>{
      previewWalk={index,survey,campus:walk,events,frame,beat};
      chosen='walk';
      playing=false;
      filmInputChanged=userStarted=true;
      loadFilm();
      get('trip-go').click();
    });
  }));
  function leavePreview(e){
    if(!previewWalk||e.metaKey||e.shiftKey||e.ctrlKey||e.altKey)return;
    e.preventDefault();
    const {index,frame,beat}=previewWalk;
    film.pause();
    if(frame==='crossing-count')get(frame).dataset.resume=index;
    passage(frame,resetFilm,beat);
  }
  get('trip-compare').addEventListener('click',leavePreview);
  section.querySelector('.trip-back').addEventListener('click',e=>{
    if(previewWalk)return leavePreview(e);
    if(e.metaKey||e.shiftKey||e.ctrlKey||e.altKey)return;
    e.preventDefault();
    playing=false;
    film?.pause();
    controls();
    passage('atlas');
  });
  get('atlas-form').addEventListener('submit',e=>{
    e.preventDefault();
    const item=findCampus(campusInput.value);
    const origin=busOnly?station:(metro.find(originInput.value)||findStation(originInput.value));
    if (!item || !origin) {
      const input=!item?campusInput:originInput;
      input.setCustomValidity(!item?'请选择院区':'请选择北京地铁站');
      input.reportValidity();
      return;
    }
    if (item.id!==campus.id || station.id!==origin.id) selectRoute(origin,item);
    if (watch.disabled) return;
    if (!busOnly) {slot.value=nearestTime();slotDay.value=day.value;}
    returnFrame='crossings';
    publish();
    resetFilm();
    passage('journey',startRail);
  });
  document.querySelectorAll('[data-sample]').forEach(button=>button.addEventListener('click',()=>{
    if(crossing)return;
    const sample=campusById.get(button.dataset.sample);
    if(!sample)return;
    customPlan=true;
    returnFrame=button.closest('#crossings .frame')?.id || 'crossings';
    busOnly=false;
    passage('journey',()=>{
      selectRoute(station,sample);
      loadFilm();
      userStarted=true;
      film.decide();
      get('trip-go').click();
    });
  }));
  travelButtons.forEach(b=>b.addEventListener('click',()=>{
    if (chosen===b.dataset.travel && phase!=='arrived') return;
    chosen=b.dataset.travel;
    if(phase==='arrived') film.decide();
    renderDecision(); slideIn(get('trip-estimate'));
  }));
  for(const s of [slot,slotDay]) s.addEventListener('change',()=>{
    if (phase==='arrived') film.decide();
    renderDecision(); slideIn(get('trip-estimate')); publish();
  });
  get('trip-go').addEventListener('click',()=>{
    const choice=choices()[chosen];
    if (!choice) return;
    playing=true;
    film.depart(choice);
    controls();
  });
  play.addEventListener('click',()=>{
    userStarted=true;
    playing=!playing;
    if(playing) film.play(); else film.pause();
    controls();
  });
  skipTrain.addEventListener('click',()=>film.skipTrain());
  skipAll.addEventListener('click',()=>film.finish());
  window.addEventListener('tripchange',event=>{
    if(event.detail?.from==='journey') return;
    const next=campusById.get(trip.id)||campus;
    slot.value=trip.time;
    slotDay.value=trip.day;
    if(event.detail?.from==='city'){
      customPlan=true;
      busOnly=trip.mode==='bus';
      stopInput.selectedIndex=0;
      returnFrame='crossings';
      selectRoute(station,next,{sync:false,keepTime:true});
      updateDirection();
      loadAtlas({force:true,refresh:true});
      return;
    }
    if(next.id!==campus.id || day.value!==trip.day) {
      day.value=trip.day;
      selectRoute(station,next,{sync:false,keepTime:true});
    } else if(phase==='decision'||phase==='arrived') renderDecision();
  });
  selectRoute(station,campus,{sync:false,keepTime:true});
  if(typeof IntersectionObserver==='function') {
    const atlasView = new IntersectionObserver(observeAtlasPosition,{rootMargin:atlasMargin+'px'});
    atlasView.observe(atlasSection);
    // Prepare local geography in a pause between gestures. The intersection
    // observer remains the fallback if the user jumps straight to the form.
    let resting;
    function warm(){
      if(atlas || document.hidden)return;
      loadAtlas({force:true});
    }
    function warmOnce(){
      clearTimeout(resting);
      if(atlas){window.removeEventListener('scroll',warmOnce);return;}
      resting=setTimeout(()=>{
        if(window.requestIdleCallback)requestIdleCallback(warm);
        else warm();
      },850);
    }
    window.addEventListener('scroll',warmOnce,{passive:true});
    warmOnce();
    const filmView = new IntersectionObserver(([entry])=>{
      if (entry.isIntersecting) loadFilm();
      if (entry.intersectionRatio >= .58) startRail();
    },{rootMargin:'0px',threshold:[0,.58]});
    filmView.observe(section);
  } else {
    window.addEventListener('scroll',observeAtlasPosition,{passive:true});
    observeAtlasPosition();
    loadFilm();
  }
})();
