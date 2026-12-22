// Reproduce the staged east passage with the actual game mask on a clear
// canvas, and measure only source pixels that started completely opaque.
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.LONGNIGHT_URL || 'http://127.0.0.1:8084/';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Local demo only');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1624,height:750}});
  await page.goto(base+'?demo=1',{waitUntil:'networkidle'});
  const {report,sheet}=await page.evaluate(async()=>{
    const {map}=await (await fetch('./street-preview.json')).json();
    const {ActorLighting}=await import('./dist/actor-light.js');
    const {sampleLight}=await import('./dist/street-light.js');
    const {loadSpineActor}=await import('./dist/spine-actor.js');
    const {SpriteDepth}=await import('./dist/scene-depth.js');
    const {CityScene}=await import('./dist/scene.js');
    const {actorLayout}=await import('./dist/actor-art.js');
    const lighting=new ActorLighting();lighting.update(map,true);
    const actors={};
    for(const id of ['commander','zombie_brute'])actors[id]=await loadSpineActor(id);
    const textures=new Map();
    for(const name of ['east-passage','repair-van']){
      const img=new Image();img.src='./art/v4/environment/ember/'+name+'.png';await img.decode();
      textures.set('ember/'+name,img);
    }
    const scene=Object.assign(Object.create(CityScene.prototype),{textures,lighting,actors:{version:'v4',layout:actorLayout.v4}});
    const canvas=(w,h)=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;return ctx;
    };
    const sceneLayer=canvas(1624,750),depth=new SpriteDepth(),sheet=canvas(1184,770);
    function label(s,x,y,size=16,c='#ecf1f7'){sheet.fillStyle=c;sheet.font='600 '+size+'px system-ui';sheet.fillText(s,x,y);}
    sheet.fillStyle='#0b1523';sheet.fillRect(0,0,1184,770);
    label('LONGNIGHT',24,34,17,'#71dfc9');
    label('东门遮挡  /  同姿态透明度检查',164,35,21);
    const report=[];
    const targets=[
      ['门内指挥官',14618.41666,14451.59618,'commander'],
      ['车旁指挥官',14417.00055,14401.06662,'commander'],
      ['仓库重击者',15167.35966,14532.65656,'zombie_brute'],
      ['药房指挥官',14799.12997,14863.20648,'commander']
    ];
    ['无前景','仅门梁和门柱','仅实体与车身','全部前景','被扣除区域'].forEach((s,i)=>label(s,223+i*194,76,16,'#a9c2d4'));
    for(const [j,[title,x,y,id]] of targets.entries()){
      const at={x,y},position=scene.project(x,y,at),actor=actors[id];
      const frame={actor,clip:actor.clip('idle',true),phase:.12,mirror:false};
      const gate=scene.gate('east-passage',map.passages[0],at)?.surfaces??[];
      const walls=map.walls.flatMap(w=>{
        const piece=w.id==='garage-repair-van'?scene.repairVan(w,at):
          scene.prism(w,at,Math.min(w.width,w.height)<=25?84:118,[],true);
        return piece?.surfaces??[];
      });
      const sprite={position,local:id==='commander',chestHeight:id==='commander'?44:42,
        draw(c){c.save();c.translate(position.x,position.y);lighting.paint(c,at,frame,1,0,false);c.restore();}};
      const buffers=[[],gate,walls,[...walls,...gate]].map(faces=>{
        sceneLayer.clearRect(0,0,1624,750);
        depth.draw(sceneLayer,[sprite],faces);
        return sceneLayer.getImageData(766,294,92,82);
      });
      const cut=new ImageData(92,82),r=buffers[0].data;
      let solid=0,changed=0;
      const statistics=buffers.map((img,k)=>{
        let altered=0,kept=0,at72=0;
        for(let i=3;i<r.length;i+=4){
          if(r[i]!==255)continue;
          if(k===0)solid++;
          const a=img.data[i];
          if(a===255)continue;
          altered++;kept+=a/255;
          if(a>=182&&a<=185)at72++;
          if(k===3){cut.data.set([255,170,82,255],i-3);changed++;}
        }
        return {altered,at72,averageKept:altered?+(kept/altered).toFixed(4):1};
      });
      const {color,strength,side,castX,castY}=sampleLight(lighting.lamps,at);
      report.push({id,at,color,strength,side,castX,castY,solid,changed,gate:statistics[1],walls:statistics[2],all:statistics[3]});
      const top=91+j*168;
      label(title,22,top+57,17);
      label(Math.round(x)+' ,  '+Math.round(y),22,top+82,14,'#97b1c3');
      label('覆盖变化  '+changed+' / '+solid,22,top+107,13,changed?'#ffba80':'#83d8c1');
      [...buffers,cut].forEach((im,k)=>{
        const tile=canvas(92,82);tile.putImageData(im,0,0);
        const left=200+194*k;
        sheet.fillStyle='#203049';sheet.fillRect(left,top,184,164);
        sheet.drawImage(tile.canvas,left,top,184,164);
      });
    }
    return {report,sheet:sheet.canvas.toDataURL()};
  });
  const save=(name,bytes)=>writeFileSync(new URL('../proof/ember-light-depth.'+name,import.meta.url),bytes);
  save('png',Buffer.from(sheet.split(',')[1],'base64'));
  save('json',JSON.stringify({chrome:browser.version(),pose:'idle_BL, phase 0.12, scale 0.5',report},null,2)+'\n');
  console.log(report);
}finally{await browser.close();}
