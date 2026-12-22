// Original, perspective pixel scenery. Directions and progress use the assigned
// route; the streetscape and the hypothetical signal are illustrations.
(() => {
  'use strict';
  const H=270, round=Math.round, floor=Math.floor, max=Math.max, min=Math.min;
  const clamp=x=>min(1,max(0,x));
  const ease=x=>(x=clamp(x),x*x*(3-2*x));
  const ink='#211f35', night='#151627', light='#ffdb9d';
  const names={stairs:'台阶',underpass:'地下通道',footbridge:'过街天桥',slope:'斜坡',elevator:'直梯',escalator:'扶梯',crosswalk:'人行横道'};
  const colors={crosswalk:'#ffcf59',footbridge:'#ff947c',underpass:'#78ced7'};
  function groundScene(crossing,markers){
    if(!crossing.ground)return;
    // Show one ground crossing. Navigation instructions can describe the
    // same crossing, and a bridge or underpass has its own scene.
    const candidates=crossing.points.filter(p=>!markers.some(e=>
      p.meters>=e.startM-5 && p.meters<=e.endM+5));
    // When several points are equally well documented, give the camera
    // room to leave the station or the previous scene before the next one.
    const clearance=p=>min(p.at,1-p.at,...markers.map(e=>Math.abs(p.at-e.at)));
    candidates.sort((a,b)=>clearance(b)-clearance(a));
    const point=candidates.find(p=>p.light)||candidates.find(p=>p.marked)||candidates[0];
    if(point)return {kind:'crosswalk',at:point.at,meters:point.meters,
      marked:point.marked,signal:point.light};
    // The side change is known only within this stretch. Highlight the
    // entire stretch, without placing a pin or inventing a traffic light.
    const range=crossing.ranges[0];
    if(range)return {kind:'crosswalk',at:(range.start+range.end)/2,range,marked:range.marked};
  }
  function plan(campus,meters) {
    const travel=min(10600,max(5600,5800+meters*2.8));
    const survey=campus.fromBus?null:campus.crossing;
    const markers=(campus.walkEvents||[]).filter(e=>Object.hasOwn(names,e.kind) &&
      Number.isFinite(e.at) && !(survey && e.kind==='crosswalk'));
    if(survey?.metro)markers.push({kind:'underpass',at:survey.metro.at,metro:survey.metro.road});
    const crossing=survey && groundScene(survey,markers);
    if(crossing)markers.push(crossing);
    // The map uses polyline length. Anchor the odometer to the navigation
    // step mileage at the crossing so both remain still at the same place.
    function distanceAt(f){
      if(!Number.isFinite(crossing?.meters) || !(crossing.at>0 && crossing.at<1))return f*meters;
      const {at,meters:where}=crossing;
      return f<at ? where*f/at : where+(meters-where)*(f-at)/(1-at);
    }
    markers.sort((a,b)=>a.at-b.at);
    const holds=[];
    let extra=0;
    for(const e of markers){
      const previous=holds.at(-1);
      // Adjacent stair segments may belong to one stairway. Keep both
      // segments in one shot rather than flashing back to the street.
      if(e.kind==='stairs' && previous?.kind===e.kind && e.at-previous.at<.055){
        previous.segments+=1;
        previous.duration+=700;
        extra+=700;
        continue;
      }
      const at=clamp(e.at);
      const duration=e.signal?5700:['footbridge','underpass'].includes(e.kind)?5100:3950;
      const label=e.metro?'地铁通道过街':e.signal?'路口等灯':e.marked===false?'地面过街':names[e.kind];
      holds.push({...e,label,at,duration,start:travel*at+extra,segments:1});
      extra+=duration;
    }
    const duration=travel+extra;
    // Borrow a short stretch of approach and departure from the adjacent
    // walking intervals. Never pass another marker or advance during red.
    holds.forEach((e,i)=>{
      const span=min(.045,16/max(1,meters));
      e.before=e.range?e.at-e.range.start:min(span,(e.at-(holds[i-1]?.at??0))*.4);
      e.after=e.range?e.range.end-e.at:min(span,((holds[i+1]?.at??1)-e.at)*.4);
    });
    function sample(ms){
      let added=0,shot=null,amount,previous=0;
      for(const e of holds){
        if(ms<e.start){
          const leg=e.start-added;
          amount=previous+(e.at-e.before-previous)*clamp((ms-added)/(leg||1));
          break;
        }
        if(ms<e.start+e.duration){
          const phase=(ms-e.start)/e.duration;
          const edge=950/e.duration;
          const enter=ease(phase/edge),leave=ease((phase-1+edge)/edge);
          const f=clamp((phase-edge*.55)/(1-edge*1.1));
          shot={...e,f,enter,leave,blend:enter*(1-leave)};
          amount=e.range ? e.range.start+(e.range.end-e.range.start)*ease(phase)
            : e.signal ? e.at-e.before*(1-enter)+e.after*ease((f-.82)/.18)
            : e.at-e.before*(1-ease(phase*2))+e.after*ease(phase*2-1);
          break;
        }
        previous=e.at+e.after;
        added=e.start+e.duration;
      }
      if(amount===undefined)
        amount=previous+(1-previous)*clamp((ms-added)/(duration-added||1));
      return {amount,meters:distanceAt(amount),seconds:ms*.001,shot,markers:survey?holds:null};
    }
    return {duration,sample};
  }

  function scene() {
    const art=document.createElement('canvas'), sky=document.createElement('canvas');
    const depth=document.createElement('canvas');
    const layer=depth.getContext('2d');
    const ctx=art.getContext('2d',{alpha:false});
    let W,mid,X,Y,g,seed;
    const rnd=n=>floor((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296*n);
    function rect(x,y,b,h,col){
      g.fillStyle=col;g.fillRect(round(x),round(y),round(b),round(h));
    }
    function line(x,y,u,v,col,s=1){
      const n=max(1,round(max(Math.abs(x-u),Math.abs(y-v))));
      g.fillStyle=col;
      for(let i=0;i<=n;i++)g.fillRect(round(x+(u-x)*i/n),round(y+(v-y)*i/n),s,s);
    }
    function trapezoid(x1,x2,y1,x3,x4,y2,col) {
      const top=round(y1),bot=round(y2);
      if(bot<=top)return;
      g.fillStyle=col;
      for(let y=max(0,top);y<min(H,bot);y++){
        const f=(y-top)/(bot-top),a=round(x1+(x3-x1)*f),b=round(x2+(x4-x2)*f);
        g.fillRect(a,y,b-a,1);
      }
    }
    function oval(x,y,w,h,col){
      w=round(w);h=round(h);
      for(let dy=-h;dy<=h;dy++){
        const r=round(w*Math.sqrt(1-dy*dy/((h+.45)**2)));
        rect(x-r,y+dy,2*r+1,1,col);
      }
    }
    function glow(x,y,r,col) {
      const bloom=g.createRadialGradient(x,y,0,x,y,r);
      bloom.addColorStop(0,col);bloom.addColorStop(1,col.slice(0,7)+'00');
      rect(x-r,y-r,2*r,2*r,bloom);
    }
    function grad(y,h,...stops){
      const paint=g.createLinearGradient(0,y,0,y+h);
      stops.forEach((c,i)=>paint.addColorStop(i/(stops.length-1),c));
      rect(0,y,W,h,paint);
    }
    function skyline(){
      g=sky.getContext('2d');
      seed=416;
      grad(0,143,'#433e70','#826281','#ee8e79','#ffc686','#f9c585');
      const sx=mid-40, sy=77;
      glow(sx,sy,65,'#ffd58099');
      oval(sx,sy,14,14,'#fff4c9');
      for(let i=0;i<48;i++){
        const x=rnd(W), y=23+rnd(68);
        for(let j=0;j<5;j++)rect(x+rnd(35)-13,y+rnd(5),3+rnd(30),rnd(2)+1,i%3?'#ffc28a45':'#a8637333');
      }
      for(let l=0;l<3;l++){
        const shade=['#d38179','#a56876','#664d69'][l];
        for(let x=0;x<W;){
          const top=82+rnd(24)+l*10, wide=8+rnd(19);
          rect(x,top,wide,145-top,shade);
          rect(x+4,top-3,wide*.3,4,shade);
          if(rnd(3)==0)rect(x+3,top-8,1,9,shade);
          for(let y=top+3;y<135;y+=4)for(let u=x+2;u<x+wide-1;u+=4)if(!rnd(4))rect(u,y,2,1,'#ffda95ae');
          x+=wide+rnd(5);
        }
        if(!l){
          const x=mid+31;
          for(let y=0;y<68;y++){
            const d=round(6+((y-26)/17)**2);
            rect(x-d,55+y,d*2,1,y%4?'#99637a':'#ba777e');
            rect(x-d,55+y,4,1,'#f5a480');
          }
          rect(x-8,54,16,2,'#b46d7c');rect(x-8,53,2,1,'#ffdca5');
        }
      }
      const facades=[['#6f4f65','#e68e70','#925660'],['#423850','#a86665','#67405b'],['#362e4b','#74536a','#553d53']];
      for(const side of [-1,1]){
        for(let t=0;t<4;t++){
          const x=mid+side*(70+t*49), b=38+rnd(35), y=30+rnd(38)-t*12;
          const [wall,lit,shade]=facades[min(2,t)];
          rect(x,y,side*b,141-y,wall);
          rect(x,y,side*9,141-y,lit);
          rect(x,y-1,side*b,2,shade);
          rect(x+side*7,y-6,side*14,6,wall);
          rect(x+side*10,y-13,1,9,ink);
          for(let j=y+6;j<135;j+=10){
            rect(x,j,side*b,1,shade);
            rect(x+side*2,j+3,side*5,4,'#edac79');
            for(let k=13;k<b-5;k+=9){
              rect(x+side*k,j+2,side*6,6,night+'88');
              rect(x+side*k,j+3,side*4,4,rnd(4)?shade:'#faba7d');
            }
          }
        }
      }
      glow(mid-29,100,93,'#f8a362a9');
    }
    function ground(z,shade,edge){
      const s=H-Y;
      grad(Y,s,'#9f6670','#604958','#372f46');

      const lane=(a,b,col)=>trapezoid(X,X,Y,X+s*a,X+s*b,H,col);
      lane(-1.61,-1.38,'#44354a');
      lane(-1.46,3.3,shade);
      lane(-1.48,-1.38,'#f1a375');
      lane(-1.38,-1.33,'#7d4e57');
      lane(1.4,8,edge);
      for(let a=-1.28;a<1.6;a+=.48)lane(a,a+.015,'#42364d80');
      for(let j=0;j<=22;j++){
        const d=110/(.5+j-(z%1));
        if(d<0||d>s)continue;
        rect(X-d*1.32,Y+d,d*2.72,max(1,d*.014),'#34283d80');
        rect(X-d*1.32,Y+d+1,d*2.72,1,'#ffc27e35');
      }
      lane(-.69,-.35,'#cc8056');
      for(let j=0;j<5;j++)lane(-.68+j*.067,-.65+j*.067,'#f1b56b');
      for(let j=0;j<15;j++){
        const d=110/(j-(z%1));
        if(d>=0&&d<=s)rect(X-d*.69,Y+d,d*.34,1,'#995953');
      }
    }
    function pedestrian(x,y,size,t,coat,bag){
      if(size<4)return;
      const r=size/40;
      const draw=(u,v,b,h,col)=>rect(x+u*r,y+v*r,max(1,b*r),max(1,h*r),col);
      const step=Math.sin(t*8+x*.01);
      const hair=bag?'#241e34':'#38273c';
      oval(x,y,9*r,1.5*r,'#291d365e');
      for(const k of [-1,1]){
        const p=step*k;
        draw(k<0?-4.2:.2,-16,4,14+p*2,ink);
        draw(k<0?-4.2:3.5,-16,.8,13+p*2,'#514157');
        draw(k<0?-5:0,-3+p*2,5,2,night);
        draw(k<0?-5:0,-1+p*2,5,1,'#dd9476');
        draw(k<0?-7.2:4.5,-28,2.8,10-p*2,coat);
        draw(k<0?-7:5,-19-p*2,2,3,'#e5a479');
        draw(k<0?-7:5,-20-p*2,2,1,'#3f2d42');
      }
      draw(-3,-32,6,4,'#ab614e');
      draw(-5,-30,10,16,coat);draw(-6,-29,12,7,coat);
      draw(-5,-30,10,1,'#f4a76f');
      draw(-5,-26,1,10,'#eb9167');
      draw(-5,-15,10,1,'#502c40');
      draw(-4,-38,8,6,hair);draw(-3,-39,6,7,hair);
      draw(-2,-40,4,1,'#674252');draw(-4,-38,1,4,'#b86758');
      draw(-4,-39,3,1,'#f5af69');
      if(bag){
        draw(-4,-31,8,2,'#e68655');draw(-4,-27,8,11,ink);
        draw(-3,-24,6,4,'#624058');draw(-2,-26,3,1,'#edbd89');
        draw(-3,-19,6,2,'#46374d');draw(-3,-18,3,1,'#5e485d');
      }else{
        draw(-4,-34,8,6,hair);draw(-3,-29,5,3,hair);
        draw(-3,-41,4,2,hair);draw(1,-33,4,10,hair);
        draw(-5,-23,10,1,'#80465a');
      }
    }
    function car(x,y,s,paint,bus=false){
      const u=s/30;
      const b=(a,d,l,v,c)=>rect(x+a*u,y+d*u,max(1,l*u),max(1,v*u),c);
      if(bus){
        b(-14,-31,28,28,paint);b(-15,-29,30,25,paint);
        b(-13,-28,26,14,ink);b(-12,-24,24,9,'#7e6579');b(-10,-27,9,2,light);
        b(-15,-11,30,4,'#af443d'); b(-14,-31,28,1,'#ffcca0');
      } else {
        b(-10,-18,20,4,paint);b(-13,-15,26,6,paint);
        b(-11,-15,22,6,'#342e46');b(-9,-15,8,4,'#83627a');
        b(-15,-10,30,7,paint);b(-14,-11,28,1,'#fcaa74');
      }
      b(-14,-3,28,2,ink);b(-5,-6,10,4,night);
      for(const k of [-13,9]){
        b(k,-4,5,4,night);
        b(k,-8,5,2,'#fff1ad');
        if(u>.72)glow(x+(k+2)*u,y-7*u,6*u,'#ffbf6199');
      }
    }
    function tree(x,y,r,index){
      seed=index*431+42;
      rect(x-r*.09,y-r*2,r*.17,r*2,ink);
      rect(x-r*.09,y-r*2,r*.035,r*2,'#eb9662');
      for(let j=0;j<3;j++){
        const side=j===1?-1:1;
        line(x,y-r*(1.2+j*.17),x+r*.46*side,y-r*(1.7+j*.14),ink,max(1,round(r*.08)));
      }
      for(let j=0;j<32;j++){
        const dx=r*(rnd(160)-80)*.01,dy=r*(rnd(125)-60)*.01;
        const col=dy>r*.23?'#342a44':dx<0?'#aa5551':'#63354c';
        const u=x+dx,v=y-r*2.25+dy;
        oval(u,v,r*.33,r*.3,col);
        if(j%2)for(let a=0;a<8;a++){
          const m=rnd(50)*.01-.25;
          rect(u+r*m,v-r*rnd(38)*.01,r*.13,max(1,r*.08),a%3?'#b55b4c':'#ef8f57');
        }
      }
    }
    function lamp(x,y,r){
      const k=r/80;
      rect(x,y-r,3*k,r,ink);rect(x,y-r,k,r,'#a86958');
      rect(x-k*2,y-k*14,k*7,k*14,ink);
      rect(x-12*k,y-r,27*k,3*k,ink);
      rect(x-12*k,y-r+3*k,27*k,2*k,light);
      glow(x,y-r+4*k,r*.23,'#ffb969aa');
    }
    function hospital(x,y,r){
      const p=(a,b,c,d,col)=>rect(x+a*r,y+b*r,c*r,d*r,col);
      p(-55,-66,110,66,'#835a65');p(-55,-66,15,65,'#c77f68');
      p(-52,-69,41,4,'#ab6b67');p(-12,-77,26,12,'#906270');
      for(let i=0;i<5;i++)for(let j=0;j<13;j++){
        p(-51+j*8,-62+i*10,5,6,(i+j)%3?'#4f425b':'#f6b977');
        p(-51+j*8,-62+i*10,5,1,'#382c46');
      }
      for(const k of [-1,1]){
        for(let i=0;i<3;i++)p(k*(29+i*9)-2,-12,5,9,'#694859');
        p(k*38-9,-15,18,1,'#e89a66');
        p(k*38-11,-2,22,2,'#4f3b52');
      }
      p(-25,-23,50,23,'#45374c');p(-32,-26,64,7,'#563445');
      p(-31,-20,62,1,light);p(-22,-18,44,18,'#755761');
      for(let i=0;i<4;i++)p(-20+i*10,-17,9,17,i%2?'#ffba78':'#e49572');
      for(let k=-2;k<2;k++)p(k*10+1,-11,7,1,'#ffe591');
      p(-25,-3,50,3,'#52394d');p(-25,-3,50,1,'#ffb572');
      p(-9,-38,18,18,'#b23839');p(-2,-36,4,13,'#fff1db');p(-6.5,-31.5,13,4,'#fff1db');
      glow(x,y-9*r,13*r,'#ffad6670');
    }

    function avenue(z,t,amount){
      ground(z,'#95636b','#603f55');
      const h=H-Y;
      const arrive=ease((amount-.77)/.23);
      // Sliding reflections on the roadway and shop awnings opposite.
      for(let i=0;i<5;i++){
        const d=205/((i+1)*7-z%7);
        if(d>H-Y)continue;
        trapezoid(X-d*3.7,X-d*3.58,Y+d,X-d*5.2,X-d*5,Y+d*1.4,'#efb77d');
      }
      for(let side of [-1,1]){
        for(let i=0;i<9;i++){
          const x=X+side*(52+i*28);
          rect(x,Y-13,side*29,14,'#523752');
          rect(x+side*2,Y-10,side*18,7,i%3?'#96586a':'#df8564');
          rect(x,Y-15,side*27,4,'#965163');
          rect(x,Y-11,side*27,1,'#ffb679');
          for(let k=1;k<4;k++)rect(x+side*k*5,Y-9,side,9,'#5b354f');
        }
      }
      // Fence along the right edge and street level shrubs.
      for(let k=26;k>=0;k--){
        const d=208/(k*2+2-z%2);
        if(d>h*1.4) continue;
        const x=X+1.46*d,y=Y+d;
        if(k%2===0)oval(x+d*.25,y-d*.4,d*.59,d*.43,k%3?'#653448':'#492c42');
        rect(x,y-d*.61,max(1,d*.04),d*.61,'#3a263d');
        rect(x,y-d*.62,max(1,d*.04),1,light);
      }
      line(X,Y,X+1.46*h,Y+h*.38,'#47304b',3);
      line(X,Y,X+1.46*h,Y+h*.38,'#ef9667');
      line(X,Y,X+1.46*h,Y+h*.63,'#4f344d',2);
      for(let i=3;i>=0;i--){
        const d=220/(i*18+18-((t*7+z+6)%18));
        if(d>W*.30)continue;
        const id=i+floor((t*7+z+6)/18);
        car(X-2.45*d,Y+d,d*1.42,id%2?'#df9267':'#c29490',id%5===1);
        if(d>13)glow(X-2.85*d,Y+d,d*.32,'#ffe39a5b');
      }
      // Dappled shadows across the paving stay anchored to each tree.
      for(let j=0;j<4;j++){
        const d=225/((j+1)*13-(z+10)%13);
        if(d>H-Y)continue;
        trapezoid(X-d*.88,X+d*1.37,Y+d*.96,X-d*1.22,X+d*.58,Y+d*1.09,'#2a1c3230');
        trapezoid(X+d*.78,X+d*1.38,Y+d*.83,X-d*.51,X+d*1.35,Y+d*.97,'#2a1c321e');
      }
      const items=[];
      if(arrive>.002){
        const scale=.38+arrive*2.08;
        const d=79*arrive+3;
        items.push({d,render:()=>{
          g.save();g.globalAlpha=ease(arrive*4);
          hospital(X,Y+d,scale);
          g.restore();
        }});
      }
      function series(spacing,phase,travel,callback){
        for(let i=0;i<6;i++){
          const distance=(i+1)*spacing-((travel+phase)%spacing);
          const d=225/distance;
          if(d<4.5||d>330)continue;
          const index=i+floor((travel+phase)/spacing);
          items.push({d,render:()=>{
            g.save();g.globalAlpha=ease((250-d)/92);callback(d,index);g.restore();
          }});
        }
      }
      series(13,10,z,(d,i)=>tree(X+1.8*d,Y+d,d*1.2,i));
      series(14,3,z,(d,i)=>tree(X-1.29*d,Y+d,d*1.22,i+80));
      series(17,12,z,(d)=>lamp(X-1.37*d,Y+d,d*3));
      series(16,10,z,(d)=>lamp(X+1.34*d,Y+d,d*3.3));
      series(17,9,z*.7,(d,i)=>pedestrian(X+.65*d,Y+d,d*1.06,t+i,i%2?'#52627c':'#9d3b3e',true));
      series(22,8,z*.85,(d,i)=>pedestrian(X-.95*d,Y+d,d*.96,t+i*.8,i%2?'#673852':'#393859',false));
      items.sort((a,b)=>a.d-b.d);
      for(const child of items)child.render();
      glow(X-38,80,47,'#ffbe751c');
    }

    function carSide(x,y,w,body){
      const s=w/56;
      const r=(a,b,c,d,col)=>rect(x+(a-28)*s,y+b*s,c*s,d*s,col);
      r(2,-10,52,8,ink);
      r(4,-13,45,4,body);
      r(1,-11,54,7,body);
      r(11,-17,27,7,body);r(9,-15,32,4,body);
      r(13,-16,10,5,night);r(25,-16,11,5,night);r(36,-14,3,3,night);
      r(3,-10,50,1,'#ffbc7b');
      r(1,-11,3,3,'#ff4d47');r(50,-10,6,2,'#fff4ac');
      for(const dx of [-15,15]){
        oval(x+dx*s,y-4*s,4*s,4*s,night);
        oval(x+dx*s,y-4*s,2*s,2*s,'#795368');
      }
    }

    function crossing(shot,t){
      const f=shot.f,green=!shot.signal||f>=.707,go=!shot.signal?ease(f)*.61:shot.whatIf && shot.enter===undefined?0:ease((f-.82)/.18);
      const u=1+go*.9, near=Y+78*u, far=Y+21*u;
      // Keep traffic in the roadway behind the pedestrian signal. The last
      // vehicle leaves the crossing before the green figure appears.
      grad(Y,H-Y,'#9a6472','#5c445b','#402c40');
      rect(0,far,W,near-far,'#45374f');
      rect(0,far,W,2,'#f4b270');
      rect(0,near,W,2,'#ffbb83');
      if(shot.marked===false){
        // Unmarked crossings get a plain road surface, never zebra stripes.
        for(let k=-12;k<=12;k++)rect(X+(k*30-9)*u,far+(near-far)*.39,18*u,2*u,'#ba907e');
      }else{
        for(let k=-3;k<=3;k++){
          trapezoid(X+(k*10-3.2)*u,X+(k*10+3.2)*u,far+3,
                    X+(k*30-9)*u,X+(k*30+9)*u,near-6,'#f7ceaa');
        }
      }
      for(let k=-12;k<13;k++){
        rect(X+k*24*u,near+7*u,19*u,4*u,'#df935c');
        rect(X+k*24*u,near+12*u,19*u,1*u,'#82515b');
      }
      for(const a of [-1,1]){
        tree(X+a*118*u,far,31,32+a);
        tree(X+a*148*u,far,41,27+a);
        lamp(X+a*107*u,far,89);
        for(let i=0;i<(a===1?2:3);i++)pedestrian(X+a*(25+i*11)*u,far-(i%2)*2,(i%2?19:24)*u,green?t+i:0,i%2?'#4a4768':'#9b4943',!i);
      }
      if(!green){
        for(const [d,v,col,b] of [[.2,1,'#bf755c',1.5],[.5,-1,'#947e9a',2.2]]){
          const a=(f-d)*3;
          if(Math.abs(a)>1.1) continue;
          g.save();g.translate(X,0);g.scale(v,1);
          carSide(a*(W*.7+65),far+21*b,57*b,col);
          g.restore();
        }
      }
      if(shot.signal){
        const signalX=X+min(67,W*.29)*u,base=far+1;
        const lampColor=green?'#71ffe0':'#ff6041';
        const sy=base-71*u;
        rect(signalX-3*u,sy,6*u,72*u,ink);
        rect(signalX+2*u,sy,u,72*u,'#d57b62');
        rect(signalX-14*u,sy-7*u,28*u,39*u,ink);
        rect(signalX-12*u,sy-5*u,24*u,35*u,night);
        rect(signalX-14*u,sy-7*u,28*u,u,'#ffbe80');
        rect(signalX-16*u,sy-8*u,32*u,2*u,'#382740');
        glow(signalX,sy+9*u,27*u,green?'#62ffd238':'#ff583451');
        const tx=signalX, ty=sy-2*u;
        const person=(a,b,c,d)=>rect(tx+a*u,ty+b*u,c*u,d*u,lampColor);
        person(-1.5,0,3,3);person(-2,4,4,6);
        if(!green){
          person(-4,4,8,1);person(-4,5,1,5);person(3,5,1,5);
          person(-2,10,1.6,6);person(.5,10,1.6,6);
          const remaining=max(1,Math.ceil((.707-f)*4.1));
          const digit=['','010110010010111','111001111100111','111001111001111'][remaining];
          if(digit)for(let i=0;i<15;i++)if(digit[i]==='1')person(-3+i%3*2,20+floor(i/3)*2,2,2);
        }else{
          const step=floor(t*6)%2?5:3;
          for(const side of [-1,1]){
            line(tx,ty+9*u,tx+side*step*u,ty+15*u,lampColor,max(2,round(2*u)));
            line(tx,ty+4*u,tx+side*step*u,ty+9*u,lampColor,max(1,round(1.5*u)));
          }
        }
      }
      // People wait at the curb. Their silhouettes enter the crossing on green.
      pedestrian(X-124*u,near+9*u-go*43,89-go*8,green?t:0,'#a54c44',true);
      pedestrian(X+147*u,near+20*u-go*51,103-go*17,green?t:.25,'#40425b',true);
      pedestrian(X+114*u,near+10*u-go*45,65-go*12,green?t:.3,'#d88a55',false);
    }

    function railing(side,xTop,xBot,yTop,yBot,hTop,hBot,travel){
      for(let k=0;k<15;k++){
        const f=(k+travel%1)/15;
        const x=X+side*(xTop+(xBot-xTop)*f),y=yTop+(yBot-yTop)*f;
        const h=hTop+(hBot-hTop)*f;
        rect(x,y-h,max(1,round(h*.044)),h,'#392b43');
      }
      for(const v of [.3,.78,1]){
        line(X+xTop*side,yTop-hTop*v,X+xBot*side,yBot-hBot*v,'#3c2e49',v===1?5:3);
        line(X+xTop*side,yTop-hTop*v,X+xBot*side,yBot-hBot*v,v===1?'#f7af70':'#bd7a69',1);
      }
    }
    function climb(shot,t){
      const ramp=shot.kind==='slope', bridge=shot.kind==='footbridge',lift=shot.kind==='elevator';
      if(lift){
        rect(X-90,30,180,H,'#403950');
        for(let s of [-1,1])rect(X+s*ease((shot.f-.4)*2)*76,55,s*78,160,'#8c7382');
        rect(X-6,40,12,5,'#cc8667');
        return;
      }
      const deck=bridge && !shot.whatIf ? ease(shot.f/.32)+ease((shot.f-.68)/.32) : 1;
      const far=bridge?85+42*deck:80;
      const low=H+15, hw=bridge?23:50;
      const b=min(W*.46,200),travel=shot.f*3.5;
      if(bridge){
        // Open elevated deck. Street level keeps moving underneath.
        grad(136,134,'#8f5c6e','#4b4059','#242139');
        for(let k=0;k<4;k++){
          const y=152+k*25;
          rect(0,y,W,1,'#bd8065');
          for(let j=0;j<3;j++){
            const x=(((k%2===0?t:-t)*78+j*180+113*k+20000)%(W+90))-45;
            carSide(x,y-3,42+k*11,j%2?'#975d65':'#b8867a');
          }
        }
        for(const side of [-1,1])for(let i=0;i<3;i++)lamp(X+side*(65+i*72),148+12*i,99);
      } else {
        grad(124,146,'#8d5565','#5b364c','#2c263b');
        for(const s of [1,-1]){
          tree(X+s*117,140,40,s+9);
          tree(X+s*200,151,62,s+17);
          lamp(X+s*89,145,106);
        }
      }
      trapezoid(X-hw,X+hw,far,X-b,X+b,low,bridge?'#b66d64':'#684659');
      for(let i=0;i<22;i++){
        const a=(i+travel%1)/22, c=(i+1+travel%1)/22;
        const k=a*a,l=c*c, x=hw+(b-hw)*k,y=far+(low-far)*k;
        const x2=hw+(b-hw)*l,y2=far+(low-far)*l;
        if((!bridge&&!ramp)||(bridge&&Math.abs(deck-1)>.08)){
          trapezoid(X-x,X+x,y,X-x2,X+x2,y2,'#49364c');
          rect(X-x,y,x*2,max(1,(y2-y)*.40*(bridge?Math.abs(deck-1):1)),'#ce8c75');
          rect(X-x,y,x*2,1,light);
        } else {
          rect(X-x,y,x*2,1,'#623d51');
        }
      }
      for(const side of [-1,1]){
        railing(side,hw,b,far,low,bridge?18:28,151,travel);
        if(bridge)line(X+side*(hw-4),far,X+side*(b-14),low,'#efb072',3);
      }
      if(bridge){
        pedestrian(X-11,far+16,25,t*.6,'#883940',true);
        pedestrian(X+14,far+24,37,t*.6+.3,'#393755',false);
        pedestrian(X+3,far+7,19,t*.6+.7,'#60415a',true);
      } else {
        pedestrian(X-20,far+22,53,t*.5,'#773b47',true);
        pedestrian(X+19,far+4,37,t*.5+.25,'#444263',false);
      }
    }
    function tunnel(shot,t){
      // A ramped tunnel mouth and a second pool of daylight at the far end.
      const u=shot.whatIf ? .86+.76*shot.f:.42+.86*shot.f;
      const x=42*u,y=127-32*u, bottom=127+21*u;
      const far=X-x;
      rect(0,0,W,y,'#322942');
      rect(0,bottom,W,H-bottom,'#725268');
      const tri=(a,b,c,d,e,f,col)=>{
        g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.lineTo(e,f);g.closePath();g.fillStyle=col;g.fill();
      };
      for(const s of [-1,1]){
        const inside=X+s*x,w=X+s*W;
        rect(inside,0,w-inside,H,'#73546a');
        tri(inside,y,X,0,w,-50,'#322942');tri(inside,y,inside,0,w,-50,'#322942');
        tri(inside,bottom,inside,H,w,H+60,'#674e66');
        for(let j=0;j<14;j++){
          const k=(j+(shot.f*2.2)%1)/14;
          const a=x+(W*.62-x)*k*k;
          rect(X+s*a,y-(a-x)*.46,1,bottom-y+(a-x)*.93,'#49344b');
        }
        line(inside,121,w,82,'#4a465f',15);
        line(inside,121,w,82,'#a4b6b2',2);
        line(inside,bottom,w,H+62,ink,10);
        line(inside,bottom,w,H+62,light,2);
        line(X+s*(x-9),bottom,X+s*(min(W*.35,176)),H,'#d99a6a',5);
      }
      rect(far,y,x*2,3,'#2a243d');rect(far,bottom-1,x*2,2,'#d59274');
      for(let k=0;k<7;k++){
        const p=(k+shot.f*3%1)/7,yy=y-6-137*p*p;
        const ww=x*.48+99*p*p;
        rect(X-ww,yy,2*ww,2+4*p,'#ffe1b7');
        glow(X,yy,ww,'#ffc78935');
      }
      if(!shot.whatIf){
        // The tunnel floor meets the street at each end.
        const stairs=1-ease(shot.f/.26)+ease((shot.f-.72)/.24);
        if(stairs>0){
          g.save();g.globalAlpha=stairs;
          for(let i=0;i<13;i++){
            const d=((i+shot.f*9%1)/13)**1.55;
            const half=x*.76+(W*.39-x*.76)*d;
            const y=bottom+(H-bottom)*d;
            rect(X-half,y,half*2,2+4*d,'#483349');
            rect(X-half,y,half*2,1,'#f5bd88');
          }
          g.restore();
        }
      }
      pedestrian(X+19,bottom+7,32,t,'#3f2c49',true);
      pedestrian(X-12,bottom,28,t+.6,'#ab4843',false);
      glow(X,112,69,'#ffdf8a67');
    }

    let mappedPath,points;
    function miniMap(c,w,h,route,f,markers,shot){
      const path=route.path;
      if(mappedPath!==path){
        mappedPath=path;
        points=route.campus.path.filter(p=>Array.isArray(p)&&p.every(Number.isFinite));
        const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
        const left=min(...xs),top=min(...ys);
        const lengths=[0];
        for(let i=1;i<points.length;i++){
          const p=points[i],q=points[i-1];
          lengths.push(lengths[i-1]+Math.hypot(p[0]-q[0],p[1]-q[1]));
        }
        points={vertices:points,lengths,left,top,dx:max(...xs)-left,dy:max(...ys)-top};
      }
      const {vertices,left,top,dx,dy}=points;
      const size=min(178,max(84,w*.135),h*.24,w*.29),height=size*.79;
      const x=w*.95-size,y=max(54,h*.035+42);
      const scale=min((size-28)/(dx||1),(height-26)/(dy||1));
      const project=([a,b])=>[x+size/2+(a-left-dx/2)*scale,y+height/2+(b-top-dy/2)*scale];
      c.save();
      c.fillStyle='#181621e6';c.strokeStyle='#ffe1be55';c.lineWidth=1;
      c.beginPath();c.roundRect(x,y,size,height,10);c.fill();c.stroke();
      if(markers && route.campus.geoStart && window.BeijingBase?.ready){
        // Cache the same local night basemap as the overview. No secondary
        // intersection geometry is painted over the walking line.
        if(points.size!==size){
          points.size=size;
          const [lng,lat]=route.campus.geoStart;
          const sy=6371008.8*Math.PI/180,sx=sy*Math.cos(lat*Math.PI/180);
          points.base=window.BeijingBase.routeLayer(size,height,([u,v])=>
            [size/2+((u-lng)*sx-left-dx/2)*scale,height/2+((lat-v)*sy-top-dy/2)*scale]);
        }
        if(points.base)c.drawImage(points.base,x,y,size,height);
      }
      c.lineCap='round';c.lineJoin='round';
      const dot=(p,r,color)=>{
        c.beginPath();c.arc(...project(p),r,0,Math.PI*2);c.fillStyle=color;c.fill();
      };
      const line=(start,end,width,color)=>{
        c.beginPath();c.lineWidth=width;c.strokeStyle=color;
        c.moveTo(...project(path.pointAt(path.total*start)));
        for(let i=1;i<vertices.length && points.lengths[i]<path.total*end;i++){
          if(points.lengths[i]>path.total*start)c.lineTo(...project(vertices[i]));
        }
        c.lineTo(...project(path.pointAt(path.total*end)));c.stroke();
      };
      const here=path.pointAt(path.total*f);
      if(markers)line(0,1,5,night);
      line(0,1,3,markers?'#f9e4ccaa':'#f9e4cc88');
      line(0,f,3,markers?'#fff4dc':'#88dded');
      if(markers){
        const survey=route.campus.crossing;
        for(const {start,end} of survey.ranges){
          line(start,end,7,night);
          line(start,end,4,colors.crosswalk);
        }
        for(const p of survey.points){
          const mark=path.pointAt(path.total*p.at);
          dot(mark,3.8,night);dot(mark,2.5,colors.crosswalk);
        }
      }
      for(const m of markers||[]){
        const color=colors[m.kind];
        if(!color)continue;
        const focus=m.start===shot?.start?shot.blend:0;
        if(m.kind==='crosswalk' && !focus)continue;
        if(m.range){
          const {start,end}=m.range;
          line(start,end,8+focus*2,night);
          line(start,end,5+focus*2,color);
        }else{
          const p=path.pointAt(path.total*m.at);
          dot(p,6+focus*2,night);dot(p,4+focus*2,color);
        }
      }
      dot(vertices[0],3.5,'#ffedce');
      const [a,b]=project(vertices.at(-1));
      c.fillStyle='#ff8067';c.fillRect(a-6,b-6,12,12);
      c.fillStyle='#fff4dc';c.fillRect(a-4,b-1,8,2);c.fillRect(a-1,b-4,2,8);
      if(markers){dot(here,9,'#fff4dc44');dot(here,4.5,night);dot(here,3,'#fff4dc');}
      else{dot(here,8,'#87dff044');dot(here,5,'#fff4dc');dot(here,3.3,'#289fbe');}
      c.restore();
    }
    function heading(path,fraction){
      if(!path)return '';
      const [east,south]=path.headingAt(path.total*fraction,18);
      return '向'+['东','东南','南','西南','西','西北','北','东北'][(round(Math.atan2(south,east)*4/Math.PI)+8)%8];
    }
    function draw(target,w,h,route,walk){
      const {amount,shot,seconds:t}=walk;
      const width=max(115,round(w*H/h));
      if(width!==W){
        W=width;
        mid=round(W/2);
        depth.width=sky.width=art.width=W;
        depth.height=sky.height=art.height=H;
        skyline();
      }
      const stopped=shot?.kind==='crosswalk';
      const z=amount*23, stride=z*1.36;
      // Keep the horizon stable in art pixels. A small whole-scene shift at
      // display resolution avoids single-pixel jumps in each depth layer.
      X=mid;Y=126;
      g=ctx;
      g.drawImage(sky,0,0);
      for(let i=0;i<5;i++){
        const u=mid-60+i*6+t*4,v=30+i*3;
        const flap=round(1.5*Math.cos(i+t*3));
        line(u,v,u-2,v-flap,ink);line(u,v,u+2,v-flap,ink);
      }
      if(!shot||shot.blend<1)avenue(z,t,amount);
      if(shot){
        // A shared vanishing point and a single foreground walker anchor
        // the camera while the next perspective advances from the street.
        const mix=shot.blend;
        g=layer;
        g.drawImage(sky,0,0);
        if(stopped)crossing(shot,t);
        else if(shot.kind==='underpass')tunnel(shot,t);
        else climb(shot,t);
        g=ctx;
        const inside=shot.kind==='underpass';
        const lift=inside?-1:stopped?0:1;
        const entry=1-(shot.enter??1),exit=shot.leave??0;
        const zoom=1+.28*exit+.32*entry;
        const dx=entry*W*.08-exit*W*.05;
        const dy=lift*(exit-entry)*16;
        g.save();
        g.imageSmoothingEnabled=false;
        if(inside && entry>0){
          const k=1-entry;
          const half=24+W*.57*k*k,top=114-135*k,bottom=150+140*k;
          g.globalAlpha=ease(k*6);
          rect(X-half-5,top-6,half*2+10,bottom-top+6,ink);
          rect(X-half-5,top-6,half*2+10,2,light);
          g.beginPath();g.rect(X-half,top,half*2,bottom-top);g.clip();
        }else if(inside && exit>0){
          // Reveal the moving street through the far opening.
          const half=30+(W*.55-30)*exit;
          g.beginPath();g.rect(0,0,W,H);
          g.rect(X-half,106-115*exit,half*2,40+270*exit);
          g.clip('evenodd');
          g.globalAlpha=ease(exit*5);
        }else g.globalAlpha=ease(mix);
        g.translate(X+dx,Y+dy);
        g.transform(zoom,0,(entry-exit)*.055,zoom,0,0);
        g.drawImage(depth,-X,-Y);
        g.restore();
      }
      if(!route.story || shot?.kind==='crosswalk'){
        const turn=shot?.blend??0;
        const waiting=shot?.signal && (route.story || (shot.f<.82 && shot.enter===1));
        const rise=shot?.kind==='underpass' ? 9 : stopped?0:-10;
        const step=waiting ? -X*.01/8 : t;
        const px=X-(1-turn)*min(42,W*.12);
        const py=213+turn*rise+(waiting?0:1.4*Math.sin(t*16));
        pedestrian(px,py,64+turn*7,step,'#e45c36',true);
        // Three-quarter profile turns away as the camera moves behind.
        const profile=1-turn;
        if(profile>.1){
          rect(px+3,py-57,6*profile,7,'#fda665');
          rect(px+2,py-58,8*profile,2,ink);
        }
      }
      // Nightfall at both edges keeps the controls legible against moving art.
      grad(0,50,'#171421df','#17142170','#17142100');
      grad(H-78,78,'#17142100','#1714219d','#171421f2');
      target.save();target.imageSmoothingEnabled=false;
      if(route.story)target.drawImage(art,0,0,w,h);
      else {
        const camera=(1-(shot?.blend||0))*min(h/700,1.5);
        target.drawImage(art,-2+Math.sin(stride)*camera,-2+Math.cos(stride*2)*camera,w+4,h+4);
      }
      if(route.story){target.restore();return;}
      target.textBaseline='middle';target.textAlign='left';
      const size=min(22,max(15,h*.021));
      function caption(str,x,y,px,col,weight=550,limit=w*.75){
        target.fillStyle=col;
        target.font=weight+' '+px+'px "Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
        target.fillText(str,x,y,limit);
      }
      if(shot){
        const text=shot.metro?'借地铁通道穿过'+shot.metro+'。'
          : shot.range?.marked?'沿人行横道走到对面。'
          : shot.range?'沿着'+shot.range.road+'走，途中要到马路对面。'
          : shot.segments>1?'导航标出了两段台阶。':stopped ? (!shot.signal?'从这里过街。':shot.f<.707?'如果在路口遇到红灯……':'绿灯亮了。')
          : ({stairs:'前面是一段台阶。',footbridge:'从天桥上过马路。',underpass:'走进地下通道。',slope:'前面有一段坡道。',escalator:'前面有扶梯。',elevator:'前面有直梯。'})[shot.kind];
        target.globalAlpha=shot.blend;
        target.shadowColor='#171421';target.shadowBlur=size*.42;
        caption(text,w*.05,h*.83,size*1.55,walk.markers && colors[shot.kind] || '#fff1dc',650);
        target.shadowBlur=0;
        target.globalAlpha=1;
      }
      if(route.path)miniMap(target,w,h,route,amount,walk.markers,shot);
      const meters=round(walk.meters), direction=heading(route.path,amount);
      caption((direction?direction+'　':'')+'已走 '+meters.toLocaleString('zh-CN')+' 米',w*.05,h*.92,size,'#ffe6c6',550,w*.27);
      target.restore();
    }
    return draw;
  }
  const instances=new WeakMap();
  function render(ctx,w,h,route,state) {
    if(!instances.has(ctx))instances.set(ctx,scene());
    instances.get(ctx)(ctx,w,h,route,state);
  }
  window.WalkPixels={plan,render};
})();
