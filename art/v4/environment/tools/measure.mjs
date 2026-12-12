// Read back the prepared Chrome screenshots without changing them.
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {decode} from './rgb.mjs';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'../proof'));
const scenes=['demo-before','junction','junction-west'];
const boxes={pavement:[889,460,40,33],asphalt:[1003,361,24,20],roof:[1176,263,39,46]};
const summary={boxesXYWH:boxes,source:'Desktop Chrome 1624 x 750, camera at same standing position',samples:{}};
const frames=scenes.map(s=>decode(s+'.png'));
const ui=JSON.parse(readFileSync('junction.json'));
assert.equal(ui.trialOverrides.length,0,'Use the direct local build for measurements');
for(const [i,{w,h,rgb}] of frames.entries()){
  assert(w===1624 && h===750);
  const stat={};
  for(const [name,[x,y,dx,dy]] of Object.entries(boxes)){
    const ys=[];
    for(let v=y;v<y+dy;v++)for(let u=x;u<x+dx;u++){
      const j=(v*w+u)*3;
      ys.push(Math.round(.2126*rgb[j]+.7152*rgb[j+1]+.0722*rgb[j+2]));
    }
    ys.sort((a,b)=>a-b);
    stat[name]=[.1,.5,.9].map(p=>ys[Math.round((ys.length-1)*p)]);
  }
  summary.samples[scenes[i]]=stat;
}
summary.readout='P10, P50, P90 of sRGB luma (0-255), same screen coordinates, static surfaces only.';
summary.medianFogRatio=Object.fromEntries(Object.keys(boxes).map(id=>[id,+(summary.samples['junction-west'][id][1]/summary.samples.junction[id][1]).toFixed(3)]));
for(const v of Object.values(summary.medianFogRatio))assert(v>.43 && v<.57);
console.log(JSON.stringify(summary));writeFileSync('screen-readings.json',JSON.stringify(summary,null,2)+'\n');
