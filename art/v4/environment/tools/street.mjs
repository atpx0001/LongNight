// Test the running local demo using only visible UI, normal E key and right mouse.
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
const base=resolve(dirname(fileURLToPath(import.meta.url)),'..'), proof=resolve(base,'proof');
const url='http://127.0.0.1:8084/?demo=1', chrome=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const rain=JSON.parse(readFileSync(resolve(base,'source/rain.json'),'utf8'));
const wall=JSON.parse(readFileSync(resolve(base,'source/rects.json'),'utf8'));
const paths=Object.keys({...rain.materials,...rain.decals,...wall}).map(id=>id+'.png');
const profile=mkdtempSync(resolve(base,'.junction-'));
const child=spawn(chrome,['--headless=new','--disable-gpu','--disable-background-networking','--disable-sync',
  '--disable-component-update','--disable-extensions','--no-first-run','--no-default-browser-check','--hide-scrollbars',
  '--force-color-profile=srgb','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
  {stdio:['ignore','ignore','ignore','pipe','pipe']});
const closed=new Promise(done=>child.once('exit',done));
const responses=new Map(),native=new Set(),sprites=new Set(),output={},clips=[];
let seq=0, sessionId,from='';
function send(method,params={},session=sessionId){
  return new Promise((accept,reject)=>{
    const id=++seq;
    const alarm=setTimeout(()=>{responses.delete(id);reject(Error(method+' timeout'))},9000);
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
    if(m.method==='Network.responseReceived'){
      const {response}=m.params;
      const match=response.url.match(/\/art\/v4\/environment\/([a-z-]+\.png)$/);
      if(match && response.status===200)native.add(match[1]);
      const idle=response.url.match(/\/art\/v4\/sprites\/anim\/([a-z_]+)-idle\.png$/);
      if(idle && response.status===200)sprites.add(idle[1]);
    }
  }
});
const roles=['指挥官','突击手','狙击手','火力手','医疗兵','工程兵'];
const dimensions=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
const hud=async()=> (await send('Runtime.evaluate',{expression:'document.body.innerText',returnByValue:true})).result.value;
const take=async(clip)=>Buffer.from((await send('Page.captureScreenshot',{format:'png',fromSurface:true,clip})).data,'base64');
try{
  const t=(await send('Target.getTargets')).targetInfos.find(t=>t.type==='page');
  sessionId=(await send('Target.attachToTarget',{targetId:t.targetId,flatten:true})).sessionId;
  await send('Page.enable');await send('Network.enable');
  await dimensions(1624,750);
  await send('Page.navigate',{url});
  for(let i=0;i<50;i++){
    await delay(125);
    if((await hud()).includes('换职业') && paths.every(p=>native.has(p)))break;
  }
  assert(paths.every(p=>native.has(p)),JSON.stringify({loaded:[...native]}));
  await delay(450);
  for(let i=0;i<roles.length;i++){
    if(i){
      for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'e',code:'KeyE',windowsVirtualKeyCode:69});
      await delay(220);
    }
    const visible=await hud();assert(visible.includes(roles[i]),visible);
    if(!i)output['junction']=await take();
    clips.push((await take({x:696,y:236,width:232,height:156,scale:1})).toString('base64'));
  }
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'e',code:'KeyE',windowsVirtualKeyCode:69});
  await delay(200);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:575,y:162,button:'right',buttons:2,clickCount:1});
  await delay(250);output['junction-west']=await take();
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:575,y:162,button:'right',buttons:0,clickCount:1});
  await send('Page.reload',{ignoreCache:true});await dimensions(812,375);await delay(1400);
  assert((await hud()).includes('换职业'));output['junction-phone']=await take();
  // Build the scale proof purely from the six unscaled screen crops on a blank tab.
  await send('Page.navigate',{url:'about:blank'});await delay(140);
  const result=await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:
    '('+compose.toString()+')('+JSON.stringify(clips)+','+JSON.stringify(roles)+')'});
  output['junction-roles']=Buffer.from(result.result.value,'base64');
  const audit={url,clientArea:[1624,750],phoneArea:[812,375],input:'E, right mouse',roles,native:[...native].sort(),idleLoaded:[...sprites].sort(),trialOverrides:[]};
  assert.equal(sprites.size,9);
  for(const [name,data] of Object.entries(output))writeFileSync(resolve(proof,name+'.png'),data);
  writeFileSync(resolve(proof,'junction.json'),JSON.stringify(audit,null,2)+'\n');
  console.log(audit);
}finally{
  child.kill('SIGTERM');await Promise.race([closed,delay(1500)]);
  rmSync(profile,{recursive:true,force:true,maxRetries:3});
}
async function compose(frames,labels) {
  const canvas=document.createElement('canvas');canvas.width=760;canvas.height=466;
  const c=canvas.getContext('2d');c.fillStyle='#0e1525';c.fillRect(0,0,760,580);
  c.fillStyle='#6ce0c5';c.font='bold 16px Menlo';c.fillText('LONGNIGHT   /   GARAGE   +   1:1',24,32);
  for(let i=0;i<frames.length;i++){
    const im=new Image();im.src='data:image/png;base64,'+frames[i];await im.decode();
    const x=24+i%3*240,y=80+Math.floor(i/3)*198;
    c.fillStyle='#f6dfc3';c.font='bold 15px "PingFang SC"';c.fillText(labels[i],x,y-10);
    c.drawImage(im,x,y);
  }
  return canvas.toDataURL().split(',')[1];
}
