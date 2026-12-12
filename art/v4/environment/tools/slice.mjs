// Build the six opaque PNGs from the original RGB8 masters with Node 24.
// No third-party dependencies. Coordinates in source/rects.json use half-open bounds.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {decode,encode,slice} from './rgb.mjs';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const rects = JSON.parse(read('source/rects.json','utf8'));
const cache={}, checks={};
for(const [key,spec] of Object.entries(rects)) {
  const {source,size:[w,h]}=spec, path=key+'.png';
  const rgb=slice(cache[source]??=decode('source/'+source+'.png'),spec);
  const png=encode(w,h,rgb);
  if(!process.argv.includes('--check')) write(path,png);
  const out=decode(path);
  assert(out.w===w && out.h===h && out.rgb.equals(rgb),path+' does not match source');
  const luma=[],edge=[];
  let whites=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=3*(y*w+x), r=rgb[i],g=rgb[i+1],b=rgb[i+2];
    const value=Math.round(.2126*r+.7152*g+.0722*b);
    luma.push(value);
    if(x*y===0 || x===w-1 || y===h-1)edge.push(value);
    if(Math.min(r,g,b)>249)whites++;
  }
  assert(Math.max(...edge)<242,'white edge in '+path);
  luma.sort((a,b)=>a-b);
  const info={size:[w,h],format:'RGB8',bytes:png.length,sha256:createHash('sha256').update(png).digest('hex'),
    lightnessP10_P50_P90:[.1,.5,.9].map(t=>luma[Math.floor(w*h*t)]),peakEdge:Math.max(...edge),whitePixels:whites};
  if(spec.repeatWorldX) {
    let diff=0,max=0,inner=0;
    for(let y=0;y<h;y++) for(let c=0;c<3;c++){
      const i=y*w*3+c, d=Math.abs(rgb[i]-rgb[i+(w-1)*3]);
      diff+=d;max=Math.max(max,d);
      for(let x=1;x<w;x++)inner+=Math.abs(rgb[i+x*3]-rgb[i+x*3-3]);
    }
    info.seamMean=+(diff/(3*h)).toFixed(2);info.seamPeak=max;
    info.interiorMean=+(inner/(3*h*(w-1))).toFixed(2);
    assert(info.seamMean < (spec.edge==="steel-post"?36:8),'visible side seam');
  }
  console.log(path,w,h,info.lightnessP10_P50_P90,info.seamMean??'');
  checks[path]=info;
}
if(!process.argv.includes('--check'))write('proof/checks.json',JSON.stringify(checks,null,2)+'\n');
