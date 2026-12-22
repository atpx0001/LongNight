// Offline sprite press. npm dependencies are provided by the art toolchain.
import assert from 'node:assert/strict';
import {manifest,grids,sha,write,local} from './catalog.mjs';
import {readFileSync} from 'node:fs';
import {atlas,PNG} from './ink.mjs';
import {hud} from './hud.mjs';
import {roles} from './roles.mjs';
import {support} from './support.mjs';
import {skills} from './skills.mjs';
const glyphs={...hud,...roles,...support,...skills};
const emit=process.argv.includes('--write');
const report={runtimePNG:0,frames:0,files:{},bounds:{}};
for(const [sheet,rows] of Object.entries(grids)){
  const bytes=atlas(rows,glyphs),f=manifest.sheets[sheet];
  const img=PNG.sync.read(bytes);
  assert.deepEqual([img.width,img.height],f.size);
  assert.equal(bytes[24],8);assert.equal(bytes[25],6);
  for(const [id,[sx,sy,w,h]] of Object.entries(f.frames)){
    let xMin=32,yMin=32,xMax=-1,yMax=-1,n=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const a=img.data[4*((sy+y)*img.width+sx+x)+3];
      assert(a===255||a===0,id);
      if(!a)continue;
      xMin=Math.min(xMin,x);xMax=Math.max(xMax,x);
      yMin=Math.min(yMin,y);yMax=Math.max(yMax,y);n++;
    }
    assert(n>55,id);
    assert(xMin>=1&&yMin>=1&&xMax<=30&&yMax<=30,'transparent margin '+id);
    report.bounds[id]=[xMin,yMin,xMax,yMax,n];
    report.frames++;
  }
  if(emit)write(f.path,bytes);
  assert(readFileSync(new URL(f.path,local)).equals(bytes),f.path);
  report.files[f.path]={size:f.size,bytes:bytes.length,sha256:sha(bytes)};
  report.runtimePNG+=bytes.length;
}
const index=JSON.stringify(manifest,null,2)+'\n';
if(emit)write('index.json',index);
assert.equal(readFileSync(new URL('index.json',local),'utf8'),index);
if(emit)write('proof/atlas-check.json',JSON.stringify(report,null,2)+'\n');
console.log('files',Object.keys(report.files).length,'mapped',report.frames,'bytes',report.runtimePNG);
