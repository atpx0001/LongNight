// Preserve and verify the client team's real frames; no scene or HUD reconstruction.
// Run after src/garage-depth.mjs. Optional arguments select a later capture directory and width.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const path=new URL('../proof/garage-depth-20261216/',import.meta.url);
const root=new URL('../../../../../client/evidence/garage-depth-20261216/',import.meta.url);
const get=(name,dir=root)=>readFileSync(new URL(name,dir));
const proof=JSON.parse(get('probe.json',path));
const actor=JSON.parse(get('../../index.json',path)).actors.assault;
const stage=process.argv[2]||'floor',width=Number(process.argv[3]||1624);
assert(/^[\w-]+$/.test(stage)&&[1624,844].includes(width));
const tags=['threshold','stride-2632','under','outside'],key='webgl2-'+width;
const hash=b=>createHash('sha256').update(b).digest('hex');
const pix=[],meta=[],points={};
for(const version of ['before-exact','contact','height',stage]){
  const log=JSON.parse(get(version+'/'+key+'.json')),batch=[],records=[];
  assert.equal(log.mode,'webgl2');assert.deepEqual(log.errors,[]);
  const asset=(p)=>log.assets['/art/v4/'+p][1];
  for(const [ext,sha] of Object.entries({png:actor.source.sha256,json:actor.source.jsonSHA256,atlas:actor.source.atlasSHA256}))
    assert.equal(asset('spine/assault.'+ext),sha);
  const maps={};
  for(const type of ['normal','material']){
    maps[type]=asset('lighting-lab/actors/assault-'+type+'.png');
    assert.equal(maps[type],version===stage?proof.candidate[type].sha256:proof.old[type]);
  }
  for(const name of tags){
    const tag=key+'-'+name,{x,y,facing,role,ms}=log.data.find(t=>t.tag===tag);
    assert.equal(role,'assault');
    const check={x,y,facing,role,ms};
    points[name]??=check;
    assert.deepEqual(points[name],check);
    const file=version+'/'+tag+'.png',data=get(file);
    batch.push('data:image/png;base64,'+data.toString('base64'));
    records.push({file,sha256:hash(data)});
  }
  pix.push(batch);meta.push({version,maps,records});
}
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const result=await page.evaluate(async ({pix,width,stage})=>{
    const c=document.createElement('canvas');c.width=1372;c.height=929;
    const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;
    ctx.fillStyle='#0c1521';ctx.fillRect(0,0,c.width,c.height);
    const text=(s,x,y,size=16,color='#cee0f1')=>{ctx.font='600 '+size+'px system-ui';ctx.fillStyle=color;ctx.fillText(s,x,y);};
    const height=width===1624?750:390;
    text('夜巡  /  车库东口  ·  同机位实机',22,37,24,'#ffdfac');
    text('Chrome    '+width+' × '+height+'   /   WebGL2    ·    取自客户端留存的同一位置、朝向与时间',411,36,15);
    const titles=['原版','修正墙面遮挡与脚影','增加腰高衰减','新材质与当前客户端'];
    for(const [i,list] of pix.entries()){
      const x=22+i*335;
      text(titles[i],x,81,18,i===3?'#8ee6d1':'#dbe2ec');
      text(['before-exact','contact','height',stage][i],x+232,81,13,'#92a6bd');
      for(const [j,raw] of list.entries()){
        const img=new Image();img.src=raw;await img.decode();
        if(img.naturalWidth!==width||img.naturalHeight!==height)throw Error('Unexpected frame dimensions');
        const m=j>1?1:2,w=160,h=154,y=j===0?97:j===1?422:765;
        ctx.drawImage(img,width/2-80,height/2-112,w,h,x+(j===3?161:0),y,w*m,h*m);
      }
    }
    text('原图比例      左侧为灯下，右侧为外街。上两行依次为门内停步、跨步，均以最邻近方式放大两倍。',22,751,15,'#efcdad');
    return c.toDataURL();
  },{pix,width,stage});
  const basename='client-'+stage+'-'+width;
  writeFileSync(new URL(basename+'.png',path),Buffer.from(result.split(',')[1],'base64'));
  writeFileSync(new URL(basename+'.json',path),JSON.stringify({width,stage,points,meta},null,2)+'\n');
  console.log(basename,meta.length*tags.length,'frames verified');
}finally{await browser.close();}
