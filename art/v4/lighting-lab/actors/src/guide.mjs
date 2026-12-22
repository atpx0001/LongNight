// Read-only comparison of the client's fixed-time guide captures.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const home=new URL('../',import.meta.url);
const src='../../../../client/evidence/district-light-20261215/guide/';
const {PNG}=createRequire(import.meta.url)('pngjs');
const get=name=>PNG.sync.read(readFileSync(new URL(src+name+'.png',home)));
const levels=(im,i)=>.2126*im.data[i]+.7152*im.data[i+1]+.0722*im.data[i+2];
const report=[];
for(const t of [144,768,1440]){
  const [a,b]=['before','after'].map(k=>get(k+'-'+t+'-sprite'));
  assert.equal(a.width,b.width);assert.equal(a.height,b.height);
  const pair=[a,b].map(im=>{
    let covered=0,mean=0,hot=0,white=0;
    for(let k=0;k<im.data.length;k+=4){
      assert.equal(im.data[k+3],a.data[k+3]);
      if(im.data[k+3]<240)continue;
      const y=levels(im,k);
      covered++;mean+=y;hot+=Number(y>=235);white+=Number(y>=250);
    }
    return {covered,mean:+(mean/covered).toFixed(3),hot,white};
  });
  const [fullA,fullB]=['before','after'].map(k=>get(k+'-'+t));
  let rosterDiff=0;
  for(let y=0;y<fullA.height;y++)for(let x=fullA.width>>1;x<fullA.width;x++){
    const i=(y*fullA.width+x)*4;
    if(fullA.data.readUInt32LE(i)!==fullB.data.readUInt32LE(i))rosterDiff++;
  }
  assert.equal(rosterDiff,0);assert(pair[1].hot<pair[0].hot);
  report.push({phaseMs:t,alphaMismatch:0,rosterDiff,before:pair[0],after:pair[1]});
}
console.log(report);
writeFileSync(new URL('proof/guide-compare.json',home),JSON.stringify({source:src,report},null,2)+'\n');
