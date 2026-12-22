// Run against the already-built desktop client and its real vendor runtime.
import {createRequire} from 'node:module';
import {writeFileSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pageFor} from './ember-build.mjs';
const require = createRequire(import.meta.url);
const {chromium}=require('playwright');
const {PNG}=require('pngjs');
const base=process.env.LONGNIGHT_URL || 'http://127.0.0.1:8084/';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw Error('Use a local client only');
const proof = name=>new URL('../proof/ember-'+name,import.meta.url);
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const errors=[],seen=new Set();
  page.on('response',r=>{
    const key=new URL(r.url()).pathname;
    if(r.status()>=400)errors.push(r.status()+' '+key);
    else if(key.includes('/v4/spine/')) seen.add(key);
  });
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?demo=1',{waitUntil:'networkidle'});
  await page.waitForTimeout(400);
  const shot=await page.screenshot();
  writeFileSync(proof('east.png'),shot);
  assert.equal(seen.size,27,'desktop demo must load every actor');
  const index=JSON.parse(readFileSync(new URL('../actors.json',import.meta.url))).actors;
  const ids=['commander','medic','engineer','assault','sniper','gunner','zombie_common','zombie_runner','zombie_brute'];
  const source=ids.map(id=>'data:image/png;base64,'+PNG.sync.write(pageFor(id).original).toString('base64'));
  const result=await page.evaluate(async({ids,source,index})=>{
    const {SpineActor,loadSpineActor}=await import('./dist/spine-actor.js');
    const {ActorLighting}=await import('./dist/actor-light.js');
    const read=url=>fetch(url).then(r=>r.text());
    const cast=await Promise.all(ids.map(async(id,i)=>{
      const orig=new Image();
      orig.src=source[i];
      const path='./art/v4/spine/'+id;
      const [actor,atlas,json]=await Promise.all([loadSpineActor(id),read(path+'.atlas'),read(path+'.json'),orig.decode()]);
      return {id, actor, previous:new SpineActor(atlas,json,orig,id+'.png'), json:JSON.parse(json)};
    }));
    function frame(actor,action,back,phase,mirror,gait){
      const clip=actor.clip(action,back);
      if(!clip) throw Error('Missing '+action);
      return {actor,clip,phase,mirror,gait};
    }
    function canvas(w,h) {
      const c=document.createElement('canvas');
      c.width=w; c.height=h;
      return c.getContext('2d',{willReadFrequently:true});
    }
    const a=canvas(256,224), b=canvas(256,224);
    function silhouette(ctx,f){
      ctx.clearRect(0,0,256,224);
      f.actor.paint(ctx,f,128,176);
      return ctx.getImageData(0,0,256,224).data;
    }
    const report={};
    for(const {actor,previous,id,json} of cast) {
      const poses=report[id]={clips:Object.keys(json.animations).length,frames:0,gait:0,changedAlpha:0,clipped:0};
      function compare(action,back,p,gait){
        const old=silhouette(a,frame(previous,action,back,p,false,gait));
        const now=silhouette(b,frame(actor,action,back,p,false,gait));
        let count=0;
        for(let i=3; i<now.length;i+=4) {
          if (old[i]!==now[i]) poses.changedAlpha++;
          if (!now[i]) continue;
          count++;
          const x=(i>>2)%256,y=i>>10;
          if(x===0||y===0||x===255||y===223) poses.clipped++;
        }
        if(!count)throw Error(id+' transparent pose');
        poses.frames++;
        if(gait)poses.gait++;
      }
      for(const [action,{rows}] of Object.entries(index[id].actions)){
        for(let r=0;r<rows;r++){
          for(let k=0;k<=24;k++) compare(action,!!r,k/24);
          if(action!=='walk' || id.startsWith('zombie')) continue;
          for(const aiming of [false,true])for(let k=0;k<24;k++){
            const phase=k/24;
            compare(action,!!r,phase,{dx:-.89,dy:r?-.22:.22,speed:200,scale:.5,phase,weight:1,idlePhase:phase,aiming});
          }
        }
      }
    }
    const light=new ActorLighting();
    const {map}=await (await fetch('./street-preview.json')).json();
    light.update(map,true);
    const pose=(ctx,actor,x,y,action,back,phase,zoom,mirror=false,source,walk=false)=>{
      const gait=walk ? {dx:mirror ? .89 : -.89,dy:back ? -.22 : .22,speed:200,scale:.5,phase,weight:1,idlePhase:.2} : undefined;
      ctx.save();ctx.translate(x,y);
      const at=source===1 ? {x:14627,y:14480} : source===2 ? {x:14836,y:14904} : {x:14915,y:14762};
      light.paint(ctx,at,frame(actor,action,back,phase,mirror,gait),zoom,0,false);ctx.restore();
    };
    function txt(ctx,s,x,y,size,color='#dde7ef',font='system-ui',align='left'){
      ctx.font='600 '+size+'px '+font;
      ctx.textAlign=align;
      ctx.fillStyle=color;ctx.fillText(s,x,y);
    }
    function panel(w,h,title,right) {
      const ctx=canvas(w,h);
      ctx.fillStyle='#0c1522';ctx.fillRect(0,0,w,h);
      txt(ctx,'LONGNIGHT',32,42,18,'#71e3d3','monospace');
      txt(ctx,title,164,43,24); txt(ctx,right,w-32,42,15,'#9eacbb','system-ui','right');
      return ctx;
    }
    const sheet=panel(1624,990,'车库东口  /  雨夜着装','原版正面     ·     雨夜正面     ·     雨夜背面     ·     实机  ×0.5');
    const motion=panel(1624,994,'车库东口  /  动作与接地','行进     ·     背向     ·     行动     ·     收势                                  SPINE  4.2');
    cast.forEach(({actor,previous,id},i)=>{
      const x=25+(i%3)*528,y=70+Math.floor(i/3)*304;
      const accent=['#62e0d0','#f1ddc3','#ffbc56','#e68564','#a6beea','#d9a46e','#c27a70','#e06556','#c9997b'][i];
      for(const ctx of [sheet,motion]){
        const g=ctx.createLinearGradient(x,y,x+510,y+285);
        g.addColorStop(0,'#213049');g.addColorStop(.63,'#172437');g.addColorStop(1,'#111d2d');
        ctx.fillStyle=g;ctx.fillRect(x,y,516,291);
        ctx.fillStyle=accent;ctx.fillRect(x+18,y+19,4,20);
        txt(ctx,index[id].name,x+32,y+36,18,'#e6edf6');
        txt(ctx,id,x+495,y+34,14,accent,'monospace','right');
        ctx.fillStyle='#30425b';ctx.fillRect(x+16,y+231,484,1);
      }
      const ground=y+231;
      pose(sheet,previous,x+75,ground,'idle',false,.13,2);
      pose(sheet,actor,x+209,ground,'idle',false,.13,2);
      pose(sheet,actor,x+353,ground,'idle',true,.13,2);
      pose(sheet,actor,x+465,ground,'idle',false,.13,1,true,1);
      const action=i<3?'support':i<6?'fire':i===6?'swipe':i===7?'charge':'slam';
      const steps=[['walk',false,i<6 ? .34 : .04],['walk',true,i<6 ? .84 : .52],[i<6?action:'windup',false,i<3 ? .48 : i<6 ? .13 : .83],[action,i<6,i<3 ? .91 : i<6 ? .61 : i===7 ? .37 : .58]];
      steps.forEach(([a,r,t],s)=>{
        const ox=x+[64,199,338,463][s];
        pose(motion,actor,ox,ground,a,r,t,1.78,false,s<2?2:1,i<6&&s<2);
        txt(motion,a+(r?'  BL':'  FL'),ox,ground+38,13,'#a7bdcd','monospace','center');
      });
      ['原版','正面','背面','灯下'].forEach((t,k)=>txt(sheet,t,x+[75,209,353,465][k],ground+38,14,'#acbfd1','system-ui','center'));
    });
    // Contact-sheet reel for checking both sets of attachments under different lamps.
    // The actors stay over fixed ground pins and advance by normalized clip time.
    const loops=[], w=990, h=642;
    const reel=panel(w,h,'雨夜  /  正背动作','冷光行进     ·     暖光行动                    SPINE  4.2');
    for(let k=0;k<48;k++){
      cast.forEach(({actor,id},i)=>{
        const x=18+i%3*320, y=64+Math.floor(i/3)*190, foot=y+163;
        reel.fillStyle='#162439';reel.fillRect(x,y,314,184);
        reel.fillStyle='#2d4257';reel.fillRect(x+8,foot,298,1);
        txt(reel,index[id].name,x+12,y+21,14,i<6?'#91dace':'#edaf87');
        pose(reel,actor,x+80,foot,'walk',false,k%24/24,1.62,true,2,i<6);
        const action=i<3?'support':i<6?'fire':i===6?'swipe':i===7?'charge':'slam';
        let clip='idle', t=k/48;
        if(k>=7 && k<=40) {
          if(i<6){clip=action;t=i<3 ? (k-7)/33 : (k-7)%17/16;}
          else if(k<25){clip='windup';t=(k-7)/17;}
          else {clip=action;t=(k-25)/15;}
        }
        pose(reel,actor,x+237,foot,clip,true,t,1.62,false,1);
      });
      loops.push(reel.canvas.toDataURL());
    }
    return {report,sheet:sheet.canvas.toDataURL(),motion:motion.canvas.toDataURL(),loops,w,h};
  },{ids,index,source});
  const {report,sheet,motion}=result;
  for(const [name,picture] of Object.entries({sheet,motion}))writeFileSync(proof(name+'.png'),Buffer.from(picture.split(',')[1],'base64'));
  const {loops,w,h}=result;
  const sharp=require('sharp');
  const raw=Buffer.concat(loops.map(s=>PNG.sync.read(Buffer.from(s.split(',')[1],'base64')).data));
  const webp=await sharp(raw,{raw:{width:w,height:h*loops.length,pageHeight:h,channels:4}})
    .webp({loop:0,delay:50,effort:2,quality:91,smartSubsample:true}).toBuffer();
  const meta=await sharp(webp,{animated:true}).metadata();
  assert.equal(meta.pages,loops.length);
  writeFileSync(proof('cycle.webp'),webp);
  const validation={chrome:browser.version(),files:seen.size,previewFrames:meta.pages,errors,report};
  writeFileSync(proof('chrome.json'),JSON.stringify(validation,null,2)+'\n');
  console.log(validation);
  for(const v of Object.values(report)) {assert.equal(v.changedAlpha,0);assert.equal(v.clipped,0);}
  assert.equal(errors.length,0,JSON.stringify(errors));
}finally{await browser.close();}
