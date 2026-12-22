// Offline sprite slicing for the fixed 2D camera. Node 24, no npm dependencies.
// node art/v4/environment/tools/ember.mjs [--check]
import {existsSync,readFileSync as read,writeFileSync as write} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {lightFloor,repairBay} from './ember-bay.mjs';
import {repairVan} from './ember-van.mjs';
import {drawCurbs} from './ember-curbs.mjs';
import {decode,slice,encode} from './rgb.mjs';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'));

const onlyCheck=process.argv.includes('--check');
const level=JSON.parse(read('../../../shared/config/maps/garage-district.json','utf8'));
const source=id=>'source/ember/'+id+'.png';
const index={
  level:level.id, folder:'./art/v4/environment/ember/', groundMatrix:[Math.SQRT1_2,.5,-Math.SQRT1_2,.5],
  convention:'g0 NW, g1 NE, g2 SE, g3 SW. Wall anchor at source bottom left. Screen offsets are in 1624x750 design pixels.',
  textures:{},
};
const checks={};
const sat=(a,b=0,c=1)=>Math.min(c,Math.max(b,a));
const byte=n=>Math.round(sat(n,0,255));
const mix=(a,b,t)=>a+(b-a)*t;
const lum=(r,g,b)=>.2126*r+.7152*g+.0722*b;
const random=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
function output(name,buf){
  if(onlyCheck)assert(read(name).equals(buf),name+' is out of date');
  else if(!existsSync(name)||!read(name).equals(buf))write(name,buf);
}
function save(name,w,h,bytes,meta){
  const n=bytes.length/(w*h);
  const png=encode(w,h,bytes,n);
  const file=name+'.png';
  const y=[],bounds=[w,h,0,0];
  for(let i=0;i<w*h;i++){
    const k=i*n;
    if(n===4&&!bytes[k+3])continue;
    const x=i%w,v=Math.floor(i/w);
    bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],v);
    bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],v);
    y.push(Math.round(lum(...bytes.subarray(k,k+3))));
  }
  y.sort((a,b)=>a-b);
  assert(y.length>0);
  assert(!index.textures[name]);
  index.textures[name]={file,size:[w,h],alpha:n===4,...meta};
  checks[name]={bounds,nonempty:y.length,lumaP10_P50_P90:[.1,.5,.9].map(q=>y[Math.floor(y.length*q)]),
    bytes:png.length,sha256:createHash('sha256').update(png).digest('hex')};
  output('ember/'+file,png);
  if(n===3)assert(decode('ember/'+file).rgb.equals(bytes));
  console.log(name,w,h,checks[name].lumaP10_P50_P90.join('/'));
}

// Read the transparent RGBA masters. Extend colour a few texels into the
// transparent gutter so bilinear samples at a cornice never pick up black RGB.
function atlas(id='shops'){
  const buf=read(source(id)),chunks=[];
  assert.deepEqual([...buf.subarray(24,29)],[8,6,0,0,0]);
  const w=buf.readUInt32BE(16),h=buf.readUInt32BE(20);
  assert.equal(w,1254);assert.equal(h,1254);
  for(let j=8;j<buf.length;){
    const len=buf.readUInt32BE(j);
    if(buf.toString('ascii',j+4,j+8)==='IDAT')chunks.push(buf.subarray(j+8,j+8+len));
    j+=len+12;
  }
  const src=inflateSync(Buffer.concat(chunks)),rgba=Buffer.alloc(w*h*4);
  for(let y=0,i=0,p=0;y<h;y++){
    const f=src[p++];assert(f<5);
    for(let x=0;x<w*4;x++,i++){
      const a=x>=4?rgba[i-4]:0,b=y?rgba[i-w*4]:0,c=x>=4&&y?rgba[i-w*4-4]:0;
      const da=Math.abs(b-c),db=Math.abs(a-c),dc=Math.abs(a+b-2*c);
      const mode=da<=db&&da<=dc?a:db<=dc?b:c;
      rgba[i]=src[p++]+(f===1?a:f===2?b:f===3?(a+b)>>1:f===4?mode:0);
    }
  }
  const live=new Uint8Array(w*h),q=new Uint32Array(w*h);
  let last=0;
  for(let i=0;i<live.length;i++)if(rgba[i*4+3]>200){live[i]=1;q[last++]=i;}
  for(let pass=0,start=0;pass<32;pass++){
    const limit=last;
    while(start<limit){
      const i=q[start++];
      for(const j of [i-1,i+1,i-w,i+w])if(!live[j] && j>=0 && j<live.length){
        live[j]=1;q[last++]=j;
        for(let c=0;c<3;c++)rgba[4*j+c]=rgba[4*i+c];
      }
    }
  }
  return {w,h,rgba};
}

