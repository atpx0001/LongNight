// Run against the team's local desktop demo. Use only actual keyboard,
// pointer and L toggles. Never inject settings or call a renderer directly.
import {encode,decode} from '../../tools/rgb.mjs';
import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';


const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const menu=process.argv.includes('--menu'),movie=process.argv.includes('--room');
const recording='../../../../client/evidence/district-light-20261215/room-741233/741233-commander-10s.mp4';
const url='http://127.0.0.1:'+Number(process.env.LN_QA_PORT||18104)+(menu?'/':'/?demo=1');
const chrome=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const index=JSON.parse(readFileSync(resolve(base,'index.json')));
const paths=Object.values(index.textures).flatMap(t=>[t.normal,t.material,...(t.albedo.startsWith('../')?[]:[t.albedo])]);
const proof=resolve(base,'proof/full');
mkdirSync(proof,{recursive:true});
const profile=mkdtempSync(resolve(base,'.desktop-'));
const child=spawn(chrome,['--headless=new','--disable-background-networking','--disable-sync',
  '--disable-component-update','--disable-extensions','--no-first-run','--no-default-browser-check','--hide-scrollbars',
  '--force-color-profile=srgb','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
  {stdio:['ignore','ignore','ignore','pipe','pipe']});
const closed=new Promise(done=>child.once('exit',done));
const responses=new Map(),native=new Set(),spine=new Set(),errors=[];
let seq=0, sessionId,from='';
function send(method,params={},session=sessionId){
  return new Promise((accept,reject)=>{
    const id=++seq;
    const alarm=setTimeout(()=>{responses.delete(id);reject(Error(method+' timeout'))},20000);
    responses.set(id,m=>{clearTimeout(alarm);if(m.error)reject(Error(m.error.message));else accept(m.result)});
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId:session??undefined})+'\0');
  });
}
child.stdio[4].setEncoding('utf8');
child.stdio[4].on('data',chunk=>{
  const messages=(from+chunk).split('\0');from=messages.pop();
  for(const s of messages){
    const m=JSON.parse(s);
    if(m.id){responses.get(m.id)?.(m);responses.delete(m.id);continue}

    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
    if(m.method==='Network.responseReceived'){
      const {response}=m.params;
      const {pathname}=new URL(response.url);
      if(response.status>=400)errors.push([pathname,response.status]);
      if(response.status!==200)continue;
      const match=pathname.match(/\/art\/v4\/environment\/lighting-lab\/([a-z-]+\.png)$/);
      if(match)native.add(match[1]);
      const art=pathname.match(/\/art\/v4\/lighting-lab\/actors\/([a-z_-]+\.png)$/);
      if(art)spine.add(art[1]);
    }
  }
});
const dimensions=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
const mode=async()=> (await send('Runtime.evaluate',{expression:"document.querySelector('#scene')?.dataset.lighting",returnByValue:true})).result.value;
const hud=async()=> (await send('Runtime.evaluate',{expression:'document.body.innerText',returnByValue:true})).result.value;
const take=async(clip)=>Buffer.from((await send('Page.captureScreenshot',{format:'png',fromSurface:true,clip})).data,'base64');
try{
  const version=await send('Browser.getVersion');
  const t=(await send('Target.getTargets')).targetInfos.find(t=>t.type==='page');
  sessionId=(await send('Target.attachToTarget',{targetId:t.targetId,flatten:true})).sessionId;
  await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
  const status={version:version.product,url,report:[],errors,bytes:index.totals.bytes};
  const info=await send('SystemInfo.getInfo',{},null);
  status.renderer=info.gpu?.auxAttributes?.glRenderer;
  const shots={};
  async function start(){
    await dimensions(1624,750);
    await send('Page.navigate',{url});
    for(let i=0;i<120;i++){
      await delay(110);
      const label=await hud();
      if(await mode()==='webgl2'&&(menu?label.includes('图鉴'):label.includes('换职业'))&&paths.every(p=>native.has(p))&&spine.size===20)break;
    }
    assert(paths.every(p=>native.has(p)),JSON.stringify([paths.filter(p=>!native.has(p)),errors]));
    assert.equal(spine.size,20);await delay(380);
    assert.equal(await mode(),'webgl2');
  }
  async function key(keys,ms){
    const set=async type=>{for(const c of keys)await send('Input.dispatchKeyEvent',{type,key:c.toLowerCase(),code:'Key'+c,windowsVirtualKeyCode:c.charCodeAt(0)})};
    await set('keyDown');await delay(ms);await set('keyUp');await delay(180);
    status.report.push([keys,ms]);
  }
  async function pair(name,x,y,sx,sy,w=480,h=344){
    const pointer=down=>send('Input.dispatchMouseEvent',{type:down?'mousePressed':'mouseReleased',
      x,y,button:'right',buttons:down?2:0,clickCount:1});
    if(x)await pointer(true);
    const clip={x:sx,y:sy,width:w,height:h,scale:1};
    const data=[];
    for(const id of ['webgl2','canvas']){
      await delay(250);assert.equal(await mode(),id);
      const snap=await take(clip);
      const path=resolve(profile,name+'-'+data.length+'.png');
      writeFileSync(path,snap);
      const shot=decode(path);assert.equal(shot.w,w);assert.equal(shot.h,h);data.push(shot.rgb);
      await key('L',45);
    }
    if(x)await pointer(false);
    assert.equal(await mode(),'webgl2');
    const stride=w*2+4,plate=Buffer.alloc(3*stride*h,12);
    for(let i=0;i<h;i++)for(let c=0;c<2;c++){
      const a=i*w*3;
      data[1-c].copy(plate,(i*stride+c*(w+4))*3,a,a+w*3);
    }
    shots[name]=encode(stride,h,plate);
    status.report.push({name,clip,look:x?[x,y]:null});
    console.log(name,w,h);
  }
  if(movie) {
    // This branch only plays the team's local recording. Chrome decodes the
    // original video, and takes 1:1 crops at the times below.
    const file=pathToFileURL(resolve(base,recording)).href;
    await dimensions(1624,750);
    await send('Page.navigate',{url:file});
    const player=async expression=>(await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})).result.value;
    for(let i=0;i<80;i++){
      await delay(80);
      if(await player("document.querySelector('video')?.readyState>=2"))break;
    }
    const media=await player("(()=>{ const v=document.querySelector('video');v.pause();v.controls=false;return [v.videoWidth,v.videoHeight,v.duration] })()");
    assert.deepEqual(media,[1624,750,10]);
    const w=458,h=302,stride=2*w+4;
    const pixels=Buffer.alloc(3*stride*(3*h+8),13);
    const frames=[.32,1.84,2.31,4.17,6.37,8.28];
    for(const [k,t] of frames.entries()){
      const current=await player("new Promise(done=>{const v=document.querySelector('video');v.onseeked=()=>done(v.currentTime);v.currentTime="+t+"})");
      assert(Math.abs(current-t)<.016);
      await delay(125);
      const clip={x:578,y:178,width:w,height:h,scale:1};
      const path=resolve(profile,'frame.png');
      writeFileSync(path,await take(clip));
      const shot=decode(path);assert.equal(shot.w,w);assert.equal(shot.h,h);
      const sx=(k%2)*(w+4),sy=Math.floor(k/2)*(h+4);
      for(let y=0;y<h;y++)shot.rgb.copy(pixels,3*((sy+y)*stride+sx),3*y*w,3*(y+1)*w);
      status.report.push({time:current,clip});
    }
    status.url=recording;status.media=media;
    shots['room-741233']=encode(stride,3*h+8,pixels);
  } else {
  await start();
  status.captions=['Canvas 2D','WebGL2'];
  if (menu) {
    const box=async selector=>(await send('Runtime.evaluate',{expression:
      'document.querySelector('+JSON.stringify(selector)+')?.getBoundingClientRect().toJSON()',returnByValue:true})).result.value;
    async function click(selector){
      const r=await box(selector);assert(r&&r.width>0&&r.height>0,selector);
      const x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
      for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',
        {type,x,y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
      await delay(460);
    }
    await pair('cover',null,null,639,175,715,541);
    await click('#guide-button');
    await click('#guide-play');
    const r=await box('#guide-motion');assert(r?.width>0);
    const x=Math.round(r.x),y=Math.round(r.y);
    await pair('guide',null,null,x,y-41,Math.round(r.width+95),Math.round(r.height+101));
    await click('#guide-roster button:nth-child(9)');
    await pair('guide-infected',null,null,x,y-41,Math.round(r.width+95),Math.round(r.height+101));
  } else {
  await pair('street',null,null,745,178,628,433);
  await pair('pharmacy-front',500,461,378,230,462,457);
  await key('D',655); await key('SD',960);
  await pair('docks',816,226,560,34,586,438);
  await start(); await key('A',3250);
  await pair('shop',846,208,657,7,560,426);
  await dimensions(844,390); await delay(200);
  await pair('shop-844',440,111,288,0,312,254);
  await start();await key('A',933);await key('WA',2235);await key('W',1252);
  await pair('north',838,246,555,0,661,465);
  await start();await key('W',701);await key('WA',105);
  await pair('bay',683,212,497,46,529,400);
  await key('WA',992);
  await pair('shutter',683,344,568,156,425,345);
  await start();await key('S',301);await key('SA',1268);
  await pair('pharmacy',635,231,494,75,532,447);
  await dimensions(844,390);await delay(200);
  await pair('pharmacy-844',330,120,256,30,290,248);
  if (!process.argv.includes('--short')) {
    await start();
    // Normal inputs only. Walk several thousand world units down the
    // arterial road and approach the eastern depot from the south.
    await key('SD',23000);await key('D',2500);await key('SD',2780);
    await pair('outer-east',884,185,480,0,754,508);
  }
  }
  }
  status.environment=[...native].sort();
  status.actors=[...spine].sort();
  assert.deepEqual(errors,[]);
  for(const [key,buf] of Object.entries(shots))writeFileSync(resolve(proof,key+'.png'),buf);
  writeFileSync(resolve(proof,movie?'room.json':menu?'menu.json':'desktop.json'),JSON.stringify(status,null,2)+'\n');
  console.log(status.version,status.renderer,status.bytes,status.environment.length,status.actors.length,status.errors);
}finally{
  child.kill('SIGTERM');
  await Promise.race([closed,delay(1450)]);
  rmSync(profile,{recursive:true,force:true,maxRetries:3});
}
