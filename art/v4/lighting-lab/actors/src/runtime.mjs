import {createRequire} from 'node:module';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.LONGNIGHT_URL||'http://127.0.0.1:8084/';
assert(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const home=new URL('../',import.meta.url);
const write=(file,b)=>writeFileSync(new URL('proof/'+file,home),b);
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const errors=[],warnings=[],served={};
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='warning'||e.type()==='error')warnings.push(e.text().slice(0,150));});
  page.on('response',async r=>{
    const key=new URL(r.url()).pathname;
    if(/^\/(?:art\/v4\/lighting-lab\/actors\/|dist\/(?:surface-|actor-light|spine-actor|scene\.js))/.test(key))
      served[key]=createHash('sha256').update(await r.body()).digest('hex');
  });
  await page.goto(base+'?demo=1&lighting=webgl2',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>['webgl2','fallback'].includes(document.querySelector('#scene').dataset.lighting),null,{timeout:13000});
  const toggle=()=>page.locator('#light-toggle').textContent();
  console.log(await toggle(),warnings.slice(0,5),errors.slice(0,2));
  const raf=n=>page.evaluate(n=>new Promise(resolve=>{function step(){if(n--<1)resolve();else requestAnimationFrame(step);}step();}),n);
  const scene=async()=>Buffer.from((await page.locator('#scene').evaluate(c=>c.toDataURL())).split(',')[1],'base64');
  const swap=async expected=>{
    await page.keyboard.press('l');await page.waitForFunction(s=>document.querySelector('#scene').dataset.lighting===s,expected,{timeout:3000});
    await raf(2);
  };
  assert.equal(await toggle(),'WebGL2  [L]');
  await raf(6);
  write('live-webgl2.png',await scene());
  await swap('canvas'); write('live-canvas.png',await scene());
  await swap('webgl2');
  const images=await page.evaluate(async()=>{
    const {map}=await (await fetch('./street-preview.json')).json();
    const index=await (await fetch('./art/v4/actors.json')).json();
    const [mx,my]=index.muzzle.commander.FL,[ax,ay]=index.anchor;
    const emitter={x:(ax-mx)*.5,y:(my-ay)*.5};
    const {ActorLighting}=await import('./dist/actor-light.js');
    const {SurfaceLight}=await import('./dist/surface-light.js');
    const {loadSpineActor}=await import('./dist/spine-actor.js');
    const {sampleLight,streetLamps}=await import('./dist/street-light.js');
    const {DistrictVision}=await import('./dist/scene-vision.js');
    const ids=['commander','zombie_brute'];
    const actors=await Promise.all(ids.map(loadSpineActor));
    const context=(width,height)=>{
      const c=document.createElement('canvas');c.width=width;c.height=height;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;
      return ctx;
    };
    const lamps=streetLamps(map,true), at=(x,y)=>({x,y});
    async function rig(control){
      const c=document.createElement('canvas');c.width=600;c.height=384;
      const gl=c.getContext('webgl2',{alpha:true,antialias:false,depth:false,premultipliedAlpha:true});
      const surface=new SurfaceLight(gl,()=>{});
      await surface.prepare();
      if(surface.incomplete)throw Error('Material fallback');
      // Only for this isolated off-screen comparison: remove G in a copy
      // in memory. No asset, live renderer or game state is changed.
      if(control){
        const maps=surface.maps.get('commander');
        const w=maps.material.naturalWidth,h=maps.material.naturalHeight;
        const temp=context(w,h);temp.drawImage(maps.material,0,0);
        const raw=temp.getImageData(0,0,w,h);
        for(let i=1;i<raw.data.length;i+=4)raw.data[i]=0;
        temp.putImageData(raw,0,0);
        const test=new Image();test.src=temp.canvas.toDataURL();await test.decode();
        maps.material=test;
      }
      const lighting=new ActorLighting();lighting.update(map,true);lighting.surface=surface;
      return lighting;
    }
    const standard=new ActorLighting();standard.update(map,true);
    const lit=await rig(false),dry=await rig(true);
    const pose=(actor,back,mirror,action='idle',phase=.12)=>({actor,clip:actor.clip(action,back),mirror,phase});
    const street=at(14729,14568),threshold=at(14618.41666,14451.59618);
    const mint=at(14808.22089,14916.19226),apron=at(15167.35966,14532.65656);
    const near=at(14417.00055,14401.06662);
    const places=[
      ['指挥官 / 阴影',near,0,true,false],['指挥官 / 东口',threshold,0,true,false],
      ['指挥官 / 药房',mint,0,true,false],['指挥官 / 转身',mint,0,false,true],
      ['重击者 / 仓库',apron,1,true,false],['重击者 / 仓库',apron,1,false,true]
    ];
    function render(f,p,renderer,light=lamps,age=null,ground=false){
      const surface=renderer.surface;
      if(surface){
        const facing=at(3/Math.sqrt(10),-1/Math.sqrt(10));
        const self={id:'art',...p};
        const sight=new DistrictVision(p,facing,730,60,[...map.walls,map.door]);
        const frame={map,players:[self],selfId:self.id,vision:{range:730,facing}};
        const value={from:p,at:at(p.x+90*facing.x,p.y+90*facing.y),cue:{kind:'fire',actorId:self.id}};
        const effects=age===null?[]:[{value,created:performance.now()-age}];
        surface.begin(frame,light,sight,effects,()=>sight.sees(value.at),()=>emitter);
      }
      const ctx=context(128,112);
      ctx.translate(64,88);renderer.paint(ctx,p,f,1,0,ground);
      return ctx;
    }
    const read=ctx=>ctx.getImageData(0,0,128,112).data;
    function probe(a,b,y0=0,y1=89){
      let count=0,delta=0,hot=0,changed=0,avg=0,white=0,red=0,green=0,blue=0;
      let left=0,right=0,lc=0,rc=0;
      const A=read(a),B=read(b);
      for(let y=y0;y<y1;y++)for(let x=0;x<128;x++){
        const i=(y*128+x)*4;
        if(A[i+3]!==B[i+3])changed++;
        if(A[i+3]<240 || B[i+3]<240)continue;
        const dr=B[i]-A[i],dg=B[i+1]-A[i+1],db=B[i+2]-A[i+2];
        const Y=.25*dr+.625*dg+.125*db;
        const lum=.25*B[i]+.625*B[i+1]+.125*B[i+2];
        count++;delta+=Y;avg+=lum;
        red+=dr;green+=dg;blue+=db;
        if(lum>178)white++;if(Y>25)hot++;
        if(x<64){left+=Y;lc++;}else{right+=Y;rc++;}
      }
      const round=n=>+n.toFixed(2);
      return {count,changed,hot,white,lum:round(avg/count),delta:round(delta/count),
        rgb:[red,green,blue].map(d=>round(d/count)),left:round(left/lc),right:round(right/rc)};
    }
    const sheet=context(1512,914);
    const box=(x,y,w,h,c)=>{sheet.fillStyle=c;sheet.fillRect(x,y,w,h);};
    const txt=(s,x,y,size=15,c='#e5effb',align='left')=>{
      sheet.fillStyle=c;sheet.font='600 '+size+'px system-ui';sheet.textAlign=align;sheet.fillText(s,x,y);
    };
    const mintclr='#82decd',dim='#abc3d9';
    box(0,0,1512,914,'#0a1421');
    txt('LONGNIGHT',22,36,16,mintclr);txt('客户端  /  角色同姿态实测',170,37,23);
    txt('桌面 Chrome   ·   游戏原尺寸与 2× 像素放大',1486,35,15,dim,'right');
    const probes=[];
    places.forEach(([name,p,id,back,mirror],i)=>{
      const f=pose(actors[id],back,mirror);
      const x=20+i%3*494,y=57+Math.floor(i/3)*316;
      box(x,y,484,305,'#17273b');txt(name,x+16,y+25);
      txt(back?'背向':'正向',x+464,y+25,14,dim,'right');
      const a=render(f,p,standard),b=render(f,p,lit),shadow=render(f,p,lit,[]);
      const A=read(shadow),B=read(b);
      const edge=[[],[]];
      for(let y=0;y<88;y++){
        const row=[];
        for(let x=0;x<128;x++){
          const q=(y*128+x)*4;
          if(B[q+3]>=185)row.push(B[q+(p===mint?1:0)]-A[q+(p===mint?1:0)]);
        }
        if(row.length<6)continue;
        edge[0].push(...row.slice(0,3));edge[1].push(...row.slice(-3));
      }
      const edges=edge.map(x=>+(x.reduce((a,b)=>a+b,0)/x.length).toFixed(3));
      probes.push({name,p,id:ids[id],back,mirror,source:sampleLight(lamps,p),edgeGain:edges,
        vsCanvas:probe(a,b),vsAmbient:probe(shadow,b)});
      for(const [i,r] of [standard,lit].entries()){
        const ctx=render(f,p,r,lamps,null,true);
        const l=x+12+i*230;
        sheet.drawImage(ctx.canvas,12,0,104,108,l+10,y+35,208,216);
        sheet.drawImage(ctx.canvas,10,0,108,104,l+121,y+188,108,104);
        txt(i?'WebGL2':'Canvas 2D',l+11,y+279,15,i?mintclr:dim);
      }
    });
    const flash=pose(actors[0],false,true,'fire',.06);
    const off=render(flash,street,lit),peak=render(flash,street,lit,lamps,0);
    const decay=render(flash,street,lit,lamps,60),end=render(flash,street,lit,lamps,115);
    const dryOff=render(flash,street,dry),dryOn=render(flash,street,dry,lamps,0);
    const zones={upper:[0,50],legs:[50,89]};
    const flashStudy={};
    for(const [name,[a,b]] of Object.entries(zones)){
      flashStudy[name]={normal:probe(off,peak,a,b),noSpecular:probe(dryOff,dryOn,a,b),decay:probe(off,decay,a,b),at115ms:probe(off,end,a,b)};
    }
    box(20,693,1472,185,'#152339');
    txt('短闪检查',39,727,18);txt('固定姿态  /  东口',39,753,14,dim);
    txt('独立调用客户端模块',39,824,14,dim);txt('未叠加战场特效',39,846,14,dim);
    [['无短闪',off],['峰值',peak],['仅去掉高光通道',dryOn],['60 ms',decay],['115 ms',end]].forEach(([note,ctx],j)=>{
      const x=330+j*248;
      sheet.drawImage(ctx.canvas,0,0,128,112,x-64,709,128,112);txt(note,x,850,15,j===1?'#ffd399':dim,'center');
    });
    txt('固定姿态比较使用当前 ActorLighting 和 SurfaceLight。脚下只显示角色投影与反射层，场景接触影、墙门与视野另见实机。',22,901,14,dim);
    return {sheet:sheet.canvas.toDataURL(),probes,flashStudy};
  });
  const {sheet,probes,flashStudy}=images;
  console.log('runtime',probes.map(k=>[k.name,k.vsAmbient.left,k.vsAmbient.right,k.vsCanvas.delta,k.vsCanvas.changed]),flashStudy);
  write('runtime-final.png',Buffer.from(sheet.split(',')[1],'base64'));
  write('runtime-final.json',JSON.stringify({chrome:browser.version(),errors,warnings,served,probes,flashStudy},null,2)+'\n');
  assert.equal(errors.length,0);
  const index=JSON.parse(readFileSync(new URL('index.json',home)));
  for(const a of Object.values(index.actors))for(const m of [a.normal,a.material])
    assert.equal(served['/art/v4/lighting-lab/actors/'+m.file],m.sha256);
}finally{await browser.close();}
