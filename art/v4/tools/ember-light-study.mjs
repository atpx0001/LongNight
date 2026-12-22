// Non-publishing material and light study. Reads the current 4.2 files,
// compares first pass and current material, writes only evidence under proof/.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {pageFor} from './ember-build.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const {PNG}=require('pngjs'), sharp=require('sharp');
const base=process.env.LONGNIGHT_URL || 'http://127.0.0.1:8084/';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local client only');
const v4=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,v4));
const save=(p,b)=>writeFileSync(new URL('proof/ember-light-'+p,v4),b);
const encode=data=>PNG.sync.write(data,{filterType:0,deflateLevel:9,deflateStrategy:0});
const sha=data=>createHash('sha256').update(data).digest('hex');
const url=b=>'data:image/png;base64,'+b.toString('base64');
const index=JSON.parse(read('actors.json')).actors;
const ids=['commander','medic','engineer','assault','sniper','gunner','zombie_common','zombie_runner','zombie_brute'];
const input={}, records={};
for(const id of ids){
  const {paint,actual,counts}=pageFor(id);
  assert(actual.data.equals(paint.data),id+" atlas is out of date");
  const old=pageFor(id,{neutral:false}).paint;
  const previous=old.data;
  let changes=0,alphaChanges=0,was=0,now=0;
  const data=paint.data;
  for(let j=0;j<data.length;j+=4) {
    if(previous[j+3]!==data[j+3])alphaChanges++;
    if(!previous[j+3]) continue;
    if(previous.readUInt32LE(j)!==data.readUInt32LE(j))changes++;
    if(previous[j]*.25+previous[j+1]*.625+previous[j+2]*.125>192)was++;
    if(data[j]*.25+data[j+1]*.625+data[j+2]*.125>192)now++;
  }
  assert.equal(alphaChanges,0);
  const page=encode(paint);
  input[id]={old:url(encode(old)),current:url(page)};
  records[id]={regions:counts.regions,unique:counts.unique,changes,alphaChanges,highBefore:was,highAfter:now,
    bytes:page.length,oldRGBA:sha(previous),publishedRGBA:sha(data)};
}
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?demo=1',{waitUntil:'networkidle'});
  const result=await page.evaluate(async({ids,input,index})=>{
    const {SpineActor}=await import('./dist/spine-actor.js');
    const load=async src=>{const im=new Image();im.src=src;await im.decode();return im;};
    const cast=await Promise.all(ids.map(async id=>{
      const read=ext=>fetch('./art/v4/spine/'+id+ext).then(r=>r.text());
      const [atlas,json]=await Promise.all([read('.atlas'),read('.json')]);
      const people={};
      for(const [key,value] of Object.entries(input[id]))people[key]=new SpineActor(atlas,json,await load(value),id+'.png');
      return {id,name:index[id].name,...people};
    }));
    function surface(w,h){
      const el=document.createElement('canvas');
      el.width=w; el.height=h;
      const ctx=el.getContext('2d',{willReadFrequently:true});
      ctx.imageSmoothingEnabled=false;
      return ctx;
    }
    const frame=(actor,back=false,mirror=false,action='idle',phase=.12,gait)=>({
      actor,clip:actor.clip(action,back),phase,mirror,gait
    });
    const ink=surface(256,224);
    function raw(f,ctx=ink){
      ctx.clearRect(0,0,256,224);
      f.actor.paint(ctx,f,128,176);
      return ctx;
    }
    // Plain sample cards. All lamps, silhouettes, wetness and cast vectors
    // come from the same client modules as the playable district.
    const {ActorLighting}=await import('./dist/actor-light.js');
    const {sampleLight}=await import('./dist/street-light.js');
    const {map}=await (await fetch('./street-preview.json')).json();
    const renderer=new ActorLighting();
    renderer.update(map,true);
    function sample(x,y){
      const at={x,y};
      const {color,strength,side,castX,castY}=sampleLight(renderer.lamps,at);
      return {at,color,k:strength,side,sx:castX,sy:castY};
    }
    function render(ctx,x,y,f,scale,light){
      ctx.save();
      ctx.translate(x,y);ctx.scale(2*scale,2*scale);
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='medium';
      if(light){
        ctx.fillStyle='#060c1e80';
        ctx.beginPath();ctx.ellipse(0,.5,17.5,3.5,0,0,Math.PI*2);ctx.fill();
        if(!renderer.paint(ctx,light.at,f,1,0,true))throw Error('Actor lighting unavailable');
      }else{
        ctx.scale(f.mirror ? -.5 : .5,.5);
        ctx.drawImage(raw(f).canvas,-128,-176);
      }
      ctx.restore();
    }
    function rect(ctx,x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h);}
    function text(ctx,label,x,y,size,col='#e4e9f0',align='left'){
      ctx.font='600 '+size+'px system-ui';ctx.textAlign=align;ctx.fillStyle=col;ctx.fillText(label,x,y);
    }
    function backdrop(ctx,w,h,title,legend){
      rect(ctx,0,0,w,h,'#0a1420');
      text(ctx,'LONGNIGHT',26,38,16,'#70dccc');
      text(ctx,title,155,39,21);
      text(ctx,legend,w-24,38,14,'#9eb2c8','right');
    }
    const oldNew=surface(1624,886), lights=surface(1624,886);
    backdrop(oldNew,1624,886,'材质复核  /  同姿态、未加环境灯','正面  ·  上版 / 校准                           背面  ·  上版 / 校准');
    backdrop(lights,1624,886,'雨夜色样  /  角色受光预览','材质校准稿  ×  客户端灯光         |         桌面 Chrome   ·   Spine 4.2');
    const swatches=[sample(14845,14485),sample(14627,14480),sample(14836,14904),sample(15075.5,14456)];
    cast.forEach((p,i)=>{
      const x=25+i%3*528,y=61+Math.floor(i/3)*272;
      for(const ctx of [oldNew,lights]){
        rect(ctx,x,y,516,260,'#172437');
        rect(ctx,x+16,y+207,484,1,'#34475b');
        text(ctx,p.name,x+19,y+28,17);
        text(ctx,p.id,x+498,y+28,13,i<6?'#88dcca':'#e5aa87','right');
      }
      for(let k=0;k<4;k++){
        const dx=x+67+k*127;
        render(oldNew,dx,y+207,frame(k%2?p.current:p.old,k>=2),.94);
        text(oldNew,['上版正面','校准正面','上版背面','校准背面'][k],dx,y+240,14,k%2?'#86ddca':'#acb3bf','center');
        render(lights,dx,y+207,frame(p.current,i<3||i===7),.94,swatches[k]);
        text(lights,['街面冷光','车库横梁','药店绿光','仓库双灯'][k],dx,y+240,14,['#a3c2e1','#f7c18b','#7fe3c0','#f1b583'][k],'center');
      }
    });
    const compare={};
    for(const p of cast){
      const a=surface(256,224),b=surface(256,224);
      let poses=0,alphaDiff=0,clipped=0;
      function check(back,action,phase,gait){
        const read=(actor,ctx)=>raw(frame(actor,back,false,action,phase,gait),ctx).getImageData(0,0,256,224).data;
        const prev=read(p.old,a),cur=read(p.current,b);
        let count=0;
        for(let j=3;j<cur.length;j+=4){
          if(prev[j]!==cur[j])alphaDiff++;
          if(!cur[j])continue;
          count++;
          const x=(j>>2)%256, y=j>>10;
          if(x===0||x===255||y===0||y===223)clipped++;
        }
        if(!count)throw Error(p.id+' '+action+' empty');
        poses++;
      }
      for(const [name,{rows}] of Object.entries(index[p.id].actions))for(let r=0;r<rows;r++){
        for(let n=0;n<=24;n++)check(!!r,name,n/24);
        if(name!=='walk'||p.id.startsWith('zombie'))continue;
        for(const aiming of [false,true])for(let n=0;n<24;n++){
          const phase=n/24;
          check(!!r,name,phase,{dx:-.89,dy:r?-.22:.22,speed:200,scale:.5,phase,weight:1,idlePhase:phase,aiming});
        }
      }
      compare[p.id]={poses,alphaDiff,clipped};
    }
    // Render an identical pose under the same world light, then mirror it
    // and repeat. Compare the outer three screen pixels on occupied rows
    // against that orientation's own unlit exposure. Exclude the floor.
    const probe=surface(256,224);
    function exposed(f,at){
      probe.clearRect(0,0,256,224);
      probe.save();probe.translate(128,176);
      renderer.paint(probe,at,f,2,0,false);
      probe.restore();
      return probe.getImageData(0,0,256,224).data;
    }
    const mirrorChecks=[];
    for(const p of cast)for(const back of [false,true])for(const mirror of [false,true]){
      const f=frame(p.current,back,mirror);
      const ambient=exposed(f,{x:0,y:0});
      for(const n of [1,2]){
        const light=swatches[n], painted=exposed(f,light.at);
        const sum=[0,0],count=[0,0];
        for(let y=6;y<157;y++){
          const start=y*256;
          let a=0,b=255;
          while(a<b && ambient[(start+a)*4+3]<128)a++;
          while(b>a && ambient[(start+b)*4+3]<128)b--;
          if(b-a<14)continue;
          for(let k=0;k<6;k++)for(let side=0;side<2;side++){
            const i=(start+(side?b-k:a+k))*4;
            if(ambient[i+3]<128)continue;
            const ch=n===1?0:1;
            sum[side]+=painted[i+ch]-ambient[i+ch];
            count[side]++;
          }
        }
        const left=sum[0]/count[0],right=sum[1]/count[1];
        mirrorChecks.push({id:p.id,back,mirror,lamp:n===1?'garage':'pharmacy',
          left:+left.toFixed(2),right:+right.toFixed(2),toward:(right-left)*light.side>0});
      }
    }
    const traces=[];
    for(let x=15035;x<=15116;x++){
      const {k,side,sx,sy}=sample(x,14456);
      traces.push({x,k,side,sx,sy});
    }
    const w=1080,h=684,reel=surface(w,h),loops=[];
    const labels=['车库东口','药店橱窗','仓库双灯'];
    const colors=['#ffbd7e','#76dbbd','#efac79'];
    for(let t=0;t<56;t++){
      backdrop(reel,w,h,'动作与光向校色','左  ·  材质原色      右  ·  客户端光照       /       镜像转身');
      const q=.5-.5*Math.cos(2*Math.PI*t/56);
      const coords=[[14692,14396+q*104],[14821,14830+q*180],[15035+81*q,14456]];
      for(let i=0;i<cast.length;i++){
        const p=cast[i], row=Math.floor(i/3),x=16+i%3*352,y=60+row*205;
        const light=sample(...coords[row]);
        const phase=t%28/28,mirror=t>=28,back=row===0;
        const gait=i<6?{dx:mirror ? .89 : -.89,dy:back ? -.22 : .22,speed:200,scale:.5,
          phase,weight:1,idlePhase:phase,aiming:false}:undefined;
        const f=frame(p.current,back,mirror,'walk',phase,gait);
        rect(reel,x,y,344,197,'#18263a');
        rect(reel,x+172,y+12,1,172,'#243448');
        text(reel,p.name,x+15,y+23,14);
        text(reel,labels[row],x+329,y+23,13,colors[row],'right');
        rect(reel,x+12,y+166,320,1,'#415266');
        render(reel,x+86,y+166,f,.83);
        render(reel,x+256,y+166,f,.83,light);
        // Side indicator outside the sprite's bounds.
        rect(reel,x+193,y+183,126,2,'#42546a');
        rect(reel,x+254+light.side*58,y+180,6,7,colors[row]);
      }
      loops.push(reel.canvas.toDataURL());
    }
    return {compare,mirrorChecks,traces,swatches,w,h,loops,raw:oldNew.canvas.toDataURL(),lights:lights.canvas.toDataURL()};
  },{ids,input,index});
  const {compare,traces,w,h,loops}=result;
  for(const v of Object.values(compare)){assert.equal(v.alphaDiff,0);assert.equal(v.clipped,0);}
  assert.deepEqual(errors,[]);
  const maxStep=Math.max(...traces.slice(1).map((v,i)=>Math.hypot(v.sx-traces[i].sx,v.sy-traces[i].sy)));
  const data=s=>Buffer.from(s.split(',')[1],'base64');
  const frames=Buffer.concat(loops.map(s=>PNG.sync.read(data(s)).data));
  const animation=await sharp(frames,{raw:{width:w,height:h*loops.length,pageHeight:h,channels:4}})
    .webp({quality:92,loop:0,delay:55,effort:2,smartSubsample:true}).toBuffer();
  const meta=await sharp(animation,{animated:true}).metadata();
  assert.equal(meta.pages,loops.length);
  save('turn.webp',animation);
  save('comparison.png',data(result.raw));
  save('swatches.png',data(result.lights));
  const report={chrome:browser.version(),errors,frames:meta.pages,renderer:'ActorLighting + sampleLight, SpineActor',
    atlas:records,animation:compare,mirrorChecks:result.mirrorChecks,study:{cardLamps:result.swatches,x:[15035,15116],y:14456,maxStep,midpoint:traces.slice(40,42)}};
  save('report.json',JSON.stringify(report,null,2)+'\n');
  console.log(report.chrome,report.frames,compare,report.study, 'off axis',report.mirrorChecks.filter(t=>!t.toward));
}finally{await browser.close();}
