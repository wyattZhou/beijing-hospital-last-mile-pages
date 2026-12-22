(() => {
  const colors = {
    chord: '#f6eee3',
    walk: '#ff866d',
    walkTip: '#ffb09b',
    label: '#fff5ea',
    paper: '#17171b'
  };
  const start = [0, 0];

  function validPoint(point) {
    return Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);
  }

  function clampUnit(value) {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  }

  function buildTrace(path) {
    const distances = [0];
    for (let index = 1; index < path.length; index += 1) {
      const [x, y] = path[index];
      const [previousX, previousY] = path[index - 1];
      const segment = Math.hypot(x - previousX, y - previousY);
      distances.push(distances[index - 1] + segment);
    }
    return { distances, length: distances[distances.length - 1] };
  }

  function frameRoute(width, height, end, path, stops) {
    const mobile = width < 760;
    const side = mobile ? Math.max(17, width * 0.05) : width * 0.04;
    const left = stops.length ? side : mobile ? side : width * 0.43;
    const right = width - side;
    const top = stops.length ? 0 : height * (mobile ? 0.38 : 0.13);
    const bottom = stops.length ? height : height * (mobile ? 0.90 : 0.83);
    const overlay = { left, right, top, bottom };

    const bounds = { minX: Math.min(0, end[0]), maxX: Math.max(0, end[0]), minY: Math.min(0, end[1]), maxY: Math.max(0, end[1]) };
    for (const [x, y] of path) {
      bounds.minX = Math.min(bounds.minX, x);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxY = Math.max(bounds.maxY, y);
    }

    for(const [,y] of stops) bounds.minY=Math.min(bounds.minY,y);
    const widthInset = Math.min(54, (right - left) * 0.12);
    const heightInset = Math.min(55, (bottom - top) * 0.17);
    const scale = Math.min(
      (right - left - widthInset * 2) / Math.max(1, bounds.maxX - bounds.minX),
      (bottom - top - heightInset * 2) / Math.max(1, bounds.maxY - bounds.minY)
    );
    const originX = (left + right) / 2 - (bounds.minX + bounds.maxX) * scale / 2;
    const originY = (top + bottom) / 2 - (bounds.minY + bounds.maxY) * scale / 2;
    const project = ([x, y]) => [originX + x * scale, originY + y * scale];
    return { project, mobile, overlay, scale, projectedStart: project(start), projectedEnd: project(end), path: path.map(project) };
  }

  function roundDistance(maximum) {
    const ten = 10 ** Math.floor(Math.log10(maximum));
    return (maximum / ten >= 5 ? 5 : maximum / ten >= 2 ? 2 : 1) * ten;
  }

  // Let the street network spread out from A2 before tracing the actual route.
  // Apply the mask to the map alone, before adding the straight line and labels.
  function drawStreets(context, frame, roads, progress) {
    if (!roads || progress <= 0) return;
    const { left, right, top, bottom } = frame.overlay;
    const [x, y] = frame.projectedStart;
    context.save();
    context.globalAlpha = .84 * Math.min(1, progress * 3);
    context.drawImage(roads, left, top, right-left, bottom-top);
    if (progress < 1) {
      const radius = Math.hypot(Math.max(x-left,right-x), Math.max(y-top,bottom-y));
      const edge = radius * (progress * 1.36 + .06);
      const wash = context.createRadialGradient(x,y,Math.max(0,edge-radius*.42),x,y,edge);
      wash.addColorStop(0,'#000');
      wash.addColorStop(1,'transparent');
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'destination-in';
      context.fillStyle = wash;
      context.fillRect(left,top,right-left,bottom-top);
    }
    context.restore();
  }

  function drawChord(context, frame, progress) {
    context.save();
    context.globalAlpha = .94 - progress * .41;
    context.beginPath();
    context.moveTo(...frame.projectedStart);
    context.lineTo(...frame.projectedEnd);
    context.lineWidth = 2 - .65 * progress;
    context.strokeStyle = colors.chord;
    context.lineCap = 'round';
    // A fixed dash period keeps the dashes in place as gaps open up.
    const gap = (frame.mobile ? 6 : 8) * progress;
    if (gap > 0) context.setLineDash([(frame.mobile ? 9 : 13)-gap, gap]);
    context.stroke();
    context.restore();
  }

  function drawWalk(context, frame, trace, fraction) {
    const path = frame.path;
    if (path.length < 2 || fraction <= 0 || trace.length <= 0) return;

    const cutoff = trace.length * fraction;
    let tip = path[0];
    context.save();
    context.beginPath();
    context.moveTo(...tip);
    for (let index = 1; index < path.length; index += 1) {
      if (trace.distances[index] <= cutoff) {
        tip = path[index];
        context.lineTo(...tip);
        continue;
      }
      const previous = trace.distances[index - 1];
      const throughSegment = (cutoff - previous) / (trace.distances[index] - previous);
      const [x, y] = path[index - 1];
      const [nextX, nextY] = path[index];
      tip = [x + throughSegment * (nextX - x), y + throughSegment * (nextY - y)];
      context.lineTo(...tip);
      break;
    }

    context.lineWidth = frame.mobile ? 3.35 : 4.6;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = colors.walk;
    context.shadowColor = 'rgba(244, 91, 69, 0.48)';
    context.shadowBlur = frame.mobile ? 8 : 13;
    context.stroke();
    if (fraction < 0.997) {
      context.beginPath();
      context.arc(...tip, frame.mobile ? 3.4 : 4.35, 0, Math.PI * 2);
      context.fillStyle = colors.walkTip;
      context.fill();
    }
    context.restore();
  }

  function drawEndpoint(context, [x, y], { label, hospital, active, frame }) {
    const radius = frame.mobile ? 5.6 : 7;
    const color = hospital && active ? colors.walk : colors.chord;
    context.save();
    context.lineWidth = hospital ? 1.7 : 1.5;
    context.strokeStyle = color;
    context.fillStyle = colors.paper;

    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    if (!hospital || active) {
      context.beginPath();
      context.arc(x, y, radius * 0.35, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
    }

    const fontSize = frame.mobile ? 12 : 16;
    context.textBaseline = 'middle';
    context.font = hospital
      ? '600 ' + fontSize + 'px "PingFang SC", "Microsoft YaHei", sans-serif'
      : '650 ' + fontSize + 'px "Helvetica Neue", "PingFang SC", sans-serif';
    const labelWidth = context.measureText(label).width;
    const toRight = hospital && x + 15 + labelWidth <= frame.overlay.right;
    context.textAlign = toRight ? 'left' : 'right';
    // Hold the station name above the diagonal at every viewport size.
    const textX = hospital ? (toRight ? x + radius + 8 : x - radius - 8)
                           : Math.min(frame.overlay.right, x + labelWidth * .68);
    const slope = (y - frame.projectedEnd[1]) / Math.max(1, x - frame.projectedEnd[0]);
    const lift = hospital ? 10 : fontSize + (x + labelWidth - textX) * slope;
    context.fillStyle = colors.label;
    context.fillText(label, textX, y - lift);
    context.restore();
  }

  function drawScale(context, frame) {
    const meters = roundDistance(64 / frame.scale);
    if (meters < 1) return;
    const { left, bottom } = frame.overlay;
    const x = left + (frame.mobile ? 8 : 16);
    const y = bottom - 6;
    const length = meters * frame.scale;
    context.save();
    context.strokeStyle = 'rgba(246, 238, 227, 0.44)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, y - 3);
    context.lineTo(x, y + 2);
    context.moveTo(x, y);
    context.lineTo(x + length, y);
    context.moveTo(x + length, y - 3);
    context.lineTo(x + length, y + 2);
    context.stroke();
    context.textAlign = 'left';
    context.textBaseline = 'bottom';
    context.fillStyle = 'rgba(246, 238, 227, 0.68)';
    context.font = '500 10px "Helvetica Neue", "PingFang SC", sans-serif';
    const text = meters >= 1000 ? meters / 1000 + ' km' : meters + ' m';
    context.fillText(text, x, y - 6);
    context.restore();
  }

  window.createOpeningRoute = function createOpeningRoute(canvas, campus, stops=[]) {
    const context = canvas?.getContext('2d', { alpha: true });
    if (!context || !validPoint(campus?.end)) return { render() {}, resize() {} };

    const path = Array.isArray(campus.path) && campus.path.every(validPoint) ? campus.path : [];
    const trace = buildTrace(path);
    // In this local frame y increases southwards. The southernmost vertex is
    // the turn from 南四环西路辅路 onto 樊羊路辅路 in the Tiantan route.
    const corner = path.reduce((i,p,j) => p[1] > path[i][1] ? j : i, 0);
    const turn = trace.length ? trace.distances[corner] / trace.length : 0;
    let viewport = null;
    let state = { streets: 0, trace: 0 };

    function streets(){
      if(!viewport||!window.BeijingBase?.ready)return;
      const {frame}=viewport;
      const {left,top,right,bottom}=frame.overlay;
      const [x,y]=frame.projectedStart;
      const [lon,lat]=campus.geoStart;
      const sy=frame.scale*6371008.8*Math.PI/180,sx=sy*Math.cos(lat*Math.PI/180);
      viewport.roads=window.BeijingBase.routeLayer(right-left,bottom-top,([u,v])=>[x-left+(u-lon)*sx,y-top+(lat-v)*sy],true,true);
    }

    function paint() {
      if (!viewport) return;
      const { width, height, frame } = viewport;
      context.clearRect(0, 0, width, height);
      drawStreets(context, frame, viewport.roads, state.streets);
      drawChord(context, frame, state.streets);
      drawWalk(context, frame, trace, state.trace);
      if(stops.length){
        context.save();
        context.font='600 '+getComputedStyle(canvas).fontSize+' sans-serif';
        context.lineWidth=3;
        context.strokeStyle='#19181d';
        for(const [x,y,label,bus,dx,dy] of [[...campus.end,'天坛医院',false,12,5],[0,0,'花乡东桥 A2 口',false,0,-14],...stops]){
          const [u,v]=frame.project([x,y]);
          context.fillStyle=bus?'#89cfee':colors.label;
          context.beginPath();
          context.arc(u,v,bus?6:4,0,2*Math.PI);
          context.stroke(); context.fill();
          context.textAlign=dx>0?'left':'right';
          context.strokeText(label,u+dx,v+dy);
          context.fillText(label,u+dx,v+dy);
        }
        context.restore();
        return;
      }
      drawEndpoint(context, frame.projectedStart, { label: '花乡东桥 A2 口', hospital: false, active: true, frame });
      drawEndpoint(context, frame.projectedEnd, { label: '天坛医院', hospital: true, active: state.trace >= 0.997, frame });
      if (state.streets > 0) {
        context.save();
        context.globalAlpha = state.streets;
        drawScale(context, frame);
        context.restore();
      }
    }

    function resize() {
      const { width, height } = {width:canvas.clientWidth,height:canvas.clientHeight};
      if (width < 2 || height < 2) {
        viewport = null;
        return;
      }
      const deviceScale = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * deviceScale);
      const pixelHeight = Math.round(height * deviceScale);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      viewport = { width, height, frame: frameRoute(width, height, campus.end, path, stops) };
      streets();
      paint();
    }

    function render(input = {}) {
      state = {
        streets: clampUnit(input.streets),
        trace: turn * clampUnit(input.west) + (1-turn) * clampUnit(input.north)
      };
      if (viewport) paint();
      else resize();
    }

    if(!window.BeijingBase?.ready)window.addEventListener('beijingbase',()=>{streets();paint();},{once:true});
    resize();
    return { render, resize };
  };
})();
