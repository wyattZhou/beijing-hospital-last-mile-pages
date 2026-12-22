/* WGS84, north up. Reuse the same ORS geometry at city and neighbourhood scales. */
(() => {
  'use strict';
  const data = window.WALK_COVERAGE;
  if (!data) return;
  const {origin:[west,north], step:[dx,dy], tileWidth, tileHeight} = data;
  const sites = data.sites.map(s=>({...s}));
  const cream = '#fff0df', ember = '#ff866d', red = ember, paper = '#17171b';
  const mix = (a,b,t) => a + (b-a)*t;
  const cos = lat => Math.cos(lat * Math.PI / 180);
  const ratio = cos(40), metres = -dy*111195;
  const project = ([x,y]) => [(x-west)/dx*ratio,(y-north)/dy];
  const baseWidth = data.width*ratio, baseHeight = data.height;
  const byID = new Map(sites.map(s=>[s.id,s]));
  const scratch = (w,h) => {
    const c=document.createElement('canvas');
    c.width=Math.ceil(w); c.height=Math.ceil(h);
    return c.getContext('2d');
  };
  function fit(canvas) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
    }
    const g=canvas.getContext('2d');
    g.setTransform(dpr,0,0,dpr,0,0);
    g.clearRect(0,0,w,h);
    g.lineCap='round';g.lineJoin='round';
    return {w,h,g};
  }
  function dot(g,x,y,r,colour) {
    g.fillStyle=colour; g.beginPath(); g.arc(x,y,r,0,2*Math.PI); g.fill();
  }
  function border(g,polygon,pr) {
    g.beginPath();
    for (let i=0;i<polygon.length;i++) {
      const [x,y]=pr(polygon[i]);
      if(!i)g.moveTo(x,y);else g.lineTo(x,y);
    }
    g.closePath();g.stroke();
  }
  function scaleBar(g,x,y,pixelsPerMetre,distance,label,colour) {
    const length=pixelsPerMetre*distance;
    g.strokeStyle=g.fillStyle=colour;
    g.lineWidth=1;
    g.beginPath(); g.moveTo(x,y-3);g.lineTo(x,y);g.lineTo(x+length,y);g.lineTo(x+length,y-3);g.stroke();
    g.textAlign='left';
    g.fillText(label,x,y-8);
  }

  // Reproject the roads only at the two map scales, never on a scroll frame.
  // Both rasters share the population grid's origin in the animation.
  let roadAtlas,roadCentre,roadProvider;
  function basemap(g,width,height,pr,view,dark,alpha=1) {
    if(!window.BeijingBase?.draw)return false;
    g.save();
    g.globalAlpha=alpha;
    const ready=window.BeijingBase.draw(g,{width,height,project:pr,view,dark,labels:false});
    g.restore();
    return ready;
  }
  // Smooth the rectangular source tiles and the moving viewport separately.
  // A radial vignette leaves visible seams at the middle of all four sides.
  function soften(g,band){
    const {width:w,height:h}=g.canvas;
    g.save();
    g.globalAlpha=1;
    g.globalCompositeOperation='destination-in';
    for(const [dx,dy] of [[w,0],[0,h]]){
      const edge=g.createLinearGradient(0,0,dx,dy);
      for(let i=0;i<=20;i++){
        const t=i/20;
        const opacity=t*t*(3-2*t);
        const color='rgba(0,0,0,'+opacity+')';
        edge.addColorStop(t*band,color);
        edge.addColorStop(1-t*band,color);
      }
      g.fillStyle=edge;
      g.fillRect(0,0,w,h);
    }
    g.restore();
  }
  function roadTile(x,y,width,height,resolution) {
    const g=scratch(width*resolution,height*resolution);
    const pr=coord=>{
      const [u,v]=project(coord);
      return [(u-x)*resolution,(v-y)*resolution];
    };
    if(!basemap(g,g.canvas.width,g.canvas.height,pr,'population',true))return null;
    soften(g,.105);
    return {img:g.canvas,x,y,w:g.canvas.width/resolution,h:g.canvas.height/resolution};
  }
  function prepareRoads() {
    if(!window.BeijingBase?.ready||roadProvider===window.BeijingBase)return;
    roadProvider=window.BeijingBase;
    roadAtlas=roadTile(0,0,baseWidth,baseHeight,1);
    if(!roadAtlas)return;
    const {col,row,width,height,block}=data.local;
    roadCentre=roadTile(col*ratio,row,width*block*ratio,height*block,2);
  }
  function invalidateBase() {
    roadProvider=roadAtlas=roadCentre=null;
  }

  // Pre-render the 12,764 city blocks once. Every positive-population cell
  // is drawn once per texture even where several isochrones overlap.
  let city,blocks,inside,overlap,vignette;
  function prepare() {
    prepareRoads();
    if(city) return;
    city=scratch(baseWidth,baseHeight);
    vignette=scratch(512,512);
    vignette.fillRect(0,0,512,512);
    soften(vignette,.145);
    const dots=atob(data.dots);
    for(let i=0;i<dots.length;i++){
      const k=dots.charCodeAt(i)/255;
      if(!k)continue;
      const col=(i%data.cols)*data.block, row=Math.floor(i/data.cols)*data.block;
      const x=(col+Math.min(data.block,data.width-col)/2)*ratio;
      const y=row+Math.min(data.block,data.height-row)/2;
      city.globalAlpha=.22+.78*Math.pow(k,.65);
      dot(city,x,y,1.65+2.8*Math.sqrt(k),cream);
    }
    const local=data.local;
    const detail=atob(local.dots);
    blocks=scratch(local.width*5,local.height*6);
    for(let i=0;i<detail.length;i++){
      const k=detail.charCodeAt(i)/255;
      if(!k)continue;
      blocks.globalAlpha=.08+.92*k;
      dot(blocks,(i%local.width+.5)*5,(Math.floor(i/local.width)+.5)*6,1.05+1.12*k,cream);
    }
    soften(city,.064);
    soften(blocks,.09);
    const cells=new Map();
    for(const s of sites) {
      s.pixels=atob(s.pixels);
      s.anchor=project(s.point);
      s.path=s.ring.map(project);
      s.perimeter=s.path.slice(1).reduce((d,[x,y],i)=>d+Math.hypot(x-s.path[i][0],y-s.path[i][1]),0);
      for(let i=0;i<s.pixels.length;i++) {
        const value=s.pixels.charCodeAt(i);
        if(value<128)continue;
        const key=(s.row+Math.floor(i/tileWidth))*data.width+s.col+i%tileWidth;
        cells.set(key,(cells.get(key)||0)+1);
      }
    }
    const rows=Array.from(cells.keys(),index=>Math.floor(index/data.width));
    const cols=Array.from(cells.keys(),index=>index%data.width);
    const left=Math.min(...cols),top=Math.min(...rows);
    const fullWidth=(Math.max(...cols)-left+1)*ratio, fullHeight=Math.max(...rows)-top+1;
    function layer(shared) {
      const g=scratch(fullWidth*2,fullHeight*2);
      g.scale(2,2);
      for(const [key,count] of cells) {
        if(shared&&count<2)continue;
        const x=(key%data.width-left+.5)*ratio;
        const y=Math.floor(key/data.width)-top+.5;
        g.fillStyle=shared?'#ffc29c':'#ff866d';
        g.fillRect(x-ratio*.42,y-.42,ratio*.84,.84);
      }
      return {img:g.canvas,left:left*ratio,top,width:g.canvas.width/2,height:g.canvas.height/2};
    }
    inside=layer(false);
    overlap=layer(true);
  }

  function place(g,w,h,pr,sid,label,dir,dy,alpha) {
    if(alpha<.02||w<300||h<210)return;
    const [x,y]=pr(byID.get(sid).anchor);
    if(x<0||x>w||y<0||y>h)return;
    const textWidth=g.measureText(label).width;
    const anchorX=Math.max(12+textWidth*(dir<0),Math.min(w-12-textWidth*(dir>0),x+dir*w*.12));
    const anchorY=Math.min(h-34,Math.max(25,y+h*dy));
    g.save(); g.globalAlpha=alpha; g.strokeStyle='#fce8cecb'; g.lineWidth=1.05;
    g.beginPath();g.moveTo(x,y);g.lineTo(anchorX-dir*9,anchorY);g.lineTo(anchorX,anchorY);g.stroke();
    dot(g,x,y,4.2,'#17171b');dot(g,x,y,2.7,cream);
    g.textBaseline='middle';g.textAlign=dir<0?'right':'left';
    g.lineWidth=5;g.strokeStyle='#17171bf2';g.strokeText(label,anchorX+dir*4,anchorY);
    g.fillStyle=cream;g.fillText(label,anchorX+dir*4,anchorY);g.restore();
  }
  function drawCity(canvas,zoom,shared,approach=0) {
    prepare();
    const {w,h,g}=fit(canvas);
    if(!w||!h)return;
    const cover=project([116.462,39.925]), cluster=project([116.337,39.918]);
    const x0=mix(mix(baseWidth/2,cover[0],zoom),cluster[0],shared);
    const y0=mix(mix(baseHeight/2,cover[1],zoom),cluster[1],shared);
    const full=Math.min(w/(baseWidth*1.03),h/(baseHeight*1.025));
    const mid=Math.min(w/680,h/584), near=Math.min(w/356,h/286);
    const scale=Math.exp(mix(mix(Math.log(full),Math.log(mid),zoom),Math.log(near),shared))*Math.pow(5,approach);
    const origin=byID.get('BJ-028').anchor;
    const base=scale/Math.pow(5,approach);
    const ax=w/2+(origin[0]-x0)*base*(1-approach);
    const ay=h/2+(origin[1]-y0)*base*(1-approach);
    canvas.dataset.ax=ax/w;
    canvas.dataset.ay=ay/h;
    const X=ax-origin[0]*scale, Y=ay-origin[1]*scale;
    const pr=([x,y])=>[x*scale+X,y*scale+Y];
    const t=Math.min(1,Math.max(0,(zoom-.63)/.33));
    if(roadAtlas){
      const blend=roadCentre?t:0;
      for(const [layer,alpha] of [[roadAtlas,1-blend],[roadCentre,blend]]){
        if(alpha<=0)continue;
        g.globalAlpha=alpha*(.91-.22*shared);
        g.drawImage(layer.img,X+layer.x*scale,Y+layer.y*scale,layer.w*scale,layer.h*scale);
      }
    }
    if(t<1) {
      g.globalAlpha=(1-.54*zoom)*(1-t);
      g.drawImage(city.canvas,X,Y,baseWidth*scale,baseHeight*scale);
    }
    if(t>0) {
      const local=data.local;
      g.globalAlpha=t*(.46-.18*shared);
      g.drawImage(blocks.canvas,X+local.col*ratio*scale,Y+local.row*scale,
        local.width*local.block*ratio*scale,local.height*local.block*scale);
    }
    g.font='500 '+Math.max(12,Math.min(16,w*.021))+'px system-ui,"PingFang SC",sans-serif';
    if(zoom>.002) {
      for(const [layer,alpha] of [[inside,Math.pow(zoom,2)*(1-.91*shared)],[overlap,shared]]) {
        if (alpha<.003)continue;
        g.globalAlpha=alpha;
        g.drawImage(layer.img,layer.left*scale+X,layer.top*scale+Y,layer.width*scale,layer.height*scale);
      }
      g.strokeStyle=ember;g.lineWidth=1.15;
      for(const s of sites){
        const phase=Math.min(1,Math.max(0,(zoom-.005*s.rank)*1.55));
        if(!phase)continue;
        g.globalAlpha=Math.min(1,phase*3)*(1-shared*.62);
        const distance=s.perimeter*scale;
        g.setLineDash(phase===1?[]:[distance*phase,distance+1]);
        border(g,s.path,pr);
      }
    }
    g.setLineDash([]);
    // The point symbols, labels and scale bar are drawn after feathering.
    g.save();
    g.globalAlpha=1;
    g.globalCompositeOperation='destination-in';
    g.drawImage(vignette.canvas,0,0,w,h);
    g.restore();
    if(zoom<1){
      g.globalAlpha=1-zoom;
      for(const s of sites)dot(g,...pr(s.anchor),Math.max(2,w*.0037),ember);
    }
    g.globalAlpha=1;
    if(approach>.005)return;
    place(g,w,h,pr,'BJ-028','五棵松 · 301 医院',-1,-.12,1-zoom);
    place(g,w,h,pr,'BJ-066','地坛医院顺义院区',-1,-.12,zoom*(1-shared));
    place(g,w,h,pr,'BJ-011','协和医院西单院区',-1,-.26+.09*shared,zoom);
    const km=scale<.7?20:scale<1.55?10:5;
    g.font='500 12px system-ui,"PingFang SC",sans-serif';
    scaleBar(g,18,h-12,scale/metres,1000*km,km+' km',cream);
  }

  function drawDetail(canvas,id) {
    prepare();
    const {g,w,h}=fit(canvas);
    if(!w||!h)return;
    const s=byID.get(id);
    const [lon,lat]=s.point;
    const scale=Math.min(h/3190,w/3500);
    const ys=111195*scale, xs=ys*cos(lat);
    const pr=([x,y])=>[w/2+(x-lon)*xs,h/2+(lat-y)*ys];
    const cw=xs*dx,ch=-ys*dy;
    const [left,top]=pr([west+dx*s.col,north+dy*s.row]);
    const gutter=Math.min(.95,cw*.13);
    // Keep the drawing window inside the same data extent for both panels.
    const half=Math.min(w/2,scale*2380);
    g.save();g.beginPath();g.rect(w/2-half,Math.max(0,h/2-1595*scale),half*2,Math.min(h,3190*scale));g.clip();
    basemap(g,w,h,pr,'local',true,.9);
    for(let i=0;i<tileWidth*tileHeight;i++){
      const v=s.pixels.charCodeAt(i);
      if(!v)continue;
      const x=left+(i%tileWidth)*cw,y=top+Math.floor(i/tileWidth)*ch;
      const density=(v&127)/127;
      g.fillStyle=v&128?red:'#dfc7af';
      g.globalAlpha=(v&128) ? .08+.91*density : .025+.41*density;
      g.fillRect(x,y,cw-gutter,ch-gutter);
    }
    g.globalAlpha=1;
    g.strokeStyle=red;g.lineWidth=1.65;border(g,s.ring,pr);
    dot(g,w/2,h/2,7,paper);dot(g,w/2,h/2,4.8,red);
    const x=w/2-half+12, y=Math.min(h,h/2+1595*scale)-12;
    g.fillStyle='#17171be8';g.fillRect(x-6,y-26,Math.max(49,500*scale)+12,32);
    g.font='500 12px system-ui,"PingFang SC",sans-serif';
    scaleBar(g,x,y,scale,500,'500 m',cream);
    g.restore();
  }

  function locator(canvas,left,right) {
    prepare();
    const {g,w,h}=fit(canvas);
    if(!w||!h)return;
    const sc=Math.min(w/620,h/508);
    const [mx,my]=project([116.47,39.926]);
    const pr=([x,y])=>[w/2+(x-mx)*sc,h/2+(y-my)*sc];
    basemap(g,w,h,coord=>pr(project(coord)),'population',false,.45);
    for(const s of sites)dot(g,...pr(s.anchor),1.7,'#9b897677');
    const a=pr(byID.get(left).anchor),b=pr(byID.get(right).anchor);
    g.strokeStyle=red;g.lineWidth=1;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();
    for (const p of [a,b]) {dot(g,...p,5,paper);dot(g,...p,3.7,red);}
  }
  window.coverageArt={prepare,drawCity,drawDetail,locator,invalidateBase};
})();
