// A compact, entirely local street layer. All consumers supply their own WGS84
// projection and a drawing rectangle. No page-level backdrop or remote fonts.
(() => {
  let ready=false, names, places, xy;
  const groups=Array.from({length:9},()=>[]);
  function load(){
    const data=window.BEIJING_ROADS;
    if(!data || ready)return;
    names=data.names;
    places=data.labels.sort((a,b)=>Number(b[3]==='city')-Number(a[3]==='city'));
    const bytes=atob(data.ways);
    xy=new Int32Array(bytes.length);
    let i=0,pos=0;
    function uint(){
      let v=0,shift=0,n;
      do{n=bytes.charCodeAt(i++);v|=(n&127)<<shift;shift+=7;}while(n&128);
      return v;
    }
    function delta(){const n=uint();return (n>>>1)^-(n&1);}
    // Store adjacent coordinates in one array to avoid per-vertex objects.
    function batch(){
      const deadline=performance.now()+8;
      do {
        const type=bytes.charCodeAt(i++),id=uint(),count=uint(),start=pos;
        let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity,x=11600000,y=4000000;
        for(let j=0;j<count;j++){
          x+=delta();y+=delta();
          xy[pos++]=x;xy[pos++]=y;
          if(x<west)west=x;if(x>east)east=x;if(y<south)south=y;if(y>north)north=y;
        }
        groups[type].push({west,east,north,south,start,end:pos,id});
      }while(i<bytes.length && ((pos&126)!==0 || performance.now()<deadline));
      if(i<bytes.length){
        if(document.hidden)queueMicrotask(batch);else setTimeout(batch,0);
        return;
      }
      ready=true;
      window.dispatchEvent(new Event('beijingbase'));
    }
    batch();
  }
  const palette={
    light:['#b3cbd4','#a9c4d2','#bfac94','#ccbda9','#d8cbb9','#dfd4c5','#e4dacc','#e4dace','#dce2d2'],
    night:['#2b424e','#4d707d','#887267','#79635d','#675653','#55494a','#453b40','#40373c','#303b37']
  };
  function draw(g,{width:w,height:h,project,labels=false,view='atlas',dark=false}){
    if(!ready||!g||!w||!h)return false;
    const origin=project([116.4,39.9]),probe=project([116.5,40.0]);
    const xScale=(probe[0]-origin[0])/.1,yScale=(probe[1]-origin[1])/.1;
    const ppm=Math.abs(xScale)/85400;
    if(!(ppm>0)||!yScale)return false;
    // Inverse bounds for a projected viewport. Pad for Mercator's changing
    // scale away from Beijing's centre and project actual vertices exactly.
    const lon=116.4+(w*.5-origin[0])/xScale,lat=39.9+(h*.5-origin[1])/yScale;
    const reachX=Math.abs(w/xScale)*.56+.0005,reachY=Math.abs(h/yScale)*.6+.014;
    const left=(lon-reachX)*1e5,right=(lon+reachX)*1e5,
          bottom=(lat-reachY)*1e5,top=(lat+reachY)*1e5;
    const overview=view==='population'||view==='compare', local=view==='local';
    const upto=overview?(ppm<.013?3:4):ppm<.008?3:ppm<.021?4:ppm<.046?5:ppm<.125?6:7;
    const colors=dark?palette.night:palette.light;
    const factor=Math.min(1.8,Math.max(.52,Math.pow(ppm/.14,.36)));
    const weights=[0,2.6,3,2.65,2.1,1.62,1.16,.74,0];
    const candidates=new Map();
    g.save();
    g.beginPath();g.rect(0,0,w,h);g.clip();g.lineJoin=g.lineCap='round';
    const opacity=g.globalAlpha*(overview ? .58 : local ? .86 : .92);
    for(const kind of [8,0,1,7,6,5,4,3,2]){
      if(kind>upto&&kind!==8)continue;
      const area=kind===8||kind===0;
      if(overview && kind===8)continue;
      g.globalAlpha=opacity;
      g.strokeStyle=g.fillStyle=colors[kind];
      g.lineWidth=Math.max(.54,weights[kind]*factor);
      if(local && kind>=2 && kind<=7){
        g.lineWidth=kind<5?1.45:kind===7 ? .54 : .91;
        g.strokeStyle=kind<5?'#bba68e':kind===7?'#ddd0bf':'#cebeab';
      }
      g.beginPath();
      let pending=0;
      for(const line of groups[kind]){
        if(line.west>right||line.east<left||line.south>top||line.north<bottom)continue;
        if(area && (line.east-line.west)*Math.abs(xScale)/1e5<1.8)continue;
        let px=0,py=0;
        const title=labels&&!area&&kind<=6&&ppm>.017&&line.id?names[line.id]:null;
        for(let i=line.start;i<line.end;i+=2){
          const [x,y]=project([xy[i]/1e5,xy[i+1]/1e5]);
          if(i===line.start)g.moveTo(x,y);
          else{
            if(i+2<line.end&&Math.abs(px-x)+Math.abs(py-y)<.85)continue;
            g.lineTo(x,y);
            if(title&&title.length<=9){
              const len=Math.hypot(x-px,y-py),mx=(x+px)/2,my=(y+py)/2;
              if(len>Math.max(29,title.length*7)&&(candidates.get(title)?.len||0)<len&&mx>30&&mx<w-30&&my>25&&my<h-25){
                const angle=Math.atan2(y-py,x-px);
                candidates.set(title,{title,len,x:mx,y:my,angle:Math.abs(angle)>Math.PI/2?angle+Math.PI:angle,kind});
              }
            }
          }
          px=x;py=y;
        }
        if(area)g.closePath();
        if(++pending>500){area?g.fill():g.stroke();g.beginPath();pending=0;}
      }
      if(pending)area?g.fill():g.stroke();
    }
    if(labels){
      g.globalAlpha=.92;
      g.textAlign='center';g.textBaseline='middle';
      const seen=[];
      function name(title,x,y,angle=0,place=false){
        if(x<30||y<16||x>w-30||y>h-16||seen.some(([a,b])=>Math.abs(x-a)<116&&Math.abs(y-b)<64))return;
        seen.push([x,y]);
        g.save();g.translate(x,y);g.rotate(angle);
        if(view==='route')g.translate(0,-18);
        g.font=(place?'600 13px':'500 11px')+' -apple-system, "PingFang SC", sans-serif';
        g.strokeStyle=dark?'#241f24':'#f5f0e7';g.lineWidth=3.3;
        g.strokeText(title,0,0);g.fillStyle=dark?'#d6bca8':place?'#776958':'#85796d';g.fillText(title,0,0);
        g.restore();
      }
      if(view==='atlas'&&ppm<.13)for(const [title,lon,lat,kind] of places){
        if((kind!=='city' && (ppm<.02 || kind==='quarter'))||title==='北京市')continue;
        name(title,...project([lon,lat]),0,true);
      }
      const sorted=[...candidates.values()].sort((a,b)=>a.kind-b.kind||b.len-a.len);
      for(const c of sorted)name(c.title,c.x,c.y,c.angle);
    }
    g.restore();
    return true;
  }
  // Local comparison maps use measured GCJ-02 routes. Clip the street ink to
  // a small panel under the route, leaving the text column completely clean.
  function routeLayer(width,height,projectGCJ,dark=true,labels=false){
    if(!ready||!window.coordtransform||width<1||height<1)return;
    const c=document.createElement('canvas'),g=c.getContext('2d');
    const dpr=Math.min(2,devicePixelRatio||1);
    c.width=Math.ceil(width*dpr);c.height=Math.ceil(height*dpr);
    g.scale(dpr,dpr);
    draw(g,{width,height,labels,dark,view:'route',project:point=>projectGCJ(window.coordtransform.wgs84togcj02(...point))});
    g.globalCompositeOperation='destination-in';
    for(const [dx,dy] of [[width,0],[0,height]]){
      const fade=g.createLinearGradient(0,0,dx,dy);
      for(const p of [0,.14,.86,1])fade.addColorStop(p,p===0||p===1?'transparent':'#000');
      g.fillStyle=fade;g.fillRect(0,0,width,height);
    }
    return c;
  }
  window.BeijingBase={draw,routeLayer,get ready(){return ready;}};
  window.addEventListener('beijingroads',load,{once:true});
  load();
})();
