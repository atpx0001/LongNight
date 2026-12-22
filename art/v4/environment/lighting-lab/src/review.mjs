import {rgba,dir,save} from './surface.mjs';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
// Fixed camera at spawn. The doors use the nominal projected footprint.
// Compare the same area after each revision. Avoid silhouettes and HP UI.
import {encode} from '../../tools/rgb.mjs';
import {existsSync} from 'node:fs';
const source=resolve(dir,'../../../../client/evidence/district-light-20261215');
const dest='proof/full/curbs-before-after.png',width=318,height=271,gutter=4;
const stride=width*2+gutter,out=Buffer.alloc(stride*(height*2+gutter)*3,12);
const file=resolve(dir,dest);
const stock=existsSync(file)&&!process.argv.includes('--refresh')?rgba(file):null;
const read=id=>{
  const isStreet=id.endsWith('/street'),rev=id.startsWith('stage-c');
  const px=isStreet?1015:604,py=isStreet?292:148,ax=rev?width+gutter:0,ay=isStreet?0:height+gutter;
  const w=1624,h=750,raw=stock??rgba(resolve(source,id+'.png')),data=Buffer.alloc(w*h*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const k=(ay+y)*stride+ax+x,at=(py+y)*w+px+x;
    const start=(stock?k:at)*4;
    raw.rgba.copy(out,k*3,start,start+3);
    raw.rgba.copy(data,at*4,start,start+4);
  }
  return {w,h,rgba:data};
};
const m=Math.SQRT1_2;
function readPatch(image,x0,y0,u0,u1,v0,v1,direction=1){
  const values=[],rgb=[0,0,0],seen=new Set();let clipped=0;
  for(let u=u0;u<=u1;u++)for(let v=v0;v<=v1;v++){
    const x=Math.round(x0+direction*(u-v)*m),y=Math.round(y0+(u+v)/2);
    const a=(image.w*y+x)*4;if(seen.has(a))continue;
    seen.add(a);
    const [r,g,b]=image.rgba.subarray(a,a+3);rgb[0]+=r;rgb[1]+=g;rgb[2]+=b;
    values.push(r*.213+g*.715+b*.072);if(g>235||r>235)clipped++;
  }
  values.sort((a,b)=>a-b);
  const mean=values.reduce((t,v)=>t+v,0)/values.length;
  const pick=q=>+values[Math.round((values.length-1)*q)].toFixed(1);
  return {n:values.length,average:+mean.toFixed(1),p10:pick(.1),p50:pick(.5),p90:pick(.9),
    rgb:rgb.map(v=>Math.round(v/values.length)),redOrGreenOver235:+(100*clipped/values.length).toFixed(1)};
}
function readBranch(stage){
  const street=read(stage+'/street'),shop=read(stage+'/pharmacy');
  const dock=(l,r)=>readPatch(street,812+377*m,400.5,l,r,6,17);
  // A few world units of motion at the pharmacy. Register to the measured
  // centre of the unchanged mint sign, not the moving character's outline.
  let X=0,Y=0,k=0;
  for(let y=225;y<274;y++)for(let x=756;x<800;x++){
    const i=4*(y*shop.w+x);
    if(shop.rgba[i+1]>236&&shop.rgba[i]>190&&shop.rgba[i+2]>202){X+=x;Y+=y;k++}
  }
  assert(k>40);X/=k;Y/=k;
  const pharmacy=readPatch(shop,X,Y+95,31,52,5,26,-1);
  return {warehouse:[dock(49,81),dock(114,154),dock(184,216)],pharmacy,sign:[+X.toFixed(2),+Y.toFixed(2)]};
}
const a=readBranch('stage-b'),b=readBranch('stage-c');
const sheet=save(dest,encode(stride,height*2+gutter,out));
assert(b.warehouse[1].average<.65*Math.min(b.warehouse[0].average,b.warehouse[2].average));
assert(b.pharmacy.redOrGreenOver235<12&&b.warehouse[0].redOrGreenOver235<5);
save('proof/full/curbs.json',JSON.stringify({
  sheet,sources:['stage-b/street','stage-c/street','stage-b/pharmacy','stage-c/pharmacy'],
  metric:'RGB8 in the two marked strips of each curb, luma .213 R + .715 G + .072 B. Sign-centre registration at the pharmacy.',
  warehouseWorld:'x = 14944 + [49..81,114..154,184..216], y = 14406 + [6..17] at h=1',
  pharmacyWorld:'x = 14774 + [5..26], y = sign.y + [31..52] at h=4',
  before:a,after:b
},null,2)+'\n');
console.log('Warehouse',a.warehouse.map(x=>x.average),b.warehouse.map(x=>x.average),'Pharmacy',a.pharmacy.average,b.pharmacy.average);
