// Desktop input only. Read the rendered canvas at 1:1; do not change the scene.
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url), {chromium}=require('playwright'), sharp=require('sharp');
const base=process.env.LONGNIGHT_URL || 'http://127.0.0.1:8084/';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local demo only');
const save=(name,bytes)=>writeFileSync(new URL('../proof/ember-light-route.'+name,import.meta.url),bytes);
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const seen=new Set(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{
    const path=new URL(r.url()).pathname;
    if(!r.ok())errors.push(path+' '+r.status());
    if(path.includes('/v4/spine/'))seen.add(path);
  });
  await page.goto(base+'?demo=1',{waitUntil:'networkidle'});
  for(let i=0;i<75 && seen.size<27 && !errors.length;i++)await page.waitForTimeout(120);
  await page.waitForTimeout(540);
  assert.equal(seen.size,27,JSON.stringify({seen:seen.size,errors,hud:(await page.locator('body').innerText()).slice(0,220)}));
  const clip=[576,204,472,244], duration=7850;
  const begin=performance.now(),log=[];
  const mark=(data)=>log.push({at:Math.round(performance.now()-begin),...data});
  const recording=page.evaluate(async({duration,clip})=>{
    const src=document.querySelector('canvas#scene');
    if(src.width!==1624 || src.height!==750)throw Error('Unexpected desktop canvas size');
    const c=document.createElement('canvas');c.width=clip[2];c.height=clip[3];
    const ctx=c.getContext('2d');
    const frames=[],start=performance.now();let next=0;
    while(performance.now()-start<duration){
      await new Promise(ok=>requestAnimationFrame(ok));
      const t=Math.round(performance.now()-start);
      if(t<next)continue;
      ctx.drawImage(src,...clip,0,0,c.width,c.height);
      frames.push([t,c.toDataURL('image/png')]);
      next+=1000/12;
    }
    return frames;
  },{duration,clip});
  async function look(x,y,ms) {
    mark({look:[x,y],ms});
    await page.mouse.move(x,y);
    await page.mouse.down({button:'right'});await page.waitForTimeout(ms);await page.mouse.up({button:'right'});
  }
  async function walk(keys,ms){
    mark({keys,ms});
    for(const k of keys)await page.keyboard.down('Key'+k);
    await page.waitForTimeout(ms);
    for(const k of keys)await page.keyboard.up('Key'+k);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(200);
  await look(566,155,270);
  await walk('W',665); await walk('WA',632); await look(864,165,400);
  await look(1080,532,244); await walk('SD',1130);
  await walk('SA',1840); await look(480,264,550);
  await look(1130,234,415); await look(480,264,330);await walk('WD',460);
  const frames=await recording;
  assert.deepEqual(errors,[]);
  const times=frames.map(f=>f[0]);
  const delay=times.map((t,i)=>Math.max(8,(times[i+1]??(t+90))-t));
  const {PNG}=require('pngjs');
  const pixels=Buffer.concat(frames.map(f=>PNG.sync.read(Buffer.from(f[1].split(',')[1],'base64')).data));
  const webp=await sharp(pixels,{raw:{width:clip[2],height:clip[3]*frames.length,pageHeight:clip[3],channels:4}})
    .webp({quality:90,effort:2,loop:0,delay,smartSubsample:true}).toBuffer();
  const meta=await sharp(webp,{animated:true}).metadata();
  const report={chrome:browser.version(),url:'?demo=1',clip,seen:seen.size,errors,log,times,pages:meta.pages};
  save('webp',webp);save('json',JSON.stringify(report,null,2)+'\n');
  console.log({log,pages:meta.pages,total:times.at(-1),maxGap:Math.max(...delay),bytes:webp.length});
} finally {await browser.close();}
