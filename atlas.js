(() => {
  const palette = {
    paper: '#1b1b21',
    ink: '#fff0df',
    muted: '#7a7880',
    station: '#c3bdc5',
    metro: '#87c9ea',
    walk: '#ff866d',
    reach: '#79dab6'
  };
  const beijing = [116.4074, 39.9042];
  const tileStyle = 'https://tiles.openfreemap.org/styles/positron';

  function point(value) {
    if (typeof value === 'string') value = value.split(',').map(Number);
    if (!Array.isArray(value)) return null;
    const [lon, lat] = value;
    return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90
      ? [lon, lat]
      : null;
  }

  function recordPoint(record) {
    return point(record?.coordinates ?? record?.coord ?? record?.location ?? record?.lnglat);
  }

  function convert(coordinates, input, output) {
    if (!coordinates || input === output) return coordinates;
    const transformer = window.coordtransform;
    if (!transformer) return null;
    if (output === 'gcj') return transformer.wgs84togcj02(...coordinates);
    // Match the ORS entrance coordinates. The library's inverse is only a
    // first estimate and leaves a visible displacement at street zoom.
    let [lon,lat]=transformer.gcj02towgs84(...coordinates);
    for (let i=0;i<2;i++) {
      const [x,y]=transformer.wgs84togcj02(lon,lat);
      lon+=coordinates[0]-x;
      lat+=coordinates[1]-y;
    }
    return [lon,lat];
  }

  function makeFeature(type, coordinates, properties, input = 'wgs') {
    return { type, coordinates, properties, input };
  }

  function statusNote(text) {
    const status = document.getElementById('atlas-source');
    if (status && status.textContent !== text) status.textContent = text;
  }

  function newSurface(element) {
    const surface = document.createElement('div');
    surface.className = 'atlas-surface';
    Object.assign(surface.style, { position: 'absolute', inset: '0' });
    element.append(surface);
    return surface;
  }

  function installLegend(element) {
    const legend = document.getElementById('atlas-legend') || document.createElement('ul');
    if (!legend.isConnected) element.insertAdjacentElement('afterend', legend);
    legend.classList.add('atlas-legend');
    legend.replaceChildren();
    legend.setAttribute('aria-label', '地图图例');
    for (const [name, color, shape] of [
      ['地铁站', palette.station, 'point'],
      ['地铁路线', palette.metro, 'line'],
      ['接驳步行', palette.walk, 'line'],
      ['限时内可达院区', palette.reach, 'point'],
      ['等时范围', palette.reach, 'area']
    ]) {
      const item = document.createElement('li');
      const swatch = document.createElement('span');
      swatch.className = 'atlas-key atlas-key-' + shape;
      swatch.style.setProperty('--atlas-key-color', color);
      swatch.setAttribute('aria-hidden', 'true');
      item.append(swatch, document.createTextNode(name));
      legend.append(item);
    }
  }

  function networkFeatures(stations, lines, stationPick) {
    const byId = new Map(stations.map(station => [String(station.id), station]));
    const features = [];
    for (const line of lines) {
      for (const path of line.paths ?? []) {
        const coords = path.map(id => recordPoint(byId.get(String(id))));
        let contiguous = [];
        for (const coordinate of [...coords, null]) {
          if (coordinate) {
            contiguous.push(coordinate);
          } else {
            if (contiguous.length > 1) {
              features.push(makeFeature('LineString', contiguous, {
                color: /^#[0-9a-f]{6}$/i.test(line.color) ? line.color : palette.station,
                opacity: 0.29, width: 1.5, dash: false
              }));
            }
            contiguous = [];
          }
        }
      }
    }

    for (const station of stations) {
      const coordinate = recordPoint(station);
      if (!coordinate) continue;
      features.push(makeFeature('Point', coordinate, {
        id: 'station-' + station.id,
        color: palette.station, stroke: palette.paper, radius: 2.8, opacity: 0.78,
        label: station.name, pick: () => stationPick?.(station)
      }));
    }
    return features;
  }

  function estimateMinutes(reaches, campus) {
    const value = reaches instanceof Map ? reaches.get(campus.id) : reaches?.[campus.id];
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  }

  function sceneFeatures(state, campuses, campusPick) {
    const features = [];
    const routePoints = [];
    const origin = recordPoint(state.station);
    const activeCampus = state.campus;
    const route = (state.journey?.coordinates ?? []).map(point).filter(Boolean);
    const stops = (state.journey?.stops ?? []).map(recordPoint).filter(Boolean);

    const transit = route.length > 1 ? route : stops;
    if (transit.length > 1) {
      features.push(makeFeature('LineString', transit, {
        color: palette.metro, opacity: 0.97, width: 4.5, dash: route.length < 2
      }));
      routePoints.push(...transit);
    }

    const walkPath = (activeCampus?.geoPath ?? []).map(point).filter(Boolean);
    if (state.otherStops) {
      for (const [i, stop] of state.otherStops.entries()) {
        if (state.station?.id === 'bus-' + stop.id) continue;
        const path = (stop.geoPath ?? []).map(point).filter(Boolean);
        if (path.length > 1) features.push(makeFeature('LineString', path, {
          color: palette.muted, opacity: .40, width: 2, dash: true
        }, 'gcj'));
        if (point(stop.geo)) features.push(makeFeature('Point', stop.geo, {
          id: 'bus-' + stop.id, color: palette.station, stroke: palette.paper,
          radius: 6, opacity: .95, label: stop.name + ' · 步行 ' + stop.walkM + ' 米',
          pick: () => state.selectStop(i)
        }, 'gcj'));
      }
    }
    if (walkPath.length > 1) {
      features.push(makeFeature('LineString', walkPath, {
        color: palette.walk, opacity: 1, width: 4, dash: false
      }, 'gcj'));
      routePoints.push(...walkPath.map(coordinate => convert(coordinate, 'gcj', 'wgs')).filter(Boolean));
      // A station centre and a street exit are distinct endpoints. Keep
      // their actual positions instead of inventing an indoor path.
      if (!state.otherStops && point(activeCampus.geoStart)) {
        const name = activeCampus.station + ' ' + activeCampus.exit;
        features.push(makeFeature('Point', activeCampus.geoStart, {
          id: 'exit-' + activeCampus.id, color: palette.walk, stroke: palette.paper,
          radius: 4.5, opacity: 1, exit: true, label: name
        },'gcj'));
      }
    }

    for (const campus of campuses) {
      const coordinate = point(campus.geoEnd);
      if (!coordinate) continue;
      const active = campus.id === activeCampus?.id;
      const minutes = estimateMinutes(state.reaches, campus);
      const reached = state.rangeMode !== 'walk' && minutes !== null && minutes <= state.limit;
      const label = (window.CAMPUS_NAMES?.[campus.id] || campus.name) + (minutes === null ? '' : ' · 地铁加接驳估计 ' + Math.round(minutes) + ' 分钟');
      features.push(makeFeature('Point', coordinate, {
        id: 'campus-' + campus.id,
        color: active ? palette.walk : reached ? palette.reach : palette.muted,
        stroke: palette.paper,
        radius: active ? 8 : reached ? 5.5 : 4.2, opacity: active || reached ? 1 : 0.78,
        label, pick: () => campusPick?.(campus)
      }, 'gcj'));
    }

    if (origin) {
      features.push(makeFeature('Point', origin, {
        id: 'departure-' + state.station.id,
        color: palette.ink, stroke: palette.paper, radius: 8, opacity: 1,
        label: '出发 · ' + state.station.name
      }));
      routePoints.push(origin);
    }

    const target = convert(point(activeCampus?.geoEnd), 'gcj', 'wgs');
    if (target) routePoints.push(target);
    return { features, routePoints };
  }

  function walkAreas(state) {
    const ring = state.catchment?.ring;
    if (state.rangeMode !== 'walk' || !ring?.length) return [];
    // Reuse the same WGS84 15-minute ORS ring as the opening city map.
    return [makeFeature('Polygon',[ring],{color:palette.reach,opacity:.21})];
  }

  function geometryFor(feature, output) {
    const transfer = coordinate => convert(coordinate, feature.input, output);
    if (feature.type === 'Point') return transfer(feature.coordinates);
    if (feature.type === 'LineString') {
      const path = feature.coordinates.map(transfer);
      return path.every(Boolean) ? path : null;
    }
    const rings = feature.coordinates.map(ring => ring.map(transfer));
    return rings.every(ring => ring.every(Boolean)) ? rings : null;
  }

  function labelNode(text) {
    const node = document.createElement('span');
    node.textContent = text;
    return node;
  }

  // One overscanned canvas stays in the same coordinate space as Leaflet's
  // overlays. Keeping labels in one pass avoids seams and repeated street names.
  function localStreets(L, map) {
    const canvas = L.DomUtil.create('canvas','atlas-streets leaflet-zoom-animated');
    canvas.setAttribute('aria-hidden','true');
    const ctx = canvas.getContext('2d');
    let frame=0, anchor, zoom, pad, painted=false;
    const schedule = () => {
      // Paint the initial background in the same task as the routes. Safari
      // can suspend rAF while a window is inactive or on another desktop.
      if(!painted || document.hidden){
        if(frame>0)cancelAnimationFrame(frame);
        if(frame!==-1)queueMicrotask(()=>{if(frame===-1 && canvas.isConnected)paint();});
        frame=-1;
      } else if(!frame)frame=requestAnimationFrame(paint);
    };
    function paint() {
      frame=0;
      const size=map.getSize();
      if (!size.x || !size.y || !window.BeijingBase?.draw) return;
      pad=Math.ceil(Math.min(170,Math.max(60,size.x*.16)));
      const width=size.x+2*pad, height=size.y+2*pad;
      const ratio=Math.min(2,window.devicePixelRatio||1);
      const offset=map.containerPointToLayerPoint([-pad,-pad]);
      const origin=map.getPixelOrigin().add(offset);
      zoom=map.getZoom();
      anchor=map.unproject(origin,zoom);
      L.DomUtil.setPosition(canvas,offset);
      canvas.style.width=width+'px';
      canvas.style.height=height+'px';
      const pixels=Math.round(width*ratio), rows=Math.round(height*ratio);
      if (canvas.width!==pixels) canvas.width=pixels;
      if (canvas.height!==rows) canvas.height=rows;
      ctx.setTransform(pixels/width,0,0,rows/height,0,0);
      ctx.clearRect(0,0,width,height);
      const project = ([lng,lat]) => {
        const p=map.project([lat,lng],zoom);
        return [p.x-origin.x,p.y-origin.y];
      };
      ctx.save();
      try {
        painted=window.BeijingBase.draw(ctx,{width,height,project,labels:true,view:'atlas'});
        canvas.hidden=!painted;
        map.getContainer().classList.toggle('has-streets',painted);
      } finally {
        ctx.restore();
      }
    }
    const StreetLayer=L.Layer.extend({
      options:{attribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap 贡献者</a>'},
      onAdd() {
        map.getPane('tilePane').append(canvas);
        window.addEventListener('beijingbase',schedule);
        schedule();
      },
      onRemove() {
        window.removeEventListener('beijingbase',schedule);
        cancelAnimationFrame(frame);
        frame=0;
        canvas.remove();
        map.getContainer().classList.remove('has-streets');
      },
      getEvents(){
        return {moveend:schedule,viewreset:schedule,resize:schedule,move:this.track,zoomanim:this.scale};
      },
      track() {
        if (!painted || frame || map.getZoom()!==zoom) return;
        const pos=map.layerPointToContainerPoint(L.DomUtil.getPosition(canvas));
        if (Math.max(Math.abs(pos.x+pad),Math.abs(pos.y+pad))>pad*.75) schedule();
      },
      scale(event){
        if (!painted) return;
        const target=map.project(anchor,event.zoom).subtract(map.project(event.center,event.zoom));
        const center=map.containerPointToLayerPoint(map.getSize().divideBy(2));
        L.DomUtil.setTransform(canvas,center.add(target),map.getZoomScale(event.zoom,zoom));
      }
    });
    return new StreetLayer();
  }

  function leafletAdapter(surface, style='streets') {
    const L = window.L;
    const map = L.map(surface, { scrollWheelZoom: false, zoomSnap: 0.5 }).setView([beijing[1], beijing[0]], 10);
    const streets=localStreets(L,map);
    if (style==='streets') streets.addTo(map);
    const groups = {};
    for (const [name, zIndex] of [['areas', 390], ['network', 400], ['scene', 410]]) {
      map.createPane('atlas-' + name).style.zIndex = zIndex;
      groups[name] = L.layerGroup().addTo(map);
    }
    L.control.scale({ imperial: false }).addTo(map);
    const latLng = ([lon, lat]) => [lat, lon];
    // Fit labels next to their points, even if panning puts a marker at an
    // edge. Never pin a label to a fixed y while its point moves underneath.
    const captions = [];
    function placeNames() {
      const size = map.getSize();
      const visible = [];
      for (const item of captions) {
        const { x, y } = map.latLngToContainerPoint(item.point);
        item.node.hidden = x < 0 || x > size.x || y < 0 || y > size.y || (item.exit && map.getZoom()<13);
        if (item.node.hidden) continue;
        item.x = x; item.y = y;
        visible.push(item);
      }
      const used=visible.map(({x,y})=>[x-10,y-10,x+10,y+10]);
      const surfaceBox=surface.getBoundingClientRect();
      for(const control of elementTools()) {
        const b=control.getBoundingClientRect();
        if (b.width && b.height) used.push([b.left-surfaceBox.left,b.top-surfaceBox.top,b.right-surfaceBox.left,b.bottom-surfaceBox.top]);
      }
      visible.sort((a,b)=>Number(a.exit)-Number(b.exit));
      visible.forEach(({node,x,y,exit})=>{
        const w = node.offsetWidth;
        const side=x<size.x/2 ? [x+14,x-w-14] : [x-w-14,x+14];
        const center=Math.max(8,Math.min(size.x-w-8,x-w/2));
        const candidates=[[side[0],y-13],[side[1],y-13],[center,y-40],[center,y+14],
          [side[0],y-40],[side[1],y-40],[side[0],y+14],[side[1],y+14]];
        if (exit) candidates.unshift([center,y-40],[center,y+14]);
        const spot=candidates.find(([a,b])=>a>=5&&a+w<=size.x-5&&b>=4&&b+26<=size.y-4&&
          used.every(([x1,y1,x2,y2])=>a>=x2+2||b>=y2+2||a+w<=x1-2||b+26<=y1-2));
        if(!spot){node.hidden=true;return;}
        const [left,top]=spot;
        used.push([left,top,left+w,top+26]);
        node.style.transform = 'translate('+Math.round(left)+'px,'+Math.round(top)+'px)';
      });
    }
    function elementTools(){
      return surface.closest('#atlas')?.querySelectorAll('.trip-map-tools,#trip-layers[open] > div,.leaflet-control') || [];
    }
    map.on('move resize zoomend', placeNames);
    return {
      name: 'leaflet',
      get style() { return map.hasLayer(streets) ? 'streets' : 'network'; },
      setStyle(style) {
        if (style==='streets') streets.addTo(map);
        else streets.remove();
      },
      set(name, features) {
        const group = groups[name].clearLayers();
        if (name === 'scene') captions.splice(0).forEach(item=>item.node.remove());
        for (const feature of features) {
          const coords = geometryFor(feature, 'wgs');
          if (!coords) continue;
          const style = feature.properties;
          const pane = 'atlas-' + name;
          if (feature.type === 'Polygon') {
            L.polygon(coords.map(ring => ring.map(latLng)), {
              pane, color: style.color, weight: 1, opacity: 0.42,
              fillOpacity: style.opacity, interactive: false
            }).addTo(group);
          } else if (feature.type === 'LineString') {
            L.polyline(coords.map(latLng), {
              pane, color: style.color, weight: style.width, opacity: style.opacity,
              dashArray: style.dash ? '6 7' : null, interactive: false
            }).addTo(group);
          } else {
            const marker = L.circleMarker(latLng(coords), {
              pane, color: style.stroke, weight: 1, fillColor: style.color,
              radius: style.radius, fillOpacity: style.opacity
            }).addTo(group);
            if (style.label && name === 'scene' && (style.radius === 8 || style.exit)) {
              const text = style.label.replace(/^出发 · | · 地铁加接驳估计.*$/g,'').replace(/^(首都医科大学附属|中国医学科学院)/,'').replace('（新院）','');
              const node = labelNode(text);
              node.className = 'trip-map-caption'+(style.exit?' is-exit':'');
              surface.append(node);
              captions.push({node,point:marker.getLatLng(),exit:!!style.exit});
              if (style.exit) marker.bindTooltip(labelNode(style.label));
            } else if (style.label) marker.bindTooltip(labelNode(style.label));
            if (style.pick) marker.on('click', style.pick);
          }
        }
        if (name === 'scene') placeNames();
      },
      fit(points, maxZoom) {
        if (!points.length) return;
        const panel = maxZoom === 15 && document.querySelector('#trip-layers[open] > div');
        const top = panel ? Math.min(surface.clientHeight * .5, panel.getBoundingClientRect().bottom - surface.getBoundingClientRect().top + 18) : 132;
        map.fitBounds(L.latLngBounds(points.map(latLng)), {
          paddingTopLeft: [56, top], paddingBottomRight: [56, panel ? 46 : 93],
          maxZoom: points.length === 2 && maxZoom === 14 ? 18 : maxZoom, animate: false
        });
      },
      refresh() { map.invalidateSize({ animate: false, pan: false }); placeNames(); },
      destroy() { map.remove(); surface.remove(); }
    };
  }

  function libraryReady(map, readyEvent, timeoutMs) {
    return new Promise((resolve, reject) => {
      const finish = (ready) => {
        clearTimeout(timer);
        map.off(readyEvent, success);
        map.off('error', fail);
        if (ready) resolve();
        else reject(new Error('Map provider is unavailable'));
      };
      const success = () => finish(true);
      const fail = () => finish(false);
      const timer = setTimeout(fail, timeoutMs);
      map.on(readyEvent, success);
      map.on('error', fail);
    });
  }

  async function mapLibreAdapter(surface) {
    const lib = window.maplibregl;
    if (!lib) throw new Error('MapLibre GL JS is unavailable');
    const map = new lib.Map({
      container: surface, style: tileStyle, center: beijing, zoom: 10, scrollZoom: false,
      attributionControl: { compact: false }
    });
    try {
      await libraryReady(map, 'load', 11000);
    } catch (error) {
      map.remove();
      throw error;
    }
    map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new lib.ScaleControl({ unit: 'metric' }), 'bottom-left');
    const groups = ['areas', 'network', 'scene'];
    const clickable = ['atlas-scene-points', 'atlas-network-points'];
    const listeners = new Map();
    const filter = type => ['==', ['geometry-type'], type];
    const prop = name => ['get', name];
    const empty = () => ({ type: 'FeatureCollection', features: [] });

    for (const source of groups) {
      map.addSource('atlas-' + source, { type: 'geojson', data: empty() });
    }
    map.addLayer({
      id: 'atlas-fill', type: 'fill', source: 'atlas-areas', filter: filter('Polygon'),
      paint: { 'fill-color': prop('color'), 'fill-opacity': prop('opacity') }
    });
    map.addLayer({
      id: 'atlas-contours', type: 'line', source: 'atlas-areas', filter: filter('Polygon'),
      paint: { 'line-color': prop('color'), 'line-opacity': 0.52, 'line-width': 1 }
    });

    for (const group of ['network', 'scene']) {
      for (const dashed of [false, true]) {
        const paint = { 'line-color': prop('color'), 'line-width': prop('width'), 'line-opacity': prop('opacity') };
        if (dashed) paint['line-dasharray'] = [2, 1.65];
        map.addLayer({
          id: 'atlas-' + group + (dashed ? '-dash' : '-lines'),
          type: 'line', source: 'atlas-' + group,
          filter: ['all', filter('LineString'), ['==', prop('dash'), dashed]],
          layout: { 'line-join': 'round', 'line-cap': 'round' }, paint
        });
      }
      map.addLayer({
        id: 'atlas-' + group + '-points', type: 'circle', source: 'atlas-' + group, filter: filter('Point'),
        paint: {
          'circle-color': prop('color'), 'circle-opacity': prop('opacity'), 'circle-radius': prop('radius'),
          'circle-stroke-color': prop('stroke'), 'circle-stroke-width': 1
        }
      });
    }

    const tooltip = new lib.Popup({ closeButton: false, closeOnClick: false, offset: 9 });
    function hovered(event) {
      return map.queryRenderedFeatures(event.point, { layers: clickable })[0];
    }
    map.on('click', event => listeners.get(hovered(event)?.properties.id)?.pick());
    map.on('mousemove', event => {
      const feature = hovered(event);
      map.getCanvas().style.cursor = listeners.has(feature?.properties.id) ? 'pointer' : '';
      if (!feature?.properties.label) {
        tooltip.remove();
        return;
      }
      tooltip.setLngLat(feature.geometry.coordinates).setText(feature.properties.label).addTo(map);
    });
    map.getCanvas().addEventListener('mouseleave', () => tooltip.remove());

    return {
      name: 'maplibre',
      set(name, features) {
        for (const id of listeners.keys()) {
          if (listeners.get(id).group === name) listeners.delete(id);
        }
        const data = empty();
        for (const feature of features) {
          const coordinates = geometryFor(feature, 'wgs');
          if (!coordinates) continue;
          const { pick, ...properties } = feature.properties;
          if (pick && properties.id) listeners.set(properties.id, { group: name, pick });
          data.features.push({ type: 'Feature', properties, geometry: { type: feature.type, coordinates } });
        }
        map.getSource('atlas-' + name).setData(data);
      },
      fit(points, maxZoom) {
        if (!points.length) return;
        const bounds = new lib.LngLatBounds();
        for (const coordinate of points) bounds.extend(coordinate);
        map.fitBounds(bounds, { padding: 36, maxZoom, duration: 0 });
      },
      refresh() { map.resize(); },
      destroy() { map.remove(); surface.remove(); }
    };
  }

  async function loadAMap(key) {
    if (window.AMap?.Map) return window.AMap;
    window._AMapSecurityConfig = { serviceHost: window.location.origin + '/_AMapService' };
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const url = new URL('https://webapi.amap.com/maps');
      url.searchParams.set('v', '2.0');
      url.searchParams.set('key', key);
      url.searchParams.set('plugin', 'AMap.ArrivalRange,AMap.Scale,AMap.ToolBar');
      script.src = url.href;
      script.async = true;
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error('AMap JSAPI was not loaded'));
      };
      const timer = setTimeout(fail, 7000);
      script.onload = () => {
        clearTimeout(timer);
        if (window.AMap?.Map) resolve();
        else fail();
      };
      script.onerror = fail;
      document.head.append(script);
    });
    return window.AMap;
  }

  async function amapAdapter(surface, key) {
    const api = await loadAMap(key);
    const map = new api.Map(surface, {
      center: convert(beijing, 'wgs', 'gcj') ?? beijing,
      mapStyle: 'amap://styles/light', zoom: 10, viewMode: '2D', scrollWheel: false,
      resizeEnable: true
    });
    try {
      await libraryReady(map, 'complete', 8500);
    } catch (error) {
      map.destroy();
      throw error;
    }
    if (api.Scale) map.addControl(new api.Scale());
    if (api.ToolBar) map.addControl(new api.ToolBar());
    const info = new api.InfoWindow({ offset: new api.Pixel(0, -8) });
    const groups = { areas: [], network: [], scene: [], transitArea: [] };

    const set = (name, features) => {
      map.remove(groups[name]);
      groups[name] = features.flatMap(feature => {
        const coords = geometryFor(feature, 'gcj');
        const style = feature.properties;
        if (!coords) return [];
        if (feature.type === 'Polygon') return [new api.Polygon({
          path: coords, fillColor: style.color, fillOpacity: style.opacity,
          strokeColor: style.color, strokeOpacity: 0.5, strokeWeight: 1, zIndex: 30, bubble: true
        })];
        if (feature.type === 'LineString') return [new api.Polyline({
          path: coords, strokeColor: style.color, strokeWeight: style.width, strokeOpacity: style.opacity,
          strokeStyle: style.dash ? 'dashed' : 'solid', zIndex: name === 'scene' ? 68 : 45, bubble: true
        })];
        const marker = new api.CircleMarker({
          center: coords, radius: style.radius, fillColor: style.color, fillOpacity: style.opacity,
          strokeColor: style.stroke, strokeWeight: 1, zIndex: name === 'scene' ? 85 : 60,
          cursor: style.pick ? 'pointer' : 'default'
        });
        if (style.label) {
          marker.on('mouseover', () => { info.setContent(labelNode(style.label)); info.open(map, coords); });
          marker.on('mouseout', () => info.close());
        }
        if (style.pick) marker.on('click', style.pick);
        return [marker];
      });
      if (groups[name].length) map.add(groups[name]);
    };

    return {
      name: 'amap',
      set,
      fit(points, maxZoom) {
        const coordinates = points.map(coordinate => convert(coordinate, 'wgs', 'gcj')).filter(Boolean);
        if (!coordinates.length) return;
        const lons = coordinates.map(coordinate => coordinate[0]);
        const lats = coordinates.map(coordinate => coordinate[1]);
        const lower = [Math.min(...lons), Math.min(...lats)];
        const upper = [Math.max(...lons), Math.max(...lats)];
        if (lower[0] === upper[0] && lower[1] === upper[1]) map.setZoomAndCenter(maxZoom, lower, true);
        else {
          map.setBounds(new api.Bounds(lower, upper), true, [36, 36, 36, 36]);
          if (map.getZoom() > maxZoom) map.setZoom(maxZoom, true);
        }
      },
      arrival(station, minutes, mode) {
        const center = convert(recordPoint(station), 'wgs', 'gcj');
        if (!center || !api.ArrivalRange) return Promise.resolve([]);
        return new Promise(resolve => {
          const timeout = setTimeout(() => resolve([]), 7500);
          const finish = bounds => { clearTimeout(timeout); resolve(bounds); };
          try {
            const request = new api.ArrivalRange();
            request.search(center, minutes, (status, result) => {
              finish(status === 'complete' && Array.isArray(result?.bounds) ? result.bounds : []);
            }, { resultType: 'polygon', policy: mode === 'subway' ? 'SUBWAY' : 'SUBWAY,BUS' });
          } catch {
            finish([]);
          }
        });
      },
      setArrival(bounds) {
        map.remove(groups.transitArea);
        groups.transitArea = bounds.filter(path => Array.isArray(path) && path.length > 2).map(path => new api.Polygon({
          path, fillColor: palette.metro, fillOpacity: 0.18, strokeColor: palette.metro,
          strokeOpacity: 0.62, strokeWeight: 1, zIndex: 30, bubble: true
        }));
        if (groups.transitArea.length) map.add(groups.transitArea);
        return groups.transitArea.length;
      },
      refresh() { if (typeof map.resize === 'function') map.resize(); },
      destroy() { map.destroy(); surface.remove(); }
    };
  }

  async function readMapConfig() {
    if (!/^https?:$/.test(window.location.protocol)) return {};
    try {
      const response = await fetch('/api/config', {
        credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(2500)
      });
      return response.ok ? await response.json() : {};
    } catch {
      return {};
    }
  }

  window.createCampusAtlas = function createCampusAtlas(element, {
    campuses = [], stations = [], lines = window.BeijingMetro?.lines ?? [], onCampusClick, onStationPick
  } = {}) {
    if (!element) return { update() {}, refresh() {} };

    installLegend(element);
    const network = networkFeatures(stations, lines, onStationPick);
    const fullExtent = [
      ...stations.map(recordPoint).filter(Boolean),
      ...campuses.map(campus => convert(point(campus.geoEnd), 'gcj', 'wgs')).filter(Boolean)
    ];
    const offlineSurface = newSurface(element);
    const state = { limit: 30, reaches: {}, rangeMode: 'samples', catchment: null };
    let provider = null;
    const toggle = document.createElement('select');
    toggle.setAttribute('aria-label','切换底图');
    toggle.id='atlas-basemap';
    toggle.append(new Option('北京街道','streets'),new Option('仅看线网','network'),new Option('在线地图','online'));
    document.getElementById('trip-layers')?.after(toggle);
    const onlineOption=toggle.options[2];
    let requestId=0, retryTimer;
    toggle.addEventListener('change', () => {
      if (toggle.value==='online') { void tryOnline(); return; }
      ++requestId;
      loading=false;
      clearTimeout(retryTimer);
      onlineOption.text='在线地图';
      if (provider?.setStyle) provider.setStyle(toggle.value);
      else switchTo(leafletAdapter(newSurface(element),toggle.value));
      report();
    });
    let selection = null;
    let transitKey = null;
    let transitRevision = 0;
    let transitNote = '';
    let loading = false;
    let hasWalkOverlay = false;

    function report() {
      const walking = state.rangeMode === 'walk';
      const sources = [];
      if (walking && hasWalkOverlay) sources.push('WorldPop', 'openrouteservice');
      if (provider?.name === 'maplibre') sources.push('OpenFreeMap');
      if (provider?.name === 'amap') sources.push('高德地图');
      if (provider?.name === 'maplibre' || (walking && hasWalkOverlay && provider?.style!=='streets')) sources.push('© OpenStreetMap 贡献者');
      statusNote(sources.length ? '数据来源：' + sources.join('、') : '');

      const connection = loading && provider?.name === 'leaflet' ? '正在连接在线底图' : '';
      const schematic = state.journey?.stops?.length > 1 && !(state.journey.coordinates?.length > 1)
        ? '蓝色虚线按站序连线' : '';
      const note = walking ? (hasWalkOverlay ? '' : '暂无步行等时圈') : transitNote;
      const feedback = document.getElementById('atlas-feedback');
      const message = [connection, note, schematic].filter(Boolean).join(' · ');
      if (feedback.textContent !== message) feedback.textContent = message;
    }

    function transitOverlay() {
      const isTransit = state.rangeMode === 'subway' || state.rangeMode === 'transit';
      const available = isTransit && state.station && provider?.arrival
        && Number.isFinite(state.limit) && state.limit >= 1 && state.limit <= 60;
      const nextKey = available ? [state.station.id, state.rangeMode, state.limit].join(':') : '';
      if (nextKey === transitKey) {
        if (isTransit && !available) transitNote = '实时公交/地铁等时圈暂不可用，显示院区估时筛选';
        if (!isTransit) transitNote = '';
        report();
        return;
      }

      transitKey = nextKey;
      const revision = ++transitRevision;
      provider?.setArrival?.([]);
      transitNote = isTransit ? '实时公交/地铁等时圈暂不可用，显示院区估时筛选' : '';
      if (!available) { report(); return; }

      const map = provider;
      const requestMode = state.rangeMode;
      const requestMinutes = state.limit;
      transitNote = '正在查询高德出发等时圈';
      report();
      map.arrival(state.station, requestMinutes, requestMode).then(bounds => {
        if (provider !== map || revision !== transitRevision) return;
        const count = map.setArrival(bounds);
        transitNote = count
          ? '高德 ' + requestMinutes + ' 分钟' + (requestMode === 'subway' ? '地铁' : '公交＋地铁') + '出发等时圈'
          : '高德未返回等时范围，显示院区估时筛选';
        report();
      });
    }

    function draw() {
      if (!provider || !element.clientWidth || !element.clientHeight) return;
      const { features, routePoints } = sceneFeatures(state, campuses, onCampusClick);
      element.classList.toggle('is-bus-view',Boolean(state.otherStops));
      const stage = state.journey?.stops?.length ?? 0;
      const areas = walkAreas(state);
      const viewKey = [state.station?.id, state.campus?.id, stage, areas.length ? 'walk' : 'route'].join(':');
      const legend = document.getElementById('atlas-legend');
      if (legend) {
        legend.querySelector('.atlas-key-area').parentNode.hidden=state.rangeMode==='samples';
        legend.children[3].hidden=state.rangeMode==='walk';
      }
      hasWalkOverlay = areas.length > 0;
      report();
      provider.set('scene', features);
      provider.set('areas', areas);
      if (selection !== viewKey) {
        selection = viewKey;
        const showSelected = state.station && state.campus && routePoints.length > 1;
        const outlines = areas.flatMap(area => area.coordinates.flat());
        if (outlines.length) provider.fit(outlines, 15);
        else if (showSelected) provider.fit(routePoints, state.otherStops ? (provider.name === 'leaflet' ? 19.5 : 18) : 14);
        else provider.fit(fullExtent, 11);
      }
      transitOverlay();
    }

    function switchTo(map) {
      const previous = provider;
      map.refresh();
      map.set('network', network);
      provider = map;
      selection = null;
      transitKey = null;
      try {
        draw();
      } catch (error) {
        provider = previous;
        throw error;
      }
      previous?.destroy();
      element.dataset.atlasProvider = map.name;
      toggle.value = map.style || 'online';
      onlineOption.text='在线地图';
    }

    async function tryOnline(transit=false) {
      if (loading && !transit) return;
      const id=++requestId;
      clearTimeout(retryTimer);
      loading=true;
      toggle.value='online';
      onlineOption.text='连接中…';
      report();
      // Public streets need no key. Only the explicit transit range action
      // can initiate the AMap JavaScript API and its arrival range request.
      const config={}; // Static edition, no local API.
      if (id!==requestId) return;
      const choices=[];
      if (transit && config.amapJsKey?.trim()) {
        choices.push(surface=>amapAdapter(surface,config.amapJsKey.trim()));
      } else if (!transit && window.maplibregl) choices.push(mapLibreAdapter);
      for (const build of choices) {
        const candidate = newSurface(element);
        candidate.style.visibility = 'hidden';
        candidate.setAttribute('aria-hidden', 'true');
        let map;
        try {
          map=await build(candidate);
          if (id!==requestId) { map.destroy(); return; }
          candidate.style.visibility='';
          candidate.removeAttribute('aria-hidden');
          loading=false;
          switchTo(map);
          return;
        } catch {
          map?.destroy();
          candidate.remove();
        }
      }
      if (id!==requestId) return;
      loading=false;
      onlineOption.text='连接失败';
      retryTimer=setTimeout(()=>{
        toggle.value=provider?.style||'online';
        onlineOption.text='在线地图';
      },1800);
      report();
    }

    const controller = {
      overview() { provider?.fit(fullExtent, 11); },
      update(values) {
        const changedMode = state.rangeMode !== values.rangeMode;
        Object.assign(state, values);
        if (changedMode && ['subway', 'transit'].includes(state.rangeMode) && !provider?.arrival) void tryOnline(true);
        if (!Number.isFinite(state.limit)) state.limit = 30;
        controller.refresh();
      },
      refresh() {
        if (!element.clientWidth || !element.clientHeight) return;
        if (!provider && window.L) return switchTo(leafletAdapter(offlineSurface));
        if (!provider) { void tryOnline(); return; }
        provider?.refresh();
        draw();
      }
    };
    document.getElementById('trip-layers')?.addEventListener('toggle', () => {
      if (state.rangeMode === 'walk') {
        selection = null;
        draw();
      } else provider?.refresh();
    });
    controller.refresh();
    return controller;
  };
  window.createCampusAtlas.fromGCJ = coordinates => convert(coordinates,'gcj','wgs');
})();