// Source landmarks in the hand-painted isometric atlas: four roof corners
// N,E,S,W followed by east, south, west at ground level. Swap W and E on
// the awning shop to keep the illuminated face against the supply street.
const buildings={
  pharmacy:['pharmacy-block', [320,50],[556,185],[278,324],[58,198], [592,463],[280,579],[57,456]],
  warehouse:['warehouse',[939,51],[1206,204],[958,351],[666,202], [1202,471],[947,602],[666,455]],
  store:['store-block',[319,663],[54,812],[260,934],[565,797], [55,1085],[264,1192],[574,1079]],
  north:['north-block',[937,662],[1206,815],[934,973],[666,822], [1201,1080],[934,1224],[666,1082]],
};
const atlasData=atlas();
function surface(name,corners,meta,w,h){
  const roof=meta.layer==='roof',n=roof?4:3,buf=Buffer.alloc(w*h*n);
  const [a,b,c,d]=corners,src=atlasData.rgba;
  const [W,H]=meta.footprint,span=W+H;
  // Subpixel integration only when slicing. The game never needs a warp or
  // a software pixel loop. A 1/2 pixel bleed inside the alpha edge seals the rim.
  const samples=3;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const k=n*(i+j*w),sum=[0,0,0];
    let hits=0;
    for(let sy=0;sy<samples;sy++)for(let sx=0;sx<samples;sx++){
      let u=(i+(sx+.5)/samples)/w,v=(j+(sy+.5)/samples)/h;
      if(roof){
        const dx=u*span-H,dy=v*span;
        u=(dy+dx)/(2*W);v=(dy-dx)/(2*H);
        if(u<-.001||v<-.001||u>1.001||v>1.001)continue;
      }
      const x=Math.floor(mix(mix(a[0],b[0],u),mix(d[0],c[0],u),v));
      const y=Math.floor(mix(mix(a[1],b[1],u),mix(d[1],c[1],u),v));
      const p=4*(x+y*atlasData.w);
      for(let t=0;t<3;t++)sum[t]+=src[p+t];
      hits++;
    }
    if(!hits)continue;
    for(let t=0;t<3;t++)buf[k+t]=byte(sum[t]/hits);
    if(roof)buf[k+3]=byte(255*hits/(samples*samples));
  }
  save(name,w,h,buf,meta);
}
function wall(id,layer,len,z){
  return {id,layer,from:layer==='south'?3:1,to:2,worldLength:len,height:z,anchor:'bottom-left',repeat:false};
}
for(const [name,[id,N,E,S,W,e,s,w]] of Object.entries(buildings)){
  const rect=level.walls.find(r=>r.id===id);
  const {width:x,height:y}=rect,footprint=[x,y],span=x+y;
  surface(name+'-south',[W,S,s,w],{...wall(id,'south',x,118),footprint},Math.round(x*1.25),177);
  surface(name+'-east',[E,S,s,e],{...wall(id,'east',y,118),footprint},Math.round(y*1.25),177);
  surface(name+'-roof',[N,E,S,W],{id,layer:'roof',footprint,height:118,anchor:'top-bounds',projected:true},
    Math.round(span*Math.SQRT1_2*1.25),Math.round(span*.5*1.25));
}

