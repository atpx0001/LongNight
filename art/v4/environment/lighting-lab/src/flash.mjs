// Review the client's four-stage contact sheets. Keep one immutable copy
// of each input in this lab, as the owner may rotate their evidence folder.
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import {rgba,dir,save} from './surface.mjs';
const report={format:'8 bit sRGB mean, rounded per channel. Coordinates relative to one panel.',
  compare:['first peak','adjusted peak','decay','off'],timing:['before','peak','after'],sources:{},probes:{}};
const files={
  'socket-east':{trousers:[96,121,48,28],crossing:[140,155,36,17],sleeve:[126,93,15,12]},
  'socket-hood':{floor:[145,112,33,20],legs:[107,121,32,24],workshop:[188,38,42,35],paint:[139,20,19,17]},
  'socket-hood-time':{drain:[239,221,34,15],wall:[296,132,33,39],van:[221,129,21,23],control:[49,144,49,29]}
};
for(const [id,points] of Object.entries(files)){
  const dest='proof/'+id+'.png',path=resolve(dir,dest);
  const from=resolve(dir,'../../../../client/evidence/webgl2-light-20261215',id+'.png');
  const source=existsSync(path)?path:from;
  report.sources[id]=save(dest,readFileSync(source));
  const {w,h,rgba:p}=rgba(path);
  const cols=id.includes('time')?3:4;
  assert.equal(w%cols,0);
  for(const [region,[sx,sy,cw,ch]] of Object.entries(points)){
    assert(sx+cw<=w/cols&&sy+ch<=h);
    const frames=[];
    for(let k=0;k<cols;k++){
      const sum=[0,0,0];
      for(let y=sy;y<sy+ch;y++)for(let x=sx;x<sx+cw;x++){
        const i=(x+k*w/cols+y*w)*4;
        for(let c=0;c<3;c++)sum[c]+=p[i+c];
      }
      frames.push(sum.map(v=>Math.round(v/(cw*ch))));
    }
    report.probes[region]={id,rect:[sx,sy,cw,ch],frames};
  }
}
for(const id of ['drain','wall','van','control']){
  const [before,peak,after]=report.probes[id].frames;
  assert.deepEqual(before,after);
  if(id==='control')assert.deepEqual(peak,before);
  else assert(peak[0]>before[0]+10);
}
save('proof/flash.json',JSON.stringify(report,null,2)+'\n');
console.log(report.probes.drain.frames,report.probes.control.frames);
