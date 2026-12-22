// Offline proof sheets only. Render PNGs, no page, no runtime dependency.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {manifest,local,read,json,write} from './catalog.mjs';
import {I,O,M,S,A,K} from './ink.mjs';
const {createCanvas,loadImage}=createRequire(import.meta.url)('@napi-rs/canvas');
const images={};
for(const [sheet,record] of Object.entries(manifest.sheets))images[sheet]=await loadImage(readFileSync(new URL(record.path,local)));
const live='design/ui-taste/live/234592/';
for(const key of ['details','claimed','voucher-cap'])images[key]=await loadImage(read(live+key+'.png'));
const cls=manifest.classes;
function space(w,h){
  const canvas=createCanvas(w,h),g=canvas.getContext('2d');
  g.imageSmoothingEnabled=false;
  const fill=(x,y,a,b,t=K)=>{g.fillStyle=t;g.fillRect(x,y,a,b)};
  const paste=(id,x,y,w,h,X,Y)=>g.drawImage(images[id],x,y,w,h,X,Y,w,h);
  function mark(key,id,x,y,n){
    const [u,v,w,h]=manifest.sheets[key].frames[id];
    g.drawImage(images[key],u,v,w,h,x-Math.floor(n/2),y-Math.floor(n/2),n,n);
  }
  function label(str,x,y,n=14,color=I,align='left',bold=true,mono=false){
    g.font=(bold?'bold ':'')+n+'px "'+(mono?'Menlo':'Hiragino Sans GB')+'"';
    g.textAlign=align;g.textBaseline='middle';g.fillStyle=color;
    g.fillText(str,x,y);
  }
  function bar(txt,x,y){
    fill(x,y-7,4,14,O);label(txt,x+11,y,14,I);
  }
  const save=id=>write('proof/'+id+'.png',canvas.toBuffer('image/png'));
  fill(0,0,w,h);
  return {g,fill,paste,mark,label,bar,save};
}
// 1:1 crops taken from the same live room. No resizing or icon replacement.
{
  const {fill,paste,mark,label,bar,save}=space(844,390);
  paste('details',0,0,844,44,0,0);
  fill(608,0,236,44,'#071423da');
  label('实机  234592',624,22,13,A);label('844 × 390',827,22,14,I,'right',true,true);
  fill(0,44,844,1,S);
  paste('details',329,82,473,111,16,58);
  paste('claimed',12,8,258,104,543,61);
  fill(508,58,1,111,S);
  bar('满券时领取弹药',16,194);
  paste('voucher-cap',454,260,158,113,16,214);
  paste('claimed',454,260,158,113,184,214);
  fill(359,214,1,113,S);
  label('可领取',384,226,13,A);
  label('弹药  42',384,250,15,O);
  label('已领取',384,287,13,A);
  label('弹药  60',384,311,15,O);
  fill(508,187,1,140,S);
  bar('观察与近身交互',535,194);
  paste('claimed',616,298,212,79,535,214);
  paste('voucher-cap',685,311,63,64,760,227);
  label('靠近可领的箱子，交互切换为领取',535,312,13,M);
  fill(16,343,812,1,S);
  label('图集补样',16,365,12,M);
  const legends=[['ammo_crate.waiting','等待落地'],['ammo_crate.available','可领取'],['ammo_crate.claimed','已领取'],['supply_crate.voucher_capacity','等待券位']];
  for(const [i,[id,labelText]] of legends.entries()){
    const x=108+i*100;mark('crate-states',id,x,365,16);label(labelText,x+15,365,12,I);
  }
  for(const [i,name] of ['火力','体魄','机动'].entries()){
    const x=543+i*96;mark('wave-survival-icons',['firepower','vitality','mobility'][i],x,365,12);label(name,x+13,365,12,I);
  }
  save('marks-844');
}

