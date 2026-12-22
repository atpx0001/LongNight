// Smoke test the unmodified compiled desktop demo. No server match, URL
// overrides, game-state access, or changes to the browser's default profile.
import {decode} from './rgb.mjs';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';

const base=resolve(dirname(fileURLToPath(import.meta.url)),'..'),proof=resolve(base,'proof/ember');
const root=resolve(base,'../../..');
const level=JSON.parse(readFileSync(resolve(root,'shared/config/maps/garage-district.json'),'utf8'));
const manifest=JSON.parse(readFileSync(resolve(base,'ember/index.json'),'utf8'));
const paths=Object.values(manifest.textures).map(t=>t.file);
const port=Number(process.env.LN_QA_PORT||19384);
const url='http://127.0.0.1:'+port+'/?demo=1';
const chrome=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
assert(readFileSync(resolve(root,'client/dist/scene.js'),'utf8').includes('ember/curbs'),
       'Need client build with the curb layer. The art check never changes client/dist.');
const comparisonOnly=process.argv.includes('--compare');
const vanMode=!comparisonOnly && (process.argv.includes('--van') || paths.includes('repair-van.png'));
if(vanMode)assert(readFileSync(resolve(root,'client/dist/scene.js'),'utf8').includes('ember/repair-van'),
                  'Need the client build with the independent van.');
const server=comparisonOnly?null:spawn(process.execPath,[resolve(root,'client/serve.mjs')],
  {env:{...process.env,HOST:'127.0.0.1',PORT:String(port)},stdio:['ignore','pipe','inherit']});
