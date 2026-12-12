// Chrome fixture. Offline images are inlined by preview.mjs.
const {CityScene}=mods['./scene.js'];
const {DESIGN_WIDTH:W,DESIGN_HEIGHT:H}=mods['./model.js'];
const {db,map,files,actors}=data;
const names=Object.keys(db).slice(0,4),labels=['南街商店','街角药房','装卸仓库','北区公寓'];
const accents=['#ffad72','#51eac8','#fca753','#b1b6f5'];
const board=document.querySelector('canvas'),ctx=board.getContext('2d',{alpha:false});
const images=new Map();
function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
function type(str,x,y,sz,c,weight=500,align='left',mono=false){
  ctx.font=weight+' '+sz+'px '+(mono?'Menlo, monospace':'"PingFang SC", sans-serif');
  ctx.textAlign=align;ctx.fillStyle=c;ctx.fillText(str,x,y);
}
function title(w,h,en,caption){
  board.width=w;board.height=h;
  ctx.imageSmoothingEnabled=false;rect(0,0,w,h,'#0c1425');
  rect(32,28,18,18,'#4fdaba');rect(36,32,10,10,'#0c1425');
  type('LONGNIGHT',64,46,23,'#f6e8cf',800);
  type(en,226,44,14,'#89e6d4',500,'left',true);
  type(caption,w-32,45,15,'#aebfd4',500,'right');
  rect(32,68,w-64,1,'#2d405b');
}
function header(i,x,y,width){
  rect(x,y-13,4,14,accents[i]);
  type(labels[i],x+14,y,16,'#f3e5d0',600);
  type(names[i]+'.png',x+width,y,13,'#a7bdd2',400,'right',true);
}
function material(){
  title(1168,696,'04  /  WALL MATERIALS','正视原尺寸     ·     左侧可见     /     右侧半黑雾');
  for(let i=0;i<4;i++){
    const x=32+i%2*568,y=105+Math.floor(i/2)*190;
    header(i,x,y,536);
    for(let j=0;j<2;j++){
      ctx.drawImage(images.get(names[i]),x+j*272,y+16);
      if(j)rect(x+j*272,y+16,264,120,'rgba(0,0,0,.5)');
    }
  }
  rect(32,461,1104,1,'#2d405b');
  type('侧墙  /  水平连续拼接',32,497,16,'#f3e5d0',600);
  type('metal-wall.png     128 × 128',1136,497,13,'#a7bdd2',400,'right',true);
  for(let n=0;n<8;n++)ctx.drawImage(images.get('metal-wall'),72+n*128,518);
  rect(584,518,512,128,'rgba(0,0,0,.5)');
  for(let n=0;n<=8;n++)rect(72+n*128-1,651,2,6,n===4?'#51eac8':'#6984a0');
  type('1 : 1    /    RGB 8',32,681,11,'#819bb4',400,'left',true);
  type('V4     /     ENVIRONMENT',1136,681,11,'#819bb4',400,'right',true);
}
function city(){
  title(1048,1120,'04  /  STREET ELEVATIONS','实机投影比例    ·    正墙高 118 px    ·    角色 0.5×');
  const surface=document.createElement('canvas');
  surface.width=W;surface.height=H;
  const c=surface.getContext('2d',{alpha:false});
  const scene=Object.assign(Object.create(CityScene.prototype),{ctx:c,textures:images,canvas:surface,lighting:{lamps:[]},actors:{version:'v4'}});
  const world={width:map.grid.columns*map.grid.tileSize,height:map.grid.rows*map.grid.tileSize};
  for(let i=0;i<4;i++){
    const block=map.walls.find(w=>w.id===db[names[i]].id);
    const x=32+(i%2)*500,y=103+Math.floor(i/2)*510;
    header(i,x,y,484);
    const camera={x:block.x+block.width/2-48,y:block.y+block.height/2-48};
    c.imageSmoothingEnabled=false;c.fillStyle='#111d37';c.fillRect(0,0,W,H);
    scene.lighting.lamps.length=0;scene.drawGround(camera,world,map);
    const obj=scene.prism(block,camera,118,['#172c37','#2e4551','#4a6170'],true);
    for(const f of obj.surfaces)f.draw(c);
    const foot=scene.project(block.x+block.width*[.68,.68,.52,.7][i],block.y+block.height+45,camera);
    const ax=Math.round(foot.x),ay=Math.round(foot.y);
    c.save();c.translate(ax,ay+1);c.fillStyle='rgba(7,12,33,.45)';c.beginPath();c.ellipse(0,0,19,5,0,0,Math.PI*2);c.fill();c.restore();
    c.save();c.imageSmoothingEnabled=true;c.imageSmoothingQuality='medium';
    c.drawImage(images.get(actors[i]),ax-64,ay-84,128,100);c.restore();
    ctx.drawImage(surface,(W-484)/2,(H-454)/2,484,454,x,y+15,484,454);
  }
  type('固定机位     /     单栋投影检视',32,1100,13,'#99b1c6');
  type('CITYSCENE     ·     1624 × 750     /     1 : 1 CROPS',1016,1100,12,'#819bb4',400,'right',true);
}
function compare(){
  title(1360,676,'04  /  NIGHT SHIFT','同一车库街口     ·     实机 1× 局部');
  for(const [i,key] of ['demo-before','junction'].entries()){
    const x=32+656*i;
    rect(x,89,4,14,i?'#5ee5c5':'#dbb180');
    type(i?'统一后   /   暗地表、薄反光与贴地短弧':'调整前   /   旧地表与实心脚圈',x+12,102,16,'#f3e5d0',600);
    ctx.drawImage(images.get(key),681,85,640,512,x,121,640,512);
  }
  type('东通道   ·   装卸仓库   /   试玩截图，感染者随时间移动',32,660,13,'#99b1c6');
  type('GARAGE    /    640 × 512 CROPS',1328,660,12,'#819bb4',400,'right',true);
}
function result(id,msg){
  const p=document.createElement('pre');p.id=id;p.textContent=msg;document.body.replaceChildren(p);
}
(async()=>{
  await Promise.all(Object.entries(files).map(async([key,src])=>{
    const im=new Image();im.hidden=true;document.body.appendChild(im);
    await new Promise((done,fail)=>{im.onload=done;im.onerror=()=>fail(Error('load '+key));im.src=src});images.set(key,im);
  }));
  if(location.hash==='#facades')material();else if(location.hash==='#compare')compare();else city();
  result('proof',board.toDataURL().split(',')[1]);
})().catch(e=>result('problem',e.stack));
