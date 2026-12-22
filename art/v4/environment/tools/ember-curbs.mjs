// Hand-pixelled contact strips. The only depth-bearing geometry stays with
// scene.ts. Project relative to the existing SE corner, so a single blit works
// with both the floor renderer and the unmodified visibility/depth masks.
import {strict as assert} from 'node:assert';

const CW=704,CH=384,cx=352,cy=244,m=Math.SQRT1_2;
const sat=x=>Math.min(1,Math.max(0,x)), byte=x=>Math.round(sat(x/255)*255);
const hash=(x,y,s=1)=>{
  let h=Math.imul(x,0x2c1b3c6d)^Math.imul(y,0x297a2d39)^Math.imul(s,0x7f4a7c15);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h^(h>>>16))>>>0)/4294967296;
};
const mod=(x,y)=>x-y*Math.floor(x/y);
const ice=[139,183,225],mint=[66,249,196],amber=[255,158,67],honey=[255,204,114],ink=[7,12,24];
const ramp=(c,d)=>c.map(v=>byte(v+d));
const mix=(a,b,t)=>a.map((v,j)=>byte(v+(b[j]-v)*t));
const scale=(a,t)=>a.map(v=>byte(v*t));
const point=(u,v,z=0)=>[cx+(u-v)*m,cy+(u+v)*.5-z];
const rows=[
  // Distances along each face are measured from the far corner.
  {id:'garage',south:34,east:26,spots:[
    ['s',103,6,honey,.25,38],['s',270,6,amber,.28,48],
    ['e',75,14,amber,.84,54],['e',148,22,honey,.67,64],['e',219,11,amber,.83,48],
  ]},
  {id:'pharmacy-block',south:32,east:47,spots:[
    ['s',195,8,ice,.19,36],['e',48,12,mint,.74,42],['e',111,16,mint,1,55],['e',168,10,mint,.72,36],
  ]},
  {id:'store-block',south:42,east:29,spots:[
    ['s',41,16,amber,.85,41],['s',107,12,honey,.68,39],['s',201,16,amber,1,46],['e',109,4,ice,.13,42],
  ]},
  {id:'warehouse',south:27,east:25,spots:[
    ['s',59,9,amber,.9,46],['s',211,10,amber,.95,45],['e',81,8,ice,.18,41],
  ]},
  {id:'north-block',south:31,east:21,spots:[
    ['s',130,12,amber,.32,41],['s',295,9,honey,.46,52],['e',165,9,ice,.26,44],
  ]},
];

