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
  await raf(3);
  await page.mouse.move(1136,490);
  await page.mouse.down({button:'right'});await raf(5);await page.mouse.up({button:'right'});await raf(3);
  await page.evaluate(()=>{
    const c=document.querySelector('#scene');let press=null,frames=[];
    const snap=(stamp)=>{
      const d=document.createElement('canvas');d.width=260;d.height=170;
      const m=d.getContext('2d',{willReadFrequently:true});
      m.drawImage(c,714,258,260,170,0,0,260,170);
      frames.push({d,stamp});
    };
    snap(-1);
    window.qaprobe=new Promise(done=>{
      c.addEventListener('pointerdown',()=>{
        press=performance.now();
        function go(){
          const t=performance.now()-press;
          snap(Math.round(t));
          if(t<1440 && frames.length<105)requestAnimationFrame(go);
          else done(frames.map(({d,stamp})=>({stamp,image:d.toDataURL()})));
        }
        requestAnimationFrame(go);
      },{once:true});
    });
  });
  await page.mouse.down();
  const reels=await page.evaluate(()=>Promise.race([window.qaprobe,new Promise((_,bad)=>setTimeout(()=>bad(Error('input timeout')),4200))]));
  await page.mouse.up();
  const {PNG}=createRequire(import.meta.url)('pngjs');
  const pics=reels.map(({image})=>PNG.sync.read(Buffer.from(image.split(',')[1],'base64')));
  const stats=reels.map(({stamp},i)=>{
    const a=pics[0].data,b=pics[i].data;
    let body=0,pool=0,big=0;
    for(let y=0;y<170;y++)for(let x=0;x<260;x++){
      const j=(y*260+x)*4;
      const q=b[j]-a[j];
      if(x>=70&&x<125&&y>=46&&y<110&&q>12)body++;
      if(x>=140&&x<175&&y>=125&&y<151&&q>12)pool++;
      if(b[j]>225&&b[j+1]>139&&x>112&&y>36)big++;
    }
    return [i,stamp,body,pool,big];
  });
  console.log(stats.slice(0,18),stats.length,'max',stats.slice().sort((a,b)=>b[3]-a[3])[0]);
  const chosen=stats.slice(0,16);
  const out=new PNG({width:1040,height:Math.ceil(chosen.length/4)*170});
  chosen.forEach(([i],n)=>PNG.bitblt(pics[i],out,0,0,260,170,260*(n%4),Math.floor(n/4)*170));
  write('burst-final.png',PNG.sync.write(out));write('burst-final.json',JSON.stringify({served,errors,warnings,columns:['frame','ms','bodyRedGain','groundRedGain','bright'],stats,pages:chosen.map(k=>k[0])},null,2)+'\n');
}finally{await browser.close()}
