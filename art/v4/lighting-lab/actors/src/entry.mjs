// Desktop-only, local read-only QA. Uses the built game unchanged.
// First section navigates real entry screens, second samples the same client
// modules at fixed pose / time to isolate normal response from motion.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {cuts} from './cover-shapes.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),sharp=require('sharp');
const base=process.env.LONGNIGHT_URL||'http://127.0.0.1:18104/';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const home=new URL('../',import.meta.url),index=JSON.parse(readFileSync(new URL('index.json',home)));
const save=(name,b)=>writeFileSync(new URL('proof/'+name,home),b);
const decode=s=>Buffer.from(s.split(',')[1],'base64');
const hash=b=>createHash('sha256').update(b).digest('hex');
const rig=readFileSync(new URL('../../../../client/src/cover-rig.ts',home),'utf8');
for(const [name,poly] of Object.entries(cuts)){
  const p=rig.match(new RegExp('const '+name+' = cut\\(([0-9,\\s]+)\\);'));
  assert(p,name);assert.deepEqual(p[1].split(',').map(Number),poly,name);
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
  const frames=count=>page.evaluate(count=>new Promise(ok=>{
    function tick(){if(--count<=0)ok();else requestAnimationFrame(tick);}tick();
  }),count);
  const getCanvas=sel=>page.locator(sel).evaluate(c=>c.toDataURL());
  const mode=()=>page.locator('#scene').getAttribute('data-lighting');
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>['webgl2','partial','fallback'].includes(document.getElementById('scene').dataset.lighting));
  const initial=await mode();console.log('entry',initial);
  assert.equal(initial,'webgl2');
  await frames(4);
  if(!process.argv.includes('--guide-only'))save('entry-webgl.png',await page.screenshot());
  const cover=await page.evaluate(async()=>{
    const {activeSurface}=await import('./dist/lighting.js');
    const {litCoverCrew}=await import('./dist/cover-rig.js');
    const pair=activeSurface.cover(document.getElementById('cover-art')),draw=litCoverCrew(pair);
    const layer=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true});};
    const d=layer(1676,808),results=[];
    const tag=(str,x,y,clr='#d5e8fb',f=15)=>{d.fillStyle=clr;d.font='600 '+f+'px system-ui';d.fillText(str,x,y);};
    d.fillStyle='#0b1628';d.fillRect(0,0,d.canvas.width,d.canvas.height);
    tag('LONGNIGHT    /    动态封面',20,31,'#8ddfcd',19);tag('固定动作相位    ·    左低灯，右峰值    ·    画面原像素，未叠加天气与界面',790,30);
    const samples=[[.05,46],[2.48,422]];
    const check=(a,b,x,y,w,h)=>{
      const A=a.getImageData(x,y,w,h).data,B=b.getImageData(x,y,w,h).data;
      let changed=0,meanDelta=0,clip=0;
      for(let i=0;i<A.length;i+=4){
        const delta=(B[i]-A[i])*.25+(B[i+1]-A[i+1])*.625+(B[i+2]-A[i+2])*.125;
        meanDelta+=delta;
        if(Math.abs(delta)>=2)changed++;
        if(Math.min(B[i],B[i+1],B[i+2])>=250)clip++;
      }
      return {meanDelta:+(meanDelta/(w*h)).toFixed(3),above2:changed,white:clip,area:w*h};
    };
    for(const [t,y] of samples){
      const [off,on]=[0,1].map(v=>{
        const a=layer(1846,852);a.drawImage(pair[v],0,0);draw(a,t,v);
        const x=12+v*832;d.drawImage(a.canvas,754,339,820,348,x,y,820,348);
        tag(t.toFixed(2)+' s    /    '+(v?'警示灯亮':'警示灯暗'),x+4,y+368,v?'#ffc383':'#91b8df');
        return a;
      });
      results.push({t,medic:check(off,on,854,516,35,42),engineer:check(off,on,1038,488,135,80),
        scarf:check(off,on,1379,429,64,25),cheek:check(off,on,1430,394,24,29),
        arm:check(off,on,1344,478,36,57),radio:check(off,on,1466,415,81,105)});
    }
    const edgeTests=[];
    // Draw only moving layers over transparency. At fixed t the geometry
    // should be independent of beacon intensity, including a half-blend.
    const p=layer(864,444);p.translate(-714,-302);
    for(const t of [.05,1.32,2.48,4.66,6.7,8.51]){
      const alpha=[0,.5,1].map(v=>{
        p.clearRect(714,302,864,444);draw(p,t,v);
        return p.getImageData(0,0,864,444).data;
      });
      let max=0,drift=0,changes=0,covered=0;
      for(let i=3;i<alpha[0].length;i+=4){
        const a=alpha[0][i],b=alpha[1][i],c=alpha[2][i];
        if(a||b||c)covered++;
        if(a!==c)changes++;
        const d=Math.abs((a+c)*.5-b);
        if(d>1)drift++;
        max=Math.max(max,d);
      }
      edgeTests.push({t,covered,changes,drift,max});
    }
    return {results,edgeTests,image:d.canvas.toDataURL()};
  });
  if(!process.argv.includes('--guide-only'))save('cover-pair.png',decode(cover.image));console.log('cover',JSON.stringify(cover.results));
  await page.locator('#guide-button').click();
  await page.locator('#guide-roster button').first().waitFor();
  assert.equal(await page.locator('#guide-roster button').count(),9);
  await page.locator('#guide-play').click();
  const thumbs=[],roster=[];
  for(let i=0;i<9;i++){
    await page.locator('#guide-roster button').nth(i).click();
    await page.locator('#guide-motion').waitFor({state:'visible'});
    await frames(4);
    const first=decode(await getCanvas('#guide-motion'));await frames(6);
    const second=decode(await getCanvas('#guide-motion'));
    const name=await page.locator('#guide-name').textContent();
    const raw=await sharp(second).raw().ensureAlpha().toBuffer();
    let covered=0,bright=0;
    for(let k=0;k<raw.length;k+=4)if(raw[k+3]>220){covered++;if(Math.min(raw[k],raw[k+1],raw[k+2])>=250)bright++;}
    assert(covered>100&&hash(first)!==hash(second),name);
    roster.push({name,covered,white:bright,first:hash(first),second:hash(second)});
    thumbs.push({input:second,left:i%3*256,top:(i/3|0)*208});
    if(i===3)save('guide-final.png',await page.screenshot());
  }
  save('guide-nine-final.png',await sharp({create:{width:768,height:624,channels:3,background:'#142638'}}).composite(thumbs).png().toBuffer());
  if(!process.argv.includes('--guide-only')){
  await page.locator('#guide-close').click();
  await page.locator('#demo-button').click();
  await page.locator('#menu').waitFor({state:'hidden'});
  await frames(16);
  save('field-webgl.png',decode(await getCanvas('#scene')));
  const swap=async expected=>{
    await page.keyboard.press('l');await page.waitForFunction(m=>document.getElementById('scene').dataset.lighting===m,expected);
    await frames(4);
  };
  await swap('canvas');save('field-canvas.png',decode(await getCanvas('#scene')));
  await swap('webgl2');
  }
  console.log('roster',roster.map(t=>t.name).join('/'));
  await Promise.all(responses);
  for(const a of [...Object.values(index.actors),index.cover])for(const t of [a.normal,a.material])
    assert.equal(served['/art/v4/lighting-lab/actors/'+t.file],t.sha256,t.file);
  const entry={url:base,chrome:browser.version(),initial,cover:cover.results,edges:cover.edgeTests,roster,served,errors,failed};
  save('entry-final.json',JSON.stringify(entry,null,2)+'\n');
  assert.equal(failed.length+errors.length,0);
}finally{await browser.close();}
