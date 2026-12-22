// Decode the two desktop recordings without altering the original footage.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const root = new URL('../../../client/evidence/ember-east-20261215/',import.meta.url);
const out = new URL('../proof/ember-light-footage.png',import.meta.url);
const refs=JSON.parse(readFileSync(new URL('checks.json',root)));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const groups=[
    ['本地  ·  冷街与转身',refs.local.file,[.30,.84,1.02,1.17,1.38]],
    ['本地  ·  东口暖光',refs.local.file,[1.72,2.12,2.73,3.56,4.12]],
    ['本地  ·  走向药房',refs.local.file,[5.23,6.02,6.48,6.86,7.08]],
    ['本地  ·  绿光下转身及返回街口',refs.local.file,[7.23,7.38,7.61,8.03,8.85]],
    ['四人  ·  230705',refs.multiplayer.file,[.22,1.13,2.32,3.48,4.66]],
    ['四人  ·  230705',refs.multiplayer.file,[5.02,6.41,7.62,8.47,9.53]],
  ];
  for(const file of new Set(groups.map(g=>g[1]))) {
    const payload=readFileSync(new URL(file,root)).toString('base64');
    await page.evaluate(async({payload,groups,file})=>{
      const v=document.createElement('video');
      v.muted=true;v.preload='auto';v.src='data:video/mp4;base64,'+payload;
      await new Promise((ok,fail)=>{v.onloadeddata=ok; v.onerror=fail;});
      const canvas=document.querySelector('canvas')||document.body.appendChild(document.createElement('canvas'));
      if(canvas.width===300){canvas.width=1408;canvas.height=1272;}
      const c=canvas.getContext('2d');
      for(let j=0;j<groups.length;j++) {
        const [title,path,times]=groups[j];
        if(file!==path) continue;
        const top=j*212;
        c.fillStyle='#0c1522';c.fillRect(0,top,1408,212);
        c.fillStyle='#8cdeca';c.font='bold 15px system-ui';c.fillText(title,12,top+22);
        c.fillStyle='#9cacbc';c.font='13px monospace';c.fillText(path,990,top+22);
        for(let k=0;k<times.length;k++){
          const t=times[k],x=12+k*278;
          await new Promise(ok=>{v.onseeked=ok; v.currentTime=t;});
          c.drawImage(v,677,254,270,154,x,top+31,270,154);
          c.fillStyle='#cddce7'; c.fillText(t.toFixed(2)+' s',x,top+203);
        }
      }
      v.removeAttribute('src');v.load();
    },{payload,groups,file});
  }
  const image=await page.evaluate(()=>document.querySelector('canvas').toDataURL('image/png'));
  writeFileSync(out,Buffer.from(image.split(',')[1],'base64'));
  console.log(browser.version(),out.pathname);
} finally {await browser.close();}
