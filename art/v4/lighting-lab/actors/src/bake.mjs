// Offline actor map builder. Input is the exact published Spine page.
// No atlas repack, skeleton export, client code or live PNG is written.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {model,finishes} from './surfaces.mjs';

import {title,titleFinishes} from './cover.mjs';
const {PNG}=createRequire(import.meta.url)('pngjs');
const home=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,home));
const hash=b=>createHash('sha256').update(b).digest('hex');
const rgba=(bytes)=>PNG.sync.read(bytes);
const encode=img=>{
  const options={colorType:6,inputColorType:6,deflateLevel:9,deflateStrategy:0};
  const choices=[0,1,2,-1].map(filterType=>PNG.sync.write(img,{...options,filterType}));
  const best=choices.sort((a,b)=>a.length-b.length)[0];
  assert.equal(best[24],8);assert.equal(best[25],6);
  assert(rgba(best).data.equals(img.data));
  return best;
};
const byte=n=>Math.max(0,Math.min(255,Math.round(n*255)));
const dirByte=n=>byte(.5+.5*n);
const step=(n,res)=>Math.round(n*res)/res;
const normals=(nx,ny)=>{
  // Discrete directions keep facets broad at game size. Do not quantize
  // alpha or write signed values to a colour-managed intermediate canvas.
  const x=step(nx,9),y=step(-ny,9);
  const steep=Math.hypot(nx,ny)>.956;
  const s=steep?Math.hypot(x,y)/.982:Math.max(1,Math.hypot(x,y)/.95);
  const z=Math.sqrt(1-(x*x+y*y)/(s*s));
  return [dirByte(x/s),dirByte(y/s),dirByte(z)];
};
const finishBytes={};
for(const [tag,[rough,spec,rain,emission]] of Object.entries({...finishes,...titleFinishes}))
  finishBytes[tag]=[byte(rough),byte(spec),byte(emission)];

export const ids=['assault','sniper','gunner','medic','engineer','commander','zombie_common','zombie_runner','zombie_brute'];
export function bake(id){
  assert(ids.includes(id));
  const s='../../spine/'+id, src=read(s+'.png'),base=rgba(src);
  const atlas=read(s+'.atlas'),json=read(s+'.json'),skeleton=JSON.parse(json);
  assert(skeleton.skeleton.spine.startsWith('4.2.'));
  const lines=atlas.toString().trim().split(/\r?\n/);
  const {width,height}=base;
  assert.equal(lines.shift(),id+'.png');assert.equal(lines.shift(),'size:'+width+','+height);
  const channels={normal:new PNG({width,height}),material:new PNG({width,height})};
  const attachments=new Map(),rects={},layers={};
  for(const [slot,items] of Object.entries(skeleton.skins[0].attachments))
    for(const [k,a] of Object.entries(items)){attachments.set(k,a);layers[k]=slot;}
  const seen=new Map(),touched=new Uint8Array(width*height),counts={};
  let painted=0,aa=0,lenError=0,minZ=255;
  for(let i=0;i<lines.length;i+=2){
    const key=lines[i],a=attachments.get(key),rect=lines[i+1];
    assert(a,key);assert(/^bounds:\d+,\d+,\d+,\d+$/.test(rect),rect);
    const [x0,y0,w,h]=rect.slice(7).split(',').map(Number);
    assert.deepEqual([a.width,a.height],[w,h]);
    assert(x0+w<=width && y0+h<=height);
    rects[key]=[layers[key],x0,y0,w,h];
    if(seen.has(rect)){
      rects[key].push(seen.get(rect));
      // Repeated stance frames alias one unchanged rectangle.
      // One painted boot is shared by the walker's far BL and near FL.
      const sharedBoot=id==='zombie_common' && key==='walk_FL-near-boot'
        && seen.get(rect)==='walk_BL-far-boot';
      if(!sharedBoot)assert.equal(key.replace(/-\d+-/,'-'),seen.get(rect).replace(/-\d+-/,'-'));
      continue;
    }
    seen.set(rect,key);
    const rgba=new PNG({width:w,height:h});
    PNG.bitblt(base,rgba,x0,y0,w,h,0,0);
    const evaluate=model(id,key,a,rgba.data);
    for(let j=0;j<w*h;j++){
      const alpha=rgba.data[j*4+3];
      if(!alpha)continue;
      painted++;if(alpha<255)aa++;
      const k=(y0+Math.floor(j/w))*width+x0+j%w;
      assert(!touched[k],key);touched[k]=1;
      const [nx,ny,tag]=evaluate(j);
      assert(Number.isFinite(nx+ny) && finishBytes[tag],key);
      const N=normals(nx,ny),M=finishBytes[tag];
      counts[tag]=(counts[tag]||0)+1;
      const len=Math.hypot(...N.map(v=>v*2/255-1));
      lenError=Math.max(lenError,Math.abs(len-1));minZ=Math.min(minZ,N[2]);
      channels.normal.data.set([...N,alpha],k*4);
      channels.material.data.set([...M,alpha],k*4);
    }
  }
  assert.equal(attachments.size,lines.length/2);
  // Include the setup pose when an attachment timeline is absent or starts
  // after time zero. walk_FL uses setup attachments, not redundant keys.
  const perClip={},referenced=new Set();
  for(const [name,animation] of Object.entries(skeleton.animations)){
    const links=new Set();
    for(const slot of skeleton.slots){
      const timeline=animation.slots?.[slot.name]?.attachment||[];
      if(slot.attachment && (!timeline.length || timeline[0].time>0))links.add(slot.attachment);
      for(const {name:key} of timeline)if(key){
        assert.equal(layers[key],slot.name,key);
        links.add(key);
      }
    }
    assert(links.size,name+' has no patches');
    for(const key of links){assert(rects[key],key);referenced.add(key);}
    perClip[name]=[...links];
  }
  assert.equal(referenced.size,attachments.size,id+' unused rectangle');
  for(const [key,[slot,x,y,w,h]] of Object.entries(rects)){
    let emit=0;
    for(let t=y;t<y+h;t++)for(let s=x;s<x+w;s++)
      if(channels.material.data[(t*width+s)*4+2])emit++;
    const eye=id.startsWith('zombie_')&&slot==='head'&&key.includes('_FL')&&!key.startsWith('downed');
    assert.equal(emit,eye?3:0,id+' emission '+key);
  }
  assert(lenError<.007 && minZ>127);
  const output={}, stats={
    width,height,spine:skeleton.skeleton.spine,clips:Object.keys(skeleton.animations),
    atlas:id+'.atlas',regions:attachments.size,unique:seen.size,covered:painted,partial:aa,
    alphaMismatch:0,minEncodedZ:minZ,maxUnitLengthError:+lenError.toFixed(7),
    materials:counts,attachments:rects,clipAttachments:perClip,source:{albedo:s+'.png',bytes:src.length,sha256:hash(src),atlasSHA256:hash(atlas),jsonSHA256:hash(json)}
  };
  for(const [name,page] of Object.entries(channels)){
    for(let p=3;p<page.data.length;p+=4){
      assert.equal(page.data[p],base.data[p],id+' coverage');
      if(!page.data[p])assert.equal(page.data.readUInt32LE(p-3),0);
    }
    const file=id+'-'+name+'.png', bytes=encode(page);
    output[file]=bytes;stats[name]={file,bytes:bytes.length,sha256:hash(bytes)};
  }
  return {stats,output};
}

