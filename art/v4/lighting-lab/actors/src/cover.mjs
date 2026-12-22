// Material model on the original 1846 x 852 painted desktop title.
// No lettering, thumbnails, rain FX, or game overlay is part of this pass.
import {cuts,scene} from './cover-shapes.mjs';
import assert from 'node:assert/strict';
export const titleFinishes={
  distant:[.94,.04,.03,0], moon:[.91,.05,0,.97],
  lamp:[.28,.34,.05,.95], shopGlass:[.26,.55,.35,.15],
  window:[.21,.67,.40,0], van:[.43,.36,.34,0],
  mortar:[.92,.07,.08,0], steelWall:[.61,.30,.29,0],
  paving:[.76,.18,.33,0], rain:[.31,.44,.73,0], pool:[.21,.68,.95,0]
};
const clamp=t=>Math.max(-1,Math.min(t,1));
const step=(t,n=5)=>Math.round(t*n)/n;
const oval=(x,y,rx,ry)=>(x/rx)**2+(y/ry)**2;
const arms={
  medRear:[941,514,969,556,20],medSleeve:[867,517,881,572,29],
  medHand:[967,554,911,583,12],medLower:[875,580,869,660,13],
  engSleeve:[1056,483,1032,554,29],engRight:[1183,483,1195,569,30],
  engLower:[1049,560,1097,606,20],engGlove:[1188,575,1167,627,21],
  cmdLeft:[1378,468,1354,540,26],cmdHand:[1355,551,1364,606,15],
  cmdRight:[1460,469,1496,515,19],radioArm:[1489,501,1484,468,14],
  elbow:[1493,524,1490,504,17],radio:[1485,466,1485,424,17]
};
const faces={
  // cranium, cheek, nose, crown radius
  medicHead:[919,448,933,464,947,460,32],
  engHead:[1112,435,1138,457,1155,453,33],
  cmdHead:[1425,397,1445,409,1460,403,37]
};
const sleeves=new Set(['medRear','medSleeve','engSleeve','engRight','cmdLeft','cmdRight','elbow']);
const shins={
  medPants:[[906,651,902,722,33],[890,608,959,601,34]],
  engPants:[[1036,600,1026,674,42],[1228,624,1257,702,36]],
  cmdPants:[[1384,607,1359,729,34],[1426,593,1517,594,36],[1516,594,1510,662,31]]
};
// The order of layers matches the painting. Use a scanline coverage map
// to avoid treating the painted markings, noise or rain streaks as ridges.
export function title(base){
  const {width:w,height:h,data}=base;
  assert.deepEqual([w,h],[1846,852]);
  const zones=[{name:'distance',left:0,top:0,right:w,bottom:h}],mask=new Uint8Array(w*h);
  for(const [name,p] of Object.entries({...scene,...cuts})){
    const xs=p.filter((_,j)=>!(j%2)),ys=p.filter((_,j)=>j%2);
    const left=Math.min(...xs),top=Math.min(...ys),right=Math.max(...xs),bottom=Math.max(...ys);
    assert(left>=0&&top>=0&&right<=w&&bottom<=h);
    const index=zones.push({name,left,top,right,bottom})-1;
    for(let y=top;y<bottom;y++){
      const hits=[],b=y+.5;
      for(let i=0,j=xs.length-1;i<xs.length;j=i++){
        if((ys[j]>b)!==(ys[i]>b))hits.push(xs[i]+(b-ys[i])*(xs[j]-xs[i])/(ys[j]-ys[i]));
      }
      hits.sort((x,y)=>x-y);
      for(let j=0;j<hits.length;j+=2)
        mask.fill(index,y*w+Math.round(hits[j]),y*w+Math.round(hits[j+1]));
    }
  }
  const parts=Object.fromEntries(zones.map(z=>[z.name,{box:[z.left,z.top,z.right,z.bottom],moving:z.name in cuts,area:0}]));
  const evaluate=i=>{
    const ix=i%w,iy=i/w|0,r=data[4*i],g=data[4*i+1],b=data[4*i+2];
    const zone=mask[i],{name:k,left,top,right,bottom}=zones[zone];
    parts[k].area++;
    const x=(ix>>1)*2+1,y=(iy>>1)*2+1;
    const dx=2*(x-left)/(right-left)-1,dy=2*(y-top)/(bottom-top)-1;
    const amber=r>g*1.19&&g>b*1.10,red=r>g*1.48&&r>b*1.2;
    const aqua=g>r*1.24&&b>r*1.18&&g>b*.8;
    const pale=r>150&&g>135&&b>118;
    const rim=mask[i-w*4]!==zone;
    let nx=0,ny=0,tag='distant';
    const aim=(u,v,f=1)=>{nx=nx*(1-f)+f*u;ny=ny*(1-f)+f*v;};
    const ball=(a,b,rx,ry,f)=>{
      const q=(x-a)/rx,t=(y-b)/ry;
      const l=q*q+t*t;
      if(l<1)aim(q*.97,t*.97,f*Math.min(1,2-2*l));
    };
    const pipe=([A,B,C,D,radius])=>{
      const len=Math.hypot(C-A,D-B),c=(C-A)/len,s=(D-B)/len;
      const u=((x-A)*c+(y-B)*s)/len,v=((y-B)*c-(x-A)*s)/radius;
      const m=.82*clamp(v),a=clamp(u-.49)*.61;
      aim(c*a-s*m,s*a+c*m);return [u,v];
    };
    const panel=(q=dx,t=dy,face=-.1)=>{
      aim(q<-.84?-.55:q>.82?.62:face+.13*q,t<-.76?-.72:t>.84?.53:-.09+.12*t);
    };
    if(faces[k]){
      const [cx,cy,fx,fy,tx,ty,radius]=faces[k],beard=k==='engHead';
      const lens=beard&&(oval(x-1132,y-425,13,11)<1||oval(x-1155,y-424,9,10)<1);
      if(lens){
        tag=(aqua||b>r||g>136)?'glass':'bronze';
        const ex=x<1146?1132:1155;
        aim(clamp((x-ex)/12)*.72,clamp((y-425)/10)*.77-.12);
      }else if((x>fx-20&&y>fy-17&&amber)||(y>fy-11&&x>fx-12&&r>53)){
        tag='face';
        aim(.26+.59*(x-fx)/20,.66*(y-fy)/18);
        ball(fx,fy+2,12,11,.7);ball(fx-22,fy-1,7,9,.83);
        if(x>tx-6&&y>ty-8&&y<ty+6)aim(x>tx-2?.86:.32,y<ty?-.28:.43,.91);
        if(Math.abs(x-fx)<10&&Math.abs(y-fy+9)<4)aim(.35,.5,.72);
        if(beard&&y>fy+6&&!amber){tag='beard';aim(.39+.24*dx,.41+.12*dy);}
        if(y>fy+15)ny+=.29;
      }else{
        tag=k==='medicHead'?'braid':'hair';
        aim(.83*(x-cx)/radius,.81*(y-cy)/29);
        for(const [a,b] of [[-19,1],[-9,-10],[3,-15],[17,-9],[10,2]])ball(cx+a,cy+b,18,12,.57);
        if(k==='medicHead'&&x<887)ball(873,456,19,20,.95);
        if(rim)ny-=.16;
      }
    }else if(arms[k]){
      const [p,q]=pipe(arms[k]);
      if(sleeves.has(k)){
        tag=k.startsWith('med')?(aqua?'tape':'cotton'):k.startsWith('eng')?(pale?'tape':'waxed'):'twill';
        const [a,b,,,rad]=arms[k];
        ball(a,b,rad*1.16,rad*1.23,.78);
        if(p>.64){const u=step(Math.sin(p*24+q));ny+=u*.24;nx-=q*u*.17;}
        if(k==='elbow')aim(.59*dx,.83*dy);
      }else if(k==='radio'){
        tag=amber?'skin':y<444?'device':'hide';
        if(y<435)panel(dx,dy);
        if(y<422)aim(.54*clamp((x-1499+.39*(y-392))/4),-.14);
        if(amber)ny+=.28*step(Math.sin(y*.73));
      }else{
        tag=amber?'skin':'hide';
        const [,,x2,y2,radius]=arms[k];
        ball(x2,y2+6,radius*1.1,radius,.64);
        if(!amber||p>.94)nx+=step(Math.sin(.9*x))* .16;
        if(k==='engGlove'||k==='engLower')ny+=.15*step(Math.sin(.42*y+.23*x));
      }
    }else if(k==='hair'){
      tag='hair';aim(.66*dx+.24*step(Math.sin(y*.34+x*.17)),.72*dy);
    }else if(k==='collar'||k==='tail'||k==='streamer'){
      const collar=k==='collar';
      if(aqua||!amber){
        tag='scarf';
        const f=step(Math.sin(.21*(y+(collar?-.47:k==='tail'?.85:.36)*x)));
        aim(.61*dx+f*.28,.49*dy-.39*f-.12);
        if(collar&&y<465)aim(.42*dx,.72*clamp((y-443)/18)+.29*f,.81);
        if(rim)ny-=.18;
      }else{
        // Body paint showing through the open weave.
        tag='van';aim(-.15,.03);
      }
    }else if(k==='coat'||k==='medic'||k==='tunic'){
      const straps=k==='coat'?x<1088||x>1152:x<1400&&x>1370;
      tag=k==='medic'?(aqua?'cord':'cotton'):k==='coat'?(amber?'waxed':straps?'hide':'twill'):(amber?'hide':'twill');
      aim(.74*dx,.54*dy-.14+.15*step(Math.sin(x*.12+y*.22)));
      if(k==='coat'&&Math.abs(x-1118)<28)ball(1118,502,27,39,.66);
      if(straps&&k==='coat')nx+=.18*step(Math.sin(.38*x-.1*y));
      if(k==='medic'&&aqua)ny-=.19;
    }else if(k==='pack'||k==='medBottles'){
      tag=k==='pack'?(aqua?'tape':'canvas'):aqua?'glass':red?'device':'cord';
      if(k==='pack'){
        panel(dx+dy*.37,dy);if(y>560&&y<575)ny=y<568?.45:-.68;
      }else aim(.82*(((x+.35*y)%17)/8.5-1),.64*dy-.08);
    }else if(shins[k]){
      const leg=k==='medPants'?(y>635?0:1):k==='engPants'?(x<1124?0:1):x<1414?0:y>617?2:1;
      pipe(shins[k][leg]);
      tag=k==='engPants'?'canvas':'twill';
      const crease=step(Math.sin(.16*x+.25*y));
      nx+=.16*crease;ny-=.19*crease;
      const [a,b]=shins[k][leg];ball(a,b,32,32,.71);
    }else if(k.includes('Boot')){
      tag=dy>.7?'rubber':'hide';panel(dx,dy);ny+=.22*step(Math.sin(y*.66));
      if(dy>.42)ny=dy>.7?.55:-.49;
    }else if(k==='bag'||k==='belt'){
      const metal=k==='bag'?y<701&&!red&&b>=g&&g>72:amber&&g>103&&y<566;
      tag=metal?'steel':red&&y<701?'device':'hide';
      if(metal)aim(.64*step(Math.sin(x*.46)),dy<-.52?-.53:.11);
      else if(k==='belt')panel(((x+y*.15)%28)/14-1,((y+x*.11)%36)/18-1);
      else panel(dx,y<718?-.86:.29);
    }else if(k==='caseA'||k==='caseB'||k==='caseC'){
      tag=(k==='caseA'&&Math.abs(((x-783)%50)-7)<6)||pale?'steel':k==='caseC'?'enamel':'device';
      panel(dx,dy);if(dy<-.52)ny=-.73;
      if(Math.abs(dy)<.06)ny=.48;
    }else if(k==='street'){
      // Split the wet plane into short broken horizontal runs, matched
      // to the painted puddles. Never map every high value to a normal.
      const run=step(Math.sin(Math.floor(x/24)*17+Math.floor(y/4)*3.2),4);
      const band=step(Math.sin(y*.51+Math.floor(x/38)*.68),4);
      const wet=amber||aqua||pale;
      tag=wet?'pool':Math.abs(run+band)>.55?'rain':'paving';
      aim((wet?.16:.10)*run,-.78+.09*band);
    }else if(k==='concrete'){
      tag='mortar';aim(step(.22*dx+.19),dy<-.73?-.73:dy>.77?.32:-.18);
    }else if(k==='drain'){
      tag='steelWall';aim(.39*step(Math.sin((x+y)*.42)),-.67);
    }else if(k==='van'){
      tag='van';
      const seam=(Math.abs(x-1324)<4||Math.abs(x-1205+y*.12-51)<4);
      aim(x>1414?.32:-.28+.09*dx,dy<-.79?-.65:dy>.66?.33:-.11);
      if(seam)nx+=.42;
      if(y>422&&y<445)ny=.33;
    }else if(k==='glass'||k==='window'||k==='sideglass'){
      tag='window';aim(k==='glass'?.36:-.28,k==='glass'?-.41:-.18);
      if(Math.abs(dx)>.88||Math.abs(dy)>.87){tag='rubber';panel();}
    }else if(k==='hood'||k==='grille'||k==='bumper'){
      tag=k==='hood'?'van':k==='grille'?'iron':'steel';
      aim(.28+.18*dx,k==='hood'?(dy>.79?.23:-.79):k==='grille'?(y%12<5?-.48:.31):(dy<-.56?-.73:.09));
    }else if(k.startsWith('wheel')||k==='tyres'){
      tag='rubber';
      if(k==='tyres')aim(.62*dx,(y%32)/25-.64);
      else{aim(.69*dx,.62*dy);if(x<1260&&oval(x-1236,y-542,20,31)<1)tag='iron';}
    }else if(k==='rack'){
      tag=y<300?'canvas':'steelWall';panel((x%46)/23-1,dy);
    }else if(k==='beacon'||k==='beam'||k==='lamp1'||k==='lamp2'||k==='neon'){
      const lit=k==='neon'?aqua&&g>117:g>152&&r>180;
      tag=lit?'lamp':k==='neon'?'shopGlass':'enamel';
      aim(dx*.64,dy*.72);
    }else if(k==='bay'){
      const tools=x>849&&x<970&&y>316&&y<385;
      tag=tools&&g<110?'steel':'mortar';
      aim(.19,y>500?-.68:-.08);
      if(tools&&g<110)aim(.61*step(Math.sin(x*.71)),.23);
      if(y<232&&x>714&&x<837&&r>236&&g>157)tag='lamp';
    }else if(k==='cabinet'){
      tag=y<407?'iron':'enamel';panel(dx,(y%22)/11-1);
    }else if(k==='shop'){
      tag=y>313&&aqua?'shopGlass':'steelWall';aim(.38,-.08);
      if(y<308)nx+=.24*step(Math.sin(.35*x));
    }else if(k==='post'||k==='wall'||k==='eaves'){
      tag=k==='wall'?'mortar':'steelWall';
      if(k==='eaves')aim(.24,y-.25*x>-.19?.42:-.57);
      if(k==='post')panel();
      if(k==='wall'&&x>697){
        const sign=x>1052?1:-1;
        aim(.16*sign+.34*step(Math.sin(.31*x),2),-.09);
        if(y<233&&y>58+x*.13&&x<1012&&x>764&&r>201)tag='shopGlass';
      }
    }else if(oval(x-1677,y-80,53,53)<1&&r>135)tag='moon';
    else if(x>1200&&y<454&&g>155)tag='lamp';
    if(Math.max(r,g,b)<40&&tag!=='distant')tag='ink';
    const n=.947/Math.max(.947,Math.hypot(nx,ny));
    return [nx*n,ny*n,tag];
  };
  return {evaluate,parts};
}
