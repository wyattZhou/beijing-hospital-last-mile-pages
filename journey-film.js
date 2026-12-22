(() => {
  'use strict';

  const colors = {
    paper: '#f4f1e9', paperLight: '#fbf8f1', mist: '#e7e2d8', ink: '#1b1919', signal: '#ae3824',
  };
  const copy = {
    empty: '选择一趟行程', train: '地铁车厢', exit: '地面出口', walk: '走向医院', arrived: '到达医院',
  };
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const ease = (value) => value * value * (3 - 2 * value);
  const isPoint = (point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);

  function makePath(points) {
    const vertices = [];
    const lengths = [];
    let total = 0;
    for (const point of Array.isArray(points) ? points.filter(isPoint) : []) {
      if (!vertices.length) {
        vertices.push(point);
        lengths.push(0);
        continue;
      }
      const last = vertices.at(-1);
      const length = Math.hypot(point[0] - last[0], point[1] - last[1]);
      if (length < 0.05) continue;
      total += length;
      vertices.push(point);
      lengths.push(total);
    }
    if (!total) return null;

    function pointAt(distance) {
      const target = clamp(distance, 0, total);
      let low = 1;
      let high = lengths.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (lengths[mid] < target) low = mid + 1;
        else high = mid;
      }
      const from = vertices[low - 1];
      const to = vertices[low];
      const progress = (target - lengths[low - 1]) / (lengths[low] - lengths[low - 1]);
      return [from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress];
    }

    function headingAt(distance, look = 10) {
      const start = pointAt(distance - look * 0.35);
      const end = pointAt(distance + look);
      const dx = end[0] - start[0];
      const dy = end[1] - start[1];
      const size = Math.hypot(dx, dy);
      return size ? [dx / size, dy / size] : [1, 0];
    }

    return { pointAt, headingAt, total };
  }

  function stroke(ctx, points, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    points.slice(1).forEach((point) => ctx.lineTo(...point));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function polygon(ctx, points, fill, outline, width = 1) {
    if (points.some((point) => !point)) return;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    points.slice(1).forEach((point) => ctx.lineTo(...point));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (!outline) return;
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function box(ctx, x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }

  function label(ctx, value, x, y, size, color, { align = 'left', weight = 600, maxWidth } = {}) {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    if (maxWidth) ctx.fillText(String(value), x, y, maxWidth);
    else ctx.fillText(String(value), x, y);
  }

  function arrivalBoard(ctx, campus, w, h, size) {
    const left = w * 0.5;
    const top = h * 0.35;
      box(ctx, w * 0.50 - 83 * size, top, 166 * size, 69 * size, colors.signal);
      label(ctx, campus.exit || '出口', left, top + 24 * size, 28 * size, colors.paperLight, { align: 'center', maxWidth: 147 * size });
      label(ctx, campus.station, left, top + 51 * size, 15 * size, colors.paperLight, { align: 'center', maxWidth: 151 * size });
  }

  function trainScene(ctx, w, h, scale, view) {
    const { campus, from, stops, stopIndex, trainProgress, openness } = view;
    const center = w * 0.5;
    const frameWidth = Math.min(w * 0.47, h * 0.83);
    // Paint on an integer grid. Keep route typography on the original HiDPI canvas.
    const H=270, W=Math.max(200,2*Math.round(w/h*H*.5)), mid=W/2;
    const D=Math.round(Math.min(W*.235,H*.415)), left=mid-D;
    const open=Math.round(D*openness*.84);
    const ink='#171520',deep='#2f2432', dark='#422e3a', bronze='#89534d', sun='#ffd195';
    const pixel=(x,y,b,a,color)=>box(g,Math.round(x),Math.round(y),Math.round(b),Math.round(a),color);
    const slab=(color,...points)=>polygon(g,points,color);
    function seam(x,y,u,v,color,size=1){
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(u-x),Math.abs(v-y))));
      for(let i=0;i<=n;i++)pixel(x+(u-x)*i/n,y+(v-y)*i/n,size,size,color);
    }
    function light(x,y,r,color){
      const a=g.createRadialGradient(x,y,0,x,y,r);
      a.addColorStop(0,color); a.addColorStop(1,color.slice(0,7)+'00');
      pixel(x-r,y-r,2*r,2*r,a);
    }
    const plate=(width,height)=>{
      const art=document.createElement('canvas');art.width=width;art.height=height;
      return art;
    };
    const tiles=trainScene.tiles || (trainScene.tiles = new WeakMap());
    let saved=tiles.get(ctx);
    let g;
    if(!saved || saved.surface.width!==W){
      saved={surface:plate(W,H),city:plate(600,153)};
      tiles.set(ctx,saved);
      // A repeating strip of sunlit roofs. Far skyline and viaduct travel at different speeds.
      g=saved.city.getContext('2d');
      let seed=51;
      const rand=n=>Math.floor(((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)*n);
      for(let x=0;x<600;x+=30){
        let y=73+rand(42);
        pixel(x,y,29,150-y,'#985860');pixel(x+2,y-3,19,4,'#985860');
        pixel(x+6,y-8,1,7,'#a36565');
        pixel(x,y,3,140-y,'#cf7a63');pixel(x,y,23,1,'#ffbd78');
        pixel(x+21,y+1,8,148-y,'#634055');
        for(let r=y+4;r<146;r+=6){
          pixel(x+5,r,14,3,'#6d4452');
          for(let j=0;j<3;j++)pixel(x+5+j*5,r,3,3,rand(4)?'#b26b61':'#ffbf68');
          pixel(x+23,r,4,3,'#453044');
        }
      }
    }
    g=saved.surface.getContext('2d');
    const time=trainProgress*(2-trainProgress);
    pixel(0,0,W,H,ink);
    const sky=g.createLinearGradient(0,53,0,130);
    sky.addColorStop(0,'#644959');sky.addColorStop(.62,'#fa9764');sky.addColorStop(1,'#ffe4ab');
    pixel(0,47,W,110,sky);
    light(W*.73,93,57,'#ffdf936d');
    for(let i=-8;i<=8;i++){
      const a=Math.ceil(Math.sqrt(65-i*i));
      pixel(W*.73-a,93+i,a*2,1,'#ffecaf');
    }
    for(let x=-Math.round(time*850)%600;x<W;x+=600)g.drawImage(saved.city,x,0);
    for(let x=-Math.round(time*1530)%167;x<W;x+=167){
      pixel(x,52,5,98,dark);pixel(x+5,52,1,98,'#e29563');
      pixel(x-4,65,14,3,deep);pixel(x-2,73,10,2,bronze);
      seam(x+5,132,x+43,88,dark,3);
    }
    pixel(0,123,W,1,dark);pixel(0,129,W,2,dark);pixel(0,132,W,23,deep);
    for(let x=-Math.round(time*1530)%19;x<W;x+=19)pixel(x,123,1,11,dark);
    // The platform wall slides into the frame just before the doors open.
    if(trainProgress>.905){
      const start=Math.round(W*(1-ease(clamp((trainProgress-.905)/.095))));
      pixel(start,43,W,171,'#f9d5a0');
      for(let x=start;x<W;x+=34)pixel(x,43,2,115,'#e2ad86');
      pixel(start,50,W,19,'#815751');pixel(start,55,W,4,'#fff3cc');
      pixel(start,127,W,4,'#ab4434');pixel(start,132,W,2,'#d87850');
      pixel(start,148,W,60,'#cb987b');
      pixel(start,157,W,3,'#795754');pixel(start,161,W,54,'#f3c89f');
      pixel(start,188,W,10,'#eb9752');pixel(start,190,W,1,'#fdc978');
      for(let x=start;x<W;x+=12)pixel(x,193,8,2,'#b36743');
    }
    // Door panels slide into the wall behind the side windows.
    g.save();
    g.beginPath();g.rect(left,49,D*2,164);g.clip();
    // Door glazing, rubber bead, vertical seals and brushed metal kick plates.
    for(const side of [1,-1]){
      g.save();
      if(side===-1){g.translate(W,0);g.scale(-1,1);}
      const a=left-open, b=a+D;
      const metal=g.createLinearGradient(0,49,0,214);
      metal.addColorStop(0,'#744a47');metal.addColorStop(.1,'#bd8565');
      metal.addColorStop(.53,'#b5735c');metal.addColorStop(1,'#49303c');
      pixel(a,49,D,23,metal);pixel(a,72,12,66,metal);
      pixel(b-12,72,12,66,metal);pixel(a,138,D,78,metal);
      pixel(a,50,3,164,dark);pixel(a+3,53,1,158,'#f4b281');
      pixel(b-3,50,3,164,ink);pixel(b-5,52,2,159,bronze);
      pixel(b-6,55,1,144,'#f9aa66');pixel(a,51,D,2,ink);
      for(let i=0;i<2;i++){
        const x=a+10+i*(D-23);
        pixel(x,72,3,66,ink);pixel(x-1,76,1,59,bronze);
        pixel(x-1,139,4,1,'#fda569');
      }
      pixel(a+11,70,D-22,4,ink);
      pixel(a+11,136,D-22,4,ink);pixel(a+13,140,D-26,1,sun);
      pixel(a+13,74,D-26,2,'#723c45a3');pixel(a+13,133,D-26,3,'#20152880');
      for(let x of [a+13,b-16]){
        pixel(x,74,3,2,ink);pixel(x,134,3,2,ink);
      }
      // Sun streaks in the glass.
      g.save();g.beginPath();g.rect(a+13,74,D-26,62);g.clip();
      for(let j of [0,18,31]){
        let x=a+28+j, d=j===0?14:4;
        slab('#ffe8c333',[x,74],[x+d,74],[x+d-33,136],[x-33,136]);
      }
      g.restore();
      pixel(a,161,D-3,8,'#7b2833');pixel(a,161,D-3,4,'#c04130');
      pixel(a,161,D-3,1,'#ff9156');pixel(a,169,D-3,1,'#ffaf604d');
      pixel(a+6,194,D-15,16,deep);pixel(a+6,194,D-15,1,'#c38568');
      pixel(a+6,196,D-15,11,'#5c4049');pixel(a+9,199,D-22,2,'#79514e');
      for(let x of [a+9,b-13]){pixel(x,204,1,1,sun);pixel(x,197,1,1,sun);}
      pixel(b-15,145,6,10,dark);pixel(b-14,146,3,7,'#d79470');
      pixel(b-14,146,1,7,'#ffcf95');
      g.restore();
    }
    g.restore();
    // Ceiling cove lights, windows, seats, rails and hanging loops converge on the doorway.
    pixel(0,0,W,49,deep);pixel(0,0,W,5,ink);
    pixel(0,6,W,1,'#593b44');pixel(0,46,W,5,ink);
    for(const side of [1,-1]){
      g.save();
      if(side===-1){g.translate(W,0);g.scale(-1,1);}
      const l=left;
      slab('#5e3a43',[0,25],[l,45],[l,69],[0,53]);
      slab('#251925',[0,47],[l,60],[l,68],[0,54]);
      seam(0,30,l,47,'#a36150',5);seam(0,30,l,47,'#ffd48a',3);
      seam(0,31,l,48,'#fff1b6');seam(0,53,l,67,'#f69d66');
      slab('#f6d49438',[0,54],[l*.42,60],[0,124]);
      slab('#fdf0d12a',[l*.49,61],[l*.55,62],[l*.1,140],[l*.04,140]);
      pixel(l-19,50,21,163,ink);pixel(l-15,54,13,155,bronze);
      pixel(l-14,54,2,155,'#f3a363');pixel(l-6,55,2,155,'#503645');
      pixel(l-18,85,2,49,'#c7755a');pixel(l-13,147,10,18,dark);
      pixel(l-10,150,4,5,'#ce4036');pixel(l-11,160,7,1,sun);
      pixel(0,137,l-19,78,dark);pixel(0,137,l-19,3,ink);pixel(0,141,l-19,2,'#da8663');
      pixel(0,144,l-19,1,'#fdcc80');pixel(0,148,l-19,13,'#6f403e');
      slab('#281e2a',[0,158],[l-28,151],[l-25,185],[l-17,191],[l-17,216],[0,230]);
      slab('#9c3938',[0,161],[l-33,155],[l-30,183],[0,191]);
      seam(0,162,l-34,155,'#ec794d',2);
      slab('#642934',[0,189],[l-29,181],[l-20,189],[0,203]);
      slab('#ba4d39',[0,191],[l-29,183],[l-20,187],[0,199]);
      seam(0,199,l-21,187,'#f38455',2);
      for(let x=l-34;x>6;x-=31){
        seam(x,155,x+2,187,'#552737',2);seam(x,184,x-7,197,dark);
      }
      for(let x of [Math.round(l*.23),l-24]){
        pixel(x-3,39,7,181,ink);pixel(x-2,39,4,175,'#9a6253');
        pixel(x,39,1,175,'#ffd191');pixel(x+2,39,1,175,'#d68856');
        for(let y of [42,137,178]){pixel(x-4,y,9,4,dark);pixel(x-4,y,9,1,'#c97d57');}
      }
      seam(0,22,l-18,43,ink,4);seam(0,22,l-18,43,bronze,2);seam(0,22,l-18,43,sun);
      for(let j=0;j<3;j++){
        const x=Math.round(l*(.09+j*.27)),y=25+j*6,d=11-j*2;
        let sx=x+Math.round(2*Math.sin(55*trainProgress+j*.3)*side);
        let yy=y+28-j*3;
        seam(x,y,sx,yy,ink,4);pixel(x-1,y-3,6,5,dark);pixel(x,y-4,4,1,'#d59167');
        pixel(sx-1,yy-2,6,4,'#a7654d');pixel(sx,yy-2,4,1,sun);
        seam(sx,yy,sx-d,yy+d+5,ink,3);
        seam(sx+2,yy,sx+d+2,yy+d+5,ink,3);
        pixel(sx-d,yy+d+5,d*2+5,4,ink);pixel(sx-d+2,yy+d+8,d*2+1,1,'#c7774b');
      }
      light(l*.5,41,46,'#fd9f513d');
      g.restore();
    }
    const border=Math.round(Math.max(frameWidth,Math.min(w*.61,380*scale))*W/w/2);
    pixel(mid-border-3,18,2*border+6,24,ink);
    pixel(mid-border-2,17,2*border+4,1,'#72413f');
    pixel(mid-border-2,41,2*border+4,1,'#795249');
    for(const sign of [-1,1]){
      const x=mid+sign*(border-5);
      pixel(x-2,20,4,20,'#1f1822');
      for(let y of [21,37])pixel(x-1,y,2,2,'#906552');
      pixel(x-6,46,12,2,openness?'#ffd487':'#b23a34');
      light(x,47,13,openness?'#ffb05087':'#f2402862');
    }
    slab('#ffb76e2b',[W*.79,54],[W,52],[W,87],[W*.47,217],[W*.25,217]);
    slab('#ffaf6e1b',[W,87],[W,95],[W*.6,211],[W*.55,211]);
    pixel(left,211,2*D,4,'#916254');pixel(left,212,2*D,1,'#fbc17b');
    const shade=g.createLinearGradient(0,177,0,270);
    shade.addColorStop(0,'#14131b00');shade.addColorStop(.48,'#14131bda');shade.addColorStop(1,'#121019');
    pixel(0,177,W,94,shade);
    ctx.save(); ctx.imageSmoothingEnabled=false;
    ctx.drawImage(saved.surface,0,0,w,h); ctx.restore();
    if(openness>0){
      ctx.save();ctx.beginPath();ctx.rect(center-open*w/W,h*.19,open*2*w/W,h*.58);ctx.clip();
      arrivalBoard(ctx,campus,w,h,scale);ctx.restore();
    }

    const station = stops[stopIndex];
    const next = stops[stopIndex + 1];
    const stationLine = openness ? '到站' : (station?.transfer ? '换乘' : (next ? '下一站' : '到站'));
    const stationName = openness ? campus.station : (station?.transfer ? station.name : (next?.name || station?.name || campus.station));
    const line = station?.line || next?.line;
    const signWidth = Math.max(frameWidth, Math.min(w * 0.61, 380 * scale));
    box(ctx, center - signWidth * .45, h * .075, signWidth * .9, h * .072, '#101012');
    label(ctx, `${stationLine}  ${stationName}`, center, h * 0.112, Math.max(15, 23 * scale), '#ffddb0', { align: 'center', maxWidth: signWidth * 0.86 });
    if (line) label(ctx, line, center, h * .044, Math.max(11, 12 * scale), '#f6c89f', { align: 'center', maxWidth: signWidth * .82 });

    const railLeft = w * 0.095;
    const railRight = w * 0.905;
    const railY = h * 0.82;
    const traveledX = railLeft + (railRight - railLeft) * trainProgress;
    stroke(ctx, [[railLeft, railY], [railRight, railY]], '#7c6f74', 1.2 * scale);
    stroke(ctx, [[railLeft, railY], [traveledX, railY]], '#f0b184', 2 * scale);
    stops.forEach((stop) => {
      const x = railLeft + (railRight - railLeft) * stop.ratio;
      ctx.beginPath();
      ctx.arc(x, railY, Math.max(1.4, 2.6 * scale), 0, Math.PI * 2);
      ctx.fillStyle = stop.ratio <= trainProgress ? '#f6c89f' : '#a09396';
      ctx.fill();
    });
    label(ctx, from || stops[0]?.name || '', railLeft, railY - 16 * scale, 12 * scale, '#ded4d2', { maxWidth: w * 0.28 });
    label(ctx, campus.station, railRight, railY - 16 * scale, 12 * scale, '#ded4d2', { align: 'right', maxWidth: w * 0.28 });

  }

  // Side elevation for bicycle and transit legs. Use the same scenery in the
  // platform window so changing a mode keeps the horizon and rider in place.
  function drawProfile(ctx, w, h, scale, choice, progress, preview = false, arrived = false) {
    const baseline = h * .64;
    const x = w * (.16 + .68 * progress);
    const tone = '#463d37';
    const scarlet = colors.signal;
    const size = Math.max(.65, scale);
    // A side-on distance ruler, independent of any street geometry.
    const W=Math.max(192,Math.round(w/h*300)), base=192;
    const boards=drawProfile.boards || (drawProfile.boards=new WeakMap());
    let board=boards.get(ctx);
    if(!board||board.width!==W){
      board=document.createElement('canvas');
      board.width=W;board.height=300;
      boards.set(ctx,board);
    }
    const c=board.getContext('2d'), round=Math.round;
    const block=(u,v,b,a,col)=>box(c,round(u),round(v),round(b),round(a),col);
    function rod(u,v,a,b,col,t=1){
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(a-u),Math.abs(b-v))));
      for(let j=0;j<=n;j++)block(u+j*(a-u)/n,v+j*(b-v)/n,t,t,col);
    }
    function disc(u,v,r,col){
      for(let j=-r;j<=r;j++){
        const a=round(Math.sqrt((r+.25)**2-j*j));
        block(u-a,v+j,a*2+1,1,col);
      }
    }
    const black='#292130',metal='#62414a',red='#c13e2d',coral='#ef6036',peach='#ffd995';
    const sky=c.createLinearGradient(0,0,0,base);
    sky.addColorStop(0,'#f7f4ed');sky.addColorStop(.53,'#f8e9d8');sky.addColorStop(1,'#e99d72');
    block(0,0,W,base,sky);block(0,base,W,300-base,'#f8f2e7');
    disc(W*.74-progress*5,124,16,'#fffbce');
    block(W*.74-progress*5-28,131,25,1,'#f6ce9f');
    // Five moving layers: haze, distant roofs, apartment blocks, trees and rider.
    for(let i=0;i<23;i++){
      const u=(i*107+2*W-progress*19)%(W+44)-31,v=104+i*17%32;
      block(u,v,19+i%8,1,'#fff8e2bb');block(u+6,v-1,8,1,'#fff8e2aa');
    }
    for(let i=0;i<W/18+5;i++){
      const u=i*18-round(progress*36)-9,v=130+(i*13)%28;
      block(u,v,17,base-v,'#d6a18d');
      block(u+3,v-3,9,4,'#d6a18d');block(u+6,v-6,1,4,'#d6a18d');
      for(let k=0;k<4;k++)block(u+3,v+4+k*4,12,2,'#eaba97');
    }
    for(let i=0;i<W/33+6;i++){
      let u=i*33-round(progress*123)-6,v=142+(i*17)%27;
      block(u,v,30,base-v,'#ac7971');block(u+24,v,6,base-v,'#865967');
      block(u+2,v-2,16,2,'#ae8077');block(u,v,30,1,peach);
      for(let k=v+4;k<184;k+=6){
        block(u+2,k,20,3,'#815865');
        for(let j=0;j<4;j++)block(u+3+j*5,k,3,3,(i+j+k)%3?'#d89e7e':'#ffce83');
      }
    }
    block(0,178,W,14,'#9c6c62');block(0,184,W,8,'#bb8570');block(0,188,W,4,'#d59773');
    block(0,183,W,1,'#fbd297');
    for(let i=0;i<W/98+5;i++){
      let u=i*98-round(progress*259)-8;
      block(u,141,2,41,metal);rod(u,146,u+8,140,metal);block(u+8,140,8,2,metal);block(u+9,142,6,1,peach);
      for(let j of [41,67]){
        const v=155+(j+i*7)%11;
        block(u+j,v,2,182-v,metal);
        for(let k=0;k<9;k++){
          let a=u+j+round(7*Math.sin(2.4*k)),b=v+round(6*Math.cos(2.4*k));
          disc(a,b,4,k%3?'#85464a':'#a24838');
          block(a-2,b-4,5,2,'#d36b40');block(a,b-5,2,1,'#ffa252');
        }
        rod(u+j,v+14,u+j+6,v+6,metal);
      }
    }
    if (arrived) {
      const u=round(W*.58);
      block(u-49,90,97,99,'#4f3442');
      block(u-48,91,95,97,'#ce9579');
      block(u-48,91,9,97,'#eeb184');
      block(u+37,91,10,97,'#75465a');
      block(u-42,87,82,3,'#fbd497');
      for(let j=0;j<5;j++) for(let k=0;k<7;k++) {
        block(u-36+k*10,111+j*10,7,7,'#4f3442');
        block(u-35+k*10,112+j*10,5,5,(k+j*3)%5?'#91615f':peach);
      }
      block(u-6,98,12,4,red);block(u-2,94,4,12,red);
      block(u-49,163,95,25,'#553544');
      block(u-22,164,42,24,peach);block(u-20,165,38,23,'#c66a47');
      block(u-1,165,2,23,metal);
      block(u-52,157,104,5,'#703640');block(u-51,157,102,2,'#ec763c');
      block(u-36,188,72,4,'#593b49');
      block(u-38,190,76,2,'#c28975');
    }
    c.save();c.translate(round(x/w*W),base);
    const angle=progress*2*Math.PI*6;
    function wheel(u,v,r,hollow){
      if(hollow){
        for(let i=0;i<8;i++){
          let a=angle+i*Math.PI*.25;
          rod(u,v,u+round(Math.cos(a)*r),v+round(Math.sin(a)*r),'#ffeab5');
        }
        for(let i=0;i<84;i++){
          let a=i/84*Math.PI*2;
          block(u+Math.cos(a)*(r-.5)-1,v+Math.sin(a)*(r-.5)-1,2,2,black);
        }
      }else{
        disc(u,v,r,black);disc(u,v,r-3,'#8c6970');disc(u,v,2,metal);
        block(u+Math.cos(angle)*3,v+Math.sin(angle)*3,1,1,peach);
      }
      block(u-1,v-1,2,2,black);
    }
    if(choice.kind==='bus'){
      block(-48,-2,98,2,'#572d3588');
      block(-52,-40,103,32,black);block(-50,-42,96,35,black);
      block(-51,-33,103,24,black);block(-39,-44,25,2,metal);block(-38,-45,22,1,peach);
      block(-50,-41,95,2,peach);block(-51,-39,99,3,red);
      block(-50,-35,98,16,'#ffbf70');block(-50,-35,98,2,'#ffe19a');
      for(let i=0;i<9;i++){
        const j=-49+i*11;
        block(j,-36,2,17,black);
        block(j+2,-32,9,12,'#ba6b52');
        rod(j+7,-32,j+3,-26,'#e69760',2);
        if(i===2||i===6)continue;
        disc(j+5,-26+i%2,2,deepColor(i));block(j+2,-23+i%2,7,4,deepColor(i));
      }
      block(-51,-19,102,10,red);block(-51,-19,102,4,peach);
      block(-51,-15,102,2,coral);block(-50,-10,100,2,'#87323a');
      for(let j of [-29,17]){
        block(j,-36,14,27,black);
        for(let k of [j+1,j+7]){
          block(k,-34,5,23,metal);block(k,-33,5,12,'#d8804c');
          block(k+2,-32,1,16,'#ffce7d');block(k,-17,5,6,'#433143');
        }
      }
      for(let j of [-43,35])wheel(j,-7,7,false);
      for(let j=0;j<4;j++)block(-17,-13+j,11,1,j%2?red:metal);
      block(46,-15,5,3,'#fff4c4');block(-51,-14,3,3,'#ff7856');
      block(48,-34,6,2,black);block(53,-34,2,5,black);
      function deepColor(i){return i%2?'#492d38':'#673c42';}
    }else if(choice.kind==='bike'){
      block(-31,-1,62,1,'#572d3599');
      for(let dx of [-18,18])wheel(dx,-11,10,true);
      const pedal=sign=>[Math.cos(angle)*5*sign,-12+Math.sin(angle)*5*sign];
      function leg(sign,col){
        const [a,b]=pedal(sign);
        const kneeX=4+Math.cos(angle)*sign*2+(b+12)*.46;
        const kneeY=-22+(b+12)*.6;
        rod(-7,-28,kneeX,kneeY,col,4);
        rod(kneeX,kneeY,a-1,b-3,col,3);
        block(a-2,b-2,6,2,black);block(a-2,b,7,1,peach);
      }
      leg(-1,metal);
      for(let [u,v,a,b] of [[-18,-11,-9,-26],[-18,-11,0,-12],[0,-12,12,-25],[0,-12,-10,-29],[-8,-23,12,-24],[18,-11,11,-28]])rod(u,v,a,b,red,2);
      block(-13,-30,8,2,black);rod(12,-26,12,-33,black,2);block(10,-34,6,2,black);
      disc(0,-12,3,black);
      leg(1,black);
      const sway=round(Math.cos(angle*2));
      c.translate(0,sway);
      rod(-7,-31,0,-42,red,6);rod(-9,-32,-3,-42,coral,3);
      rod(-11,-34,-5,-44,metal,4);rod(-12,-34,-7,-43,black,3);
      block(3,-47,3,6,'#d37c4b');disc(4,-49,5,black);
      block(5,-50,5,6,'#ffb968');block(8,-49,1,1,black);
      block(1,-52,10,3,black);block(3,-53,6,1,peach);
      rod(3,-40,7,-33,red,3);rod(7,-33,12,-34,coral,3);block(12,-34,3,2,peach);
    }else{
      const stride=Math.sin(progress*49);
      for(const d of [-1,1]){
        rod(0,-17,d*stride*8,-3,black,3);
        block(d*stride*8,-2,5,2,black);
      }
      block(-3,-31,8,15,red);block(-4,-29,2,12,metal);disc(1,-36,5,black);
      block(3,-36,4,5,'#fcad68');rod(0,-28,-stride*9,-20,coral,3);
    }
    c.restore();
    ctx.save();ctx.imageSmoothingEnabled=false;
    ctx.drawImage(board,0,0,w,h);ctx.restore();
    if (preview) return;
    box(ctx, 0, baseline, w, 3, tone);
    for (let i = 0; i < 60; i++) box(ctx, i * w / 60, baseline + 3, 1, i % 6 ? 6 : 15, '#9c8a75');
    box(ctx, w * .16, baseline, x - w * .16, 4, scarlet);
    label(ctx, choice.label + '示意', w/2, h*.22, 17*size, tone, {align:'center'});
    label(ctx, Math.round(choice.meters*progress)+' 米', w/2,h*.307,32*size,scarlet,{align:'center'});
  }

  // The decision panel is built into a station wall. The right-hand opening
  // holds the same pixel city as the moving street, with no white overlay.
  function platform(ctx,w,h,scale,route,arrived) {
    const x = w<800?0:w*.515, width=w-x;
    const top=w<800?h*.70:0, height=h-top;
    const choice=route.preview||{kind:'walk'};
    const floor=top+height*.76;
    box(ctx,0,0,w,h,'#17171b');
    ctx.save();
    ctx.beginPath();ctx.rect(x,top,width,height);ctx.clip();
    const artH=w<800?height/.55:height*1.12;
    ctx.translate(x,floor-artH*.64);
    drawProfile(ctx,width,artH,scale,choice,arrived ? .15 : .43,true,arrived);
    ctx.restore();
    if(w<800) return;
    const tint=ctx.createLinearGradient(0,0,0,h*.61);
    tint.addColorStop(0,'#3c2c3a');tint.addColorStop(.5,'#ca634746');tint.addColorStop(1,'#fcad6100');
    box(ctx,x,0,width,h*.61,tint);
    // Station canopy, fluorescent strips and a cornice, in perspective.
    const deep='#271f2b';
    polygon(ctx,[[x,0],[w,0],[w,h*.089],[x,h*.17]],deep);
    for(const i of [.006,.027,.045]) {
      stroke(ctx,[[x,h*(.17+i)],[w,h*(.089+i)]],i===.027?'#ffe4b1':'#774746',i===.027?6:3);
    }
    polygon(ctx,[[x,h*.17],[x+width*.10,h*.185],[x+width*.10,floor],[x,floor]],deep);
    box(ctx,x+width*.1,top+h*.19,3,h*.57,'#b8745b');
    box(ctx,x,floor,width,h-floor,deep);
    box(ctx,x,floor,width,h*.022,'#b67960');
    box(ctx,x,floor+2,width,2,'#ffcf8e');
    for(let i=0;i<18;i++) box(ctx,x+i*width/18,floor+h*.006,width*.04,h*.007,'#694656');
    const dark=ctx.createLinearGradient(x,0,x+width*.29,0);
    dark.addColorStop(0,'#17171b');dark.addColorStop(1,'#17171b00');
    box(ctx,x,0,width*.29,h,dark);
    box(ctx,x-5,0,5,h,'#17171b');
    const footer=ctx.createLinearGradient(0,floor,0,h);
    footer.addColorStop(0,'#17171b00');footer.addColorStop(.92,'#17171b');
    box(ctx,x,floor,width,h-floor,footer);
    const signX=x+width*.56, signY=h*.29, signW=width*.60;
    for (const d of [-.35,.35]) box(ctx,signX+signW*d,h*.08,4,h*.22,'#30202a');
    box(ctx, signX-signW/2, signY-h*.042,signW,h*.084,'#211d24');
    box(ctx, signX-signW/2, signY+h*.042,signW,3,'#b74736');
    const name=arrived?route.campus.shortName:route.campus.platformLabel;
    label(ctx, name,signX,signY,Math.max(16,16*scale),'#ffdda5',{align:'center',maxWidth:signW*.90});
  }

  function railStops(journey, from, target) {
    const raw = Array.isArray(journey?.stops) ? journey.stops.filter((stop) => stop?.name) : [];
    if (!raw.length) return [{ name: from, ratio: 0 }, { name: target, ratio: 1 }];
    const length = raw.length;
    const cumulative = Number.isFinite(journey.minutes) && journey.minutes > 0
      && raw.every((stop, index) => Number.isFinite(stop.minutes) && (index === 0 || stop.minutes >= raw[index - 1].minutes));
    return raw.map((stop, index) => ({
      ...stop,
      ratio: cumulative ? clamp(stop.minutes / journey.minutes) : index / Math.max(1, length - 1),
    }));
  }

  window.createJourneyFilm = function createJourneyFilm({ canvas, status, clock, sceneLabel, onPhase, onEnd }) {
    const ctx = canvas?.getContext('2d');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let route = null;
    let phase = 'empty';
    let progress = 0;
    let frame = null;
    let lastTick;
    let playing = false;
    let visible = true;
    let disposed = false;
    let ended = false;
    let reveal;
    function capture(duration, reverse=false) {
      if(!ctx || motion.matches || !visible || document.hidden || !canvas.width) { reveal=null; return; }
      // Keep a single still while the previous frame slides past the camera.
      const still=document.createElement('canvas');
      still.width=canvas.width;still.height=canvas.height;
      still.getContext('2d').drawImage(canvas,0,0);
      reveal={still,start:performance.now(),duration,reverse};
    }

    function changePhase(next) {
      phase = next;
      progress = 0;
      if (sceneLabel) sceneLabel.textContent = copy[phase];
      onPhase?.(phase);
    }

    function stopIndex() {
      for (let i = route.stops.length - 1; i > 0; --i) if (route.stops[i].ratio <= progress) return i;
      return 0;
    }

    function updateReadout(walk) {
      let caption = '选择出发地铁站和医院院区，开始回放。';
      let seconds = 0;
      if (route && phase !== 'empty') {
        const { campus, railSec, walkSec, from, hasRail, sameStation, path } = route;
        const exit = `${campus.station} ${campus.exit}`;
        if (phase === 'train') {
          const index = stopIndex();
          const stop = route.stops[index];
          const next = route.stops[index + 1];
          seconds = railSec * progress;
          caption = stop?.transfer ? `${stop.name}换乘${stop.line ? ` · ${stop.line}` : ''}`
            : `${stop?.name || from}${next ? ` → ${next.name}` : ` · 抵达 ${campus.station}`}`;
        } else {
          seconds = railSec;
          caption = '';
          if (phase === 'walk') {
            seconds += walkSec * (walk?.amount ?? progress);
            caption = walk ? (walk.shot?.label || '步行')+' · 情景模拟' : route.ground?.label || campus.name;
          }
          if (phase === 'arrived') {
            seconds += walkSec;
            caption = '';
          }
        }
      }
      if (status && status.textContent !== caption) status.textContent = caption;
      if (!clock) return;
      let result;
      if (route?.departure != null && (phase === 'train' || phase === 'exit')) {
        const absolute = (route.departure + Math.floor(seconds / 60)) % 1440;
        result = `${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
      } else {
        const wholeSeconds = Math.max(0, Math.floor(seconds - (route?.railSec || 0)));
        result = phase === 'walk' ? `+${String(Math.floor(wholeSeconds / 60)).padStart(2, '0')}:${String(wholeSeconds % 60).padStart(2, '0')}` : '';
      }
      if (clock.textContent !== result) clock.textContent = result;
    }

    function draw() {
      const walk = phase==='walk' ? route.street?.sample(progress*route.walkDuration) : null;
      updateReadout(walk);
      if (!ctx) return;
      const { width: w, height: h } = canvas.getBoundingClientRect();
      if (w < 2 || h < 2) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.round(w * pixelRatio);
      const height = Math.round(h * pixelRatio);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      ctx.setTransform(width / w, 0, 0, height / h, 0, 0);
      const scale = Math.min(w / 870, h / 450);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      if (!route || phase === 'empty') {
        box(ctx, 0, 0, w, h, colors.paper);
        label(ctx, copy.empty, w * 0.5, h * 0.5, Math.max(18, 30 * scale), colors.ink, { align: 'center' });
      } else if (phase === 'train' || phase === 'exit') {
        const exit = phase === 'exit';
        trainScene(ctx, w, h, scale, {
          ...route,
          stopIndex: exit ? route.stops.length - 1 : stopIndex(),
          trainProgress: exit ? 1 : progress,
          openness: exit ? ease(clamp(progress * 1.7)) : 0,
        });
        // Let the opening of the doors become the next shot, with the frame
        // itself moving out of view instead of dissolving through a blank page.
        if (exit && progress>.50) {
          const t=ease(clamp((progress-.50)/.50));
          const half=Math.min(w*.235,h*.415)*.84;
          ctx.save();
          ctx.beginPath();
          ctx.rect((w*.5-half)*(1-t), h*.19*(1-t), 2*half+(w-2*half)*t, h*(.58+.42*t));
          ctx.clip();
          platform(ctx,w,h,scale,route,false);
          ctx.restore();
        }
      } else if (phase==='decision'||phase==='arrived') {
        platform(ctx,w,h,scale,route,phase==='arrived');
      } else if (walk) {
        window.WalkPixels.render(ctx,w,h,route,walk);
      } else {
        drawProfile(ctx,w,h,scale,route.ground,progress);
      }
      if (reveal) {
        const p=ease(clamp((performance.now()-reveal.start)/reveal.duration));
        if(motion.matches || p>=1) reveal=null;
        else {
          const x=p*w*(reveal.reverse?1:-1);
          ctx.drawImage(reveal.still,x,0,w,h);
          const edge=x+(reveal.reverse?0:w);
          box(ctx,edge-5,0,10,h,'#19171f');
          box(ctx,edge-1,0,2,h,'#ff9869');
          queue();
        }
      }
    }

    function cancelFrame() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      lastTick = undefined;
    }

    function canRender() {
      return visible && !document.hidden && canvas?.getBoundingClientRect().height >= 2;
    }

    function queue() {
      if ((playing || reveal) && !disposed && frame === null && canRender()) frame = requestAnimationFrame(tick);
    }

    function finish() {
      if (!route || disposed || ended) return;
      playing = false;
      cancelFrame();
      capture(520,true);
      ended = true;
      changePhase('arrived');
      draw();
      onEnd?.();
    }

    function tick(now) {
      frame = null;
      if (!canRender()) { lastTick=undefined; return; }
      if (!playing || reveal) {
        lastTick=undefined;
        draw();
        queue();
        return;
      }
      const dt = lastTick == null ? 0 : Math.min(70, now - lastTick);
      lastTick = now;
      const duration = phase === 'train' ? route.trainDuration : phase === 'exit' ? 1500 : route.walkDuration;
      progress = clamp(progress + dt / duration);
      if (progress >= 1) {
        if (phase === 'train') changePhase('exit');
        else if (phase === 'exit') { decide(); return; }
        else {
          finish();
          return;
        }
      }
      draw();
      queue();
    }

    function load(input = {}) {
      if (disposed) return;
      playing = false;
      cancelFrame();
      reveal=null;
      ended = false;
      const { campus, station, journey, departure } = input;
      if (!campus) {
        route = null;
        changePhase('empty');
        draw();
        return;
      }
      const from = typeof station === 'string' ? station : station?.name;
      const normalize = (value) => value?.replace(/站$/, '').trim();
      const sameStation = Boolean(from && normalize(from) === normalize(campus.station));
      const hasRail = Number.isFinite(journey?.minutes) && journey.minutes > 0;
      const stops = railStops(journey, from, campus.station);
      const depart = /^(\d{1,2}):(\d{2})$/.exec(String(departure || ''));
      route = {
        campus, from, hasRail, sameStation, stops,
        path: makePath(campus.path),
        railSec: hasRail ? Math.round(journey.minutes * 60) : 0,
        walkSec: Number.isFinite(campus.walkSec) ? campus.walkSec : 0,
        trainDuration: clamp(4600 + stops.length * 400, 5200, 10500),
        walkDuration: clamp(6200 + (campus.walkM || 0) * 3.2, 6500, 12000),
        departure: depart && Number(depart[1]) < 24 && Number(depart[2]) < 60 ? Number(depart[1]) * 60 + Number(depart[2]) : null,
      };
      changePhase(hasRail && !motion.matches ? 'train' : 'decision');
      draw();
    }

    function decide() {
      if (!route || disposed) return;
      pause();
      if (phase==='train'||(phase==='exit' && progress<.98)) capture(430,true);
      ended = false;
      changePhase('decision');
      draw();
    }

    function depart(ground) {
      if (!route || disposed) return;
      pause();
      ended = false;
      capture(480);
      route.ground = ground;
      route.walkSec = ground.seconds;
      route.street = ground.kind==='walk' ? window.WalkPixels?.plan(route.campus,ground.meters) : null;
      route.walkDuration = route.street?.duration ?? clamp(3000 + ground.meters * 3, 3400, 8800);
      changePhase('walk');
      play();
    }

    function play() {
      if (!route || disposed || playing) return;
      if (ended || phase === 'decision') return;
      if (motion.matches) {
        if (phase === 'walk') finish(); else decide();
        return;
      }
      playing = true;
      if (phase === 'exit' && progress === 1) progress = 0.75;
      draw();
      queue();
    }

    function pause() {
      playing = false;
      cancelFrame();
      if(reveal) queue();
    }

    function skipTrain() {
      // Skipping must also work when a browser is throttling animation frames.
      if (!disposed && (phase === 'train' || phase === 'exit')) decide();
    }

    function resumeWhenVisible() {
      if (disposed) return;
      if (!canRender()) cancelFrame();
      else {
        draw();
        queue();
      }
    }

    function onMotionChange() {
      if (motion.matches && playing) { if (phase === 'walk') finish(); else decide(); }
    }

    const resize = typeof ResizeObserver === 'function' && canvas ? new ResizeObserver(resumeWhenVisible) : null;
    resize?.observe(canvas);
    const intersection = typeof IntersectionObserver === 'function' && canvas ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resumeWhenVisible();
    }) : null;
    intersection?.observe(canvas);
    document.addEventListener('visibilitychange', resumeWhenVisible);
    window.addEventListener('resize', resumeWhenVisible);
    motion.addEventListener?.('change', onMotionChange);
    changePhase('empty');
    draw();

    function dispose() {
      pause();
      disposed = true;
      resize?.disconnect();
      intersection?.disconnect();
      document.removeEventListener('visibilitychange', resumeWhenVisible);
      window.removeEventListener('resize', resumeWhenVisible);
      motion.removeEventListener?.('change', onMotionChange);
    }

    function preview(choice) {
      if (!route || disposed) return;
      route.preview=choice;
      if(phase==='decision' || phase==='arrived') draw();
    }
    return { load, play, pause, skipTrain, finish, dispose, decide, depart, preview };
  };
})();
