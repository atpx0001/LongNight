// Additional semantic checks, in the coordinates of each source PNG.
import {strict as assert} from 'node:assert';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {dir,rgba,hash,save} from './surface.mjs';
const idx=JSON.parse(readFileSync(resolve(dir,'index.json')));
const data=JSON.parse(readFileSync(resolve(dir,'proof/checks.json')));
const report={totals:idx.totals,coverage:0,pixels:0,tests:{}};
const seen=[];
let bytes=0;
for(const [id,t] of Object.entries(idx.textures)){
  const path=f=>resolve(dir,f);
  const source=rgba(path(t.source)),normal=rgba(path(t.normal)),material=rgba(path(t.material)),base=rgba(path(t.albedo));
  const {w,h}=source;
  assert.deepEqual(t.size,[w,h]);
  assert.equal(data[id].source.sha256,hash(readFileSync(path(t.source))));
  for(const name of ['normal','material',...(t.albedo!==t.source?['albedo']:[])]){
    const png=readFileSync(path(t[name]));
    assert.deepEqual([...png.subarray(24,29)],[8,6,0,0,0]);
    assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
    assert.equal(hash(png),data[id][name].sha256);
    bytes+=png.length;seen.push(t[name]);
  }
  let wet=0,hot=0,errors=0,peak=0;
  for(let i=0;i<w*h*4;i+=4){
    const a=source.rgba[i+3];
    assert.equal(a,normal.rgba[i+3]);assert.equal(a,material.rgba[i+3]);assert.equal(a,base.rgba[i+3]);
    if(!a)continue;
    report.coverage++;
    const [nx,ny,nz]=[0,1,2].map(k=>(normal.rgba[i+k]-128)/127);
    const error=Math.abs(1-Math.hypot(nx,ny,nz));
    peak=Math.max(peak,error);
    if(error>.014||nz<=0)errors++;
    if(material.rgba[i]<108&&material.rgba[i+1]>91)wet++;
    if(material.rgba[i+2]>=191)hot++;
    if(!['support','supply'].includes(t.layer)&&t.basis!=='wall')assert.equal(material.rgba[i+2],0);
  }
  assert.equal(errors,0,id);
  if(t.basis==='ground')assert(wet>70);
  if(t.repeat){
    const period=id==='metal-roof'?[96,64]:t.basis==='wall'?[96,null]:[384,384];
    assert.deepEqual(t.tile,period);
  }
  if(t.basis==='sprite'&&t.layer==='roof')assert(wet>1500&&hot===0);
  if(t.layer==='support')assert(hot>100);
  report.pixels+=w*h;
  report.tests[id]={maxNormalError:+peak.toFixed(6),highGloss:wet,emissionAtLeast191:hot};
}
assert.equal(bytes,idx.totals.bytes);assert.equal(seen.length,71);
assert.deepEqual(seen.sort(),readdirSync(dir).filter(f=>f.endsWith('.png')).sort());
const pts=[
 ['repair-van',124,103,'windscreen'],['repair-van',146,127,'hood'],['repair-van',46,128,'tyre'],
 ['garage-north',453,36,'pendant'],['garage-east-north',63,36,'east pendant'],['garage-east-south',67,25,'wall lamp'],
 ['pharmacy-east',98,29,'cross'],['pharmacy-east',87,127,'door'],['east-passage',102,12,'strip'],
 ['east-passage',104,100,'aperture'],['garage-floor',166,190,'dry'],['garage-floor',294,68,'damp'],
 ['warehouse-south',88,44,'warehouse-left'],['warehouse-south',241,43,'warehouse-right'],
 ['store-south',8,64,'store-lamp'],['store-south',92,49,'canvas'],['store-south',177,99,'glass'],
 ['north-south',341,37,'high-window'],['garage-south',219,22,'bay-window'],
 ['west-shutter-open',108,12,'open-strip'],['west-shutter-closed',108,12,'closed-strip'],
 ['west-shutter-open',106,110,'open-bay'],['west-shutter-closed',106,110,'closed-bay'],
 ['warehouse-roof',235,86,'sheet'],['warehouse-roof',263,154,'unit-east'],['warehouse-roof',215,147,'unit-south'],
 ['pharmacy-roof',239,82,'fan'],['north-roof',282,136,'turbine'],['store-roof',311,141,'compressor'],
 ['curbs',463,179,'threshold'],['metal-roof',1,29,'seam'],['metal-wall',6,29,'beam'],
 ['medical-crate',13,19,'medical'],['ammo-crate',12,19,'ammo'],
 ['commander-ammo',27,7,'waiting'],['commander-supplies',70,8,'available'],['engineer-device',100,15,'inactive']
];
const probes={};
for(const [id,x,y,name] of pts){
  const t=idx.textures[id];
  const i=(x+y*t.size[0])*4;
  const sample=type=>[...rgba(resolve(dir,t[type])).rgba.subarray(i,i+4)];
  probes[name]={id,x,y,n:sample('normal'),m:sample('material')};
}
assert(probes.tyre.m[0]>probes.hood.m[0]&&probes.hood.m[0]>probes.windscreen.m[0]);
assert(probes.tyre.m[1]<probes.hood.m[1]&&probes.hood.m[1]<probes.windscreen.m[1]);
assert(probes.hood.n[0]>128&&probes.tyre.n[0]<128);
assert.equal(probes.aperture.m[3],0);
for(const key of ['pendant','east pendant','wall lamp','strip','cross'])assert(probes[key].m[2]>210,key);
assert(probes.dry.m[0]>probes.damp.m[0]&&probes.dry.m[1]<probes.damp.m[1]);
for(const name of ['warehouse-left','warehouse-right','store-lamp','high-window','bay-window','closed-strip'])
  assert(probes[name].m[2]>170,JSON.stringify(probes[name]));
assert.deepEqual(probes['open-strip'].m,probes['closed-strip'].m);
assert(probes['open-bay'].m[3]===0&&probes['closed-bay'].m[3]===255);
assert(probes['unit-east'].n[0]>150&&probes['unit-south'].n[0]<100);
assert(probes.canvas.m[0]>probes.glass.m[0]&&probes.canvas.m[1]<probes.glass.m[1]);
for(const key of ['waiting','available','inactive'])assert.equal(probes[key].m[2],255,key);
report.probes=probes;
save('proof/validation.json',JSON.stringify(report,null,2)+'\n');
console.log({images:seen.length,pixels:report.pixels,covered:report.coverage,bytes});
