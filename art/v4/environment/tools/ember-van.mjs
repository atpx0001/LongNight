// One production-size sprite. Project to (+.7071,+.5) along world +X.
// The complete van sits on the authoritative mask. The contact plate shares
// its anchor and is never fed into the depth or visibility mask.
import {strict as assert} from 'node:assert';

const width=192,height=208,anchor=[96,140];
const footprint=[144,64],m=Math.SQRT1_2;
const project=(x,y,z=0)=>[anchor[0]+(x-y)*m,anchor[1]+(x+y)*.5-z];
const sat=x=>Math.min(1,Math.max(0,x));
const byte=x=>Math.round(255*sat(x/255));
const smooth=x=>sat(x)**2*(3-2*sat(x));
const round=x=>Math.round(x*100)/100;
const bell=(x,y)=>Math.exp(-x*x-y*y);

// Both wheel centres and the long cream belt line on the master determine
// the long axis. The shorter front face has slightly different foreshortening.
// Integrate directly into the final camera grid once, offline.
function sourceAt(px,py){
  const x=80+(px-22.46)/.1351;
  const y=(py-2.5-.008*(x-80)+.023*Math.max(0,x-683))/.153;
  return [Math.floor(x),Math.floor(y)];
}
function body(src){
  const result=Buffer.alloc(width*height*4);
  const n=7;
  for(let py=0;py<height;py++)for(let px=0;px<width;px++){
    const rgb=[0,0,0];
    let a=0;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const [x,y]=sourceAt(px+(i+.5)/n,py+(j+.5)/n);
      if(x<0||x>=src.w||y<0||y>=src.h)continue;
      // At 45 degrees the front bumper eclipses the opposite tyre.
      if(x>976&&x<1100&&y>1087-.46*(x-820))continue;
      const k=4*(y*src.w+x);
      const alpha=smooth((src.rgba[k+3]-56)/180);
      if(alpha===0)continue;
      for(let c=0;c<3;c++)rgb[c]+=alpha*src.rgba[k+c];
      a+=alpha;
    }
    if(a<.15*n*n)continue;
    const k=4*(py*width+px);
    const [r,g,b]=rgb.map(v=>v/a);
    // Moonlit side panels and a warm enamel nose. Reserve the brightest
    // values for small wet seams; no point-light glow is baked into the prop.
    const panel=smooth((py-20-(px-24)*.64)/27)*(1-smooth((px-107)/26));
    const far=smooth((142-px)/96);
    const base=.81-.14*panel-.08*far;
    const glint=smooth((Math.max(r,g,b)-205)/49)*smooth((g-114)/103);
    const value=(r*.2126+g*.7152+b*.0722)/255;
    result[k]=byte(r*(base+.12*glint)+4*value);
    result[k+1]=byte(g*(base+.06+.13*glint)+8*value);
    result[k+2]=byte(b*(base+.16)+13*value+7);
    result[k+3]=byte(255*smooth((a/(n*n)-.14)/.72));
  }
  // Subtle dark contour under the chassis. No filter on the transparent margin.
  const raw=Buffer.from(result);
  for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    const k=4*(x+y*width);
    if(raw[k+3]<64)continue;
    const low=Math.min(raw[k-4+3],raw[k+4+3],raw[k+4*width+3])<110;
    if(low&&y>80)for(let j=0;j<3;j++)result[k+j]=byte(raw[k+j]*.72);
    if(raw[k+3]!==255)continue;
    for(let j=0;j<3;j++){
      const near=[k-4,k+4,k-4*width,k+4*width].filter(t=>raw[t+3]>128);
      const avg=near.reduce((s,t)=>s+raw[t+j],0)/Math.max(1,near.length);
      result[k+j]=byte(result[k+j]+.32*(raw[k+j]-avg));
    }
  }
  return result;
}

function contacts(wheels){
  const result=Buffer.alloc(width*height*4);
  for(let py=0;py<height;py++)for(let px=0;px<width;px++){
    const dx=px+.5-anchor[0],dy=py+.5-anchor[1];
    const u=dy+dx*m,v=dy-dx*m;
    // Ambient occlusion tight to the underbody. Tiny bias towards the
    // left of the screen, away from the bench. Long shadows remain live.
    // Do not trace the rectangular collision mask. Hidden floor already
    // receives fog. Let the apron fade before the front of the parking bay,
    // with separate lobes for engine, axle and the long, raised sill.
    const frame=bell((u+7)/53,(v-2)/23);
    const engine=bell((u-32)/18,(v-2)/21);
    const axle=bell((u+43)/21,(v-6)/24);
    const sill=bell((u+4)/36,(v-17)/11);
    let opacity=.45*frame+.26*engine+.24*axle+.13*sill;
    opacity*=smooth((74-u)/29)*smooth((u+80)/18)*smooth((47-Math.abs(v-1))/14);
    for(const {pixel:[x,y]} of wheels){
      const a=px+.5-x,b=py+.5-y;
      const contact=.72*bell((a+.5)/10.2,b/3.2)+.25*bell((a+2)/17,(b-.7)/5.6);
      opacity=1-(1-opacity)*(1-contact);
    }
    if(opacity<.016)continue;
    const k=4*(py*width+px);
    result[k]=6;result[k+1]=10;result[k+2]=22;
    result[k+3]=byte(250*Math.min(.96,opacity));
  }
  return result;
}

export function repairVan(level,src,save){
  const id='garage-repair-van';
  const rect=level.walls.find(r=>r.id===id);
  assert(rect,'Missing authoritative van footprint');
  assert.deepEqual([rect.width,rect.height],footprint);
  const world=[rect.x+rect.width/2,rect.y+rect.height/2];
  const wheels=[[-40,29],[37,29],[-40,-29],[37,-29]].map(([u,v],i)=>({
    axle:i%2?'front':'rear',side:v>0?'near':'far',
    world:[world[0]+u,world[1]+v],pixel:project(u,v).map(round)
  }));
  const sprite=body(src),shadow=contacts(wheels);
  for(const image of [sprite,shadow])for(let k=0;k<width*height;k++){
    const x=k%width,y=Math.floor(k/width);
    if(x<4||x>=width-4||y<4||y>=height-4)assert.equal(image[4*k+3],0,'Clipped van or shadow');
  }
  for(const {pixel:[x,y],side} of wheels){
    if(side!=='near')continue;
    const contact=4*(Math.round(x)+Math.round(y)*width);
    assert(shadow[contact+3]>180,'Missed contact shadow');
    let last=-1;
    for(let i=0;i<height;i++)if(sprite[(Math.round(x)+i*width)*4+3]>128)last=i;
    assert(Math.abs(last-y)<=1,'Tyre not on ground: '+last+' vs '+y);
  }
  // Along the exposed nose the grille must fall off to almost clear floor.
  const cover=(x,y)=>shadow[(x+y*width)*4+3];
  assert(cover(129,169)<55 && cover(129,179)<20 && cover(129,187)<5,'Box-shaped underbody');
  const meta={id,anchor,footprint,world,projected:true,bearing:'+X',repeat:false};
  const ground=[[-72,-32],[72,-32],[72,32],[-72,32]].map(xy=>project(...xy).map(round));
  save('repair-van',width,height,sprite,{...meta,layer:'scenery',mask:'alpha',ground,wheels});
  save('repair-van-shadow',width,height,shadow,{...meta,layer:'ground-shadow',mask:false});
}
