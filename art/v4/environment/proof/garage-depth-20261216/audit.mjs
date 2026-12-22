// Independent QA. Only the last panel is annotated. No scene draws, asset
// rewrites, substitutions or actor art are used to compute the mask.
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {rgba,hash} from '../../lighting-lab/src/surface.mjs';
import {encode} from '../../tools/rgb.mjs';
import {streetLamps,sampleLight,weight,wetness} from '../../../../../client/dist/street-light.js';

const dir=dirname(fileURLToPath(import.meta.url)), root=resolve(dir,'../../../../..');
const lab=resolve(dir,'../../lighting-lab');
const src=resolve(root,'client/evidence/garage-depth-20261216/before');
const json=name=>JSON.parse(readFileSync(name));
const map=json(resolve(root,'shared/config/maps/garage-district.json'));
const index=json(resolve(lab,'index.json')).textures;
const shots=json(resolve(src,'source.json'));
const baseline=json(resolve(src,'../before-exact/webgl2-1624.json'));
const report=hash(readFileSync(resolve(src,'report.png')));
assert.equal(report,'f4305afda468504e13a5aa14a795a56442d412090fdc09555519facb945d03bf');
const X=812,Y=375,K=Math.SQRT1_2;
const gate=map.passages.find(p=>p.id==='garage-east-passage'), gx=gate.x+gate.width/2;
const walls=map.walls.filter(w=>['garage-east-north','garage-east-south','garage-south'].includes(w.id));
const end=walls.find(w=>w.id==='garage-east-south'),H=index['east-passage'].height;
assert.equal(walls.length,3);
assert.deepEqual([gx,gate.y,gate.height,H],[14654,14396,104,84]);
assert.equal(end.y,gate.y+gate.height);
assert.equal(index['east-passage'].x,gx);
const matched=[];
const assets={};
let frame;
for(const name of ['east-passage','garage-east-south','garage-east-north','garage-south','metal-roof','concrete','garage-floor','curbs']){
  const m=index[name], paths=[...new Set([m.source,m.albedo,m.normal,m.material])];
  const images=paths.map(p=>{
    const file=resolve(lab,p), id='/'+relative(root,file);
    const buf=readFileSync(file), img=rgba(file);
    assert.deepEqual([img.w,img.h],m.size);
    assert.deepEqual(baseline.assets[id],[buf.length,hash(buf)],id+' differs from captured build');
    matched.push(id);
    return img;
  });
  const im=images[0];let covered=0;
  for(let i=3;i<im.rgba.length;i+=4){
    const a=im.rgba[i];
    if(a)covered++;
    for(const test of images.slice(1))assert.equal(test.rgba[i],a,name+' coverage');
    if(name==='east-passage')assert(a===0||a===255);
  }
  if(name==='east-passage')frame=im;
  else if(name!=='curbs')assert.equal(covered,im.w*im.h);
  assets[name]={size:m.size,matched:paths.length,nonzeroAlpha:covered};
}
const alpha=(u,v)=>u>=0&&u<frame.w&&v>=0&&v<frame.h&&frame.rgba[4*(Math.floor(v)*frame.w+Math.floor(u))+3];
for(let v=0;v<frame.h;v++)for(let u=0;u<frame.w;u++){
  const clear=v>=24&&u>=17&&u<(v<29?186:192);
  assert.equal(!alpha(u,v),clear,'opening '+u+','+v);
}
const lamps=streetLamps(map,true);
const project=(at,x,y,h=0)=>[X+(x-at.x-y+at.y)*K,Y+(x-at.x+y-at.y)*.5-h];
// Test light-to-art registration independently of the mask. The north work
// lamp is at the centre of its panel, the strip at its far right is separate.
function fixture(id,span,excludeStrip=false){
  const m=index[id], mat=rgba(resolve(lab,m.material));
  const light=lamps.find(l=>l.owner===span.id);
  const x=span===gate?gx:span.x+span.width;
  let n=0,u=0,v=0;
  for(let j=0;j<mat.h;j++)for(let i=0;i<mat.w;i++){
    const k=4*(j*mat.w+i);
    if(!mat.rgba[k+3]||mat.rgba[k+2]<=200||(excludeStrip&&i>=85))continue;
    n++;u+=i+.5;v+=j+.5;
  }
  assert(n>0);u/=n;v/=n;
  const y=span.y+span.height*u/mat.w,h=H*(1-v/mat.h);
  const [dx,dy]=project(light,x,y,h-light.height),err=Math.hypot(dx-X,dy-Y);
  assert(err<(excludeStrip?3:.6),id+' lamp alignment');
  return {id,litTexels:n,uv:[u,v],worldAndLift:[x,y,h],emitter:[light.x,light.y,light.height],pixelDistance:err};
}
const fixtures=[fixture('east-passage',gate),fixture('garage-east-south',end),
  fixture('garage-east-north',walls.find(w=>w.id==='garage-east-north'),true)];
