// Offline atlas diagnostics, using only the UI designer's PNGs and captured game frames.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PNG} from './ink.mjs';
import {manifest,local,read,json,sha,write} from './catalog.mjs';
const content='design/ui-taste/live/234592/';
const src=Object.fromEntries(Object.entries(manifest.sheets).map(([s,t])=>[s,PNG.sync.read(readFileSync(new URL(t.path,local)))]));
const samples=new Map();
const srgb=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const luminance=(r,g,b)=>.2126*srgb(r/255)+.7152*srgb(g/255)+.0722*srgb(b/255);
const bg=luminance(7,20,35);
function sample(s,id,n,offset=0,height=n){
  const key=[s,id,n,height,offset].join('/');
  if(samples.has(key))return samples.get(key);
  const atlas=src[s],[x,y]=manifest.sheets[s].frames[id],items=[],mask=new Set();
  const coord=(u,axis)=>Math.floor((u+.5)*32/(axis===1?n:height)+((offset&axis)?1:-1)*.00001);
  for(let j=0;j<height;j++)for(let i=0;i<n;i++){
    const k=((y+coord(j,2))*atlas.width+x+coord(i,1))*4;
    if(!atlas.data[k+3])continue;
    const [r,g,b]=atlas.data.subarray(k,k+3);
    if((.05+luminance(r,g,b))/(.05+bg)>=3)mask.add(j*n+i);
    items.push([i,j,r,g,b]);
  }
  const out={items,mask};samples.set(key,out);return out;
}
const dist=(a,b)=>a.size+b.size-2*[...a].filter(x=>b.has(x)).length;
const metric={panel:'#071423',definition:'Binary mask of pixels with relative luminance contrast >= 3:1 against panel, nearest sampling, minimum over both tie breaks per axis. Units: output pixels.',samples:{}};
for(const n of [12,14,16,18,20,22,32]){
  const metrics={};
  for(let k=0;k<4;k++){
    const result={};
    for(const [s,t] of Object.entries(manifest.sheets))for(const id of Object.keys(t.frames)){
      const m=sample(s,id,n,k).mask;
      assert(m.size>6,s+'/'+id);
      result.minBrightPixels=Math.min(result.minBrightPixels??Infinity,m.size);
    }
    function compare(label,s,ids,others=ids){
      let min=Infinity;
      for(const a of ids)for(const b of others)if(a!==b){
        min=Math.min(min,dist(sample(s,a,n,k).mask,sample(s,b,n,k).mask));
      }
      assert(min>0,label);
      result[label]=Math.min(result[label]??Infinity,min);
    }
    compare('identity','roles',manifest.roleOrder);
    compare('selected','roles',manifest.roleOrder.map(r=>r+'.selected'));
    for(const id of manifest.roleOrder)compare('selectionChange','roles',[id,id+'.selected']);
    for(const state of manifest.support.objectStates)compare('boxKind','crate-states',['ammo_crate.'+state,'supply_crate.'+state]);
    for(const kind of manifest.support.kinds)compare('boxState','crate-states',Object.keys(manifest.sheets['crate-states'].frames).filter(id=>id.startsWith(kind+'.')));
    compare('hud','demo-hud-icons',Object.keys(manifest.sheets['demo-hud-icons'].frames));
    compare('growth','wave-survival-icons',['firepower','vitality','mobility']);
    for(const [key,v] of Object.entries(result))metrics[key]=Math.min(metrics[key]??Infinity,v);
  }
  metric.samples[n]=metrics;
}
const trace=json(content+'check.json').trace;
const captures=[];
for(const scene of ['details','full','claimed','voucher-cap','claimed-1624']){
  const file=content+scene+'.png';
  const bytes=read(file),im=PNG.sync.read(bytes),small=im.width===844;
  const report={file,sha256:sha(bytes),size:[im.width,im.height],checks:{}};
  assert.deepEqual(report.size,scene==='claimed-1624'?[1624,750]:[844,390]);
  const frame=trace.find(t=>t.step===scene);
  assert.equal(frame.skin,'taste');
  assert.deepEqual(frame.size,report.size);
  for(const [id,,,,,state] of frame.controls){
    if([...manifest.roleOrder,'look-button','interact-button','fire-button'].includes(id))assert.equal(state,'hit',id);
  }
  if(frame.skills?.length){
    const [q,r]=frame.skills;
    assert.deepEqual([q.skillId,r.skillId],manifest.classes.at(-1).active.map(s=>s.skillId));
    assert.equal(q.boxState,scene==='voucher-cap'?'available':'claimed');
    assert.equal(r.boxState,'waiting');
    assert.equal(r.waitingReason,'voucher_capacity');
    report.support=frame.skills.map(({skillId,boxState,waitingReason})=>({skillId,boxState,waitingReason}));
    report.voucher=frame.voucher;
  }
  captures.push(report);
  // Compare only opaque artwork to the real capture. The panel beneath can be translucent.
  function match(s,id,rect,sizes){
    const [rx,ry,rw,rh]=rect;
    const limit=s==='crate-states'?13:2;
    let best={share:0};
    for(const size of sizes)for(let mode=0;mode<=3;mode++){
      const [n,h]=Array.isArray(size)?size:[size,size];
      const {items}=sample(s,id,n,mode,h);
      for(let y=ry;y<=ry+rh-h;y++)for(let x=rx;x<=rx+rw-n;x++){
        let ok=0;
        for(let i=0;i<items.length;i++){
          const [u,v,r,g,b]=items[i],p=((v+y)*im.width+u+x)*4;
          if(Math.abs(im.data[p]-r)<=limit&&Math.abs(im.data[p+1]-g)<=limit&&Math.abs(im.data[p+2]-b)<=limit)ok++;
          if(ok+items.length-i-1<=Math.max(.48,best.share)*items.length)break;
        }
        if(ok/items.length>best.share)best={share:ok/items.length,rect:[x,y,n,h],matched:ok,total:items.length,limit};
        if(best.share===1)break;
      }
      if(best.share===1)break;
    }
    best.share=Number(best.share.toFixed(4));
    report.checks[id]=best;
  }

  if(scene==='details'){
    for(const [role,x,y] of frame.controls.filter(c=>manifest.roleOrder.includes(c[0]))){
      match('roles',role+(role==='commander'?'.selected':''),[x,y,31,31],[16]);
    }
    match('skill-icons','commander_supply_crate',[325,195,40,40],[24,23,22,26]);
  }else if(scene==='full'){
    report.note='Room-full lobby, original cover and native controls. No marks expected.';
  }else{
    match('demo-hud-icons','health',small?[75,8,45,27]:[146,18,56,36],small?[14]:[16,18]);
    match('demo-hud-icons','ammo',small?[193,8,46,27]:[262,18,56,36],small?[14]:[16,18]);
    match('support-class-icons','voucher',small?[11,34,31,24]:[88,50,51,40],small?[14]:[18,16]);
    match('demo-hud-icons','clock',small?[284,7,40,35]:[650,18,52,50],small?[14]:[20,18]);
    const s=small?[16]:[20,18,22];
    match('crate-states',scene==='voucher-cap'?'ammo_crate.available':'ammo_crate.claimed',small?[454,264,34,29]:[1053,581,43,40],s);
    match('crate-states','supply_crate.voucher_capacity',small?[454,319,34,28]:[1053,646,43,40],s);
    match('action-icons','look',small?[628,318,40,29]:[1287,626,46,46],small?[20]:[28,27,[28,27],[27,28]]);
    if(scene==='voucher-cap')match('support-class-icons','ammo_crate',[699,318,34,29],[22]);
    else match('demo-hud-icons','hand',small?[699,318,34,29]:[1381,627,48,49],small?[18]:[28,27,[28,27],[27,28]]);
    match('demo-hud-icons','aim',small?[766,308,42,37]:[1480,612,56,56],small?[22]:[[36,35],36,35]);
  }
  console.log(scene,Object.entries(report.checks).map(([id,p])=>id+' '+p.rect?.slice(-2).join('x')+'@'+Math.round(100*p.share)).join(', '));
}
console.log('16 px',metric.samples[16]);
const checks=captures.flatMap(c=>Object.values(c.checks));
const summary={trials:checks.length,minimumRGBMatch:Math.min(...checks.map(c=>c.share)),maxDeviationPerChannel:13,
  note:'Compare opaque atlas texels against visible game pixels in their own slots. Allow the 0.96 disabled style, RGB tolerance 13. Nearest neighbour, 4 tie directions. This is not a user test.'};
console.log(summary);
assert.equal(summary.trials,34);
for(const snap of captures)for(const [id,hit] of Object.entries(snap.checks)){
  if(id==='look')assert(hit.share>.98 && hit.total-hit.matched<=4);
  else assert.equal(hit.share,1,snap.file+' / '+id);
}
let roundtrip;
if(process.argv.includes('--chrome')){
  const [a,b]=['marks','chrome'].map(s=>PNG.sync.read(readFileSync(new URL('proof/'+s+'-844.png',local))));
  for(const im of [a,b])assert.deepEqual([im.width,im.height],[844,390]);
  assert(a.data.equals(b.data),'Chrome capture changed pixels');
  roundtrip={w:844,h:390,rgbaDifferentPixels:0,digest:sha(a.data)};
}
if(process.argv.includes('--write')){
  write('proof/readability.json',JSON.stringify({metric,summary,captures,roundtrip},null,2)+'\n');
}
