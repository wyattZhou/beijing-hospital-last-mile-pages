// Original pixel scenery. Layout units are physical art pixels; all edges stay on the grid.
(() => {
  'use strict';
  const H=300, round=Math.round, floor=Math.floor, ink='#16151f';
  const cache=new WeakMap();
  let c, w, seed;
  const rnd=n=>floor(((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)*n);
  const fill=(x,y,b,h,col)=>{
    c.fillStyle=col; c.fillRect(round(x),round(y),round(b),round(h));
  };
  const dot=(x,y,col)=>fill(x,y,1,1,col);
  function line(x,y,u,v,col,t=1) {
    const n=Math.max(1,round(Math.max(Math.abs(u-x),Math.abs(v-y))));
    for(let i=0;i<=n;i++)fill(x+i*(u-x)/n,y+i*(v-y)/n,t,t,col);
  }
  function oval(x,y,a,b,col){
    for(let i=-b;i<=b;i++){
      let r=round(a*Math.sqrt(1-i*i/(b+.35)**2));
      fill(x-r,y+i,r*2+1,1,col);
    }
  }
  function shape(color,pts) {
    const ys=pts.filter((_,i)=>i%2);
    for(let y=Math.min(...ys);y<Math.max(...ys);y++){
      let xs=[];
      for(let i=0,j=pts.length-2;i<pts.length;j=i,i+=2){
        const a=pts[i+1],b=pts[j+1];
        if((a<=y&&b>y)||(a>y&&b<=y))xs.push(pts[i]+(pts[j]-pts[i])*(y-a)/(b-a));
      }
      xs.sort((a,b)=>a-b);
      for(let i=0;i+1<xs.length;i+=2)fill(xs[i],y,round(xs[i+1])-round(xs[i]),1,color);
    }
  }
  function fade(x,y,r,col) {
    let g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');fill(x-r,y-r,2*r,2*r,g);
  }
  function sky(y,b,colors){
    let g=c.createLinearGradient(0,y,0,y+b);
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
    fill(0,y,w,b,g);
  }
  // Hand-lettered 13-pixel stop name. Strokes stay sharp on fractional-DPR displays.
  function stopName(west){
    const cream='#fff2d4';
    function draw(x,y,strokes){
      for(let stroke of strokes){
        const [u,v,m,n]=stroke;
        line(x+u,y+v,x+m,y+n,cream);
      }
    }
    const wood=[[2,0,2,12],[0,3,4,3],[2,4,0,8],[2,5,4,7]];
    draw(6,9,[[1,1,11,1],[5,2,3,10],[1,5,9,5],[9,5,9,11],[0,11,12,11]]);
    draw(21,9,[...wood,[5,0,11,0],[5,0,5,4],[5,2,11,2],[5,4,11,4],[11,0,11,4],[8,0,8,12],[4,6,12,6],[8,7,4,11],[8,7,12,11]]);
    draw(36,9,[...wood,[7,0,4,5],[9,0,12,5],[8,5,5,11],[5,11,11,10],[10,8,12,12]]);
    draw(51,9,[...wood,[5,1,10,0],[4,4,12,4],[8,1,8,4],[8,4,4,8],[9,4,12,7],[6,8,6,10],[6,10,4,12],[10,7,10,12]]);
    if(west)draw(66,9,[[0,0,12,0],[4,0,4,5],[4,5,2,8],[8,0,8,7],[8,7,10,7],[1,4,11,4],[1,4,1,12],[1,11,11,11],[11,4,11,12]]);
    else draw(66,9,[[5,0,1,6],[0,2,12,2],[1,6,11,6],[6,4,6,12],[5,12,6,12],[3,8,0,11],[9,8,12,11]]);
    const letters={
      X:[5,5,2,5,5], W:[17,17,21,21,10], U:[5,5,5,5,7], K:[5,5,6,5,5], E:[7,4,6,4,7],
      S:[7,4,7,1,7], O:[7,5,5,5,7], N:[9,13,11,9,9], G:[7,4,5,5,7],
      Q:[7,5,5,7,1], I:[7,2,2,2,7], A:[7,5,7,5,5], D:[6,5,5,5,6],
    };
    let x=8;
    for(let ch of (west?'WUKESONG QIAOXI':'WUKESONG QIAODONG')){
      let a=ch==='W'?5:ch==='N'?4:3;
      if(ch===' '){x+=3;continue;}
      letters[ch].forEach((bits,i)=>{
        for(let j=0;j<a;j++)if(bits&(1<<j))dot(x+a-1-j,30+i,'#efbf93');
      });
      x+=a+1;
    }
  }
  function number(n,mid,top,color,large){
    const digits={
      '1':[2,6,2,2,2,2,7],'2':[7,1,1,7,4,4,7],'3':[7,1,1,7,1,1,7],
      '4':[5,5,5,7,1,1,1],'6':[7,4,4,7,5,5,7],'7':[7,1,1,2,2,2,2],
      '0':[7,5,5,5,5,5,7]
    };
    const step=large?8:4;
    let x=mid-(n.length*step)/2+(large?1:0);
    for(let letter of n){
      digits[letter].forEach((r,y)=>{
        for(let j=0;j<3;j++)if(r&(4>>j))fill(x+j*(step/4),top+(large?floor(y*1.75):y),large?2:1,large?2:1,color);
      });
      x+=step;
    }
  }
  function layer(width,height,draw){
    let canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const prev=c; c=canvas.getContext('2d'); c.imageSmoothingEnabled=false;
    draw(); c=prev;return canvas;
  }
  // Two plates of the same city, cross-faded without rebuilding hundreds of windows.
  function horizon(day){
    seed=456;
    sky(0,204,day?['#75899f','#afb0ba','#efb49b','#ffcf96','#f3c2a0']:['#191b2a','#302b41','#634354','#d67265','#eb9062']);
    const x=round(w*.623);
    fade(x,141,151,day?'#ffe492a0':'#fe74505d');
    if(!day)for(let i=0;i<54;i++)dot(rnd(w),rnd(92),i%5?'#dbc7ca47':'#ffd2a8a3');
    seed=426;
    for(let i=0;i<37;i++){
      let a=rnd(w+100)-90,b=24+rnd(114),m=9+rnd(75);
      let col=b<77?'#50394d6a':'#863f574d';
      if(day)col='#fee8d361';
      for(let k=0;k<12;k++){
        const xx=a+rnd(m),yy=b-rnd(6);
        fill(xx,yy,3+rnd(26),1+rnd(2),col);
      }
      fill(a+10,b+2,m*.65,1,day?'#fff5e189':'#ff998f44');
    }

    for(let k=0;k<3;k++){
      const palette=day?['#d69b8b','#b17c78','#75606b']:['#a8565b','#744452','#463344'];
      let y=154+k*11;
      for(let i=-10;i<w;i+=2){
        const b=6+rnd(18),h=6+rnd(k===2?33:23),j=y-h;
        fill(i,j,b,94,palette[k]); fill(i+3,j-2,b*.55,2,palette[k]);
        fill(i,j,2,h,day?'#ffdcaa80':'#f68b7044');
        if(!rnd(3))fill(i+2,j-5,1,6,palette[k]);
        if(k>0)for(let xx=i+3;xx<i+b-2;xx+=4)
          for(let yy=j+3;yy<y;yy+=4)if(!rnd(4))fill(xx,yy,2,1,day?'#f2bb9e99':'#ffc07795');
        i+=b;
      }
    }
    // A distant observation tower and its aerial.
    c.save();c.translate(round(w*.567),0);
    const wall=day?'#a97676':'#58344a';
    fill(-1,88,2,73,wall);fill(0,66,1,40,wall);
    fill(-3,116,6,51,wall);fill(-2,90,4,34,wall);
    oval(0,108,6,5,wall);fill(-6,108,12,1,day?'#fbb686':'#ef9179');
    fill(-3,92,6,1,wall);fill(0,66,1,2,'#ffad7a');c.restore();
  }
  function block(x,y,b,day,medical=false){
    let shade=day?'#806169':'#35283b',lit=day?'#b48178':'#563749';
    fill(x,y,b,200-y,shade);fill(x+b-10,y,10,200-y,lit);
    fill(x-1,y,b+2,2,day?'#edb497':'#9e5b58');
    for(let h=y+7;h<199;h+=8){
      fill(x+2,h,b-15,5,day?'#624f5e':'#221f31');
      for(let i=x+3;i<x+b-15;i+=5)
        fill(i,h,4,4,!rnd(3)?(day?'#edbf8f':'#f7af6c'):(day?'#8d7678':'#483348'));
      fill(x+b-9,h,8,4,day?'#805c61':'#402c40');
    }
    if(medical){
      fill(x+8,y-6,b-23,6,shade);
      const a=x+b-29;
      fill(a-7,y-1,18,19,day?'#edd3ba':'#f7c8a7');
      fill(a,y+2,4,13,'#c03537');fill(a-4,y+6,12,5,'#c03537');
      fade(a,y+9,18,'#fe6a454a');
    }
    fill(x+6,y-10,1,11,shade);dot(x+6,y-10,'#ffc19a');
  }
  function tree(x,y,s,day){
    let deep=day?'#493c46':'#201c2c',mid=day?'#755453':'#302439',crown=day?'#a86850':'#513146';
    fill(x-1,y-s,3,s,deep);
    for(let i=0;i<14;i++){
      let xx=x+rnd(s)-s/2, yy=y-s+rnd(s*.55)-s*.27;
      line(x,y-s*.31,xx,yy,deep,2);
      oval(xx,yy,round(s*.27),round(s*.21),deep);
      for(let j=0;j<24;j++){
        let a=xx+rnd(s*.56)-s*.28,b=yy+rnd(s*.41)-s*.3;
        let color=(b<yy-s*.16&&rnd(5)<3)?crown:mid;
        fill(a,b,2+rnd(5),1+rnd(5),color);
        if(!rnd(3))fill(a+1,b-1,2,1,day?'#d88254':'#8d4850');
      }
    }
  }
  function rail(x,y,b,col){
    fill(x,y,b,1,col);fill(x,y+7,b,1,col);
    for(let i=0;i<b;i+=4)fill(x+i,y+1,1,6,col);
  }
  function fixedStreet(day,medical=true){
    horizon(day);
    seed=830;
    block(w*.544-80,103,80,day,medical);
    block(w*.85,123,94,day);
    block(w*.39,143,52,day);
    for(let i=4;i<w;i+=20+rnd(14))tree(i,199,19+rnd(14),day);
    const edge=day?'#43333f':'#211b2c';
    let a=round(w*.445);
    rail(0,155,a,edge);fill(0,163,a,9,edge);fill(0,163,a,1,'#c37360');
    for(let x=0;x<a;x+=43)fill(x,166,36,2,day?'#b67764':'#563449');
    for(let i=16;i<a;i+=110)fill(i,168,7,32,edge);
    fill(a-12,167,6,33,edge);
    for(let i=0;i<22;i++){
      fill(a+i*2,163+round(1.45*i),3,8,edge);
      fill(a+i*2,155+round(1.45*i),1,8,edge);
    }
    line(a,155,a+44,187,edge);
    fill(0,199,w,4,day?'#bc866d':'#7b4652');
    fill(0,202,w,2,edge);
    sky(204,54,day?['#80616c','#a16d65','#6d5463']:['#3e3041','#643545','#322939']);
    let sun=round(w*.62);
    for(let i=0;i<440;i++){
      let x=sun+rnd(142)-71,y=203+rnd(54);
      fill(x,y,rnd(18)+1,1,day?'#fac38338':'#ff704326');
    }
    for(let i=0;i<290;i++)fill(rnd(w),rnd(50)+203,rnd(14)+1,1,'#21193059');
    for(let i=-30;i<w;i+=39)fill(i,218,18,1,'#db9c83');
    for(let i=0;i<w;i+=66)fill(i,239,39,2,'#da8878');
    fill(0,252,w,1,day?'#ffd19e':'#f47e53');
    sky(253,47,day?['#986859','#604353','#442f40']:['#563141','#2b2030','#191824']);
    for(let y of [255,260,269,282,298]){
      fill(0,y,w,1,'#171523aa');fill(0,y+1,w,1,'#cc76632e');
    }
    for(let i=-260;i<=w+260;i+=49)
      line(i,254,i+(i-w*.56)*.42,300,'#171523aa');
    for(let i=0;i<320;i++)fill(rnd(w),253+rnd(47),1+rnd(5),1,'#e4835936');
    tree(w*.11,220,77,day);tree(w*.04,225,100,day);
    tree(w-2,231,93,day);tree(w+2,208,135,day);
    // Overhead wire sag.
    for(let off of [0,3]) for(let x=0;x<w*.315;x++)
      dot(x,12+off+55*(1-(x/(w*.315)-1)**2),edge);
    function lamp(x,y,len,sgn=1){
      const u=x+len*sgn;
      fill(x,y+9,2,201-y,ink);line(x,y+14,x+sgn*8,y+1,ink,2);
      line(x+sgn*8,y+1,u,y+1,ink,2);
      fill(u-5,y,11,4,ink);fill(u-4,y+3,9,2,'#ffe4b4');
      if(!day){fade(u,y+6,29,'#ff974043');fade(u,y+5,11,'#ffc26684');}
    }
    lamp(w*.315,57,29);lamp(w*.414,118,14,-1);lamp(w*.931,88,18,-1);
    // A restrained dark field behind the opening typography.
    let g=c.createLinearGradient(0,0,w*.60,0);
    g.addColorStop(0,'#15131ded');g.addColorStop(.51,'#17151e95');g.addColorStop(1,'#17151e00');
    fill(0,0,w,H,g);
  }
  function sign(moved=false,west=false){
    const black='#191924',red='#b5352a',paper='#ffe5bb';
    fill(35,67,11,153,black);fill(37,118,2,101,'#914942');fill(39,119,1,98,'#633445');
    fill(31,205,19,18,black);fill(33,205,2,18,'#a55e4a');fill(29,222,23,3,black);
    fill(0,3,85,117,black);fill(3,0,79,122,black);fill(2,1,81,120,black);
    fill(4,1,77,1,'#d78967');fill(1,4,1,111,'#9d5852');
    fill(4,4,77,23,red);fill(4,4,77,2,'#f05838');fill(4,6,1,21,'#d7452f');

    fill(4,27,77,11,'#61232b');
    stopName(west);
    if(west){
      fill(4,40,77,74,paper);
      fill(9,45,67,30,red);
      number('1',22,54,'#fff2d4',true);
      fill(36,59,31,2,'#fff2d4');
      line(58,53,66,60,'#fff2d4',2);
      line(58,67,66,60,'#fff2d4',2);
      fill(11,88,61,1,'#947058');
      for(let j=0;j<9;j++){
        fill(10+7*j,87,3,3,j===3?red:'#714b42');
        for(let k=0;k<5;k++)fill(10+7*j,94+3*k,2,2,k<2+j%4?'#ae8269':paper);
      }
    }else for(let i=0;i<4;i++){
      const y=40+i*19;
      fill(4,y,77,18,paper);
      fill(5,y,76,1,'#fff1cf');fill(4,y,1,18,'#d5a47c');
      number(['337','370','624','127'][i],i===3?27:22,y+3,'#382233',true);
      if(i===3){
        fill(6,y+5,9,1,black);fill(5,y+8,11,1,black);
        line(11,y+3,8,y+10,black);fill(8,y+10,7,1,black);
        line(14,y+10,11,y+13,black);line(9,y+12,14,y+15,black);
      }
      fill(40,y+5,36,1,'#947058');
      for(let j=0;j<7;j++)fill(40+5*j,y+4,2,3,j===2?red:'#714b42');
      for(let j=0;j<16;j++)fill(40+j*2,y+9,1,2+(j*7+i)%5,'#9d7561');
    }
    fill(4,116,77,1,'#80484b');fill(82,5,1,107,'#5d3b47');
    for(let y of [8,112]){dot(2,y,paper);dot(82,y,paper);}
    if(moved) {
      // A temporary extra board for the reader's proposed stop.
      fill(1,120,83,23,black);
      fill(4,121,77,19,paper);
      fill(5,122,33,17,red);
      number('1',22,124,'#fff7df',true);
      fill(40,127,36,1,'#947058');
      for(let j=0;j<7;j++) fill(40+5*j,126,2,3,j===2?red:'#714b42');
      for(let j=0;j<16;j++) fill(40+j*2,131,1,2+j%4,'#9d7561');
    }
    fade(13,12,42,'#ffad5723');
  }
  function bus(home=false){
    const dark='#1e1b28',red='#c73f32',glass='#413040';
    seed=17;
    oval(79,57,79,4,'#130e1e91');
    fill(4,6,148,47,dark);fill(8,3,141,49,dark);
    fill(27,0,43,4,'#ac6557');fill(27,0,43,1,'#ffd197');
    fill(7,4,142,2,'#ffd7a3');fill(6,6,144,31,glass);
    fill(6,9,103,20,'#fda75f');fill(6,10,103,2,'#ffde92');
    for(let i=8;i<109;i+=12){
      fill(i,9,1,20,'#b24e3c');
      fill(i,14,10,13,'#e47d4b');
      if(i===68)continue;
      oval(i+6,21+rnd(2),2,3,'#5e3440');
      oval(i+6,28,4,4,'#4c2a38');
    }
    for(let i=6;i<=110;i+=13)fill(i,7,2,25,dark);
    fill(5,29,105,14,'#f7b679');fill(5,30,106,1,'#ffdfa2');
    fill(5,38,105,13,red);fill(5,43,105,3,'#882939');
    for(let u of [35,93]){
      fill(u,8,15,43,dark);
      for(let x of [u+1,u+8]){
        fill(x,11,6,32,'#77414a');fill(x,12,6,12,'#c96442');
        fill(x+3,13,1,28,'#e89354');
        fill(x,34,6,10,'#472636');
      }
    }
    fill(110,7,41,36,dark);fill(112,15,37,20,'#553647');
    fill(112,16,37,2,'#b76053');fill(112,19,37,1,'#854551');
    shape('#895058',[114,15,127,15,118,31,114,31]);
    oval(140,25,3,3,dark);oval(140,32,6,5,dark);
    fill(117,30,10,3,'#c65d38');
    line(115,34,127,30,dark);line(132,34,144,30,dark);
    number(home?'1':'337',131,7,'#ffb45c',false);
    fill(110,37,41,14,'#c54032');fill(110,37,41,1,'#f07940');
    fill(110,40,41,6,'#ffd59a');fill(120,40,21,6,'#642638');
    fill(122,42,17,1,'#d96850');fill(127,48,7,2,'#fac958');
    fill(5,49,105,2,'#763143');fill(109,51,42,2,dark);
    for(let u of [19,81,135]){
      oval(u,51,6,6,'#151423');oval(u,51,3,3,'#614354');oval(u,51,2,2,dark);
    }
    for(let u of [110,149]){
      fill(u-4,14,10,1,dark);fill(u+(u===110?-4:3),15,3,6,dark);
    }
    for(let u of [114,146]){
      fill(u-2,41,5,3,'#fff8c3');fade(u,43,18,'#ff913f62');
    }
    fill(5,36,3,4,'#fe653b');fill(5,42,3,2,'#ffd487');
    for(let i=0;i<4;i++)fill(55,41+i*2,13,1,'#763143');
  }
  // The two pavements share a street name but serve different routes.
  function older(){
    shape('#241e29',[-31,212,-14,194,-9,170,24,167,27,193,53,207,69,253,65,300,-45,300]);
    shape('#7a4944',[-12,168,21,165,20,194,-2,198,-13,183]);
    shape('#e38758',[-24,132,-9,116,11,119,27,137,17,172,4,185,-12,186,-19,183,-21,169,-27,166,-22,155]);
    fill(-23,146,23,3,ink);fill(-25,144,6,2,ink);
    fill(-25,148,2,8,'#48313a');fill(-23,155,6,1,'#ffdaa5');fill(-22,151,4,1,'#683838');
    shape('#48363e',[-22,141,-24,128,-16,113,-2,107,18,109,29,117,35,132,33,156,26,176,22,181,5,178,-4,158,-5,141,-12,135]);
    shape('#a57565',[-24,135,-26,127,-21,118,-15,111,-2,105,13,106,24,111,32,120,36,134,33,147,28,135,27,154,22,143,18,146,17,132,14,142,11,135,9,155,-3,145,-6,136,-14,132,-21,140]);
    shape('#efb580',[-24,132,-26,124,-17,111,-3,105,15,105,28,112,34,123,30,126,25,118,22,125,18,116,15,120,7,114,6,121,0,116,0,121,-12,121,-13,125,-18,123]);
    line(-26,125,-18,112,'#ffe19e',2);line(-19,112,-4,105,'#ffe3a7',2);
    line(-4,105,12,105,'#ffe3a7',2);
    seed=463;
    for(let i=0;i<41;i++){
      const x=rnd(38)-9, y=rnd(18)+116;
      line(x,y,x+2,y+3,i%2?'#edb985':'#ca936f');
    }
    oval(-3,156,5,8,'#c26b48');oval(-3,156,3,5,'#80423b');fill(-8,153,3,7,'#e78452');
    line(-20,169,-16,170,'#873e35');
    shape('#46333a',[-26,198,-18,181,-3,190,17,187,28,178,32,194,47,204,26,222,-3,216]);
    line(-17,182,-3,191,'#f1a362',2);line(-3,191,18,188,'#a35a43',2);
    line(-26,198,-16,181,'#ffb267',2);line(-35,208,-26,198,'#ffb267',2);
    shape('#342633',[-36,217,-17,203,3,216,41,217,64,237,59,278,-39,277]);
  }
  function scarf(){
    shape('#261c2a',[-76,300,-70,241,-57,215,-24,201,-12,176,23,170,29,199,54,216,71,256,78,300]);
    shape('#cc6b4a',[8,122,32,130,36,162,40,172,35,176,30,190,25,194,16,191,14,212,-14,180]);
    oval(-2,149,38,44,'#2d202c');
    shape('#211923',[-41,150,-32,121,-18,108,5,104,25,113,37,129,37,145,27,138,31,156,23,148,22,177,18,167,16,190,1,202,-26,183,-42,169]);
    shape('#4e2b35',[-40,142,-38,128,-24,110,-8,105,11,106,-9,111,-30,131,-26,122]);
    line(-37,129,-24,111,'#f89253',2);line(-24,111,-7,104,'#ffb261',2);
    line(-7,104,10,106,'#ffd383',2);line(10,106,27,114,'#ffae59',2);
    line(27,114,36,129,'#ff954a');
    oval(-34,168,12,10,'#643137');oval(-37,171,11,9,'#281a27');
    shape('#1b1723',[-30,170,-45,162,-56,173,-61,197,-59,208,-68,226,-69,244,-63,234,-60,250,-54,236,-42,229,-35,200,-27,184]);
    line(-44,164,-55,176,'#e87543');line(-55,176,-60,194,'#cb583c',2);
    shape('#472634',[-51,175,-44,170,-50,182,-49,196,-55,210,-56,183]);
    shape('#922d2b',[-34,187,-9,195,10,192,27,186,32,194,33,205,19,216,-6,225,-37,214,-42,207]);
    shape('#d2462c',[-34,188,-4,198,18,193,27,187,29,193,11,202,-22,202,-40,198]);
    shape('#e95532',[-39,208,-12,217,9,214,20,210,4,221,-12,224]);
    line(-34,188,-10,195,'#f78c47',2);line(-38,214,-62,223,'#d8603b',2);
    line(34,205,54,217,'#ed8745',2);line(54,217,61,230,'#bf6041');
    shape('#503035',[18,216,29,211,46,220,52,245,49,268,28,277,30,232]);
    line(29,211,42,220,'#ac5440',3);line(42,220,48,243,'#8d473c',3);
  }
  const view=document.getElementById('return-art');
  let stage,board,beat=0,position=0;
  function passer(){
    shape('#1b2833',[-68,305,-61,219,-26,191,-16,165,18,165,25,192,51,209,70,305]);
    shape('#346065',[-54,304,-52,222,-26,192,22,194,47,211,58,302]);
    shape('#e69968',[-24,128,23,121,17,180,6,197,-18,182,-22,171,-23,164,-30,160,-24,150]);
    oval(3,125,33,24,'#2b2230');
    shape('#322432',[-30,131,-41,128,-21,111,27,116,34,145,22,174,8,168,2,142,-9,133]);
    line(-41,128,-24,109,'#ffbf77',2);line(-24,109,3,101,'#ffc680',2);
    oval(0,151,5,7,'#c07155');fill(-22,146,6,3,ink);fill(-22,169,8,2,'#843934');
    shape('#203843',[-24,185,1,193,26,178,33,195,4,215,-28,201]);
    line(-23,186,1,194,'#87afa0',2);
    if(beat===5){
      shape('#28454e',[-23,207,-66,204,-101,179,-110,197,-74,235,-29,249]);
      line(-97,182,-67,205,'#83a397',3);
      shape('#f5ac71',[-103,183,-119,173,-139,173,-139,177,-123,178,-120,187,-108,194]);
    }
  }
  let lift=0;
  const clampLift=t=>Math.max(0,Math.min(1,t));
  const easeLift=t=>(t=clampLift(t),t*t*(3-2*t));
  // Keep each object on its pavement as the camera rises and turns down.
  function overview(){
    const q=easeLift(lift/.78), tilt=easeLift((lift-.1)/.66);
    const mix=(a,b,f=q)=>a+(b-a)*f;
    const center=mix(.5,.80),scale=mix(1,.115);
    const X=x=>round(w*(center+(x-.5)*scale));
    const top=mix(140,104,tilt),bottom=mix(177,151,tilt);
    const road=bottom-top;
    const j=X(-3.5),half=w*.064*scale/.115;
    const near=X(.075),far=round(mix(w*.602-80,w*.78));
    const west=X(-5.59), pathY=mix(250,200,tilt);
    const scene=view.parentElement.parentElement;
    scene.style.setProperty('--labels',easeLift((lift-.68)/.13));
    scene.style.setProperty('--distance',easeLift((lift-.87)/.13));
    c.save();
    c.globalAlpha=easeLift(lift/.19);
    sky(0,300,['#352a40','#89505a','#412b3a']);
    // Pull the skyline above the frame to reveal the far sidewalk and rooftops.
    c.drawImage(stage,-58,round(top-140-tilt*104));
    const ridge=top-tilt*33;
    c.save();
    c.globalAlpha=easeLift((lift-.21)/.33);
    fill(0,ridge,w,top-ridge,'#99615c');
    for(let i=-13;i<14;i++){
      const x=X(i*.6),b=w*.062*scale/.115;
      fill(x,ridge-52,b,52,'#3b2939');
      fill(x+2,ridge-52,b-4,42,'#654052');
      fill(x+3,ridge-50,b-6,2,'#e99571');
      fill(x+7,ridge-38,12,11,'#483247');
      for(let a=4;a<b-3;a+=7)fill(x+a,ridge-7,4,3,'#ffbc80');
    }
    c.restore();
    sky(bottom,301-bottom,['#a76458','#553344','#231d30']);
    for(let i=-30;i<10;i++)line(X(i*.25),bottom,X(i*.25+.19*(1-tilt)),300,'#412437');
    for(let y=bottom+13;y<300;y+=17)fill(0,y,w,1,'#633746');
    for(let i=-22;i<9;i++){
      const x=X(i*.35);
      if(Math.abs(x-j)<half+10||x>w*.73)continue;
      for(const y of [top-25,bottom+73]){
        oval(x+4,round(y+4),10,6,'#2e1e3080');
        oval(x,round(y),8,8,'#302333');oval(x-3,round(y-3),6,5,'#583041');
        oval(x-4,round(y-5),4,2,'#a0524c');
      }
    }
    fill(0,top,w,road,'#322b3b');
    for(const y of [top,bottom])fill(0,y,w,2,'#ffbd88');
    for(let y of [.25,.75])for(let i=-40;i<20;i++)fill(X(i*.18),top+y*road,w*scale*.09,1,'#c89887');
    fill(0,top+road*.5,w,2,'#d88a62');
    for(let i=-11;i<5;i++){
      const x=X(i*.66+.26);
      if(Math.abs(x-j)<half+20)continue;
      const y=round(top+road*(i%2?.17:.64));
      fill(x,y,23,10,ink);fill(x+1,y+1,21,8,i%3?'#a84a40':'#bb8c77');
      fill(x+4,y+1,14,8,'#282739');fill(x+7,y+1,8,8,'#845055');
      fill(x+21,y+2,2,2,'#ffe5a6');fill(x+21,y+6,2,2,'#ffe5a6');
    }
    // Schematic road hierarchy from the local OSM layer and supplied Amap views.
    // Keep the auxiliary lanes separate from the elevated ring road.
    const detail=easeLift((lift-.36)/.36);
    c.save();c.globalAlpha*=detail;
    function stroke(points,color,width){
      c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      c.strokeStyle=color;c.lineWidth=width;c.lineJoin='round';c.stroke();
    }
    const ramp=half*1.23;
    for(const dir of [-1,1]){
      const y=dir<0?top:bottom;
      fill(0,y-3,w,7,'#302936');
      fill(0,y-5,w,2,'#dda072');fill(0,y+4,w,1,'#f5bf88');
      const x=j+dir*ramp;
      fill(x-5,0,10,300,'#302737');
      for(const dy of [-1,1]){
        const by=dy<0?top:bottom;
        const curve=[[x,by+dy*53],[x+dir*3,by+dy*24],[x+dir*14,by+dy*8],[x+dir*33,by]];
        stroke(curve,'#bd8066',12);stroke(curve,'#372e3e',9);
      }
    }
    // The overhead carriageways cast a shadow over Fuxing Road.
    fill(j-half+3,0,2*half+3,300,'#180f206b');
    for(let side of [-1,1]){
      const x=j+side*half*.48;
      fill(x-half*.42,0,.84*half,300,'#433746');
      for(let r of [-1,1])fill(x+r*half*.42,0,1,300,'#df9972');
      for(let y=1;y<300;y+=13)fill(x,y,1,6,'#b58c81');
      for(let y of [32,82,153,260]){
        const v=x+side*half*.2;
        fill(v-3,y,7,14,ink);fill(v-2,y+1,5,12,side>0?'#c16951':'#ae9080');fill(v-2,y+3,5,7,'#453747');
      }
    }
    // Folded approaches to the pedestrian bridge east of the arrival stop.
    const bx=far+.087*w, apron=bx+.049*w;
    const foot=[[far+6,top-13],[apron,top-13],[apron,top-4],[bx,top-4],[bx,bottom+5],[apron,bottom+5],[apron,bottom+17],[bx-.05*w,bottom+17]];
    stroke(foot.map(([x,y])=>[x+3,y+4]),'#180f2099',8);
    stroke(foot,'#241b2d',10);stroke(foot,'#f0b780',8);stroke(foot,'#73535b',5);
    for(let x=bx-.045*w;x<apron-2;x+=3)fill(x,bottom+14,1,6,'#ffd79d');
    for(let x=far+10;x<apron-2;x+=3)fill(x,top-16,1,6,'#ffd79d');
    // Show the different phases of the trip separately.
    c.setLineDash([2,4]);stroke(foot,'#fff5ce',1.5);c.setLineDash([]);
    const crossY=pathY-5,turn=j+ramp+15;
    const crossing=[[turn+13,pathY],[turn,crossY-5],[j+ramp+4,crossY-5],[j+half,crossY],[j-half,crossY],[j-ramp-6,crossY],[j-ramp-15,pathY]];
    stroke(crossing,'#221b2e',18);stroke(crossing,'#51414c',15);
    for(let side of [-1,1]){
      const sx=j+side*ramp,sy=side>0?crossY-5:crossY;
      for(let x=sx-5;x<sx+6;x+=3)fill(x,sy-6,2,12,'#e2c098');
      fill(sx+side*8,sy-18,4,10,ink);
      fill(sx+side*8+1,sy-12,2,2,'#9fdfae');
    }
    // Keep the north–south deck above the footpath.
    fill(j-half,crossY-16,2*half,32,'#433746');
    for(const dir of [-1,1]){
      fill(j+dir*half,crossY-17,2,34,'#e6a177');
      fill(j+dir*half*.48,crossY-9,1,7,'#bc9284');
    }
    fill(j-2,crossY-17,4,34,'#231c29');
    c.restore();
    function pole(x,y,size,red){
      const h=round(size);
      fill(x-1,y-h,3,h,ink);
      fill(x-7,y-h-2,15,12,ink);fill(x-6,y-h-1,13,10,red?'#bd3e33':'#ffdaa3');
      number('1',x,y-h,red?'#ffeec0':ink,false);
    }
    pole(far,top,32-22*tilt,false);
    pole(west,pathY,13,true);
    const bh=round(mix(225,23)),bw=round(mix(85*Math.min(1,w/252),Math.min(12,w*.025)));
    c.drawImage(board,near-round(bw/2),round(pathY-bh),bw,bh);
    const gate=X(.47);
    fill(gate-36,233,72,70,'#2d2031');fill(gate-33,235,66,65,'#543447');
    fill(gate-36,232,72,3,'#ffae77');
    fill(gate-3,239,6,20,'#ff8062');fill(gate-10,246,20,6,'#ff8062');
    const trace=easeLift((lift-.66)/.34);
    if(trace>0){
      const route=[[gate,231],[gate,pathY],...crossing,[west,pathY]];
      const lengths=route.slice(1).map(([x,y],i)=>Math.hypot(x-route[i][0],y-route[i][1]));
      let left=trace*lengths.reduce((a,b)=>a+b,0);
      const shown=[route[0]];
      for(const [i,len] of lengths.entries()){
        const p=Math.min(1,left/len);
        shown.push(route[i].map((v,k)=>mix(v,route[i+1][k],p)));
        if((left-=len)<=0)break;
      }
      c.save();c.beginPath();c.rect(0,0,j-half,300);c.rect(j+half,0,w,300);c.clip();
      stroke(shown,'#4a2631',5);stroke(shown,'#ff965c',2.6);
      c.restore();
      c.save();c.beginPath();c.rect(j-half,0,half*2,300);c.clip();
      c.setLineDash([4,3]);stroke(shown,'#ffbc86',2.3);c.restore();
      const [end,ey]=shown.at(-1);
      for(let x=gate-18;x>end+6;x-=31)if(x>turn+17||x<j-ramp-19){
        line(x,pathY,x+3,pathY-3,'#fff2c6',1.5);line(x,pathY,x+3,pathY+3,'#fff2c6',1.5);
      }
      oval(round(end),round(ey),3,3,'#fff0bf');
    }
    c.restore();
    return {X,q,tilt};
  }
  function drawReturn(bob=0){
    if(!view.clientHeight)return;
    w=Math.max(190,Math.min(1050,round(H*view.clientWidth/view.clientHeight)));
    c=view.getContext('2d');
    if(!stage||view.width!==w){
      view.width=w;view.height=H;
      board=layer(85,225,()=>sign());
      stage=layer(w+140,H,()=>{
        c.save();c.scale((w+140)/w,.70);fixedStreet(false,false);c.restore();
        fade(w*.72,89,62,'#ffac706a');oval(round(w*.72),89,13,13,'#ffe29c');
      });
    }
    const walk=Math.min(1,position),pan=position-walk;
    const s=1/(2.65-1.65*walk),shift=walk*24+pan*76;
    c.imageSmoothingEnabled=false;
    c.drawImage(stage,-round(shift*.58),0);
    sky(177,123,['#a76458','#553344','#231d30']);
    for(let i=-5;i<12;i++){
      const a=i*.27-shift/190;
      line(w*(.73+a*.36),177,w*(.73+a),300,'#382439');
    }
    for(let z=1;z<12;z++){
      const y=115+375/(z+2-walk*.96);
      if(y>177){fill(0,y,w,1,'#392432');fill(0,y+1,w,1,'#eb966538')}
    }
    fill(0,176,w,2,'#f3ac79');
    sedan(w*.86-shift,152,'#6c3743');
    const far=round(w*.602-shift*.8);
    fill(far-1,108,3,32,ink);fill(far-10,107,21,22,ink);
    fill(far-9,108,19,6,'#c5392e');fill(far-9,114,19,14,'#ffe7b6');
    number('1',far,117,ink,false);
    const x=w*(.82-.045*walk-.70*pan);
    const bw=85*s*Math.min(1,w/252);
    c.drawImage(board,round(x-bw/2),round(138-113*s),round(bw),round(225*s));
    const gate=round(.105*w-walk*w*.42);
    fill(gate-80,0,80,300,ink);fill(gate-76,0,73,300,'#412a39');
    fill(gate-2,0,2,300,'#ef975d');fill(gate-18,91,6,26,'#ff8566');fill(gate-26,101,22,6,'#ff8566');
    const camera=lift>0?overview():null;
    function portrait(fn,at,k,dy,mirror=false){
      const q=camera?.q||0,tilt=camera?.tilt||0;
      const x=camera?camera.X(at):round(w*at);
      // One continuous silhouette. Compress the body around the shoulders
      // as the line of sight steepens, keeping the crown at its original pivot.
      const y=(146+dy)*(1-q)+178*q;
      const size=k*(1-q)+Math.min(.105,w/2350)*q;
      const pitch=easeLift((tilt-.26)/.74);
      const height=size*(1-.33*pitch);
      c.save();c.translate(x,y);c.scale(mirror?-size:size,height);c.translate(0,-104);
      const coat=fn===passer?'#346065':fn===older?'#342633':'#261c2a';
      fill(-31,290,24,69,ink);fill(7,290,24,69,ink);
      shape(coat,[-40,239,46,239,48,302,-40,302]);
      fn();
      c.globalAlpha=pitch;
      oval(0,157,fn===scarf?36:30,49,fn===older?'#bc8f77':'#281f2a');
      oval(-5,130,20,16,fn===older?'#f3bf8f':'#482f38');
      if(fn===scarf)oval(-29,180,13,16,'#211923');
      c.restore();
    }
    const k=Math.min(1.02,w/410);
    if(pan>.01)portrait(passer,1.36-.53*pan,k*.94,4);
    portrait(older,.414+.04*walk+.055*pan,k*.94,-bob+4,beat!==3);
    portrait(scarf,.18+.045*walk+.045*pan,k*1.08,bob+1);
    if(beat===0){
      c.save();c.translate(round(w*.414),150);c.scale(w*.00134,k*.94);
      shape('#34212b',[12,106,66,86,116,23,128,31,84,111,25,140]);
      line(66,86,116,23,'#dc7952',2);
      shape('#ffb479',[116,24,123,10,141,-3,144,0,133,13,134,23,127,31]);c.restore();
    }
    sky(248,52,['#15131c00','#15131ce8']);
  }
  window.returnScene=(index,walk,height)=>{
    beat=index;
    lift=height;
    if(!height)view.closest('#returning').style.setProperty('--labels',0);
    const t=walk%1;
    position=walk-Math.sin(2*Math.PI*t)*.64/(2*Math.PI);
    drawReturn(Math.sin(t*Math.PI*(walk<1?10:8))*Math.sin(t*Math.PI)*1.9);
  };
  new ResizeObserver(()=>drawReturn()).observe(view);
  function pedestrians(moving=false,offset=0,phase=0,backgroundOnly=false){
    function commuter(x,y,s,coat,lit,bag){
      c.save();c.translate(x,y);c.scale(s,s);
      oval(-4,0,9,1,'#180f2066');
      const stride=moving?round(3.8*Math.sin(phase+(bag ? .65 : 0))):0;
      fill(-3,-18,6,10,ink);
      line(-2,-9,-2+stride,-1,ink,3);
      line(1,-9,1-stride,-1,ink,3);
      fill(-3+stride,-1,4,1,ink);fill(1-stride,-1,3,1,ink);
      oval(0,-28,4,4,ink);
      fill(-3,-27,6,5,ink);fill(3,-28,1,4,'#dc855f');
      fill(-4,-22,8,11,coat);fill(-5,-20,10,8,coat);
      fill(-3,-23,6,2,coat);fill(3,-22,1,9,lit);fill(-3,-22,6,1,lit);
      fill(-4,-18,2,6,ink);fill(4,-17,1,5,lit);
      if(bag){
        fill(5,-13,2,1,'#f69e6b');fill(6,-12,1,7,'#b7836a');
        fill(4,-9,7,8,ink);fill(5,-9,5,7,'#7f3d42');
        fill(5,-8,1,6,'#b65a46');fill(6,-9,5,1,'#dc734e');
        dot(4,0,ink);dot(9,0,ink);
      }
      c.restore();
    }
    if(!moving){
      commuter(round(w*.24),261,1.13,'#372736','#9f5447',false);
      commuter(round(w*.933),261,1.18,'#352537','#a9614e',true);
    }
    if(!backgroundOnly){
      commuter(round(w*.643-offset),266-round(Math.abs(Math.sin(phase))),1.42,'#24202e','#8c534a',true);
      commuter(round(w*.597-offset),265-round(Math.abs(Math.sin(phase+.4))),1.26,'#8f302f','#ef7451',false);
    }
  }
  function sedan(x,y,col){
    fill(x,y,34,6,col);fill(x+6,y-4,20,5,col);
    fill(x+8,y-3,8,3,ink);fill(x+17,y-3,7,3,ink);
    fill(x,y+2,3,2,'#fa6e45');fill(x+30,y+1,4,2,'#ffdb9e');
    oval(x+7,y+5,2,2,ink);oval(x+27,y+5,2,2,ink);
  }
  function curb(deck,p,t){
    const finalScene=c.canvas.id==='end-art', home=c.canvas.id==='home-art';
    if(!deck.night) {
      deck.night=layer(w,H,()=>fixedStreet(false));
      deck.day=layer(w,H,()=>fixedStreet(true));
      deck.bus=layer(162,64,()=>bus(home));
      deck.people=layer(w,H,()=>pedestrians(false,0,0,finalScene||home));
      deck.sign=layer(85,225,()=>sign(false,home));
      deck.moved=layer(85,225,()=>sign(true));
    }
    c.drawImage(deck.night,0,0);
    c.globalAlpha=p; c.drawImage(deck.day,0,0); c.globalAlpha=1;
    const sunX=round(w*.623),sunY=round(126-p*24);
    fade(sunX,sunY,54,'#ffb25861');
    oval(sunX,sunY,13,13,'#ffdfa6');c.globalAlpha=p;oval(sunX,sunY,13,13,'#fff9cc');c.globalAlpha=1;
    fill(sunX-24,sunY+6,30,1,'#f5a677');
    for(let i=0;i<5;i++){
      let x=round((w*.68+i*10+t*4)%(w+90))-45,y=round(54+Math.sin(i*1.34)*6-i*3+Math.cos(t+i)*2);
      let lift=round(Math.sin(t*6+i)*2);
      line(x-2,y-lift,x,y,ink);line(x,y,x+2,y-lift,ink);
    }
    for(let i=0;i<3;i++){
      let x=round((w*.51+t*27+(w+55)*i/3)%(w+55))-55;
      sedan(x,206+i%2*3,i%2?'#643a42':'#302334');
    }
    // Stopped at the curb. Lights ripple slightly in the asphalt.
    const b=round(Math.min(w*.343,162)), h=round(b*64/162), x=round(w*.701-b+(home?Number(c.canvas.dataset.departure||0)*w*.8:0)),y=244-h;
    const glow=round(x+b*.90);
    fade(glow,239,29,'#ff8f3a3a');
    for(let i=0;i<11;i++)fill(glow+i%4*3-10,244+i,round(8+Math.sin(t*.83+i)*6),1,'#ffb45d5c');
    c.drawImage(deck.bus,x,y,b,h);
    c.drawImage(deck.people,0,0);
    if(finalScene){
      const q=Math.min(1,Math.max(0,(.69-p)/.66));
      const offset=w*.71*q*q*(3-2*q);
      pedestrians(true,offset,offset*.16);
    }
    let height=225,width=85,left=round(w*.807-width*.5-p*6);
    c.drawImage(deck.sign,left,268-height,width,height);
    if(finalScene){
      const reveal=Math.min(1,Math.max(0,(.27-p)/.13));
      const rows=round(23*reveal);
      if(rows)c.drawImage(deck.moved,0,120,85,rows,left,268-height+120,width,rows);
    }
    fill(left+width*.45-21,268,30,2,'#2416239f');
  }
  function district(){
    seed=2875;
    for(let x=-3;x<w;){
      let b=54+rnd(50),y=10+rnd(109);
      block(x,y,b,true,false);
      fill(x,156,b,63,'#4a3a45');
      fill(x+1,161,b-4,9,'#984642');
      fill(x+1,161,b-4,1,'#f68458');
      for(let k=0;k<b-12;k+=15)fill(x+k+6,174,12,27,'#e59a62');
      x+=b+1;
    }
    fill(0,201,w,28,'#926764'); fill(0,205,w,4,'#cb946f');fill(0,212,w,17,'#604353');
    rail(0,201,w,ink); fill(0,222,w,2,'#f8b972');
    c.fillStyle='#ffcd945c';c.fillRect(0,0,w,234);
    for(let i=9;i<w;i+=36+rnd(50)) tree(i,213,49+rnd(51),true);
  }
  function passengerWindow(){
    // Window seals, grab rail and seat backs.
    fill(0,0,w,34,ink);fill(0,29,w,3,'#58353d');fill(0,34,w,2,'#d77049');
    fill(0,36,w,2,'#522a37');fill(0,38,w,3,'#a95b43');
    fill(0,41,w,6,'#371f2c');fill(0,47,w,2,'#f1ad6d');
    fill(0,215,w,85,ink);fill(0,215,w,3,'#302332');fill(0,220,w,1,'#e89d6b');
    fill(0,221,w,4,'#71434a');fill(0,230,w,9,'#2d2230');
    let f=round(w*.5);
    for (const x of [round(w*.12),f,w-21]){
      fill(x-4,41,19,177,'#a95c46');fill(x-3,41,17,177,'#503242');fill(x,41,13,177,ink);
      fill(x+10,47,2,168,'#453042');
      for(let i=0;i<15;i++){
        const step=round(Math.sqrt(i)*4);
        fill(x-19+step,47+i,16-step,1,'#332030');
        fill(x+14,47+i,16-step,1,'#332030');
        fill(x+14,215-i,16-step,1,'#332030');
      }
    }
    // Sun shafts and long edge reflections.
    shape('#fff1b224',[f+20,49,f+55,49,f+15,135,f+15,62]);
    shape('#ffe0af3a',[f+65,49,f+71,49,f+16,174,f+16,161]);
    shape('#ffe0af21',[f+80,49,f+105,49,f+22,215,f+16,215,f+16,189]);
    fill(0,50,w,1,'#ffdf984f');fill(0,54,w,1,'#ffdf984f');
    let dim=c.createLinearGradient(0,0,w*.59,0);
    dim.addColorStop(0,'#15131d');dim.addColorStop(.74,'#161522dc');dim.addColorStop(1,'#21192400');
    fill(0,0,w,H,dim);
    for(let x of [f-110,f+6,w-72]){
      fill(x,19,6,39,'#18151e');fill(x+4,25,1,32,'#7e4744');
      fill(x-2,57,10,6,'#352432');fill(x-2,58,8,1,'#8f574b');
      line(x-1,62,x-10,78,ink,4);line(x+4,62,x+13,78,ink,4);
      line(x-8,78,x+14,78,ink,4);
      fill(x-7,81,21,1,'#d8814c');
    }
    fill(0,14,w,12,'#2f2030');fill(0,22,w,2,'#553245');
    fill(f-90,25,w-f+90,1,'#b65847');
    for(let xx=0;xx<w;xx+=75){
      fill(xx,3,55,1,'#482c36');fill(xx+3,5,55,1,'#482c36');
    }
    c.save();c.translate(round(w*.82),0);older();c.restore();
    c.save();c.translate(round(w*.64),0);scarf();c.restore();
    for(let x of [w*.42,w*.737]){
      fill(x,257,w*.245,50,'#151521');
      fill(x+6,249,w*.245-12,12,'#151521');
      fill(x+9,249,w*.245-18,2,'#895045');
      fill(x+4,254,w*.245-8,1,'#5a3441');fill(x+9,235,w*.245-18,6,ink);
      fill(x+6,238,6,18,ink);fill(x+w*.245-12,238,6,18,ink);
      fill(x+9,236,w*.245-18,1,'#de8b53');
      fill(x+6,263,w*.245-12,34,'#241d2a');
    }
    fade(w*.555,146,72,'#fba85d4f');
  }
  function onboard(deck,p,t){
    if(!deck.window){
      deck.far=layer(w,H,()=>horizon(true));
      deck.mid=layer(w,H,district);
      deck.window=layer(w,H,passengerWindow);
    }
    const gain=Math.max(0,1-p/.28);
    const now=deck.at===undefined?0:Math.max(0,Math.min(0.1,t-deck.at));
    deck.at=t;deck.travel=(deck.travel||0)+now*(45*gain)+220*(Math.min(p,.58)-(deck.p||0));
    deck.p=Math.min(p,.58);
    c.drawImage(deck.far,0,0);
    for(let r of [1,2.7]){
      const dx=round(((deck.travel*r%w)+w)%w);
      for(let x of [dx,dx-w]){
        if(r===1)c.drawImage(deck.mid,x,round(gain*Math.sin(t*5)));
        else {
          fill(x,0,5,216,'#43303b');fill(x+5,0,2,216,'#cf8c67');
          fill(x-4,140,13,38,'#6a3841');fill(x-3,141,11,25,'#cb5c42');
        }
      }
    }
    c.drawImage(deck.window,0,0);
  }
  window.drawStreetArt=(canvas,scene='stop',progress=0,elapsedSeconds=0)=>{
    if(!canvas?.clientHeight || !canvas.clientWidth)return;
    w=Math.max(300, Math.min(1100,round(H*canvas.clientWidth/canvas.clientHeight)));
    let deck=cache.get(canvas);
    if(!deck||deck.w!==w){
      canvas.width=w;canvas.height=H;canvas.style.imageRendering='pixelated';
      deck={w};cache.set(canvas,deck);
    }
    c=canvas.getContext('2d');c.imageSmoothingEnabled=false;
    (scene==='window'?onboard:curb)(deck,Math.max(0,Math.min(1,progress)),elapsedSeconds);
  };
})();
