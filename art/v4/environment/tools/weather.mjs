// Pixel art for the garage crossing. Read-only test mode uses --check.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {decode,encode,slice} from './rgb.mjs';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'));
const recipe=JSON.parse(read('source/rain.json','utf8'));
const stock=decode(recipe.source), checks={}, check=process.argv.includes('--check');
const clamp=(v,a=0,b=255)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;
function random(seed) {
  return ()=>{seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296};
}
function save(id,w,h,pix,ch=3) {
  const file=id+'.png', png=encode(w,h,pix,ch);
  if(!check)write(file,png);
  assert(read(file).equals(png),file+' differs from source');
  const values=[],edges=[0,0],bounds=[w,h,0,0];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=ch*(x+y*w);
    if(ch===4){
      if(!pix[a+3])continue;
      assert(x>1 && x<w-2 && y>1 && y<h-2);
      bounds[0]=Math.min(x,bounds[0]);bounds[1]=Math.min(y,bounds[1]);
      bounds[2]=Math.max(x,bounds[2]);bounds[3]=Math.max(y,bounds[3]);
    }else{
      if(x===0)for(let c=0;c<3;c++)edges[0]+=Math.abs(pix[a+c]-pix[a+c+3*(w-1)])/(3*h);
      if(y===0)for(let c=0;c<3;c++)edges[1]+=Math.abs(pix[a+c]-pix[a+c+3*(h-1)*w])/(3*w);
    }
    values.push(Math.round(luma(pix[a],pix[a+1],pix[a+2])));
  }
  values.sort((a,b)=>a-b);
  const stats={size:[w,h],format:ch===4?'RGBA8':'RGB8',bytes:png.length,sha256:createHash('sha256').update(png).digest('hex'),
    lumaP10_P50_P90:[.1,.5,.9].map(p=>values[Math.floor(p*values.length)])};
  if(ch===4)stats.bounds=bounds;
  else {
    stats.meanChannelStepXY=edges.map(v=>+v.toFixed(2));
    assert(Math.max(...edges)<8);
    assert(decode(file).rgb.equals(pix));
  }
  checks[file]=stats;console.log(file,stats.lumaP10_P50_P90,stats.meanChannelStepXY??bounds);
}
// Fit a restrained blue-violet ramp to each material. The renderer projects one
// source pixel per world unit. Subtle broken glints remain below a character's highlights.
function tile(id,spec){
  const {size:[w,h],key,sourceY,contrast}=spec;
  const tex=slice(stock,spec), out=Buffer.alloc(w*h*3);
  const terrain=id==='pavement', road=id==='asphalt', roof=id==='metal-roof';
  const rand=random(381+sourceY);
  function daub(x,y,colour,t=1){
    const j=(y*w+x)*3;
    for(let c=0;c<3;c++)out[j+c]=Math.round(lerp(out[j+c],colour[c],t));
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=(y*w+x)*3;
    let d=(luma(tex[a],tex[a+1],tex[a+2])-sourceY)*contrast;
    if(road && d>10)d=10+(d-10)*.36;
    if(roof && d>20)d=20+(d-20)*.64;
    if(terrain && (x===0 || y===0))d=-13.5+clamp(d*.12,-3,4);
    const s=Math.round(d/2)*2;
    daub(x,y,[key[0]+s*.84,key[1]+s,key[2]+s*1.23]);
  }
  // A shallow expansion joint lies on the concrete tile edges.
  if(id==='garage-floor'){
    for(let i=0;i<w;i++){
      daub(i,0,[20,27,45],.59);daub(0,i,[20,27,45],.54);
      if(i%11<8){daub(i,1,[63,73,95],.52);daub(1,i,[56,69,86],.47)}
    }
    for(const x of [5,90])for(const y of [5,90]){
      daub(x,y,[19,26,39]);daub(x+1,y,[19,30,47]);daub(x,y+1,[79,86,95]);
    }
  }
  // A few cool rain catches and small umber chips beside metal folds.
  if(roof){
    for(const x of [2,26,50,74]){
      const y=8+Math.floor(rand()*32);
      for(let i=0;i<7;i++)if(rand()>.27)daub(x,y+i,[85,101,130],.62);
    }
    for(const [x,y] of [[5,33],[28,15],[77,48]]){
      daub(x,y,[92,62,65],.77);daub(x,y+1,[66,50,65],.68);daub(x+1,y,[117,76,67],.6);
    }
  }
  for(let i=0;i<(road?75:terrain?38:16);i++){
    const x=3+Math.floor(rand()*(w-8)),y=3+Math.floor(rand()*(h-7));
    const col=rand()<.58?[72,89,120]:[17,24,40];
    const alpha=.13+rand()*.39;
    daub(x,y,col,alpha);
    if(rand()<.47)daub(x+1,y,col,alpha*.78);
  }
  // Lock both axes, including corners. Narrow transitional strips avoid a border.
  function joinEdge(p,q,amount){
    for(let c=0;c<3;c++){
      const mid=(out[p+c]+out[q+c])*.5;
      out[p+c]=Math.round(lerp(out[p+c],mid,amount));out[q+c]=Math.round(lerp(out[q+c],mid,amount));
    }
  }
  for(let i=0;i<3;i++){
    const t=[.92,.4,.12][i];
    for(let y=0;y<h;y++)joinEdge(3*(y*w+i),3*(y*w+w-1-i),t);
    for(let x=0;x<w;x++)joinEdge(3*(x+i*w),3*(x+(h-1-i)*w),t);
  }
  save(id,w,h,out);
}
// Short thin bands of light in a discontinuous water film. Already screen-facing.
function puddle(id,spec){
  const [w,h]=spec.size, pix=Buffer.alloc(w*h*4), warm=id==='wet-amber';
  const rand=random(warm?677:809), sgn=warm?1:-1;
  const ramp=warm?[[48,40,58],[113,64,56],[189,91,46],[244,134,61],[255,187,96],[255,222,160]]
                 :[[21,38,62],[26,75,90],[21,128,134],[21,186,170],[93,222,198],[175,248,222]];
  function shine(x,y,col,alpha){
    x=Math.round(x);y=Math.round(y);
    if(x<3||x>=w-3||y<3||y>=h-3)return;
    const i=4*(x+y*w);
    if(alpha<pix[i+3]*.58)return;
    pix[i]=col[0];pix[i+1]=col[1];pix[i+2]=col[2];pix[i+3]=Math.round(clamp(alpha));
  }
  const glints=[];
  for(let y=10;y<88;y++){
    const dy=y-47;
    const centre=96+sgn*(dy*.29+6*Math.sin(dy*.19)+10*Math.sin(dy*.073));
    const width=73*Math.sqrt(Math.max(0,1-(dy/38)**2))*(.82+.11*Math.sin(y*.49)+.09*Math.sin(y*.18));
    const drift=Math.round((rand()-.5)*23);
    for(let x=Math.floor(centre-width);x<=centre+width;x++){
      const dx=x-centre;
      const depth=1-Math.abs(dx)/(width+1);
      const broken=depth+.16*Math.sin(x*.145+y*.32)+.075*Math.sin(x*.38-y*.71);
      if(broken<=.09 || Math.abs(dy)>36)continue;
      shine(x,y,rand()>.35?[15,27,47]:[25,41,63],Math.min(124,broken*137));
      const offset=x-96-drift;
      const body=Math.exp(-(offset*offset)/1010)*Math.max(0,1-(dy/37)**2);
      if(body>.17 && ((Math.floor(x/4)+Math.floor(y/2)*2)%8)!==1)
        shine(x,y,ramp[Math.round(clamp(body*2.1+rand()*.53,0,2))],body*129);
    }
    if(rand()<.8){
      for(let n=0;n<1+Math.floor(rand()*3);n++){
        const x=96+drift+Math.round((rand()-.5)*48), count=Math.floor(2+rand()*17);
        const p=Math.max(0,1-Math.abs(dy)/39)*Math.max(.1,1-Math.abs(x-96)/44);
        glints.push([x,y,count,p]);
      }
    }
  }
  for(const [x,y,n,p] of glints){
    const k=Math.round(clamp(1+2.8*p+rand()*1.5,1,5));
    for(let m=0;m<n;m++){
      if(rand()<.12)continue;
      const sx=x+m-n*.5;
      shine(sx,y,ramp[k],70+p*180);
      if(n>8 && rand()<.57)shine(sx,y+1,ramp[k-1],40+p*95);
    }
  }
  for(let i=0;i<80;i++){
    const x=15+rand()*162, y=20+rand()*53;
    const col=rand()<.55?[103,130,161]:ramp[3];
    for(let m=0;m<rand()*5;m++)shine(x+m,y,col,rand()*77+36);
  }
  save(id,w,h,pix,4);
}
for(const [id,spec] of Object.entries(recipe.materials))tile(id,spec);
for(const [id,spec] of Object.entries(recipe.decals))puddle(id,spec);
if(!check)write('proof/weather-checks.json',JSON.stringify(checks,null,2)+'\n');