// Draw the parking prop and occlusion plate separately from wall elevations.
repairVan(level,atlas('repair-van'),save);
const service=decode(source('service'));
for(const [id,layer,rect] of [
  ['garage-north','south',[4,3,1246,386]],
  ['garage-south','south',[3,421,1248,414]],
  ['garage-east-north','east',[713,7,409,373]],
  ['garage-east-south','east',[824,840,425,410]],
]){
  const r=level.walls.find(r=>r.id===id);
  const len=layer==='south'?r.width:r.height;
  const w=Math.round(len*1.5), h=126;
  const buf=id==='garage-north'?repairBay(service,w,h):slice(service,{rect,size:[w,h]});
  // The east wall is painted from the outer/right corner towards the centre.
  if(layer==='east'){
    for(let j=0;j<h;j++)for(let i=0;i<Math.floor(w/2);i++)for(let c=0;c<3;c++){
      const a=3*(j*w+i)+c,b=3*(j*w+w-1-i)+c;
      [buf[a],buf[b]]=[buf[b],buf[a]];
    }
  }
  save(id,w,h,buf,wall(id,layer,len,84));
}
const door=decode(source('gate'));
for(const name of ['east-passage','west-shutter-closed','west-shutter-open']){
  const east=name==='east-passage',open=!name.endsWith('closed');
  const rect=east?level.passages.find(p=>p.id==='garage-east-passage'):level.door;
  const w=2*rect.height,h=168;
  const raw=slice(door,{rect:[0,0,door.w,door.h],size:[w,h]});
  const buf=Buffer.alloc(4*w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=x+y*w;
    const u=x/w;
    const corner=u>.89&&u<.975&&y<29;
    const torn=!east&&open&&y<(x>30&&x<w-42?26+(x<74?6:x>175?4:1):36);
    const visible=!open||y<24||u<.077||u>.923||corner||torn;
    if(!visible)continue;
    for(let c=0;c<3;c++)buf[4*i+c]=raw[3*i+c];
    buf[4*i+3]=255;
  }
  const aperture=[Math.ceil(.077*w),east?30:36,Math.floor(.923*w),h];
  if(open)for(let y=aperture[1];y<h;y++)for(let x=aperture[0];x<aperture[2];x++)assert.equal(buf[4*(y*w+x)+3],0);
  save(name,w,h,buf,{id:rect.id,layer:'gate',worldLength:rect.height,height:84,x:rect.x+rect.width/2,
    anchor:'bottom-left',mask:'alpha',aperture:open?aperture:null});
}

// One rolling 4 x 4 tile repeat. Blend opposite *overlapping* samples, not a
// mirrored edge. Then rotate the tile origin away from the transition.
const road=decode(source('road')),size=384;
function bitumen(name,main){
  const overlap=40,N=size+overlap;
  const raw=slice(road,{rect:main?[108,92,1068,1068]:[0,0,road.w,road.h],size:[N,N]});
  const rgb=Buffer.alloc(size*size*3);
  const at=(x,y)=>lum(...raw.subarray(3*(x+y*N),3*(x+y*N)+3));
  const edge=x=>{const t=sat(x/(overlap-1));return t*t*(3-2*t)};
  const key=main?[23,34,52]:[33,47,69];
  const rand=random(main?19:111);
  for(let v=0;v<size;v++)for(let u=0;u<size;u++){
    const x=main?(v+160)%size:(u+90)%size;
    const y=main?(size-u+6)%size:(v+246)%size;
    const col=y=>x<overlap?mix(at(x+size,y),at(x,y),edge(x)):at(x,y);
    const rawL=y<overlap?mix(col(y+size),col(y),edge(y)):col(y);
    const d=rawL-34;
    const tone=d>15?15+(d-15)*(main ? .37 : .51):d*(main ? .85 : .91);
    const k=(u+v*size)*3,grain=rand()<.063?rand()*11-4:0;
    for(let c=0;c<3;c++)rgb[k+c]=byte(key[c]+[.82,1,1.15][c]*(tone+grain));
  }
  for(const axis of [0,1]){
    let sum=0;
    for(let i=0;i<size;i++){
      const start=axis?i:i*size,end=start+(size-1)*(axis?size:1);
      for(let c=0;c<3;c++)sum+=Math.abs(rgb[start*3+c]-rgb[end*3+c]);
    }
    assert(sum/size/3<9,'seam on '+name);
  }
  save(name,size,size,rgb,{layer:'ground',tile:[384,384],origin:[0,0]});
}
bitumen('pavement',false);
bitumen('asphalt',true);

const floor=decode(source('floor'));
const screed=slice(floor,{rect:[0,0,floor.w,floor.h],size:[400,300]});
for(let i=0;i<screed.length;i+=3){
  const y=lum(screed[i],screed[i+1],screed[i+2]);
  const dirt= Math.max(0,screed[i]-screed[i+2]);
  screed[i]=byte(38+(y-86)*.76+dirt*.76);
  screed[i+1]=byte(48+(y-86)*.74+dirt*.28);
  screed[i+2]=byte(67+(y-86)*.84-dirt*.42);
}
lightFloor(screed,level);
save('garage-floor',400,300,screed,{layer:'ground',id:level.garage.id,fit:'footprint',repeat:false});

