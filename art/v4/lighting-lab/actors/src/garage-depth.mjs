// Desktop-only, local read-only QA. Uses the built game unchanged.
// Use a separate actor layer to compare the same instant without live NPC movement.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const base=process.env.LONGNIGHT_URL||'http://127.0.0.1:18104/';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname));
import {bake} from './bake.mjs';
const home=new URL('../',import.meta.url),index=JSON.parse(readFileSync(new URL('index.json',home)));
const folder=new URL('proof/garage-depth-20261216/',home);
const save=(name,b)=>writeFileSync(new URL(name,folder),b);
const decode=s=>Buffer.from(s.split(',')[1],'base64');
const hash=b=>createHash('sha256').update(b).digest('hex');
const candidate=bake('assault');
const tex={},old={normal:'7d1851fa84ff258b6b4cf20b725e22966651ebc5e54e9239ea1da0f95948eff1',material:'57bd056c627fe2cd4bb9177061f6109599c89c5573ca332ed45008da94dc4679'};
for(const key of ['normal','material']){
  const name='assault-'+key+'.png',legacy=readFileSync(new URL('baseline-'+name,folder)),current=candidate.output[name];
  assert.equal(hash(legacy),old[key]);
  tex[key]=[legacy,current].map(t=>'data:image/png;base64,'+t.toString('base64'));
}
const {PNG}=require('pngjs');
const changes={};
assert.deepEqual(index.actors.assault,candidate.stats);
for(const k of ['normal','material']){
  const file=candidate.stats[k].file;
  assert.equal(hash(readFileSync(new URL(file,home))),candidate.stats[k].sha256);
  const read=i=>PNG.sync.read(decode(tex[k][i])).data;
  const a=read(0),b=read(1);
  const delta=changes[k]={changedPixels:0,alphaDifferences:0,patches:{}};
  const {width,height,attachments}=candidate.stats;
  const owner=new Array(width*height);
  for(const [name,[,x,y,w,h,alias]] of Object.entries(attachments)){
    if(alias)continue;
    for(let t=y;t<y+h;t++)owner.fill(name,t*width+x,t*width+x+w);
  }
  for(let i=0;i<a.length;i+=4){
    if(a[i+3]!==b[i+3])delta.alphaDifferences++;
    if(a[i]===b[i]&&a[i+1]===b[i+1]&&a[i+2]===b[i+2])continue;
    const key=owner[i/4];
    assert(a[i+3]>0&&key?.includes('_BL'),key);
    delta.changedPixels++;
    delta.patches[key]=(delta.patches[key]||0)+1;
  }
  assert.equal(delta.alphaDifferences,0);
}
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
  await page.waitForFunction(()=>document.getElementById('scene').dataset.lighting==='webgl2',null,{timeout:10000});
  const data=await page.evaluate(async ({tex,actors})=>{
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
    const at=(x,y)=>({x,y}),lamps=streetLamps(map,true);
    const gate=at(14605.915143891221,14445.388900163085),stride=at(14582.260778459537,14441.330452673667);
    const street=at(14693,14525),under=at(14632,14448),shop=at(14808.22089,14916.19226);
    const actor=cast[ids.indexOf('assault')];
    const pose=(actor,action,back,mirror,phase)=>({actor,clip:actor.clip(action,back),mirror,phase});
    const renderers=[];
    for(const index of [0,1]){
      const c=document.createElement('canvas');c.width=768;c.height=448;
      const gl=c.getContext('webgl2',{alpha:true,antialias:false,depth:false,premultipliedAlpha:true});
      const surface=new SurfaceLight(gl,()=>{});await surface.prepare();
      if(surface.incomplete)throw Error('Missing material');
      // Only the control uses saved textures. The test uses the files actually served to Chrome.
      const maps=surface.maps.get('assault');
      if(index===0)for(const [field,values] of Object.entries(tex)){
        const im=new Image();im.src=values[index];await im.decode();maps[field]=im;
      }
      const live=new ActorLighting();live.update(map,true);live.surface=surface;
      renderers.push(live);
    }
    const walls=[...map.walls,map.door];
    const render=(f,p,i,use=lamps,age=null,ground=false)=>{
      const receiver=renderers[i].surface;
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
      if(!renderers[i].paint(ctx,p,f,1,0,ground?undefined:{feet:false,chest:false}))throw Error('Actor paint failed');
      if(!receiver.textures.has(f.actor.id))throw Error('Unbound material '+f.actor.id);
      return ctx;
    };
    const read=ctx=>ctx.getImageData(0,0,128,112).data,round=a=>+a.toFixed(3);
    const sample=(c,control)=>{
      const a=read(c),b=read(control),stats={};
      for(const [name,top,bottom] of [['all',0,112],['head',12,29],['upper',29,45],['belt',45,55],['legs',55,78],['boots',78,91]]){
        let n=0,lit=0,base=0,r=0,g=0,bl=0,L=0,nL=0,R=0,nR=0,clip=0,white=0;
        for(let j=top*512;j<bottom*512;j+=4){
          if(a[j+3]!==b[j+3])throw Error('Coverage changed');
          if(a[j+3]<240)continue;
          const x=j/4%128,y=.25*a[j]+.625*a[j+1]+.125*a[j+2];
          const z=.25*b[j]+.625*b[j+1]+.125*b[j+2];
          n++;lit+=y;base+=z;r+=a[j];g+=a[j+1];bl+=a[j+2];
          if(x<64){L+=y-z;nL++;}else{R+=y-z;nR++;}
          if(Math.min(a[j],a[j+1],a[j+2])>=250)clip++;
          if(y>235)white++;
        }
        if(n)stats[name]={n,Y:round(lit/n),rgb:[r,g,bl].map(k=>round(k/n)),noLampY:round(base/n),gain:round((lit-base)/n),
          left:round(L/nL),right:round(R/nR),white,clip};
      }
      return stats;
    };
    const stats={},rowH=192,board=layer(1176,76+rowH*5);
    board.fillStyle='#0d1724';board.fillRect(0,0,board.canvas.width,board.canvas.height);
    const text=(s,x,y,size=15,color='#bed2e4')=>{board.fillStyle=color;board.font='600 '+size+'px system-ui';board.fillText(s,x,y);};
    text('东口  /  突击手背向   ·   本地 Chrome   WebGL2 × Spine  4.2',24,31,19,'#f1ddc2');
    ['位置','无局部灯 · 原','无局部灯 · 新','现场灯 · 原','现场灯 · 新','原  1×','新  1×'].forEach((s,i)=>text(s,[25,225,426,627,828,992,1081][i],62,14));
    const {stepLength,updateContact}=await import('./dist/locomotion.js');
    const walk=(actor,phase,back=true,mirror=false,aiming=false,weight=1)=>{
      const f=pose(actor,'walk',back,mirror,phase);
      const vx=-.9855985596534889,vy=-.16910197872576277;
      f.gait={dx:(vx-vy)*Math.SQRT1_2*(mirror?-1:1),dy:(vx+vy)*.5*(back?1:-1),
        speed:240,phase,weight,scale:.5,idlePhase:.12,aiming};
      updateContact(f.gait,phase,stride,mirror,back);
      return f;
    };
    const cycles=.1+Math.hypot(gate.x-stride.x,gate.y-stride.y)/stepLength(240);
    const rows=[
      ['gate','门内停步',gate,pose(actor,'idle',true,false,.12)],
      ['stride','向内迈步',stride,walk(actor,cycles)],
      ['mirror','原地镜像',gate,pose(actor,'idle',true,true,.12)],
      ['under','灯下',under,pose(actor,'idle',true,false,.12)],
      ['outside','外街',street,pose(actor,'idle',true,false,.12)]
    ];
    for(const [j,[key,label,p,f]] of rows.entries()){
      const x=22,y=76+j*rowH,ctrl=render(f,p,0,[]),fresh=render(f,p,1,[]),was=render(f,p,0),now=render(f,p,1);
      stats[key]={x:p.x,y:p.y,clip:f.clip.name,mirror:f.mirror,phase:f.phase,before:sample(was,ctrl),after:sample(now,fresh)};
      sample(now,was);
      text(label,x,y+65,18,'#f7ddb7');text([p.x,p.y].map(Math.round).join('  '),x,y+93,13);
      text(f.clip.name+(f.mirror?'  →':'  ←'),x,y+118,14);
      [ctrl,fresh,was,now,was,now].forEach((ctx,k)=>{
        let cx=164+[0,201,402,603,804,898][k];
        const m=k<4?2:1;
        board.fillStyle='#202f41';board.fillRect(cx,y,92*m,184);
        board.drawImage(ctx.canvas,18,4,92,92,cx,y+46*(2-m),92*m,92*m);
      });
    }
    // The client skips the permanent lamp height term at uHeight = 0.
    // A frame-local actor wrapper gives that one control. No live game state
    // or material slots are changed on the visible page.
    const flat=Object.create(actor,{waist:{value:0}});
    const factors=layer(1120,918);
    const ink=(ctx,s,x,y,px=15,tint='#c5d6e6')=>{
      ctx.fillStyle=tint;ctx.font='600 '+px+'px system-ui';ctx.fillText(s,x,y);
    };
    factors.fillStyle='#0d1724';factors.fillRect(0,0,1120,918);
    ink(factors,'门内受光拆分   /   突击手   ·   右上方暖灯',25,35,22,'#ffdeaf');
    ink(factors,'角色与脚影单层    ·    上两行 3×    /    最下一行 1×    ·    不含墙体裁切',25,64,14);
    const labels=['原材质 · 无腰高衰减','新材质 · 无腰高衰减','原材质 · 有腰高衰减','新材质 · 有腰高衰减'];
    for(const [i,label] of labels.entries())ink(factors,label,168+i*238,105,16,i===3?'#97efd7':'#edccb2');
    const steps={};
    for(const [j,[key,label,p,f]] of rows.slice(0,2).entries()){
      const y=123+314*j,record=steps[key]={};
      ink(factors,label,22,y+132,19,'#efdbc2');
      ink(factors,'肩背 / 腿 / 靴',22,y+298,14);
      for(const [i,tag] of ['original','materialOnly','heightOnly','both'].entries()){
        const field=i%2,frame=i<2?{...f,actor:flat}:f;
        const lit=render(frame,p,field),bg=render(frame,p,field,[],null,false);
        const m=record[tag]=sample(lit,bg);
        const ctx=render(frame,p,field,lamps,null,true),x=139+238*i;
        factors.fillStyle='#304056';factors.fillRect(x,y,224,279);
        factors.drawImage(ctx.canvas,27,10,74,93,x+1,y,222,279);
        ink(factors,[m.upper,m.legs,m.boots].map(t=>t.Y.toFixed(1)).join('   /   '),x+17,y+298,15);
        factors.fillStyle='#304056';if(!j)factors.fillRect(x,759,224,127);
        factors.drawImage(ctx.canvas,7,0,114,112,x+1+j*110,766,114,112);
      }
    }
    ink(factors,'实机比例',23,818,16,'#efdbc2');
    ink(factors,'停步    跨步',23,841,14);
    ink(factors,'数值为固定画面分区内的平均亮度（0–255）。四列均采用当前接触影，只有下肢受光和材质发生变化。',23,906,13);
    // A fixed anchor, four orientations, both idle and aiming upper bodies.
    const checks={samples:0,alphaMismatches:0,feetMismatches:0,white:0,frontChanges:0,walkSamples:0,peakSamples:0};
    const sequence=layer(1100,542);
    sequence.fillStyle='#0d1724';sequence.fillRect(0,0,1100,542);
    ink(sequence,'东口  /  行走与脚影    ·    1×    ·    每行抽取一个步态周期的 8 帧',25,34,20,'#ffdca5');
    const check=(f,p,peak=false)=>{
      const A=read(render(f,p,0,lamps,peak?0:null)),old=JSON.stringify(f.contacts);
      const B=read(render(f,p,1,lamps,peak?0:null));
      if(old!==JSON.stringify(f.contacts))checks.feetMismatches++;
      const untouched=!peak&&!f.clip.name.includes('_BL');
      if(peak)checks.peakSamples++;
      for(let i=0;i<A.length;i+=4){
        if(A[i+3]!==B[i+3])checks.alphaMismatches++;
        if(untouched&&(A[i]!==B[i]||A[i+1]!==B[i+1]||A[i+2]!==B[i+2]))checks.frontChanges++;
        if(B[i+3]>239&&Math.min(B[i],B[i+1],B[i+2])>=250)checks.white++;
      }
      checks.samples++;
    };
    for(const clip of actors.assault.clips){
      const [name,side]=clip.split('_');
      for(const mirror of [false,true])for(let i=0;i<=24;i++){
        const f=pose(actor,name,side==='BL',mirror,i/24);
        check(f,gate);
        if(name==='fire'&&i===1)check(f,at(14729,14568),true);
      }
    }
    for(const back of [false,true])for(const mirror of [false,true])for(const aiming of [false,true]){
      for(let i=0;i<24;i++){
        const f=walk(actor,i/24,back,mirror,aiming);
        check(f,stride);checks.walkSamples++;
        if(back&&i%3===0){
          const j=Number(mirror)*2+Number(aiming),x=140+i/3*119,y=52+j*119;
          if(!i)ink(sequence,(mirror?'右':'左')+(aiming?' · 抬臂':' · 行走'),20,y+57,15);
          sequence.fillStyle='#304056';sequence.fillRect(x,y,116,112);
          sequence.drawImage(render(f,stride,1,lamps,null,true).canvas,6,0,116,112,x,y,116,112);
        }
      }
    }
    const nine=layer(1120,554),roster={};
    nine.fillStyle='#0d1724';nine.fillRect(0,0,1120,554);
    ink(nine,'六职业与三类感染者  /  1×    ·    无遮挡的角色层，灯位不随镜像变化',23,34,20,'#ffdeaf');
    const names=['突击手','狙击手','火力手','医疗兵','工程兵','指挥官','游荡者','疾行者','重击者'];
    for(const [k,a] of cast.entries()){
      ink(nine,names[k],161+108*k,66,15);
      const series=roster[a.id]={};
      const scenes=[['inside','门内 · 背左',gate,true,false],['turn','门内 · 背右',gate,true,true],
        ['outside','东街 · 背左',street,true,false],['pharmacy','药店 · 前左',shop,false,false]];
      for(const [i,[key,name,p,back,mirror]] of scenes.entries()){
        const f=pose(a,'idle',back,mirror,.12),x=137+k*108,y=80+i*117;
        const lit=render(f,p,1),unlit=render(f,p,1,[]);
        series[key]=sample(lit,unlit).all;
        if(!k)ink(nine,name,15,y+62,15);
        nine.fillStyle='#243346';nine.fillRect(x,y,105,113);
        nine.drawImage(render(f,p,1,lamps,null,true).canvas,12,0,104,112,x,y,104,112);
      }
    }
    return {stats,steps,checks,roster,waist:actor.waist,images:{
      threshold:board.canvas.toDataURL(),factors:factors.canvas.toDataURL(),
      stride:sequence.canvas.toDataURL(),nine:nine.canvas.toDataURL()}};
  },{tex,actors:index.actors});
  await Promise.all(responses);
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
  for(const asset of Object.values(index.actors))for(const kind of ['normal','material']){
    const {file,sha256}=asset[kind];
    assert.equal(served['/art/v4/lighting-lab/actors/'+file],sha256,file);
  }
  const {images,...rest}=data;
  const output={chrome:browser.version(),url:base,old,candidate:{normal:candidate.stats.normal,material:candidate.stats.material},served,errors,changes,...rest};
  for(const [name,url] of Object.entries(images))save(name+'.png',decode(url));
  save('probe.json',JSON.stringify(output,null,2)+'\n');
  console.log(output.checks,output.waist,output.chrome);
  for(const key of ['feetMismatches','alphaMismatches','frontChanges'])assert.equal(output.checks[key],0,key);
}finally{await browser.close();}
