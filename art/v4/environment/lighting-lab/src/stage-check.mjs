// Additional evidence check. These inputs are the client's matched real
// frames on port 18104. No browser or game scripts are modified.
import {rgba,save,dir} from './surface.mjs';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import {encode} from '../../tools/rgb.mjs';
const base=resolve(dir,'../../../../client/evidence/district-light-20261215');
const folder=resolve(base,'comparison');
const tests={
  shutter:[1153,427,43,21],leftLamp:[1110,338,23,15],road:[1033,613,49,27],street:[949,405,38,21],pavement:[178,321,90,49],roof:[461,361,38,27]
};
const result={};for(const width of [1624,844]){
 const a=rgba(folder+'/webgl2-'+width+'-east.png'),b=rgba(folder+'/webgl2-'+width+'-turn.png');
 result[width]={};
 for(const [id,patch] of Object.entries(tests)){
   const reverse=['pavement','roof'].includes(id),[bright,dim]=reverse?[b,a]:[a,b];
   const [l,t,w,h]=patch.map(n=>Math.round(n*width/1624));let r=0,d=0;
   for(let j=0;j<h;j++)for(let i=0;i<w;i++)for(let c=0;c<3;c++){
      let k=4*((t+j)*width+l+i)+c;r+=bright.rgba[k];d+=dim.rgba[k];
   }
   result[width][id]={rect:[l,t,w,h],reference:reverse?'turn':'east',ratio:+(d/r).toFixed(4)};
 }
}
for(const ranges of Object.values(result))for(const region of Object.values(ranges))
  assert(Math.abs(region.ratio-.5)<.016);
const width=300,height=339,pad=4,stride=2*width+pad;
const image=Buffer.alloc(stride*(3*height+2*pad)*3,12);
const levels=['before','after'],phases=[144,768,1440];
const counts=[0,0],guide=[];
for(const [row,ms] of phases.entries()){
  const pair={ms};let alpha;
  for(const [column,level] of levels.entries()){
    const file=resolve(base,'guide/'+level+'-'+ms);
    const sheet=rgba(file+'.png'),sprite=rgba(file+'-sprite.png');
    const opacity=Buffer.alloc(sprite.w*sprite.h);
    let lit=0;
    for(let j=0;j<sprite.rgba.length;j+=4){
      const [r,g,b,a]=sprite.rgba.subarray(j,j+4);opacity[j>>2]=a;
      if(a>=128&&r*.2126+g*.7152+b*.0722>=210)lit++;
    }
    if(alpha)assert(alpha.equals(opacity));else alpha=opacity;
    pair[level]=lit;counts[column]+=lit;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const k=4*((y+147)*sheet.w+445+x);
      sheet.rgba.copy(image,3*(column*(width+pad)+x+(row*(height+pad)+y)*stride),k,k+3);
    }
  }
  assert(pair.before>pair.after);
  guide.push(pair);
}
const sheet=save('proof/full/studio.png',encode(stride,3*height+2*pad,image));
const {readFileSync}=await import('node:fs');
const map=JSON.parse(readFileSync(resolve(base,'coverage/map.json')));
const expected=JSON.parse(readFileSync(resolve(dir,'proof/checks.json')));
const found=[...new Set(map.rows.flatMap(t=>t.found))].sort();
assert.deepEqual(found,Object.keys(expected).sort());
const maps=Object.values(expected).flatMap(t=>[t.normal,t.material,t.albedo].filter(Boolean));
for(const {file,sha256} of maps)assert.equal(map.digests['/art/v4/environment/lighting-lab/'+file],sha256,file);
assert.equal(map.rows.length,42);
const report={
  materialAgreement:{probes:map.rows.length,source:'coverage/map.json',bound:found,filesWithMatchingSHA256:maps.length},
  camera:'desktop Chrome, client/evidence/district-light-20261215',
  fog:{source:'comparison/webgl2-{1624,844}-{east,turn}.png',value:'sum of RGB behind fog / sum of RGB in sight, fixed static locations',samples:result},
  studio:{source:'guide/{before,after}-{144,768,1440}[-sprite].png',sheet,
    layers:'matched alpha per sprite, Y709 >= 210, alpha >= 128',
    strengthBefore:[.87,.78],strengthAfter:[.76,.68],guide,counts,percentReduction:+(100*(1-counts[1]/counts[0])).toFixed(2)}
};
save('proof/full/stage-check.json',JSON.stringify(report,null,2)+'\n');
console.log('Fog',Object.values(result).map(o=>Object.values(o).map(t=>t.ratio)),'Guide',guide,counts);