export function drawCurbs(level,save){
  const pixels=Buffer.alloc(CW*CH*4*rows.length),cells=[];
  for(const [row,entry] of rows.entries()){
    const {id,south:ds,east:de}=entry;
    const rect=row===0?level.garage:level.walls.find(w=>w.id===id);
    const {width:W,height:H}=rect;
    const target=pixels.subarray(row*CW*CH*4,(row+1)*CW*CH*4);
    const floor=(side,s,d)=>side==='e'?[d,s-H]:[s-W,d];
    const project=(side,s,d,z=0)=>point(...floor(side,s,d),z);
    const spots=entry.spots.map(([side,s,d,c,t,r])=>[...floor(side,s,d),c,t,r]);
    const rand=(()=>{let k=0;return ()=>hash(4729+row,++k,301)})();
    const pick=a=>a[Math.floor(rand()*a.length)];
    function dot(x,y,c,alpha=1){
      x=Math.round(x);y=Math.round(y);
      if(x<2||y<2||x>=CW-2||y>=CH-2||alpha<=0)return;
      const k=(x+y*CW)*4,a=sat(alpha),b=(1-a)*target[k+3]/255;
      for(let i=0;i<3;i++)target[k+i]=byte((c[i]*a+target[k+i]*b)/(a+b));
      target[k+3]=byte((a+b)*255);
    }
    function stroke([x,y],[u,v],c,alpha=1,wear=0){
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(u-x),Math.abs(v-y))));
      for(let j=0;j<=n;j++)if(wear===0||rand()>wear)dot(x+(u-x)*j/n,y+(v-y)*j/n,c,alpha);
    }
    // The two visible sidewalks meet at a bevel. Stop at the return of each
    // wall, hide two units inside the foot and keep the east threshold flush.
    function pavement(u,v){
      if(u<-W-8||v<-H-8||Math.max(u,v)<-2)return;
      const east=u/de>=v/ds,s=east?H+v:W+u,d=east?u:v,depth=east?de:ds;
      const tip=Math.min(de-u,ds-v,(de+ds-11-u-v)*m,u+W+8,v+H+8);
      if(tip<0)return;
      const gap=row===0&&east&&s>=100&&s<204;
      const ramp=row===3&&!east&&s>=38&&s<232;
      return {east,s,d,depth,tip,gap,ramp,z:gap?0:ramp?1:4};
    }
    // Project a low broken stone kerb, its wet riser and the shadow in the
    // gutter separately. Coordinate changes at 1-2 px for individual chips.
    for(let y=6;y<cy+66;y++)for(let x=4;x<CW-4;x++){
      const U=y-cy+(x-cx)*m,V=y-cy-(x-cx)*m;
      if(U>de+28||V>ds+28||U<-W-30||V<-H-30||Math.max(U,V)<-7)continue;
      const A=pavement(U+4,V+4),B=pavement(U+1,V+1),C=pavement(U,V);
      const face=A?.z===4?A:B?.z===1?B:C?.z===0?C:null;
      const info=face||C||B;
      if(!info){
        const r=Math.min(de-U,ds-V,(de+ds-11-U-V)*m,U+W+8,V+H+8);
        const ao=sat((r+13)*.081)**1.7;
        if(ao&&Math.max(U,V)>-1)dot(x,y,ink,ao*.73);
        continue;
      }
      const {east,s,d,depth,tip,gap,ramp:ramped}=info;
      const noise=hash(x,y,113+row),chip=hash(x>>1,y>>1,931+row);
      const rubble=noise*.42+chip*.58;
      const edge=tip+(chip<.23?chip*8-1.9:0);
      const cap=edge<7&&!(gap||ramped);
      const step=(cap?31:east?33:36)+(row%3);
      const p=s+(row*13+(east?8:3))+(chip-.5)*1.3;
      const joint=mod(p,step),part=Math.floor(p/step),tileNoise=hash(part,east?1:0,row+11);
      const pad=d/(depth-7),line=step-joint<1.4||(Math.abs(pad-.52)<.027&&depth>36&&!gap&&!ramped);
      const wet=hash(x>>3,y>>2,row+1)*.5+chip*.32+noise*.18;
      const grit=(rubble-.50)*28+(tileNoise-.5)*16+(wet>.66?8:0);
      let col;
      if(face){
        const lip=cap&&(edge<1.75||edge>5.6);
        const base=gap||ramped?[53,53,63]:cap?[75,84,101]:[58,66,83];
        let shade=grit+(edge<1.6?19:0)+(joint<1.3?12:0);
        if(line)shade-=30;
        if(lip&&edge>4)shade-=28;
        if(edge<0||noise<.014)shade-=24;
        const k=1-.72*sat((9-d)/10)**1.5;
        col=scale(ramp(base,shade),k);
        const corner=d>0&&U>0&&V>0&&Math.abs(U*ds/de-V)<1.1;
        if(corner)col=scale(col,.49);
        for(const [u,v,color,strength,r] of spots){
          const a=((U-u)**2+(V-v)**2)/(r*r);
          const intensity=Math.exp(-a*1.6)*strength;
          if(intensity<.02)continue;
          const shine=intensity*(.41+.19*wet+(noise>.88 ? .19:0))*(line ? .62:1)*k;
          col=mix(col,color,shine);
          if(intensity>.36&&wet>.64&&noise>.65)col=ramp(col,26);
        }
        if(lip&&edge<1.65&&noise>.75)col=mix(col,[219,223,226],.3);
      }else{
        col=ramp(east?[22,28,42]:[33,37,52],grit*.55+(tip>2?0:-12));
        if(line)col=ink;
      }
      dot(x,y,col);
    }
    // A thin metal frame follows each recess. All lips and bars are stepped
    // screen pixels, including the long threshold channel across the driveway.
    function grate(side,s,d,length,width,z=0,warm=false){
      const pt=(i,j)=>project(side,s+i,d+j,z);
      const rim=warm?[160,119,84]:[81,100,128],shade=[39,43,53];
      for(let j=0;j<=width;j+=.65)
        stroke(pt(0,j),pt(length,j),j<1||j>=width-1?rim:ink);
      for(let i=0;i<length;i+=4){
        stroke(pt(i,1),pt(i,width-1),shade);
        stroke(pt(i+1.3,1),pt(i+1.3,width-1),rim,.8,.14);
      }
      for(const i of [0,length])stroke(pt(i,0),pt(i,width),rim);
      stroke(pt(0,-1),pt(length,-1),ink);
      stroke(pt(0,width+1),pt(length,width+1),ink);
      stroke(pt(0,width),pt(length,width),warm?honey:ice,.55,.2);
      if(width>=15)stroke(pt(0,width*.5),pt(length,width*.5),shade,.9);
    }
    // Thin, broken upright columns are spatters of light caught in the
    // gutter. Do not paint lamps, rain strokes or a complete mirror image.
    function spill(side,s,d,c,len,w,strength){
      const [X,Y]=project(side,s,d);
      for(let j=0;j<len;j++){
        const q=j/len,fall=Math.sin(Math.PI*(q*.89+.08))**.45*(1-q)**.6;
        const offset=2*Math.sin(j*.27)+5*Math.cos(j*.08+1)+3*(rand()-.5);
        const u=rand(),clusters=.55+.24*Math.cos(.16*j+1)+.21*Math.sin(.39*j);
        if(u<.11||rand()>.45+clusters)continue;
        for(let i=0;i<w*1.36;i++){
          const r=(rand()+rand()-1)*w;
          const t=Math.exp(-Math.abs(r)*2.8/w);
          const value=clusters*fall*(.24+u*.6+rand()*.6)*t;
          if(rand()>.8*fall+.18||value<.021)continue;
          const color=value>.46?mix(c,[255,248,208],sat(value-.44)):scale(c,.54+value);
          const x=X+offset+r;
          const count=1+Math.floor(rand()**2*4.3);
          for(let k=0;k<count;k++)dot(x+k,Y+j,color,strength*value*(.86+.36*rand()));
        }
      }
    }
    function spillGold(side,s,d,len,w,a){spill(side,s,d,amber,len,w,a)}
    if(!row){
      grate('e',100,9,104,8,0,true);
      grate('s',52,40,34,15);
      spillGold('e',78,21,116,32,.92);spillGold('e',214,21,126,30,.98);
      spill('e',137,25,honey,119,53,.59);
      spill('e',242,18,mint,93,16,.51);
      spillGold('s',103,28,62,19,.39);spillGold('s',282,24,72,21,.42);
    }else if(row===1){
      grate('s',145,35,29,15);grate('e',26,53,35,16);
      spill('e',42,27,mint,118,35,.89);spill('e',158,22,mint,114,27,1);
      spill('e',95,48,mint,151,28,.88);spillGold('e',26,48,95,14,.69);
    }else if(row===2){
      grate('e',87,36,27,13);
      spillGold('s',61,27,110,29,.84);spill('s',151,29,honey,105,32,.7);
      spillGold('s',207,32,127,23,.84);
    }else if(row===3){
      grate('s',119,22,39,10,0,true);grate('e',72,30,31,14);
      spillGold('s',32,18,93,20,.64);spillGold('s',241,18,103,28,.81);
      spill('s',140,29,ice,67,28,.37);
    }else{
      grate('s',164,37,31,13);spillGold('s',301,27,92,28,.58);
    }
    // Pavement details are fixed by row. Keep them below the ankle except
    // for the climbing tips of plants, always sorted behind any character.
    function litter(side,s,d,r,n,paper=false){
      for(let j=0;j<n;j++){
        const u=(rand()+rand()-1)*r,v=(rand()+rand()-1)*r;
        const [x,y]=project(side,s+u,d+v,d+v>=(side==='e'?de:ds)?0:4);
        const shade=pick([[65,62,63],[131,94,55],[156,103,49],[161,128,63],[63,77,43],[110,103,53],[102,105,83]]);
        const length=rand()>.61?1:0,dy=rand()>.58?1:0;
        dot(x,y+1,ink,.8);dot(x+length,y+1+dy,ink,.6);dot(x,y,shade);
        if(length)dot(x+1,y+dy,ramp(shade,21));
        if(rand()<.06)dot(x-1,y,shade,.9);
      }
      if(!paper)return;
      const [x,y]=project(side,s,d,d>=(side==='e'?de:ds)?0:4);
      for(let i=0;i<6;i++){
        const h=i<3?1:0;
        stroke([x+i,y+h+2],[x+i-1,y+h+5],ink);
        stroke([x+i,y+h],[x+i-1,y+h+3],i===3?[93,103,119]:[159,161,154]);
      }
      stroke([x+1,y+2],[x+4,y+1],[78,80,88],.77);
    }
    function plant(side,s,d,spread,tall,n,green=false){
      const palette=green?[[13,36,37],[24,60,53],[45,93,63],[85,143,79],[145,169,83]]:
        [[21,28,23],[45,53,32],[71,82,38],[111,118,46],[162,153,58]];
      for(let i=0;i<n;i++){
        const [x,y]=project(side,s+(rand()-.5)*spread,d+(rand()-.5)*5,4.5);
        const angle=rand()*2-1,reach=(.34+.66*rand())*tall;
        stroke([x-2,y],[x+4,y+1],ink,.74);
        stroke([x,y],[x+angle*reach*.82,y-reach*.73],palette[1]);
        for(let j=0;j<reach;j++){
          const k=j/reach,dx=angle*j*.85+(rand()-.5)*6,dy=-j*.88+rand()*2;
          const c=palette[Math.min(4,Math.floor(k*2.9+rand()*2.25))];
          dot(x+dx,y+dy+1,palette[0]);dot(x+dx,y+dy,c);dot(x+dx+1,y+dy,c,.84);
          if(rand()<.26)dot(x+dx+2,y+dy-1,ramp(c,14));
        }
      }
    }
    // A narrow masonry planter, with a damp sill and sparse tufts. The
    // top is below the start of the door frame and clear of all openings.
    function planter(side,s,d,len,h,green){
      const pt=(u,v,z)=>project(side,s+u,d+v,z+4);
      for(let j=0;j<13;j++){
        stroke(pt(0,j,h),pt(len,j,h),j<2||j>10?[97,105,109]:[14,23,27]);
      }
      for(let z=0;z<h;z++){
        const stone=z===0?ink:z===h-1?[100,111,109]:ramp([48,56,67],z*2);
        stroke(pt(0,12,z),pt(len,12,z),stone);
        stroke(pt(len,0,z),pt(len,12,z),scale(stone,.69));
        for(let u=0;u<len;u+=11)dot(...pt(u,12,z),ink,.62);
      }
      stroke(pt(0,12,h),pt(len,12,h),[133,147,133],1,.18);
      plant(side,s+len*.5-h,d+4,len*.94,14,26,green);
    }
    function cable(side,s,d,rx){
      const [x,y]=project(side,s,d,4);
      for(let i=0;i<3;i++){
        let prev=[x-17,y-8];
        for(let j=-9;j<=43;j++){
          const a=Math.PI*j/18;
          const pt=[x+(rx+i)*Math.cos(a),y+(rx+i)*.55*Math.sin(a)-i*.95];
          stroke(prev,pt,ink);
          stroke([prev[0],prev[1]-1],[pt[0],pt[1]-1],i===2?[83,66,51]:[43,46,52],1,.18);
          prev=pt;
        }
      }
    }
    if(!row){
      litter('s',95,38,27,28,true);litter('s',251,14,21,13);
      litter('s',399,35,29,33);litter('e',53,29,28,25);
      plant('s',181,8,30,10,18);plant('s',387,13,23,9,12);plant('e',24,8,23,13,16);
      cable('s',322,18,10);litter('e',256,20,14,13);
    }else if(row===1){
      litter('e',15,50,30,49);litter('e',186,51,26,27);litter('s',49,38,23,22,true);
      litter('s',215,12,20,29);plant('s',60,15,34,13,24);plant('s',206,9,19,9,13);
      planter('e',9,18,36,10,true);plant('e',204,12,22,10,17,true);
    }else if(row===2){
      litter('s',222,44,32,41);litter('e',89,51,26,17,true);litter('e',212,9,21,25);
      plant('e',216,16,22,10,18);plant('s',242,14,22,11,15);planter('s',5,16,34,9,false);
    }else if(row===3){
      litter('s',254,31,26,29,true);litter('s',29,19,18,16);litter('e',60,18,21,20);
      plant('e',148,9,21,8,10);plant('s',257,13,14,8,8);cable('e',201,12,8);
    }else{
      litter('s',91,37,28,30);litter('s',289,34,32,24,true);litter('e',179,21,25,18);
      plant('s',172,12,31,9,23);plant('e',206,11,19,13,14);cable('s',41,15,8);
    }
    const bounds=[CW,CH,0,0];
    for(let i=0;i<CW*CH;i++)if(target[i*4+3]){
      const x=i%CW,y=Math.floor(i/CW);
      bounds[0]=Math.min(bounds[0],x);bounds[2]=Math.max(bounds[2],x);
      bounds[1]=Math.min(bounds[1],y);bounds[3]=Math.max(bounds[3],y);
    }
    assert(bounds[0]>2&&bounds[1]>2&&bounds[2]<CW-3&&bounds[3]<CH-3,id+' clipped curb '+bounds);
    cells.push({id,rect:[0,CH*row,CW,CH],footprint:[W,H],bounds});
  }
  save('curbs',CW,CH*rows.length,pixels,{layer:'ground-detail',projected:true,anchor:[cx,cy],corner:2,cells});
}