// At a fixed screen column s, a camera ray meets world (cx+h+d,cy-h+d)
// at ground depth d relative to the actor. Intersect each prism analytically.
// For floor pixels compare their own depths, not the actor's vertical sheet.
function column(at,s){
  const h=(s-X)*K, x=at.x+h, y=at.y-h;
  const d=gx-x;
  const u=(y+d-gate.y)*frame.w/gate.height;
  const sections=walls.map(w=>{
    const enter=Math.max(w.x-x,w.y-y),exit=Math.min(w.x+w.width-x,w.y+w.height-y);
    return {enter,exit};
  }).filter(r=>r.enter<r.exit);
  function part(t,floor=false){
    const b=t-Y,min=floor?b:0;
    let layer='',z=-Infinity;
    const v=(H+b-d)*frame.h/H;
    if(d>min+.01&&alpha(u,v)){layer=v<24||(v<29&&u>=186&&u<192)?'beam':'post';z=d}
    for(const {enter,exit} of sections){
      const hit=Math.min(exit,b+H);
      if(hit>=enter&&hit>min+.01&&hit>=b&&hit>z){
        z=hit;layer=hit<exit?'cap':'face';
      }
    }
    return layer;
  }
  return {u,d,sections,part};
}
function probe(at){
  const c=column(at,X),w=c.sections[0];
  const intervals=[];
  let previous='';
  for(let j=-84*100;j<=26*100;j++){
    const p=c.part(Y+j/100);
    if(p!==previous){intervals.push([Y+j/100,p||'clear']);previous=p}
  }
  const lit=lamps.filter(l=>weight(l,at)>.001).map(l=>({
    owner:l.owner,weight:weight(l,at),xyz:[l.x,l.y,l.height],screen:project(at,l.x,l.y,l.height)
  }));
  const feet=Object.fromEntries([-16,-8,0,3,8,16].map(dx=>[X+dx,column(at,X+dx).part(Y,true)||'clear']));
  return {xy:[at.x,at.y],wallTop:[[0,0],[1,0],[1,1],[0,1]].map(([i,j])=>project(at,end.x+i*end.width,end.y+j*end.height,H)),
    center:{u:c.u,gateTop:c.u>=0&&c.u<frame.w?Y+c.d-H:null,wallTop:w?Y+w.enter-H:null,transitions:intervals},
    floorAt375:feet,lamps:lit,sample:sampleLight(lamps,at),wetness:wetness(map.garage,at)};
}
const area={left:624,top:178,width:392,height:336};
const pose=Object.fromEntries(shots.map(s=>[s.id,{x:s.position[2],y:s.position[3]}]));
assert.equal(column(pose.threshold,X).part(Y),'face');
assert.equal(column(pose.threshold,X).part(340),'beam');
assert.equal(column(pose.threshold,X+3).part(350),'beam');
assert.equal(column(pose.threshold,X+3).part(360),'');
assert.equal(column(pose.threshold,X+12).part(Y),'');
assert.equal(column(pose.stride,X).part(351),'');
assert.equal(column(pose.stride,X).part(354),'cap');
assert.equal(column(pose.stride,X).part(375),'face');
assert.equal(column(pose.stride,X+14).part(375),'face');
assert.equal(column(pose.stride,X+18).part(375),'');
assert.equal(column({x:14632,y:14448},X).part(Y),'');
assert.equal(column({x:14693,y:14525},X).part(Y-44),'');
const proof={source:relative(root,src),reportSHA256:report,crop:area,foot:[X,Y],footInCrop:[X-area.left,Y-area.top],
  gate:{x:gx,y:gate.y,worldLength:gate.height,height:H,transparentHalfOpenUV:[[17,24,186,29],[17,29,192,168]]},
  fixtures,assets,matchedAgainstChrome:matched,original:{},control:{}};
for(const s of shots)proof.original[s.id]={t:s.position[0],source:s.source,...probe(pose[s.id])};
for(const p of baseline.data){
  const key=p.tag.replace('webgl2-1624-','');
  if(['threshold','stride','stride-2632','under','by-post','past','outside','toward','south'].includes(key))
    proof.control[key]=probe(p);
}
assert.deepEqual(proof.original.stride.xy,proof.control['stride-2632'].xy);
assert.deepEqual(proof.original.threshold.xy,proof.control.threshold.xy);
// Left is the untouched 1:1 recording crop. Centre is its 3x zoom. Right is
// the same zoom with the nearest foreground surface in false colour.
const W=392+2*(6+336),B=336*2+6,out=Buffer.alloc(3*W*B,11);
const colors={beam:[255,142,48],post:[255,223,92],cap:[44,225,215],face:[129,143,255]};
for(const [row,s] of shots.entries()){
  const at=pose[s.id],im=rgba(resolve(src,'source-'+s.id+'-detail.png'));
  assert.deepEqual([im.w,im.h],[area.width,area.height]);
  const y0=342*row;
  for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++){
    const i=(im.w*y+x)*4;
    im.rgba.copy(out,3*((y+y0)*W+x),i,i+3);
  }
  const left=X-48,top=Y-85;
  for(let i=0;i<336;i++){
    const x=left+(i+.5)/3, col=column(at,x), prev=column(at,x-1/3),next=column(at,x+1/3);
    for(let j=0;j<336;j++){
      const y=top+(j+.5)/3, p=col.part(y);
      const srcIndex=4*((Math.floor(y)-area.top)*im.w+Math.floor(x)-area.left);
      const edge=p&&[prev.part(y),next.part(y),col.part(y-1/3),col.part(y+1/3)].some(v=>p!==v);
      const marker=Math.abs(x-X)<.35&&Math.abs(y-Y)<3||Math.abs(y-Y)<.35&&Math.abs(x-X)<3;
      const k=3*((j+y0)*W+398+i);
      for(let c=0;c<3;c++){
        const a=out[k+c]=im.rgba[srcIndex+c];
        out[k+342*3+c]=marker?255:!p?a:edge?colors[p][c]:Math.round(a*.65+colors[p][c]*.35);
      }
    }
  }
}
const write=(name,data)=>{const f=resolve(dir,name);if(process.argv.includes('--check'))assert(readFileSync(f).equals(Buffer.from(data)),name);else writeFileSync(f,data)};
write('projection.png',encode(W,B,out));
write('checks.json',JSON.stringify(proof,(k,v)=>typeof v==='number'?+v.toFixed(4):v,2)+'\n');
console.log('Verified',matched.length,'served files, aperture, depth probes and both recorded positions.');
