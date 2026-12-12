// Deterministic review poses, never join a room or start a match.
import {CityScene} from "./dist/scene.js";
import {SupportHud} from "./dist/support-hud.js";
import {fitStage,setPortrait} from "./dist/view.js";
const $=id=>document.getElementById(id);
const mode=new URL(location.href).searchParams.get("id");
const send=text=>fetch("/log?text="+encodeURIComponent(mode+" "+text));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const face=(x,y)=>({x,y});
const unit=(id,classId,x,y,turn={x:1,y:0})=>({id,label:fixture.classes[classId].name,classId,x,y,facing:turn,color:{commander:"#dfb4ff",engineer:"#ffd080",assault:"#66ffdc",medic:"#7afab0",gunner:"#ffc750",sniper:"#89caff"}[classId],hpRatio:.87});
const mob=(id,type,x,y,extra={})=>({id,x,y,name:"游荡者",kindId:"zombie_"+type,hp:87,maxHp:100,slowMultiplier:1,targetPlayerId:"self",...extra});
const object=(supportId,kind,x,y,state="available")=>({supportId,kind,x,y,state,pickupRange:80,availableAtMs:243600});
const {map,classes}=fixture;
map.vision={halfAngleDeg:60};
const {grid}=map;
const scene=new CityScene($("scene"), "v3");
function setupHud(people){
  $("viewport").classList.add("hud-atlas-ready","battle-atlas-ready");
  for(const id of ["local-stats","game-clock","health-bar","wave-panel","look-button","progression-panel"])$(id).hidden=false;
  for(const id of ["look-button","interact-button","fire-button"])$(id).disabled=false;
  setPortrait($("local-portrait"),people[0].classId);
  const values={"game-title-text":"停电街区 · 距天亮","game-clock":"03:57","wave-value":"第 3 波","pressure-value":"增援 8/48 · 击杀 47","wave-next":"第 4 波 · 00:07","local-role":"指挥官","local-health":"生命 87/100","local-ammo":"弹药 34","level-value":"等级 4","kill-value":"个人击杀 12","experience-value":"经验 470/600","effective-stats":"伤害 32 · 移速 250","points-value":"可分配 0 点","value-firepower":"2","value-vitality":"0","value-mobility":"1"};
  for(const [id,str] of Object.entries(values))$(id).textContent=str;
  $("health-bar").style.setProperty("--life","87%");$("experience-progress").value=.78;
  for(let i=1;i<=6;i++){const li=document.createElement("li");li.dataset.state=i<3?"done":i===3?"active":"future";li.textContent=i;$("wave-steps").append(li)}
  for(const player of people){
    const li=document.createElement("li");li.style.setProperty("--hp",player.hpRatio*100+"%");li.style.setProperty("--role",player.color);
    const name=document.createElement("span"),hp=document.createElement("span");
    name.textContent=player.label+(player===people[0]?" · 你":"");hp.className="member-detail";
    const max=classes[player.classId].maxHp;hp.textContent=Math.round(max*player.hpRatio)+"/"+max;li.append(name,hp);$("game-members").append(li);
  }
  const support=new SupportHud(()=>{},()=>{});support.showTickets(1,2);
  support.show([{id:"commander_ammo_crate",name:"呼叫弹药箱",icon:"ammo_crate",detail:"冷却 12s · 余 3",state:"cooldown",enabled:false},{id:"commander_supply_crate",name:"呼叫战地物资箱",icon:"supply_crate",state:"ready",detail:"可用 · 余 2",enabled:true}]);
}
async function draw(){
 fitStage();$("menu").hidden=true;
 const main=mode==="main"||mode==="mobile";
 $("game").hidden=!main;
 let me=unit("self","commander",14694,14623,face(1,-.42)),players=[me],enemies=[],supportObjects=[],slowFields=[],effects=[];
 let closed=true;
 if(main){
    players.push(unit("a","assault",14798,14448,face(1,-.05)),unit("m","medic",14891,14750,face(1,-.4)),unit("g","gunner",14596,14570));
    enemies.push(mob("b","brute",15082,14468),mob("c1","common",15168,14566),mob("c2","common",14954,14459,{targetPlayerId:"a"}),mob("r","runner",15086,14605,{windupProgress:.68,action:{kind:"charge",phase:"windup",from:face(15086,14605),to:face(14891,14750),radius:28}}),mob("c3","common",14767,14324),mob("hidden","runner",14575,14725));
    supportObjects.push(object("a1","ammo_crate",14856,14582),object("s1","supply_crate",14535,14719));
    setupHud(players);
 }else if(mode==="market"){
    me=unit("self","sniper",14372,14701,face(-.65,1));players=[me,unit("e","engineer",14241,14786),unit("m","medic",14228,14952)];
    enemies=[mob("z","common",14198,15009),mob("k","brute",14356,15003),mob("r","runner",14510,15110)];
    slowFields=[{x:14331,y:14867,radius:110,expiresAtMs:250000}];
 }else if(mode==="engineer"||mode==="sniper"){
    me=unit("self",mode,14932,14560,face(1,0));players=[me,unit("a","assault",15070,14641)];
    enemies=[mob("near","common",15220,14643),mob("far","brute",15455,14435)];
    supportObjects=[object("a1","ammo_crate",15137,14458)];
 }else if(mode==="west"||mode==="east"||mode==="clean"){
    me=unit("self",mode==="engineer"?"engineer":"sniper",14688,14443,face(mode==="west"||mode==="clean"?-1:1,0));
    players=[me,unit("m","medic",14852,14476)];
    enemies=[mob("z","common",14977,14451),mob("b","brute",15176,14531),mob("wall","runner",15240,14120)];
    supportObjects=[object("a1","ammo_crate",14822,14333),object("s1","supply_crate",15020,14703)];
    if(mode==="west"){
      slowFields=[{x:14780,y:14486,radius:110,expiresAtMs:250000}];
      effects=[{at:face(14977,14451),text:"-28",color:"#fffaa8",hitId:"z"}];
    }
 }else if(mode==="closed"||mode==="open"){
    me=unit("self","assault",14371,14436,face(-1,0));players=[me];closed=mode==="closed";
    enemies=[mob("z","common",14129,14482),mob("b","brute",13960,14444),mob("side","runner",14190,14590)];
    supportObjects=[object("s","supply_crate",13966,14262)];
 }else if(mode==="depth"||mode==="front"){
    const front=mode==="front";
    me=unit("self","medic",front?14216:14186,front?15060:14740,face(-1,-.25));players=[me,unit("e","engineer",front?14078:14180,front?15000:14817)];
    enemies=[mob("b","brute",front?14040:14189,front?15124:14909)];
    if(!front){me=unit("self","medic",13940,14638,face(1,.28));players=[me,unit("e","engineer",14112,14677)];enemies=[mob("b","brute",14231,14652)];}
 }
 if(mode==="clean"){players=[me];enemies=[];supportObjects=[]}
 const frame={selfId:"self",world:{width:grid.columns*grid.tileSize,height:grid.rows*grid.tileSize},elapsedMs:243000,map,players,vision:{facing:me.facing,range:classes[me.classId].visionRange},door:{closed,hitsRemaining:closed?3:0},enemies,supplies:(mode==="clean"?[]:map.supplies).map(s=>({...s,remainingMs:0})),supportObjects,slowFields};
 // Wait until the real loader has accepted all stills, sheets, effects, and materials.
 for(let i=0;i<180;i++){
    if(scene.actors.sheets.size>=36 && scene.supportImages.size>=5 && scene.searchAtlas.naturalWidth && [...scene.textures.values()].every(t=>t.naturalWidth))break;
    await wait(15);
 }
 if(scene.actors.sheets.size<36||scene.supportImages.size<5)throw Error("incomplete art "+scene.actors.sheets.size+" / "+scene.supportImages.size);
 // Fixed review timestamp so that the rain pattern matches across all control captures.
 performance.now=()=>243000;
 scene.show(frame,effects);scene.render();
 const visible=scene.frame;
 const seen={players:visible.players.map(v=>v.id),enemies:visible.enemies.map(v=>v.id),supplies:visible.supplies.map(v=>v.supplyId),support:visible.supportObjects.map(v=>v.supportId),fields:visible.slowFields.length};
 if(main){
    const shot={from:players[1],at:enemies[2],color:"#ffdd91",cue:{kind:"fire",actorId:"a"}};
    scene.show(frame,[shot]);scene.render();
    const still=new Image();still.src=$("scene").toDataURL();still.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";await still.decode();$("scene").after(still);
 }
 await send("OK "+JSON.stringify(seen));
}
draw().catch(e=>send("ERROR "+e.stack));
