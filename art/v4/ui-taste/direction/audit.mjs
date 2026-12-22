// Read the client's paired desktop captures without changing them.
// Run "node audit.mjs > proof/acceptance.json" in this directory after a new capture.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const local = new URL('./', import.meta.url);
const client = new URL('../../../../design/ui-taste/', local);
const read = file => JSON.parse(readFileSync(new URL(file,client),'utf8'));
const sha = f => createHash('sha256').update(readFileSync(new URL(f,local))).digest('hex');
const files = Object.fromEntries(['ui.css','skyline.svg'].map(f=>[f,sha(f)]));
const boxes = ['commander_ammo_crate','commander_supply_crate','look-button','interact-button','fire-button'];
const open = [];
const verify = (ok, message) => { if(!ok) open.push(message); };
const previews = {};
const live = {};
for(const width of [844,1624]){
  const filename = 'qa/paired-'+width+'.json';
  const {events,assets,browser,source,errors} = read(filename);
  const versions = {};
  for(const [asset,id] of Object.entries(files)) {
    const entry = Object.entries(assets).find(([path])=>path.endsWith('/direction/'+asset))?.[1];
    versions[asset]=entry?.[1]??null;
    verify(entry?.[0]===200 && entry?.[1]===id, width+' capture / '+asset+' differs from disk');
  }
  const frames = Object.values(events);
  const checks = frames.map(f=>f.taste);
  const states = {};
  const matched = frames.filter(f=>f.matching).length;
  verify(matched===frames.length && !errors.length,width+' original and preview world mismatch or client error');
  const active = checks.filter(v=>v.skills.length);
  for (const id of boxes) {
    const samples = active.map(s=>s.targets.find(t=>t.id===id)?.box);
    const unique = new Set(samples.map(b=>JSON.stringify(b)));
    verify(samples[0] && unique.size===1, width+' inconsistent or missing control '+id);
    states[id]=samples[0];
  }
  const probes=checks.flatMap(s=>s.clickTests);
  const hitCount=probes.reduce((n,entry)=>n+entry[1],0);
  const failedPointers=checks.flatMap(s=>s.targets).filter(t=>!t.center&&!t.disabled);
  verify(probes.length && hitCount===5*probes.length&&!failedPointers.length,width+' click test');
  const warnings=checks.flatMap(s=>[...s.over,...s.outside,...s.blocked,...s.overlaps]);
  verify(!warnings.length,width+' overlap / clipping');
  const resultButtons = events.settlement.taste.targets.map(x=>x.id);
  verify(resultButtons.join()==='back-button',width+' settlement action set');
  const lobbyHeights=events.lobby.taste.targets.map(t=>t.box[3]);
  verify(Math.min(...lobbyHeights)>=44,width+' lobby hit target under 44');
  previews[width]={filename,browser,source,versions,frames:Object.keys(events),worldPairs:matched,
    pointTests:hitCount,centerFailures:failedPointers,warnings,
    lobbyMinHeight:Math.min(...lobbyHeights),activeFrames:active.length,
    states:[...new Set(active.flatMap(s=>s.skills.map(t=>t.boxState||t.state)))],
    boxes:states,resultButtons,
    supportOnGrowth:['classic','taste'].map(skin=>events.growth[skin].zones['.support-actions'])};
}
for (const room of readdirSync(new URL('live/',client)).filter(r=>/^\d+$/.test(r))) {
  const src='live/'+room+'/check.json';
  if(!existsSync(new URL(src,client))) continue;
  const data=read(src);
  const samples=data.trace.filter(t=>t.skin==='taste'&&t.controls&&t.skills?.length);
  if(!samples.length) continue;
  const states=new Set(),progress=[];
  for(const t of samples){
    const reference=previews[t.size[0]]?.boxes;
    if (!reference) continue;
    for(const id of boxes){
      const actual=t.controls.find(c=>c[0]===id)?.slice(1,5);
      verify(String(actual)===String(reference[id]),room+' / '+t.step+' / '+id+' moved');
    }
    for(const s of t.skills) states.add(s.boxState||s.state);
    if (['search','retry','rescue'].includes(t.step)){
      const panel=t.zones['#rescue-panel'], stack=t.zones['#support-actions']??t.zones['.support-actions'];
      const gap=panel[0]-stack[0]-stack[2];
      const lines=t.spans?.map(s=>s.text);
      progress.push({step:t.step,panel,gap,lines});
      verify(gap>=7 && panel[1]+panel[3]<t.zones['#fire-button'][1],room+' / '+t.step+' progress overlap');
      if(lines&&t.progress.includes('再按取消')) verify(lines.some(s=>s.includes('再按取消')),room+' / split cancel hint');
    }
  }
  live[room]={source:src,steps:samples.map(t=>t.step),states:[...states],progress};
}
console.log(JSON.stringify({files,previews,live,open},null,2));
if(open.length)process.exitCode=1;
