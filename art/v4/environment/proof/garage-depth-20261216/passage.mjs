// Local demo only. Desktop Chrome in a dedicated private profile; no game
// calls, time overrides, room joins or server changes. Read HUD and receive
// the real game canvas through Chrome screenshots during physical inputs.
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {encode,decode} from '../../tools/rgb.mjs';
import {hash} from '../../lighting-lab/src/surface.mjs';
const dir=dirname(fileURLToPath(import.meta.url)),tmp=mkdtempSync(resolve(dir,'.qa-desktop-'));
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url='http://127.0.0.1:'+Number(process.env.LN_QA_PORT||18104)+'/?demo=1';
const exe=spawn(chrome,['--headless=new','--no-first-run','--disable-background-networking',
  '--disable-sync','--disable-component-update','--disable-extensions','--no-default-browser-check',
  '--hide-scrollbars','--remote-debugging-pipe','--force-color-profile=srgb','--user-data-dir='+tmp,'about:blank'],
  {stdio:['ignore','ignore','ignore','pipe','pipe']});
const done=new Promise(resolve=>exe.once('exit',resolve));
const callbacks=new Map(),errors=[],network=new Map(),seen=new Set();
let id=0,sessionId,tail='';
function send(method,params={},s=sessionId){
  return new Promise((resolve,reject)=>{
    const key=++id;
    const t=setTimeout(()=>{callbacks.delete(key);reject(Error(method+' timed out'))},16000);
    callbacks.set(key,r=>{clearTimeout(t);if(r.error)reject(Error(r.error.message));else resolve(r.result)});
    exe.stdio[3].write(JSON.stringify({id:key,method,params,sessionId:s??undefined})+'\0');
  });
}
exe.stdio[4].setEncoding('utf8');
exe.stdio[4].on('data',data=>{
  const rows=(tail+data).split('\0');tail=rows.pop();
  for(const row of rows){
    const m=JSON.parse(row);
    if(m.id){callbacks.get(m.id)?.(m);callbacks.delete(m.id);continue}
    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
    if(m.method==='Network.responseReceived'){
      const {response,requestId}=m.params;
      const path=new URL(response.url).pathname;
      if(response.status>=400)errors.push([path,response.status]);
      if(response.status!==200)continue;
      seen.add(path);
      if(/^\/art\/v4\/lighting-lab\/actors\/assault-(normal|material)\.png$/.test(path))network.set(path,requestId);
      if(/^\/dist\/(scene|scene-depth|gate-frame|actor-light|spine-actor|surface-shaders)\.js$/.test(path))network.set(path,requestId);
    }
  }
});
const key=(c,down)=>send('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',key:c.toLowerCase(),
  code:'Key'+c,windowsVirtualKeyCode:c.charCodeAt(0)});
const hud=async()=> (await send('Runtime.evaluate',{expression:
  "[document.querySelector('#scene')?.dataset.lighting,document.body.innerText]",returnByValue:true})).result.value;
