// Offline LongNight atlas contract. No application code is imported or run.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export const local=new URL('../',import.meta.url),root=new URL('../../../../',local);
export const read=s=>readFileSync(new URL(s,root));
export const json=s=>JSON.parse(read(s));
export const write=(name,body)=>writeFileSync(new URL(name,local),body);
export const sha=buf=>createHash('sha256').update(buf).digest('hex');
const base=json('art/v3/art-index.json').hud;
const swatches=read('client/src/protocol.ts').toString().split('const colors:')[1].split('};')[0];
const order=['assault','sniper','gunner','medic','engineer','commander'];
const selectors=['heal','slow_field','ammo_crate','supply_crate'];
const actions=['medic_heal','engineer_slow_device','commander_ammo_crate','commander_supply_crate'];
const box=['ammo_crate','supply_crate'];
const classes=order.map((id,c)=>{
  const t=json('shared/config/classes/'+id+'.json');
  const color=swatches.match(new RegExp(id+': "(#[0-9a-fA-F]+)"'))[1];
  assert.equal(t.id,id);
  // Primary fire is also kind=active. Only support actions are assigned a key.
  const active=t.skillIds.filter(s=>actions.includes(s));
  return {id,name:t.name,color,column:c,skillIds:t.skillIds,active:active.map((skillId,i)=>({
    skillId,key:['Q','R'][i],effectType:json('shared/config/skills/'+skillId+'.json').effectType,
    icon:selectors[actions.indexOf(skillId)]
  }))};
});
const hud=Object.fromEntries(Object.entries(base).map(([k,v])=>[k,{...v,path:k+'.png'}]));
assert.deepEqual(classes.flatMap(c=>c.active.map(a=>a.skillId)),actions);
assert.deepEqual(Object.keys(hud['skill-icons'].icons),[
  ...classes.flatMap(c=>c.skillIds),'zombie_pursuit','zombie_swipe','zombie_runner_swipe','zombie_runner_charge','zombie_brute_smash'
]);
for(const id of Object.keys(hud['skill-icons'].icons))assert.equal(json('shared/config/skills/'+id+'.json').id,id);
const extra={
  roles:[order,order.map(id=>id+'.selected')],
  'crate-states':box.map((id,i)=>['waiting','available','claimed',i?'voucher_capacity':'reserved'].map(s=>id+'.'+s)),
  'action-icons':[['look','rescue','cancel','pending','cooldown','blocked','exhausted','offline']]
};
export const grids={
  ...Object.fromEntries(Object.entries(hud).map(([k,{icons}])=>[k,[Object.keys(icons).sort((a,b)=>icons[a]-icons[b])]])),
  ...extra
};
const sheets={};
for(const [k,rows] of Object.entries(grids)){
  assert(rows.every(row=>row.length===rows[0].length));
  const frames={};
  rows.forEach((row,y)=>row.forEach((name,x)=>{
    if(!name.endsWith('.reserved'))frames[name]=[32*x,32*y,32,32];
  }));
  sheets[k]={path:k+'.png',size:[32*rows[0].length,32*rows.length],frames};
  if(hud[k])assert.deepEqual(sheets[k].size,hud[k].size);
}
export const manifest={
 version:1,base:'/art/v4/ui-taste/marks/',format:'RGBA8 straight alpha',cell:[32,32],anchor:[16,16],
 sourceRect:'[sx,sy,sw,sh]',scale:'nearest',roleOrder:order,classes,
 skillIconSheet:'skill-icons',hud,sheets,
 support:{
   skillField:'players[].activeSkills[]',states:['ready','cooldown','exhausted'],
   slotOrder:'activeSkills sorted by skillIds',keys:['Q','R'],
   objectField:'supportObjects[]',kinds:box,objectStates:['waiting','available','claimed'],
   override:{kind:'supply_crate',state:'waiting',waitingReason:'voucher_capacity',frame:'supply_crate.voucher_capacity'},
   countField:'teamSupplyVouchers',capField:'teamSupplyVoucherCap',interactKey:'E'
 }
};
if(import.meta.main)write('index.json',JSON.stringify(manifest,null,2)+'\n');
