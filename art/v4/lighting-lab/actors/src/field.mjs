// Desktop-only, local read-only QA. Uses the built game unchanged.
// Use a separate actor layer to compare the same instant without live NPC movement.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const base=process.env.LONGNIGHT_URL||'http://127.0.0.1:18104/';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const home=new URL('../',import.meta.url),index=JSON.parse(readFileSync(new URL('index.json',home)));
const save=(name,b)=>writeFileSync(new URL('proof/'+name,home),b);
const decode=s=>Buffer.from(s.split(',')[1],'base64');
const hash=b=>createHash('sha256').update(b).digest('hex');
const names=['突击手','狙击手','火力手','医疗兵','工程兵','指挥官','游荡者','疾行者','重击者'];
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const errors=[],served={},failed=[],responses=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',res=>{
    const s=new URL(res.url()).pathname;
    if(/^\/art\/v4\/lighting-lab\/actors\//.test(s)||/^\/dist\/(surface-|actor-light|spine-actor|cover|gallery|lighting)/.test(s)){
      if(!res.ok())failed.push(s);
      responses.push(res.body().then(bytes=>{served[s]=hash(bytes);}));
    }
  });
  await page.goto(base+'?demo=1',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.getElementById('scene').dataset.lighting==='webgl2');
  const sweep=process.argv.includes('--sweep');
  const data=await page.evaluate(async ({actors,names,sweep})=>{
    const {map}=await (await fetch('./street-preview.json')).json();
    const art=await (await fetch('./art/v4/actors.json')).json();
    const {ActorLighting}=await import('./dist/actor-light.js');
    const {SurfaceLight}=await import('./dist/surface-light.js');
    const {loadSpineActor}=await import('./dist/spine-actor.js');
    const {streetLamps}=await import('./dist/street-light.js');
    const {DistrictVision}=await import('./dist/scene-vision.js');
    const ids=Object.keys(actors),cast=await Promise.all(ids.map(loadSpineActor));
    const layer=(w,h)=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;return ctx;
    };
    const c=document.createElement('canvas');c.width=704;c.height=384;
    const gl=c.getContext('webgl2',{alpha:true,antialias:false,depth:false,premultipliedAlpha:true});
    const surface=new SurfaceLight(gl,()=>{});await surface.prepare();
    // Control: blank the specular channel only in an off-screen, temporary
    // renderer. Never mutate the active game surface or disk textures.
    const test=document.createElement('canvas');test.width=704;test.height=384;
    const matte=new SurfaceLight(test.getContext('webgl2',{alpha:true,antialias:false,depth:false,premultipliedAlpha:true}),()=>{});
    await matte.prepare();
    for(const id of ids){
      const maps=matte.maps.get(id);
      const m=maps.material,w=m.naturalWidth,h=m.naturalHeight,copy=layer(w,h);
      copy.drawImage(m,0,0);
      const tex=copy.getImageData(0,0,w,h);
      for(let n=1;n<tex.data.length;n+=4)tex.data[n]=0;
      copy.putImageData(tex,0,0);
      const img=new Image();img.src=copy.canvas.toDataURL();await img.decode();maps.material=img;
    }
    if(surface.incomplete)throw Error('Missing material');
    const live=new ActorLighting(),dry=new ActorLighting();
    live.update(map,true);live.surface=surface;dry.update(map,true);dry.surface=matte;
    const lamps=streetLamps(map,true),at=(x,y)=>({x,y});
    const street=at(14729,14568),gate=at(14618.41666,14451.59618);
    const shop=at(14808.22089,14916.19226),loading=at(15167.35966,14532.65656);
    const walls=[...map.walls,map.door];
    const render=(f,p,age=null,use=lamps,control=false)=>{
      const receiver=control?matte:surface;
      const selfShot=f.clip.name.startsWith('fire');
      const back=f.clip.name.endsWith('_BL'),s=f.mirror?1:-1,b=back?-1:1;
      const dir=at((2*s+b)/Math.sqrt(10),(b-2*s)/Math.sqrt(10));
      const source=selfShot?p:at(p.x-48*dir.x,p.y-48*dir.y);
      const self={id:'QA',...source};
      const sight=new DistrictVision(source,dir,730,60,walls);
      const frame={map,players:[self],selfId:self.id,vision:{range:730,facing:dir}};
      const value={from:source,at:at(source.x+54*dir.x,source.y+54*dir.y),cue:{kind:'fire',actorId:self.id}};
      const [x,y]=art.muzzle[selfShot?f.actor.id:'commander'][back?'BL':'FL'];
      const offset={x:-s*(x-art.anchor[0])*.5,y:(y-art.anchor[1])*.5};
      receiver.begin(frame,use,sight,age===null?[]:[{value,created:performance.now()-age}],()=>sight.sees(value.at),()=>offset);
      if(age!==null&&age<110&&!receiver.pulses.length)throw Error('Unlit test point '+f.clip.name+' '+s);
      const ctx=layer(128,112);ctx.translate(64,88);
      if(!(control?dry:live).paint(ctx,p,f,1,0,false))throw Error('Actor paint failed');
      if(!receiver.textures.has(f.actor.id))throw Error('Unbound material '+f.actor.id);
      return ctx;
    };
    const read=ctx=>ctx.getImageData(0,0,128,112).data,round=a=>+a.toFixed(3);
    const probe=(a,b)=>{
      const A=read(a),B=read(b);
      let n=0,gain=0,delta=0,white=0,alpha=0,yMax=0,nearWhite=0,red=0,clippedRGB=0;
      const mask=new Set();
      let top=0,low=0,nt=0,nl=0,l=0,r=0,nLeft=0,nRight=0;
      for(let i=0;i<A.length;i+=4){
        if(A[i+3]!==B[i+3])alpha++;
        if(A[i+3]<240||B[i+3]<240)continue;
        const y=i>>9,x=(i>>2)%128;
        const diff=.25*(B[i]-A[i])+.625*(B[i+1]-A[i+1])+.125*(B[i+2]-A[i+2]);
        const lum=.25*B[i]+.625*B[i+1]+.125*B[i+2];
        gain+=diff;delta+=Math.abs(diff);n++;yMax=Math.max(yMax,lum);
        const lowColor=Math.min(B[i],B[i+1],B[i+2]);
        if(lowColor>=250){white++;mask.add(i/4);}
        if(lowColor===255)clippedRGB++;
        if(lum>=235)nearWhite++;
        if(B[i]===255)red++;
        if(y<50){top+=diff;nt++;}else{low+=diff;nl++;}
        if(x<64){l+=diff;nLeft++;}else{r+=diff;nRight++;}
      }
      if(n===0)throw Error('Empty pose');
      let maxPatch=0;
      while(mask.size){
        const pending=[mask.values().next().value];mask.delete(pending[0]);
        let size=0;
        while(pending.length){
          const q=pending.pop();size++;
          for(const t of [q-128,q+128,q-1,q+1])if(mask.delete(t))pending.push(t);
        }
        maxPatch=Math.max(size,maxPatch);
      }
      return {count:n,alpha,white,clippedRGB,maxPatch,nearWhite,redClip:red,yMax,delta:round(delta/n),gain:round(gain/n),
        upper:nt?round(top/nt):null,legs:nl?round(low/nl):null,left:round(l/nLeft),right:round(r/nRight)};
    };
    const pose=(actor,action,back,mirror,phase)=>({actor,clip:actor.clip(action,back),mirror,phase});
    // Optional exhaustive time sweep. Use the same 25 phases and two
    // gait variants as study.mjs. Record raw per-condition counts without
    // retaining 20,608 independent images. Avoid changing the game state.
    if(sweep){
      const results={}, summary={};
      const empty=()=>({pixels:0,alpha:0,nearWhite:0,clippedRGB:0,redClip:0,maxWhite:0,maxPatch:0,minResponse:Infinity,maxCase:''});
      for(const actor of cast){
        const id=actor.id,log=results[id]={poses:0,gate:empty(),pharmacy:empty(),peak:empty()};
        const check=f=>{
          const off=render(f,street);
          for(const [k,p,t] of [['gate',gate,null],['pharmacy',shop,null],['peak',street,0]]){
            const q=probe(off,render(f,p,t)),item=log[k];
            item.pixels+=q.count;item.alpha+=q.alpha;
            item.nearWhite+=q.white;item.clippedRGB+=q.clippedRGB;item.redClip+=q.redClip;
            if(q.white>item.maxWhite){
              item.maxWhite=q.white;item.maxCase=[f.clip.name,f.phase,f.mirror,f.gait?.aiming,q.count];
            }
            item.maxPatch=Math.max(item.maxPatch,q.maxPatch);
            item.minResponse=Math.min(item.minResponse,q.delta);
          }
          log.poses++;
        };
        for(const clip of actors[id].clips)for(const mirror of [false,true]){
          const [action,face]=clip.split('_'),back=face==='BL';
          for(let k=0;k<=24;k++)check(pose(actor,action,back,mirror,k/24));
          if(id.startsWith('zombie_')||action!=='walk')continue;
          for(const aiming of [true,false])for(let k=0;k<24;k++){
            const phase=k/24;
            check({...pose(actor,action,back,mirror,phase),gait:{
              dx:mirror?.89:-.89,dy:back?-.22:.22,speed:200,scale:.5,
              phase,weight:1,idlePhase:phase,aiming}});
          }
        }
        summary[id]=log.poses;
      }
      return {results,summary,street,gate,shop,error:gl.getError()};
    }
    const readings=[];
    for(const actor of cast)for(const clip of actors[actor.id].clips)for(const mirror of [false,true]){
      const [action,face]=clip.split('_');
      const f=pose(actor,action,face==='BL',mirror,action==='idle'?.12:action==='fire'?.06:.56);
      const off=render(f,street),peak=render(f,street,0),decay=render(f,street,65),end=render(f,street,115);
      const room=render(f,street,null,[]),east=render(f,gate),mint=render(f,shop);
      readings.push({id:actor.id,clip,mirror,gate:probe(room,east),pharmacy:probe(room,mint),
        peak:probe(off,peak),noSpec:probe(off,render(f,street,0,lamps,true)),decay:probe(off,decay),end:probe(off,end)});
    }
    const sheet=layer(1200,1130);
    const rect=(x,y,w,h,color)=>{sheet.fillStyle=color;sheet.fillRect(x,y,w,h);};
    const label=(s,x,y,f=14,col='#b8cddd',alignment='left')=>{
      sheet.fillStyle=col;sheet.textAlign=alignment;sheet.font='600 '+f+'px system-ui';sheet.fillText(s,x,y);
    };
    rect(0,0,1200,1130,'#0c1521');
    label('LONGNIGHT',23,37,16,'#79ddca');label('街区同姿态试光',169,39,22,'#f2f8fd');
    label('桌面 Chrome    /    客户端 WebGL2 着色器    ·    战斗 1× 尺寸',1174,36,15,'#b0c4dc','right');
    const titles=['车库东门','东门转身','药店玻璃','药店转身','仓库双灯','闪前','峰值','115 ms'];
    titles.forEach((name,j)=>label(name,195+j*129,78,14,j<2||j===6?'#ffc88b':j<4?'#8ce5d0':'#b4cce0','center'));
    cast.forEach((actor,i)=>{
      const y=90+i*110;
      rect(16,y,1168,107,'#18283b');label(names[i],31,y+50,16,'#f0f6ff');label(actor.id.replace('zombie_',''),31,y+73,12);
      const forward=pose(actor,'idle',false,false,.12),rear=pose(actor,'idle',true,true,.12);
      const f=i<6?pose(actor,'fire',false,true,.06):pose(actor,'windup',false,true,.56);
      [render(forward,gate),render(rear,gate),render(forward,shop),render(rear,shop),render(forward,loading),
        render(f,street),render(f,street,0),render(f,street,115)].forEach((a,j)=>{
        const x=195+j*129;
        if(j===2||j===4||j===5)rect(x-65,y+8,1,91,'#314562');
        rect(x-45,y+95,90,1,'#405772');sheet.drawImage(a.canvas,x-64,y+6);
      });
    });
    label('各职业用自身短闪，感染者接收附近队员短闪。所有列只绘制角色层，底线标记脚点。',24,1107,14);
    label('Spine 4.2    /    0.5×',1176,1107,14,'#89d7c4','right');
    const chart=layer(1240,660);
    chart.imageSmoothingEnabled=false;chart.fillStyle='#0c1521';chart.fillRect(0,0,1240,660);
    chart.fillStyle='#dce7f3';chart.font='600 19px system-ui';
    chart.fillText('LONGNIGHT    /    短闪高亮复核',22,34);
    chart.font='600 14px system-ui';chart.fillStyle='#a6c4d3';
    chart.fillText('左起    闪前   /   峰值   /   峰值仅去高光   /   65 ms   /   115 ms',555,34);
    [[3,'idle',true,true,.12,'医疗兵    /    近处队友光'],[3,'fire',true,false,.06,'医疗兵    /    自身短闪'],
      [1,'walk',false,true,.56,'狙击手    /    近处队友光']].forEach(([j,action,back,mirror,t,note],i)=>{
      const f=pose(cast[j],action,back,mirror,t),y=52+i*199;
      chart.fillStyle='#19283b';chart.fillRect(16,y,1208,194);
      chart.fillStyle='#bfd9ea';chart.fillText(note,32,y+44);
      [render(f,street),render(f,street,0),render(f,street,0,lamps,true),render(f,street,65),render(f,street,115)].forEach((img,n)=>{
        chart.drawImage(img.canvas,15,0,98,96,220+n*200,y+1,196,192);
        if(n===1)chart.drawImage(img.canvas,49,y+62);
      });
    });
    return {chart:chart.canvas.toDataURL(),sheet:sheet.canvas.toDataURL(),readings,street,gate,shop,loading,error:gl.getError()};
  },{actors:index.actors,names,sweep});
  await Promise.all(responses);
  if(sweep){
    const r={chrome:browser.version(),base,served,errors,failed,...data};
    save('field-sweep.json',JSON.stringify(r,null,2)+'\n');
    console.log(r.summary);
    assert.equal(errors.length+failed.length+r.error,0);
    for(const actor of Object.values(r.results)){
      for(const key of ['gate','pharmacy','peak']){
        assert.equal(actor[key].alpha,0);assert(actor[key].minResponse>0);
      }
    }
  }else{
  const {sheet,chart,readings,...meta}=data;
  const stats={};
  for(const id of Object.keys(index.actors)){
    const sampled=readings.filter(r=>r.id===id);
    const count=k=>sampled.reduce((a,r)=>a+r.peak[k],0);
    const values=sampled.flatMap(r=>[r.gate,r.pharmacy,r.peak,r.decay,r.end]);
    stats[id]={paired:sampled.length,peakPixels:count('count'),white:count('white'),clippedRGB:count('clippedRGB'),
      maxPatch:Math.max(...values.map(t=>t.maxPatch)),noSpecWhite:sampled.reduce((n,r)=>n+r.noSpec.white,0),
      maxY:Math.max(...values.map(t=>t.yMax)),maxEndDrift:Math.max(...sampled.map(t=>t.end.delta)),
      alphaDrift:Math.max(...values.map(t=>t.alpha)),minGain:Math.min(...sampled.map(t=>t.peak.gain))};
  }
  console.table(stats);
  save('field-nine.png',decode(sheet));save('field-flash.png',decode(chart));
  save('field-nine.json',JSON.stringify({chrome:browser.version(),base,served,errors,failed,...meta,stats,readings},null,2)+'\n');
  assert.equal(errors.length+failed.length+meta.error,0);
  for(const a of Object.values(index.actors))for(const t of [a.normal,a.material])
    assert.equal(served['/art/v4/lighting-lab/actors/'+t.file],t.sha256,t.file);
  assert(Object.values(stats).every(t=>!t.clippedRGB&&!t.maxEndDrift&&!t.alphaDrift&&t.minGain>0));
  }
}finally{await browser.close();}