const clip={x:685,y:247,width:260,height:185,scale:1};
const route=async (steps,times)=>{
  const data=[],images=[],start=performance.now();
  const rel=()=>Math.round(performance.now()-start);
  await Promise.all([
    (async()=>{for(const [t,press,release] of steps){
      await wait(Math.max(0,t-rel()));
      for(const c of press)await key(c,true);
      for(const c of release)await key(c,false);
      data.push({t:rel(),press,release});
    }})(),
    (async()=>{for(const ms of times){
      await wait(Math.max(0,ms-rel()));
      const from=rel();
      const shot=await send('Page.captureScreenshot',{format:'png',fromSurface:true,clip});
      images.push({from,to:rel(),bytes:Buffer.from(shot.data,'base64')});
    }})()
  ]);
  const {width:w,height:h}=clip,W=(w+4)*4-4,H=(h+4)*Math.ceil(images.length/4)-4;
  const raw=Buffer.alloc(3*W*H,11);
  for(let i=0;i<images.length;i++){
    const file=resolve(tmp,'screen.png');
    writeFileSync(file,images[i].bytes);
    const shot=decode(file);
    assert.deepEqual([shot.w,shot.h],[w,h]);
    const x=(i%4)*(w+4),y=Math.floor(i/4)*(h+4);
    for(let j=0;j<h;j++)shot.rgb.copy(raw,3*((y+j)*W+x),3*j*w,3*(j+1)*w);
  }
  return {image:encode(W,H,raw),record:{input:data,frames:images.map(({from,to,bytes})=>[from,to,hash(bytes)])}};
};
try{
  const version=(await send('Browser.getVersion')).product;
  const renderer=(await send('SystemInfo.getInfo')).gpu.auxAttributes.glRenderer;
  const tab=(await send('Target.getTargets')).targetInfos.find(t=>t.type==='page');
  sessionId=(await send('Target.attachToTarget',{targetId:tab.targetId,flatten:true})).sessionId;
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1624,height:750,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url});
  for(let i=0;i<110;i++){
    await wait(120);const [mode,text]=await hud();
    if(mode==='webgl2'&&text.includes('换职业')&&seen.has('/dist/gate-frame.js'))break;
  }
  await wait(450);assert.equal((await hud())[0],'webgl2');
  const scripts={},art={};
  for(const [path,requestId] of network){
    const m=await send('Network.getResponseBody',{requestId});
    const sum=hash(Buffer.from(m.body,m.base64Encoded?'base64':'utf8'));
    const isArt=path.startsWith('/art/');
    assert.equal(sum,hash(readFileSync(resolve(dir,'../../../../../'+(isArt?'.':'client')+path))));
    if(isArt)art[path]=sum;else scripts[path]=sum;
  }
  assert.equal(Object.keys(scripts).length,6);assert.equal(Object.keys(art).length,2);
  await key('E',true);await wait(55);await key('E',false);await wait(275);
  const role=(await hud())[1].includes('突击手');assert(role,'E did not switch to assault');
  if(process.argv.includes('--jamb')){
    // Cross the southern jamb obliquely, turn at rest, then hug the exterior
    // wall. This probes projected ground effects on the camera-near side.
    const jamb=await route([[0,'W',''],[565,'A',''],[710,'','AW'],[940,'SD',''],[1140,'A','D'],[1395,'','AS']],
      [340,482,550,612,682,770,939,1010,1081,1149,1255,1480]);
    const status={url,version,renderer,mode:(await hud())[0],role:'assault',viewport:[1624,750],clip,scripts,art,errors,
      time:'ms from route start, [request, response, SHA256 of captured PNG]',jamb:jamb.record};
    assert.deepEqual(errors,[]);assert.equal(status.mode,'webgl2');
    assert(readFileSync(resolve(dir,'../../../../../client/dist/scene-depth.js'),'utf8').includes('finishFloor'));
    writeFileSync(resolve(dir,'jamb.png'),jamb.image);
    writeFileSync(resolve(dir,'jamb.json'),JSON.stringify(status,null,2)+'\n');
    console.log(version,renderer,status.mode,status.role,jamb.record.input,errors);
  }else if(process.argv.includes('--turn')){
    const view={x:566,y:204,width:492,height:322,scale:1}, shots=[], tags=[];
    const begin=performance.now(), presses=[];
    for(const [t,keys,down] of [[0,'W',true],[675,'A',true],[849,'AW',false]]){
      await wait(Math.max(0,t-(performance.now()-begin)));
      for(const c of keys)await key(c,down);
      presses.push([Math.round(performance.now()-begin),keys,down]);
    }
    await wait(470);
    for(const mode of ['webgl2','canvas']){
      if(mode==='canvas'){await key('L',true);await wait(55);await key('L',false);await wait(450)}
      assert.equal((await hud())[0],mode);
      for(const sign of [-1,1]){
        const x=812+sign*240,y=375+sign*170;
        const point=down=>send('Input.dispatchMouseEvent',{type:down?'mousePressed':'mouseReleased',
          x,y,button:'right',buttons:down?2:0,clickCount:1});
        await point(true);await wait(285);
        const shot=await send('Page.captureScreenshot',{format:'png',fromSurface:true,clip:view});
        await point(false);
        const buf=Buffer.from(shot.data,'base64'),file=resolve(tmp,'turn.png');
        writeFileSync(file,buf);shots.push(decode(file));tags.push({mode,x,y,sha256:hash(buf)});
      }
    }
    const w=view.width,h=view.height,sw=w*2+4,sh=h*2+4,raw=Buffer.alloc(sw*sh*3,11);
    for(let i=0;i<shots.length;i++){
      const x=i%2*(w+4),y=Math.floor(i/2)*(h+4);
      for(let j=0;j<h;j++)shots[i].rgb.copy(raw,3*(sw*(y+j)+x),3*w*j,3*w*(j+1));
    }
    const patches=[
      {name:'garage-floor',box:[-70,-45,18,14],inside:0},
      {name:'street',box:[98,68,12,14],inside:1}
    ];
    for(const patch of patches){
      const [l,t,pw,ph]=patch.box;
      const sums=shots.map(({rgb})=>{
        let channels=0;
        for(let i=0;i<pw;i++)for(let j=0;j<ph;j++){
          const k=3*((375-view.y+t+j)*w+812-view.x+l+i);
          channels+=rgb[k]+rgb[k+1]+rgb[k+2];
        }
        return channels;
      });
      patch.sums=sums;
      patch.fogOverLit=[0,2].map(k=>+(sums[k+1-patch.inside]/sums[k+patch.inside]).toFixed(4));
    }
    const status={url,version,renderer,role:'assault',viewport:[1624,750],view,presses,tags,patches,scripts,art,errors};
    assert.deepEqual(errors,[]);
    writeFileSync(resolve(dir,'turn.png'),encode(sw,sh,raw));
    writeFileSync(resolve(dir,'turn.json'),JSON.stringify(status,null,2)+'\n');
    console.log(version,renderer,presses,patches,errors);
  }else{
  const enter=await route([[0,'W',''],[675,'A',''],[1230,'','AW']],
    [25,325,489,560,628,702,762,827,890,965,1040,1310]);
  await wait(240);
  const exit=await route([[0,'SD',''],[564,'','D'],[1250,'','S']],
    [29,131,204,273,340,410,480,546,615,713,866,1360]);
  const status={url,version,renderer,mode:(await hud())[0],role:'assault',viewport:[1624,750],clip,scripts,art,errors,
    time:'ms from route start, [request, response, SHA256 of captured PNG]',enter:enter.record,exit:exit.record};
  assert.deepEqual(errors,[]);assert.equal(status.mode,'webgl2');
  writeFileSync(resolve(dir,'walk-in.png'),enter.image);
  writeFileSync(resolve(dir,'walk-out.png'),exit.image);
  writeFileSync(resolve(dir,'passage.json'),JSON.stringify(status,null,2)+'\n');
  console.log(version,renderer,status.mode,status.role,enter.record.input,exit.record.input,errors);
  }
}finally{
  exe.kill('SIGTERM');await Promise.race([done,wait(1400)]);
  rmSync(tmp,{recursive:true,force:true,maxRetries:4});
}
