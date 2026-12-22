// Local-only review of the actual client MP4. No upload or game state hook.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const out=new URL('../proof/garage-depth-20261216/',import.meta.url);
const src=new URL('../../../../../client/evidence/garage-depth-20261216/final/',import.meta.url);
const name='garage-east-10s', read=s=>readFileSync(new URL(name+s,src));
const clip=new URL(name+'.mp4',src),meta=JSON.parse(read('-record.json'));
const {frames}=JSON.parse(read('-timeline.json'));
const {candidate}=JSON.parse(readFileSync(new URL('probe.json',out)));
for(const {file,sha256} of Object.values(candidate))
  assert.equal(meta.digests['/art/v4/lighting-lab/actors/'+file],sha256);
const shots=[36,42,54,69,78,81,82,83,84,85,86,87,88,89,90,91,212,214,216,218,220,222,224,226,278,281,284,285,286,287,289,296];
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  await page.setContent('<input type="file"><video muted preload="auto"></video>');
  await page.locator('input').setInputFiles(clip.pathname);
  await page.evaluate(()=>{document.querySelector('video').src=URL.createObjectURL(document.querySelector('input').files[0]);});
  await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2,null,{timeout:7000});
  const {png,info}=await page.evaluate(async shots=>{
    const video=document.querySelector('video');video.pause();
    const c=document.createElement('canvas');c.width=1360;c.height=965;
    const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;
    ctx.fillStyle='#0d1724';ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#ffdeaf';ctx.font='600 22px system-ui';
    ctx.fillText('夜巡  /  车库东口  ·  客户端成片逐帧抽查',22,34);
    ctx.fillStyle='#bdd2e9';ctx.font='15px system-ui';
    ctx.fillText('依次为靠门停步、向内迈步、转向外出与再次入门     1624 × 750    ·    双倍最近邻    ·    秒',467,34);
    for(const [i,k] of shots.entries()){
      const t=k/30;
      const ready=new Promise(resolve=>video.addEventListener('seeked',resolve,{once:true}));
      video.currentTime=t+.005;await ready;
      const x=18+(i%8)*166,y=54+Math.floor(i/8)*227;
      ctx.drawImage(video,772,298,80,99,x,y,160,198);
      ctx.fillText(t.toFixed(3),x+52,y+216);
    }
    return {png:c.toDataURL(),info:[video.videoWidth,video.videoHeight,video.duration]};
  },shots);
  assert.deepEqual(info,[1624,750,10]);
  const nearest=shots.map(k=>({frame:k,ms:k*1000/30,
    sample:frames.reduce((a,b)=>Math.abs(b[0]-k*1000/30)<Math.abs(a[0]-k*1000/30)?b:a)}));
  const log={video:clip.pathname.split('/').pop(),sha256:createHash('sha256').update(read('.mp4')).digest('hex'),
    chrome:browser.version(),info,sampleUnits:['ms','drawMs','x','y','role','fire','enemies'],nearest};
  writeFileSync(new URL('video-frames.png',out),Buffer.from(png.split(',')[1],'base64'));
  writeFileSync(new URL('video-frames.json',out),JSON.stringify(log,null,2)+'\n');
  console.log(log.video,info,shots.length,log.sha256);
}finally{await browser.close();}
