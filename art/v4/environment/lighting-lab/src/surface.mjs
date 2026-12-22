// Native-resolution maps. Local +x follows the image to the right, +y up,
// +z outward. A facade basis is applied by the renderer, never by the PNG.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {encode,decode} from '../../tools/rgb.mjs';
export const dir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const ember=resolve(dir,'../ember');
export const textures=JSON.parse(readFileSync(resolve(ember,'index.json'),'utf8')).textures;
// Entries outside the Ember folder use the actual V4 and legacy V3 sources.
// Keep UVs identical even for the fallback short walls and support states.
for(const [id,size,tile] of [
  ['metal-wall',[128,128],[96,null]],['concrete',[144,126],[96,null]],['metal-roof',[96,64],[96,64]]]){
  const roof=id==='metal-roof';
  textures[id]={file:'../'+id+'.png',size,layer:roof?'ground':'wall',tile,
    origin:roof?[0,0]:'face-start',anchor:roof?'top-left':'bottom-left',height:roof?'owner-height':undefined};
}
const objects=JSON.parse(readFileSync(resolve(dir,'../../../v3/support-classes-art.json'))).objects;
for(const [kind,def] of Object.entries(objects)){
  const id=def.path.split('/').at(-1).split('.')[0];
  textures[id]={file:'../../../v3/'+def.path,layer:'support',kind,projected:true,
    size:def.size,cell:def.cell,anchor:def.anchor,states:def.states};
}
for(const id of ['ammo-crate','medical-crate']){
  textures[id]={file:'../../../v3/scene/'+id+'.png',layer:'supply',projected:true,
    size:[32,32],cell:[32,32],anchor:[16,26]};
}
export const checkOnly=process.argv.includes('--check');
export const hash=buf=>createHash('sha256').update(buf).digest('hex');
export function save(file,data){
  const path=resolve(dir,file),buf=Buffer.from(data);
  assert(path.startsWith(dir+'/'));
  if(checkOnly)assert(readFileSync(path).equals(buf),file+' is out of date');
  else if(!existsSync(path)||!readFileSync(path).equals(buf))writeFileSync(path,buf);
  return {file,bytes:buf.length,sha256:hash(buf)};
}
export function rgba(path) {
  const buf=readFileSync(path),w=buf.readUInt32BE(16),h=buf.readUInt32BE(20);
  const rgba=Buffer.alloc(w*h*4);
  if(buf[25]===2){
    const {rgb}=decode(path);
    for(let i=0;i<w*h;i++){
      rgba[4*i]=rgb[3*i];rgba[4*i+1]=rgb[3*i+1];rgba[4*i+2]=rgb[3*i+2];rgba[4*i+3]=255;
    }
  } else {
    assert.deepEqual([...buf.subarray(24,29)],[8,6,0,0,0]);
    const chunks=[];
    for(let i=8;i<buf.length;){
      const size=buf.readUInt32BE(i);
      if(buf.toString('ascii',i+4,i+8)==='IDAT')chunks.push(buf.subarray(i+8,i+8+size));
      i+=size+12;
    }
    const stream=inflateSync(Buffer.concat(chunks)),width=w*4;
    for(let y=0,k=0,q=0;y<h;y++){
      const f=stream[q++];assert(f<5);
      for(let x=0;x<width;x++,k++){
        const a=x>=4?rgba[k-4]:0,b=y?rgba[k-width]:0,c=x>=4&&y?rgba[k-width-4]:0;
        const l=Math.abs(b-c),r=Math.abs(a-c),s=Math.abs(a+b-2*c);
        const p=l<=r&&l<=s?a:r<=s?b:c;
        rgba[k]=stream[q++]+(f===1?a:f===2?b:f===3?(a+b)>>1:f===4?p:0);
      }
    }
  }
  return {w,h,rgba};
}
export const clamp=(v,l=0,r=1)=>Math.min(r,Math.max(l,v));
export const byte=v=>Math.round(clamp(v,0,255));
export const smooth=v=>clamp(v)**2*(3-2*clamp(v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const bell=(x,y)=>Math.exp(-x*x-y*y);
export const grain=(x,y,block=1,salt=0)=>{
  const a=Math.imul(Math.floor(x/block),239267)^Math.imul(Math.floor(y/block),432407)^Math.imul(salt,12582917);
  const b=Math.imul(a^(a>>>15),0x2c1b3c6d);
  return ((b^(b>>>16))>>>0)/4294967296;
};
export const unit=(x,y,z=1)=>{const k=1/Math.hypot(x,y,z);return [x*k,y*k,z*k]};
export const tilt=([x,y,z],u,v)=>unit(x+u,y+v,z);
export const polygon=(...p)=>(x,y)=>{
  let inside=false;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
    const y0=p[i+1],y1=p[j+1];
    if((y0>y)!==(y1>y) && x < (p[j]-p[i])*(y-y0)/(y1-y0)+p[i])inside=!inside;
  }
  return inside;
};
export function segment(x,y,x1,y1,x2,y2){
  const u=x2-x1,v=y2-y1,t=clamp(((x-x1)*u+(y-y1)*v)/(u*u+v*v));
  return Math.hypot(x-x1-u*t,y-y1-v*t);
}
export const stripe=(v,period)=>v-period*Math.floor(v/period);
export const flat=[0,0,1];
// Roughness, specular reflectance. Mask values are linear bytes.
// Small gloss shifts still distinguish the silhouettes at the game scale.
export const surfaces={
  rubber:[226,16],tread:[203,22],canvas:[211,19],leather:[167,47],wood:[197,33],
  enamel:[91,124],trim:[120,84],rust:[189,38],painted:[136,93],steel:[88,153],
  chrome:[51,203],gasket:[224,10],iron:[130,96],glass:[48,180],sign:[73,39],
  neon:[48,18],brick:[218,19],stone:[207,24],ceramic:[125,71],leaf:[142,57],
  concrete:[205,23],asphalt:[211,24],tar:[182,43],pool:[60,176],lamp:[64,61],
  barrel:[110,113],drain:[104,132],oil:[87,133],shade:[238,7]
};
export function make(key,n=flat,variance=0,em=0){
  const [r,s]=surfaces[key];
  return {key,n,r:r+variance,s:s-variance*.64,e:em};
}
// Inverse illumination is limited to the footprint of the painted lamp.
export function localColour([r,g,b],blend,cool,emission){
  const a=clamp(blend)*(1-clamp(emission/202));
  return [r,g,b].map((v,c)=>byte(lerp(v,v*cool[c],a)));
}
export function sample(id,shader){
  const meta=textures[id],path=resolve(ember,meta.file);
  const {w,h,rgba:src}=rgba(path);
  assert.deepEqual([w,h],meta.size);
  const normal=Buffer.alloc(src.length),material=Buffer.alloc(src.length),albedo=Buffer.from(src);
  const groups={},summary={pixels:0,emitting:0,alphaEdges:0,flat:0};
  const p={id,w,h,src};
  let changed=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=4*(x+y*w),r=src[i],g=src[i+1],b=src[i+2],a=src[i+3];
    normal[i+3]=material[i+3]=a;
    if(!a){
      normal[i]=normal[i+1]=128;normal[i+2]=255;
      material[i]=236;material[i+1]=8;continue;
    }
    p.alpha=a;p.x=x+.5;p.y=y+.5;p.i=x;p.j=y;p.rgb=[r,g,b];p.r=r;p.g=g;p.b=b;
    p.l=(r*.213+g*.715+b*.072);
    p.warm=clamp((r-b-4)/75);p.mint=clamp((g-r-8)/71);
    const d=shader(p),n=d.n;
    assert(n.every(Number.isFinite)&&n[2]>0&&Math.abs(Math.hypot(...n)-1)<.0001,id+' invalid normal at '+x+','+y);
    assert([d.r,d.s,d.e].every(Number.isFinite));
    for(let j=0;j<3;j++){
      normal[i+j]=byte(127.5*(n[j]+1));
      if(d.colour)albedo[i+j]=byte(d.colour[j]);
    }
    material[i]=byte(d.r);material[i+1]=byte(d.s);material[i+2]=byte(d.e);
    if(d.colour&&d.colour.some((v,k)=>byte(v)!==src[i+k]))changed++;
    groups[d.key]=(groups[d.key]||0)+1;
    summary.pixels++;if(d.e>=1)summary.emitting++;
    if(a<255)summary.alphaEdges++;
    if(n[2]>.9999)summary.flat++;
  }
  const source={file:relative(dir,path),sha256:hash(readFileSync(path))};
  return {id,w,h,src,normal,material,albedo,source,changed,groups,summary};
}
export function png(w,h,data,linear){
  const out=encode(w,h,data,4);
  if(!linear)return out;
  // Remove sRGB from data maps. PNG samples are unchanged and unassociated.
  assert.equal(out.toString('ascii',37,41),'sRGB');
  return Buffer.concat([out.subarray(0,33),out.subarray(46)]);
}
export function publish(s){
  const {id,w,h,summary,groups,source}=s;
  const out={id,size:[w,h],source,summary,groups};
  for(const key of ['normal','material',...(s.changed?['albedo']:[])]){
    out[key]=save(id+'-'+key+'.png',png(w,h,s[key],key!=='albedo'));
    const check=rgba(resolve(dir,out[key].file));
    assert(s[key].equals(check.rgba),id+' lossy conversion '+key);
    for(let k=3;k<s.src.length;k+=4)assert.equal(check.rgba[k],s.src[k]);
  }
  return out;
}