// 64 source marks + actual game-size comparison. Centre = captured play, sides = atlas catalogue.
{
  images.room=await loadImage(read(live+'claimed-1624.png'));
  const {fill,paste,mark,label,bar,save}=space(1624,750);
  const left=638,right=1174;
  const cut=y=>fill(22,y,592,1,'#263C50');
  const number=(t,x,y,n=13,c=M,a='right')=>label(t,x,y,n,c,a,true,true);
  label('车库长夜',23,30,23,I);label('职业与战斗标识',151,31,16,M);
  number('46  /  64',614,31,15,A);
  cut(56);
  bar('职业徽记',23,80);
  label('身份  /  选中',614,80,13,M,'right');
  for(const [i,c] of cls.entries()){
    const x=65+i*101;
    mark('roles',c.id,x-18,117,32);mark('roles',c.id+'.selected',x+17,117,16);
    label(c.name,x,149,14,c.color,'center');
  }
  function strip(y,title,key,names,pixels=16){
    cut(y);bar(title,23,y+21);
    const keys=Object.keys(manifest.sheets[key].frames);
    number('32  /  '+pixels+' px',614,y+21);
    const step=594/names.length;
    names.forEach((name,i)=>{
      const x=Math.floor(22+step*(i+.5));
      mark(key,keys[i],x-13,y+58,32);mark(key,keys[i],x+17,y+58,pixels);
      label(name,x,y+87,13,I,'center');
    });
  }
  strip(169,'战况与操作','demo-hud-icons',['时间','生命','弹药','射击','交互'],14);
  strip(278,'搜索与成长','wave-survival-icons',['可搜索','搜索中','已完成','火力','体魄','机动'],12);
  strip(387,'职业支援','support-class-icons',['治疗','减速','弹药箱','物资箱','补给券','可用','等待','已领取']);
  strip(496,'动作与限制','action-icons',['观察','救援','取消','请求中','冷却','受限','用尽','离线']);
  cut(605);bar('指挥官双支援',23,626);
  for(const [i,id] of ['等待落地','可领取','已领取','等待券位'].entries())label(id,215+113*i,630,14,M,'center');
  for(const [i,kind] of manifest.support.kinds.entries()){
    const y=667+47*i;
    fill(23,y-12,23,24,'#244152');number(i?'R':'Q',35,y,15,I,'center');
    label(i?'战地物资箱':'弹药箱',56,y,14,i?'#8BCFF1':O);
    for(const [col,key] of ['waiting','available','claimed','voucher_capacity'].entries()){
      const x=215+113*col,id=kind+'.'+key;
      if(!manifest.sheets['crate-states'].frames[id]){fill(x-5,y,10,1,S);continue;}
      mark('crate-states',id,x-12,y,32);mark('crate-states',id,x+20,y,16);
    }
  }
  fill(left,0,right-left,750,'#0D1F31');
  paste('room',595,0,536,573,left,0);
  fill(left,573,right-left,2,A);
  label('车库东口',left+18,601,18,I);
  label('房间 234592   /   实机原尺寸',right-17,601,14,M,'right');
  paste('room',1052,580,212,130,left+18,620);
  label('弹药箱已领取',left+254,644,16,A);
  label('队伍补给券已满',left+254,692,16,O);
  label('物资箱等待券位',left+254,717,14,M);
  fill(left-1,0,1,750,S);fill(right,0,1,750,S);
  const x=right+21;
  label('技能',x,29,21,I);label('职业与感染者',x+64,30,15,M);number('18  /  64',1602,31,15,A);
  const ids=Object.keys(manifest.sheets['skill-icons'].frames);
  for(const [i,id] of ids.entries()){
    const group=cls.find(c=>c.skillIds.includes(id));
    const name=json('shared/config/skills/'+id+'.json').name;
    const y=75+37*i;
    if(!i||cls.some(c=>c.skillIds[0]===id)||i===13||i===15||i===17)fill(x,y-19,407,1,'#31475A');
    const who=group?.name??(i<15?'普通':i<17?'疾行':'重击');
    mark('skill-icons',id,x+15,y,32);mark('skill-icons',id,x+46,y,16);
    label(who,x+69,y,13,group?.color??'#FF8878');
    label(name,x+127,y,14,I);
    number(id,1602,y,12,'#AFC5D3');
  }
  save('atlas-1624');
}