// Stepped, disjoint horizontal marks. Water is a ground decal: the lamp
// itself, animated splashes, character light and the single fog pass stay live.
const palettes={
  'wet-amber':[[56,41,53],[109,61,48],[177,83,41],[239,122,45],[255,182,80],[255,230,160],[255,246,208]],
  'wet-mint':[[16,46,66],[18,84,87],[14,132,119],[21,193,156],[63,243,193],[157,255,224],[219,255,239]],
  'wet-sky':[[21,34,51],[34,57,88],[47,76,111],[73,111,154],[117,163,199],[172,206,232],[208,239,255]],
};
function reflection(name,seed){
  const width=192,height=144,pix=Buffer.alloc(width*height*4),rng=random(seed);
  const shades=palettes[name],sky=name==='wet-sky',mint=name==='wet-mint';
  function dab(x,y,count,l,a){
    if(y<=2||y>=height-3)return;
    const shade=shades[Math.max(0,Math.min(6,Math.floor(l)))];
    for(let u=0;u<count;u++){
      const X=Math.round(x+u);if(X<3||X>=width-3)continue;
      const k=(X+width*y)*4;
      if(a<=pix[k+3]*.76)continue;
      for(let c=0;c<3;c++)pix[k+c]=shade[c];
      pix[k+3]=byte(a);
    }
  }
  const widths=Array.from({length:height},(_,j)=>Math.sin(j*.281+seed)+.48*Math.cos(j*.093+1));
  for(let y=7;y<139;y++){
    const h=(y-32)/91,fall=sat(1-Math.max(0,h-.15))**.93*sat((y-6)/20);
    if(fall<=0)continue;
    const a=widths[y],shift=6*a+8*(rng()-.5),span=(sky?21:mint?17:12)*(1.1+.34*a);
    const offset=sky?22*Math.cos(h*5):mint?-5:0;
    const row=rng(),v=96+offset+shift;
    const center=fall*(.71+.19*Math.cos((h+.2)*9)+.12*a);
    for(let i=0;i<65;i++){
      const x=(rng()-.5)*145;
      const edge=sat(1-Math.abs(x)/77+.1*a),s=center*edge;
      if(rng()>.18+.75*edge)continue;
      const intensity=Math.exp(-x*x/(span*span*1.12));
      const brightness=(.3+row*.8)*intensity+.31*edge*rng();
      const zone=(brightness+.22*a+.34)*fall;
      const len=1+Math.floor(rng()**2*(2+6*intensity));
      dab(v+x,y,len,zone*2.35,Math.min(175,s*(25+125*brightness+76*rng())));
    }
    for(let i=0;i<23;i++){
      const x=(rng()+rng()+rng()-1.5)*span*1.28;
      const centerLight=Math.exp(-x*x/(span*span));
      const b=(.29+.33*row+.17*a+.4*rng())*centerLight;
      const metal=sat(1.32*fall)*(b+.08);
      if(metal<.12||rng()>sat(1.6*fall))continue;
      const len=(1+Math.floor(rng()**3*9))* (sky?2:1);
      dab(v+x-len/2,y,len,1+metal*3.9,Math.min(245,235*(.18+metal)*(.42+rng()*.64)));
    }
    if(rng()<fall*(sky ? .44 : .72))for(let i=0;i<6;i++){
      const dist=(rng()+rng()-1)*(rng()<.2?57:span);
      const glint=(1-Math.abs(dist)*.012)*sat(fall*1.44)*(.54+rng()*.55);
      const length=1+Math.floor(6*rng()**2);
      dab(v+dist-length/2,y,length,2.9+3.45*glint,255*glint);
    }
    // Secondary reflections along shop windows and a few quiet side ripples.
    for(const pos of [-49,33,47]){
      if(rng()>.72*fall||(!mint&&pos===47))continue;
      const range=pos+Math.sin(pos+y*.15)*5;
      for(let i=0;i<6;i++)dab(96+range+(rng()-.5)*15,y,1+Math.floor(rng()*5),1.2+rng()*2.6,(46+133*rng())*fall);
    }
  }
  save(name,width,height,pix,{layer:'reflection',projected:true,anchor:[96,32],opacity:sky ? .45:1});
  const [x0,y0,x1,y1]=checks[name].bounds;
  assert(x0>1&&y0>1&&x1<190&&y1<142);
}
reflection('wet-amber',472);
reflection('wet-mint',819);
reflection('wet-sky',126);
drawCurbs(level,save);
output('ember/index.json',Buffer.from(JSON.stringify(index,null,2)+'\n'));
output('proof/ember/checks.json',Buffer.from(JSON.stringify(checks,null,2)+'\n'));
console.log(Object.keys(checks).length+' textures, '+Object.values(checks).reduce((n,c)=>n+c.bytes,0)+' bytes');
