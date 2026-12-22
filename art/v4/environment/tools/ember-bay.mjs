// North wall and concrete only. Both are independent of the van sprite.
import {strict as assert} from 'node:assert';
const sat=x=>Math.min(1,Math.max(0,x));
const byte=x=>Math.round(255*sat(x/255));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const scale=(c,t)=>c.map(k=>k*t);
function grain(x,y,l=1){
  const a=Math.imul(Math.floor(x/l),239267)^Math.imul(Math.floor(y/l),432407);
  const b=Math.imul(a^(a>>>15),0x2c1b3c6d);
  return ((b^(b>>>16))>>>0)/4294967296;
}

// Keep the concrete base colour and shallow surface detail. The material
// has no vehicle, tyre shadows or orange spotlights. The light pass owns
// the broad pools, including the transition between the bay and the exit.
export function lightFloor(data,level){
  const r=level.garage;
  const north=level.walls.find(w=>w.id==='garage-north');
  const van=level.walls.find(w=>w.id==='garage-repair-van');
  assert.equal(r.width,400);assert.equal(r.height,300);
  const start=north.y+north.height-r.y;
  const left=van.x-r.x,right=left+van.width;
  for(let j=start;j<r.height-20;j++)for(let i=20;i<r.width-20;i++){
    const k=(i+j*r.width)*3,v=j-start,u=i-left;
    const n=grain(i,j),patch=grain(i,j,3);
    let c=Array.from(data.subarray(k,k+3));
    if(v<98){
      // Worn L marks are parallel with the long side of the real parking bay.
      const line=v>68&&v<73&&(u>=-7&&u<19||u>=van.width-20&&u<van.width+7);
      const end=(i>=left-7&&i<left-3||i>=right+3&&i<right+7)&&v>=43&&v<=72;
      if((line||end)&&n>.15&&patch>.16)c=mix(c,[189,134,65],.4+.36*patch);
      // Flush grating, anchored beneath the tool bench and clear of the front axle.
      if(i>246&&i<353&&v>34&&v<47){
        const edge=v<37||v>=45||i<249||i>=351;
        const slit=(Math.floor(i+.14*v)%5)<2;
        c=edge?scale([91,93,101],v===46?1.22:.7):slit?scale([78,77,78],.61+n*.5):[17,22,30];
        if(i%34<2&&edge)c=[34,35,42];
      }
      // A narrow strip of damp floor at the sill. The flecks catch the live
      // light rather than repeating the old vehicle-shaped burn-in.
      if(v<6)c=scale(c,.64+v*.054);
      if(i>223&&i<365&&v<70&&n>.76&&patch>.49)c=mix(c,[108,114,121],.32*n*patch);
      if(i>right+5&&i<356&&Math.abs(v-60)<5&&patch>.37){
        c=scale(c,1-(.1+.27*n)*sat((355-i)/109));
      }
    }
    data.set(c.map(byte),k);
  }
}

// Keep the original cabinet, tyre stack and service bench. The abutting
// repair bay is closed by ribbed industrial steel. The middle strip comes
// from a different elevation of the master, below the old vehicle image.
export function repairBay(service,w,h){
  const result=Buffer.alloc(w*h*3);
  const texture=(x,y)=>{
    const p=3*(Math.floor(x)+Math.floor(y)*service.w);
    return [service.rgb[p],service.rgb[p+1],service.rgb[p+2]];
  };
  function color(X,Y){
    const sx=X*Math.SQRT1_2,fy=2+Y*(386/84);
    if(sx<68)return texture(3+sx*(357/68),fy);
    if(sx>171)return texture(691+(sx-171)*(558/(400*Math.SQRT1_2-171)),fy);
    const u=(sx-68)/103;
    const panel=texture(119+u*474,846+Y*394/84);
    const seam=Math.min(u,1-u);
    const shade=.58+.29*sat(seam*15);
    return scale(panel,shade*(.66+.34*sat((84-Y)/12)));
  }
  const samples=6;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=3*(x+y*w),s=[0,0,0];
    for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){
      const rgb=color((x+(i+.5)/samples)*400/w,(y+(j+.5)/samples)*84/h);
      for(let c=0;c<3;c++)s[c]+=rgb[c];
    }
    for(let c=0;c<3;c++)result[k+c]=byte(s[c]/(samples*samples));
  }
  return result;
}
