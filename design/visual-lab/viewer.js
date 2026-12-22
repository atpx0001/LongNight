'use strict';
const scenes=[
  ['0','现版实机','current','#a3b8c4','Chrome 实机 · 当前视野与界面','现版允许直接对照真实的角色尺寸、屋顶占比、视野和触屏热区。','深色屋顶和路面的明度接近。压低环境标记的字重，给角色脚边留出空地，再看动作。'],
  ['A','雨夜像素','ember','#7ae4cb','冷色湿路 · 暖色车库','保留像素轮廓，车库和药店通过不同颜色的光源引路。青色围巾在暗部也容易追踪。','缩小地面高亮面积，减少地砖噪点。让角色停在门口光斑上，检查白色背包和肩膀是否还能看清。'],
  ['B','锈色漫画','press','#f3b667','粗线分组 · 低饱和街景','人物靠外轮廓和深浅色块分开，混战时能快速看清身体朝向。暖色街道适合交代废弃环境。','压低门窗和砖缝的线条对比，给疾行型留出负空间。夜战时要保留黑色轮廓。'],
  ['C','雪夜微缩 3D','model','#9dcef9','体积与接触阴影 · 固定斜俯视','脚底投影和踩踏痕迹让人物站稳在路上。转角、车库门和斑马线给角色提供了清楚的比例参照。','缩回实战镜头后复查体型差异。用同一段走路动作穿过屋檐，逐帧检查遮挡和脚底打滑。'],
  ['D','藤花手绘','moss','#c3d695','植物侵入 · 柔和笔触','植物把房屋连成街区，也让幸存者据点和废城形成反差。画面边缘更适合放密集细节。','把藤蔓限制在外墙和人行道，降低花丛亮度，避免和拾取物、医疗标识争夺注意力。'],
  ['E','黑白套色','noir','#fa9388','黑白明暗 · 红青阵营色','套色可以快速区分感染者和队伍。细节最少的留白路面最能看清敌群分布。','角色身份还要靠体型和动作表达。叠加实际的半透明黑雾后，检查墙门、倒地队友和警示标记的可读性。'],
  ['F','雨夜微缩 3D','hybrid','#8ae3d1','A + C · 扩大街区视野','整片路面只保留零星的高亮。青色围巾、白色医疗包和橙色外套能在暗部区分，感染者靠体型和破布形成层次。','拉远到真实战斗比例，检查人群中重击型的轮廓。让队伍依次穿过斑马线和门口，再套用 120° 个人视野。']
].map(([code,name,file,accent,tag,win,risk])=>({code,name,file,accent,tag,win,risk}));
const $=s=>document.querySelector(s);
function pic(i,hud=false){return 'scenes/'+(i===0&&!hud?'current-map':scenes[i].file)+'.png'}
const q=new URLSearchParams(location.search);
function board(){
  document.querySelector('body > main').hidden=true;
  const root=$('#board');root.hidden=false;
  root.innerHTML='<div class="head"><h1>LongNight　/　车库东口</h1><div class="label">ART DIRECTION　01 — 05</div></div>'+scenes.slice(0,6).map((s,i)=>
    '<figure style="--accent:'+s.accent+'"><figcaption><b>'+(i?s.code:'现版')+'</b><span>'+(i?s.name:'实机画面')+'</span>　'+(i?s.tag:'Chrome · 保留真实视野和操作区')+'</figcaption><img alt="'+s.name+'" src="'+pic(i,true)+'"></figure>').join('')+
    '<div class="bottom"><span>A–E 为同一街口的静态概念图。为便于比较光色，省略操作界面和个人视野遮罩。</span><span>LONGNIGHT　 /　 VISUAL STUDY</span></div>';
}
const pos=[null,[[834,316],[1004,262],[942,453]],[[843,260],[980,202],[870,422]],[[833,292],[1010,246],[868,450]],[[850,302],[1002,244],[890,442]],[[794,296],[1024,251],[934,480]],[[742,322],[900,284],[815,446]]];
function overlay(i){
  const tint=scenes[i].accent, dark='#0c1319', white='#f6f4ea';
  const box=(x,y,w,h,r=8,c=dark,a=.84,stroke='none')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'" fill-opacity="'+a+'" stroke="'+stroke+'" stroke-width="1.5"/>';
  const label=(x,y,text,size,anchor='middle',col=white,weight=600)=>'<text x="'+x+'" y="'+y+'" fill="'+col+'" font-weight="'+weight+'" font-size="'+size+'" text-anchor="'+anchor+'">'+text+'</text>';
  const path=(d,stroke=tint,width=3,fill='none')=>'<path d="'+d+'" stroke="'+stroke+'" stroke-width="'+width+'" fill="'+fill+'" stroke-linecap="round" stroke-linejoin="round"/>';
  const circ=(x,y,r,a=.50,stroke=white,c=dark,width=2)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" fill-opacity="'+a+'" stroke="'+stroke+'" stroke-opacity=".76" stroke-width="'+width+'"/>';
  const skill=(x,t,k,n,line)=>box(x,739,118,86,10,dark,.82,tint)+label(x+14,765,k,18,'start',tint)+label(x+105,765,'×'+n,18,'end')+label(x+59,807,t,23)+'<g transform="translate('+(x+59)+' 761)">'+path(line,tint,2.5)+'</g>';
  const ally=pos[i].map(([x,y],idx)=>idx?box(x-27,y-11,54,7,2,dark,.92)+box(x-25,y-9,50,3,1,idx===1?'#b2efd5':'#ffcf7d',1):
    path('M'+(x-11)+' '+(y-15)+'h22l-11 11z',dark,2,'#65f1df')).join('');
  return '<svg aria-hidden="true" viewBox="0 0 1844 853" xmlns="http://www.w3.org/2000/svg">'+
    box(30,27,365,82)+box(30,27,6,82,2,tint,1)+label(57,62,'指挥官',26,'start')+label(307,61,'100 / 100',21,'end',tint)+box(58,78,249,10,3,tint,1)+path('M323 41v52','#708084',1)+label(359,56,'弹药',17,'middle',tint)+label(359,89,'42',29)+
    box(799,25,246,57,28)+label(824,63,'07:42',29,'start')+path('M924 40v26','#819091',1)+label(983,61,'第 1 / 6 波',19,'middle',tint)+ally+
    '<g opacity=".85">'+circ(162,696,103,.39)+circ(162,696,73,0,'#cfd8d9',dark,1)+circ(177,689,44,.45,white,'#e6ffff')+path('M154 610l8 -7 8 7M154 782l8 7 8 -7M76 688l-7 8 7 8M248 688l7 8 -7 8',white,3)+'</g>'+
    skill(1268,'弹药箱','Q',4,'M-13 -7h26v18h-26zM-13 -2h26M-6 3h12M-6 -7v-4H6v4')+skill(1399,'物资箱','R',3,'M-13 -5L0 -11 13 -5v12L0 13 -13 7zM-13 -5L0 1 13 -5M0 1v12')+
    circ(1712,685,103,.54,tint,dark,4)+circ(1712,685,46,.1,white,dark,3)+circ(1712,685,5,1,white,white)+path('M1712 619v34M1712 717v34M1646 685h34M1744 685h34',white,4)+
    circ(1559,624,48,.66)+path('M1533 624Q1559 594 1585 624Q1559 654 1533 624Z',white,3)+circ(1559,624,8,.75,white,white)+
    circ(1568,764,39,.68)+label(1568,773,'E',27)+'</svg>';
}
function start(){
  const fromKey=key=>scenes.findIndex(s=>s.code===q.get(key));
  let a=fromKey('view'),b=fromKey('with'),dual=b>=0,hud=q.get('hud')!=='0',small=false;
  if(a<0)a=6;
  if(b<0||b===a)b=a===1?3:1;
  const buttons=scenes.map((s,i)=>{
    const t=document.createElement('button');t.style.setProperty('--accent',s.accent);
    t.innerHTML='<img alt="" src="'+pic(i,true)+'"><span><b>'+(i?s.code:'00')+'</b>'+s.name+'</span>';
    t.onclick=()=>go(i);$('#thumbs').append(t);
    $('#second').add(new Option(s.code+' · '+s.name,i));return t;
  });
  function go(i){if(i===b)b=a;a=i;render()}
  function shot(i){const s=scenes[i];return '<div class="shot"><img src="'+pic(i,hud)+'" alt="'+s.name+'的车库东口">'+(hud&&i?overlay(i):'')+'</div>'+
    (dual?'<figcaption><span>'+s.code+'　'+s.name+(i?' · 概念图':'')+'</span><a href="'+pic(i,hud)+'" target="_blank" rel="noopener">原图 ↗</a></figcaption>':'')}
  function notes(i){const s=scenes[i];return '<article class="note" style="--accent:'+s.accent+'"><div><div class="label">'+(i?'CONCEPT '+s.code:'BASELINE')+' / '+s.tag+'</div><h2>'+s.name+'</h2></div><div><b>看哪里</b><p>'+s.win+'</p></div><div><b>实机要验证什么</b><p>'+s.risk+'</p></div></article>'}
  function render(){
    $('#second').hidden=!dual;$('#second').value=b;
    [...$('#second').options].forEach((op,i)=>op.disabled=i===a);
    for(let [n,v] of [['hud',hud],['small',small],['pair',dual]])$('#'+n).setAttribute('aria-pressed',v);
    buttons.forEach((t,i)=>t.setAttribute('aria-pressed',i===a));
    $('#photos').classList.toggle('pair',dual);$('#notes').classList.toggle('pair',dual);
    $('#photos').classList.toggle('narrow',small);$('#one').innerHTML=shot(a);
    $('#two').hidden=!dual;$('#two').innerHTML=dual?shot(b):'';
    $('#full').href=pic(a,hud);$('#notes').innerHTML=notes(a)+(dual?notes(b):'');
  }
  $('#hud').onclick=()=>{hud=!hud;render()};$('#small').onclick=()=>{small=!small;render()};
  $('#pair').onclick=()=>{dual=!dual;render()};$('#second').onchange=e=>{b=Number(e.target.value);render()};
  document.addEventListener('keydown',e=>{if(e.target.matches('select,input')||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go((a+(e.key==='ArrowRight'?1:scenes.length-1))%scenes.length)}
    if(e.key.toLowerCase()==='h'&&!e.repeat)$('#hud').click()});
  render();
}
if(q.has('overview'))board();else start();