function cover(){
  const src='../../../v3/menu/garage-night.png',bytes=read(src),img=rgba(bytes);
  const {width,height}=img;
  const {evaluate,parts}=title(img),materials={},output={};
  const normal=new PNG({width,height}),material=new PNG({width,height});
  let covered=0,partial=0,minEncodedZ=255,maxUnitLengthError=0;
  for(let i=0;i<width*height;i++){
    const alpha=img.data[4*i+3];
    if(alpha===0)continue;
    covered++;if(alpha!==255)partial++;
    const [nx,ny,tag]=evaluate(i);
    assert(Number.isFinite(nx+ny)&&finishBytes[tag],tag);
    const N=normals(nx,ny),M=finishBytes[tag];
    minEncodedZ=Math.min(minEncodedZ,N[2]);
    maxUnitLengthError=Math.max(maxUnitLengthError,Math.abs(1-Math.hypot(...N.map(x=>x*2/255-1))));
    normal.data.set([...N,alpha],4*i);material.data.set([...M,alpha],4*i);
    materials[tag]=(materials[tag]||0)+1;
  }
  assert(minEncodedZ>127&&maxUnitLengthError<.007);
  const stats={width,height,covered,partial,minEncodedZ,maxUnitLengthError,alphaMismatch:0,
    source:{albedo:src,bytes:bytes.length,sha256:hash(bytes)},materials,parts};
  for(const [name,page] of Object.entries({normal,material})){
    for(let j=3;j<page.data.length;j+=4)assert.equal(page.data[j],img.data[j]);
    const file='garage-night-'+name+'.png',b=encode(page);
    output[file]=b;stats[name]={file,bytes:b.length,sha256:hash(b)};
  }
  console.log('garage-night',Object.keys(parts).length,'zones',stats.normal.bytes,stats.material.bytes);
  return {stats,output};
}

export function build(write=false){
  const output={};
  const index={version:3,layout:{cell:[256,200],anchor:[128,168],battleBuffer:[256,224],battleAnchor:[128,176],scale:.5},
    attachmentFields:['slot','x','y','width','height','aliasOf?'],format:'PNG RGBA8 straight alpha, unrotated Spine page UV',
    normal:'R +right, G +up, B +viewer. Neutral (128,128,255). Client decodes normalize(rgb * 255 - 128) before attachment transform.',
    material:'R roughness, G specular strength, B emissive mask. Alpha matches albedo on both maps.',
    materialRGB:finishBytes,actors:{},runtimePNGBytes:0};
  for(const id of ids){
    const {stats,output:maps}=bake(id);
    Object.assign(output,maps);index.actors[id]=stats;
    index.runtimePNGBytes+=stats.normal.bytes+stats.material.bytes;
    console.log(id,stats.regions,stats.unique,stats.covered,stats.normal.bytes,stats.material.bytes);
  }
  index.spinePNGBytes=index.runtimePNGBytes;
  const titlePage=cover();
  index.cover=titlePage.stats;Object.assign(output,titlePage.output);
  index.runtimePNGBytes+=index.cover.normal.bytes+index.cover.material.bytes;
  index.decodedRGBABytes=[...Object.values(index.actors),index.cover].reduce((n,i)=>n+8*i.width*i.height,0);
  output['index.json']=Buffer.from(JSON.stringify(index,null,2)+'\n');
  for(const [p,b] of Object.entries(output)){
    if(write){
      const target=new URL(p,home);
      if(!existsSync(target)||!read(p).equals(b))writeFileSync(target,b);
    }
    const current=read(p);
    // Validate RGBA and the index of the recorded pack.
    if(p.endsWith('.png'))assert(rgba(current).data.equals(rgba(b).data),p);
    else assert(current.equals(b),p);
  }
  console.log('Runtime maps:',index.runtimePNGBytes,'bytes. Alpha mismatches: 0.');
  return index;
}
if(import.meta.main)build(process.argv.includes('--write'));