if(server)await new Promise((ready,fail)=>{
  server.once('exit',code=>fail(Error('local HTTP server stopped '+code)));
  server.stdout.once('data',ready);
});
const profile=mkdtempSync(resolve(base,'.ember-'));
const child=spawn(chrome,['--headless=new','--disable-gpu','--disable-background-networking','--disable-sync',
  '--disable-component-update','--disable-extensions','--no-first-run','--no-default-browser-check','--hide-scrollbars',
  '--force-color-profile=srgb','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
  {stdio:['ignore','ignore','ignore','pipe','pipe']});
const closed=new Promise(done=>child.once('exit',done));
const responses=new Map(),native=new Set(),spine=new Set(),errors=[],output={};
let seq=0, sessionId,from='';
function send(method,params={},session=sessionId){
  return new Promise((accept,reject)=>{
    const id=++seq;
    const alarm=setTimeout(()=>{responses.delete(id);reject(Error(method+' timeout'))},20000);
    responses.set(id,m=>{clearTimeout(alarm);if(m.error)reject(Error(m.error.message));else accept(m.result)});
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId:session})+'\0');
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
      const match=pathname.match(/\/art\/v4\/environment\/ember\/([a-z-]+\.png)$/);
      if(match)native.add(match[1]);
      const art=pathname.match(/\/art\/v4\/spine\/([a-z_]+\.(atlas|png|json))$/);
      if(art)spine.add(art[1]);
    }
  }
});
const dimensions=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
const hud=async()=> (await send('Runtime.evaluate',{expression:'document.body.innerText',returnByValue:true})).result.value;
const take=async(clip)=>Buffer.from((await send('Page.captureScreenshot',{format:'png',fromSurface:true,clip})).data,'base64');
try{
  const version=await send('Browser.getVersion');
  const t=(await send('Target.getTargets')).targetInfos.find(t=>t.type==='page');
  sessionId=(await send('Target.attachToTarget',{targetId:t.targetId,flatten:true})).sessionId;
  await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
  if(!comparisonOnly)await demo(version);
  if(!vanMode)await compare();
}finally{
  server?.kill('SIGTERM');
  child.kill('SIGTERM');
  await Promise.race([closed,delay(1500)]);
  rmSync(profile,{recursive:true,force:true,maxRetries:3});
}
async function demo(version){
  await dimensions(1624,750);
  await send('Page.navigate',{url});

  for(let i=0;i<78;i++){
    await delay(120);
    if((await hud()).includes('换职业')&&paths.every(p=>native.has(p))&&spine.size===27)break;
  }
  assert((await hud()).includes('换职业'),'Desktop demo HUD did not load');
  assert(paths.every(p=>native.has(p)),JSON.stringify({missing:paths.filter(p=>!native.has(p)),errors}));
  assert.equal(spine.size,27,'Waiting for nine complete Spine rigs. Got '+[...spine]);
  await delay(650);
  const log=[];
  async function view(name,x,y){
    const mouse=down=>send('Input.dispatchMouseEvent',{type:down?'mousePressed':'mouseReleased',x,y,
      button:'right',buttons:down?2:0,clickCount:1});
    if(x){await mouse(true);await delay(225)}
    log.push({frame:name,look:x?[x,y]:null});
    output[name]=await take();
    if(x)await mouse(false);
  }
  async function move(keys,ms){
    const setKeys=async type=>{
      for(const k of keys)await send('Input.dispatchKeyEvent',{type,key:k.toLowerCase(),code:'Key'+k,windowsVirtualKeyCode:k.charCodeAt(0)});
    };
    log.push({keys,ms});
    await setKeys('keyDown');await delay(ms);await setKeys('keyUp');await delay(140);
  }
  if(vanMode){
    const {reviewVan}=await import('./ember-van-review.mjs');
    return reviewVan({base,profile,dimensions,level,version,send,move,view,take,delay,hud,native,spine,errors,output,log,locate,contrast});
  }
  await view('east');
  await view('west',575,162);
  await view('pharmacy',495,552);
  await move('W',650);
  await view('threshold',687,236);
  await move('WA',805);
  await view('garage',877,112);
  await move('S',355);
  await view('workshop',882,164);
  await move('W',355);
  await move('SD',1220);
  await view('street',1055,510);
  await move('S',1020);
  await view('dispensary',465,423);
  assert.deepEqual(errors,[]);
  const report={chrome:version.product,entry:'/?demo=1',clientArea:[1624,750],environment:[...native].sort(),
    spine:[...spine].sort(),errors,log};
  for(const [file,data] of Object.entries(output)){
    assert.equal(data.readUInt32BE(16),1624);
    assert.equal(data.readUInt32BE(20),750);
    writeFileSync(resolve(proof,file+'.png'),data);
  }
  const audit=auditFrames();
  report.visualChecks=audit;
  for(const fog of Object.values(audit.fog))assert(Math.abs(fog.medianRatio-.5)<.025 && fog.within3>.82);
  const {garage,street}=audit.crossings;
  assert(garage.estimatedWorld[0]<level.garage.x+level.garage.width-38,'Did not enter the garage');
  assert(street.estimatedWorld[0]>level.garage.x+level.garage.width+18,'Did not return to the street');
  writeFileSync(resolve(proof,'desktop.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(audit,null,2));
}

// Estimate the camera shift by matching a static rooftop, independent of
// the application state. These are approximations from the rendered pixels.
function locate(start,im){
  const taps=[];
  for(let j=346;j<394;j+=3)for(let i=512;i<561;i+=3)taps.push(3*(i+j*1624)+1);
  let closest=Infinity,X,Y;
  for(let dy=-160;dy<(vanMode?347:270);dy++)for(let dx=-275;dx<225;dx++){
    const delta=(dy*1624+dx)*3;
    let err=0;
    for(const k of taps){
      const a=start[k],b=im[k+delta];
      err+=vanMode?Math.min(Math.abs(a-b),Math.abs(2*a-b),Math.abs(a-2*b)):Math.abs(a-b);
      if(err>=closest)break;
    }
    if(err<closest){closest=err;X=dx;Y=dy}
  }
  const g=level.garage;
  return {screenOffset:[X,Y],meanGreenError:+(closest/taps.length).toFixed(2),
    estimatedWorld:[Math.round(g.x+g.width+65-Y-X*Math.SQRT1_2),Math.round(g.y+g.height-28-Y+X*Math.SQRT1_2)]};
}
// The same static pixels are in the lit sector in one frame and out of
// sight in another. Use a median to limit the impact of brief raindrops.
function contrast(bright,shade,rect){
  const [x,y,w,h]=rect,values=[];
  let matches=0;
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
    const k=(j*1624+i)*3;
    const a=bright[k]+bright[k+1]+bright[k+2],b=shade[k]+shade[k+1]+shade[k+2];
    if(a<=15)continue;
    if(Math.abs(b-.5*a)<=3)matches++;
    values.push(b/a);
  }
  values.sort((a,b)=>a-b);
  return {rect,count:values.length,medianRatio:+values[values.length>>1].toFixed(4),within3:+(matches/values.length).toFixed(4)};
}
function auditFrames(){
  const rgb=id=>decode(resolve(proof,id+'.png')).rgb;
  const east=rgb('east'),west=rgb('west'),pharmacy=rgb('pharmacy');
  const fog={
    pharmacyRoof:contrast(pharmacy,east,[450,367,54,42]),
    pharmacyCurb:contrast(pharmacy,east,[636,549,32,25]),
    mintReflection:contrast(pharmacy,east,[599,607,51,54]),
    storeSide:contrast(west,east,[143,175,61,40]),
    warehouseDoor:contrast(east,west,[1131,387,68,45]),
    warehouseRoof:contrast(east,west,[1226,208,51,40]),
    crossing:contrast(east,west,[1000,506,48,50]),
  };
  const crossings=Object.fromEntries(['threshold','garage','street'].map(view=>[view,locate(east,rgb(view))]));
  return {fog,crossings};
}

// Layout only. Copy whole RGB regions of the two actual screenshots, with
// registered camera shifts. No in-game pixels are painted over or retouched.
async function compare(){
  const reference=decode(resolve(proof,'east.png')).rgb;
  const frames=['garage-before','garage'].map(name=>{
    const path=resolve(proof,name+'.png');
    const match=locate(reference,decode(path).rgb);
    assert(match.meanGreenError<10,'Cannot register '+name);
    return [match.screenOffset,readFileSync(path).toString('base64')];
  });
  await send('Page.navigate',{url:'about:blank'});
  await delay(150);
  const result=await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,
    expression:'('+layout.toString()+')('+JSON.stringify(frames)+')'});
  assert(result.result.value,result.exceptionDetails?.exception?.description);
  writeFileSync(resolve(proof,'garage-compare.png'),Buffer.from(result.result.value,'base64'));
  console.log('garage-compare.png',frames.map(f=>f[0]));
}
async function layout(frames){
  const c=document.createElement('canvas');
  c.width=1256;c.height=952;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#0b1422';ctx.fillRect(0,0,c.width,c.height);
  ctx.imageSmoothingEnabled=false;
  for(const [i,[[dx,dy],image]] of frames.entries()){
    const im=new Image();im.src='data:image/png;base64,'+image;await im.decode();
    const X=20+i*616,color=i?'#ffc177':'#a7c1d5';
    ctx.fillStyle=color;ctx.fillRect(X,21,4,21);
    ctx.font='bold 20px "PingFang SC", sans-serif';ctx.textAlign='left';
    ctx.fillText(i?'调整后':'调整前',X+16,39);
    ctx.font='15px "PingFang SC", sans-serif';ctx.fillStyle='#b6c7de';ctx.textAlign='right';
    ctx.fillText('车库内    /    桌面 Chrome    1×',X+600,38);
    ctx.drawImage(im,412+dx,-96+dy,600,482,X,58,600,482);
    ctx.textAlign='left';ctx.fillStyle=color;ctx.font='bold 16px "PingFang SC", sans-serif';
    ctx.fillText('北墙维修工位    /    2×',X,574);
    ctx.drawImage(im,646+dx,-36+dy,300,170,X,590,600,340);
  }
  return c.toDataURL().split(',')[1];
}
