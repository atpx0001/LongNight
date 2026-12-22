// Small 1:1 desktop crops. The strip only copies pixels from the client team.
import {resolve,dirname} from 'node:path';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {rgba,hash} from '../../lighting-lab/src/surface.mjs';
import {encode} from '../../tools/rgb.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const evidence=resolve(here,'../../../../../client/evidence/garage-depth-20261216');
const stage=process.argv[2]||'depth';
assert(/^[a-z0-9][a-z0-9-]*$/.test(stage));
const columns=process.argv.includes('--approved')?['before-exact',stage]:[...new Set(['before-exact','depth',stage])];
const read=name=>JSON.parse(readFileSync(resolve(evidence,name)));
const shots=['threshold','stride-2632','under','by-post','outside','toward','past','south'];
const cell=[214,150],g=4;
const w=(cell[0]+g)*columns.length-g,h=(cell[1]+g)*shots.length-g;
const sheet=Buffer.alloc(w*h*3,10);
const results={columns,rows:shots,probes:{},verified:{}};
const rounded=v=>Number(v.toFixed(2)),mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const camera=({x,y,role,facing,crop})=>({x,y,role,facing,crop});
function examine(im,p){
  const {x,y,crop}=p;
  const cx=812-crop.left,cy=375-crop.top;
  function luma(u,v){
    const k=4*(im.w*Math.floor(v)+Math.floor(u)),b=im.rgba;
    return .2126*b[k]+.7152*b[k+1]+.0722*b[k+2];
  }
  const box=(l,t,r,b)=>{
    const a=[];
    for(let dy=t;dy<b;dy++)for(let dx=l;dx<r;dx++)a.push(luma(cx+dx,cy+dy));
    return {mean:rounded(mean(a)),bright:a.filter(n=>n>92).length};
  };
  // Sample the exposed part of the emissive strip. Exclude the player and
  // centre labels. Peak and near-by wall values are not a light intensity.
  const k=Math.SQRT1_2;
  const ax=cx+k*(14654-x-14448+y),ay=cy+.5*(14654-x+14448-y)-78;
  const peaks=[];
  for(let s=Math.ceil(ax-22);s<=ax+22;s++){
    if(Math.abs(s-cx)<24||Math.abs(s-cx)>100)continue;
    const top=ay-(s+.5-ax)*k;
    if(top<3||top>=im.h-3)continue;
    peaks.push(Math.max(...[-2,-1,0,1,2].map(t=>luma(s,top+t))));
  }
  return {leftLeg:box(-11,-16,-5,-5),rightLeg:box(2,-9,14,-1),rightSole:box(10,0,16,2),
    belowSole:box(10,2,16,4),torso:box(-13,-59,13,-43),oldArrow:box(-7,20,7,25),
    exposedBeam:peaks.length?rounded(mean(peaks)):null,beamColumns:peaks.length};
}
const reference=read('before-exact/webgl2-1624.json');
for(const [i,stageName] of columns.entries()){
  const report=read(stageName+'/webgl2-1624.json');
  assert.deepEqual(report.errors,[]);
  const probes=results.probes[stageName]={};
  for(const [j,id] of shots.entries()){
    const tag='webgl2-1624-'+id;
    const p=report.data.find(p=>p.tag===tag);
    assert.deepEqual(camera(p),camera(reference.data.find(p=>p.tag===tag)));
    const img=rgba(resolve(evidence,stageName,tag+'-detail.png'));
    assert.deepEqual([img.w,img.h],[p.crop.width,p.crop.height]);
    probes[id]=examine(img,p);
    const left=812-p.crop.left-98,top=375-p.crop.top-116;
    for(let dy=0;dy<cell[1];dy++)for(let dx=0;dx<cell[0];dx++){
      const a=4*((dy+top)*img.w+left+dx);
      const b=3*((j*(cell[1]+g)+dy)*w+i*(cell[0]+g)+dx);
      img.rgba.copy(sheet,b,a,a+3);
    }
  }
  const modes=results.verified[stageName]={};
  for(const prefix of ['webgl2-1624','webgl2-844','canvas-1624','canvas-844']){
    const name=stageName+'/'+prefix+'.json';
    if(!existsSync(resolve(evidence,name)))continue;
    const r=read(name),old=read('before-exact/'+prefix+'.json');
    assert.deepEqual(r.errors,[]);
    for(const id of shots){
      const find=a=>a.data.find(p=>p.tag===prefix+'-'+id);
      assert.deepEqual(camera(find(old)),camera(find(r)));
    }
    modes[prefix]=shots.length;
  }
}
// The signed-off assault pair must match the project index and actual
// responses from both the local desktop runs and the client captures.
if(process.argv.includes('--approved')){
  const root=resolve(here,'../../../../..');
  const load=p=>JSON.parse(readFileSync(resolve(here,p)));
  const items=load('checks.json').matchedAgainstChrome;
  const index=load('../../../lighting-lab/actors/index.json').actors.assault;
  const passage=load('passage.json'),turn=load('turn.json'),jamb=load('jamb.json');
  assert.deepEqual(passage.errors,[]);assert.deepEqual(turn.errors,[]);
  assert.deepEqual(passage.art,turn.art);assert.deepEqual(turn.art,jamb.art);
  assert.deepEqual(jamb.errors,[]);assert.equal(jamb.jamb.frames.length,12);
  const version=results.approved={art:{},environment:{},checks:[]};
  for(const [kind,bytes,prefix] of [['normal',58672,'e317eac8f77a'],['material',23618,'d62251d73c0a']]){
    const p='/art/v4/lighting-lab/actors/assault-'+kind+'.png',data=readFileSync(resolve(root,'.'+p));
    const sum=hash(data);assert(sum.startsWith(prefix));assert.equal(data.length,bytes);
    assert.equal(index[kind].bytes,bytes);assert.equal(index[kind].sha256,sum);
    assert.equal(passage.art[p],sum);version.art[p]=[bytes,sum];
  }
  for(const mode of Object.keys(results.verified[stage])){
    const test=read(stage+'/'+mode+'.json');
    const expected=items.filter(p=>mode.startsWith('webgl2')||!p.includes('lighting-lab/'));
    for(const p of expected){
      const buf=readFileSync(resolve(root,'.'+p));
      assert.deepEqual(test.assets[p],[buf.length,hash(buf)],mode+' '+p);
    }
    version.environment[mode]=expected.length;
    if(mode.startsWith('webgl2'))for(const [p,asset] of Object.entries(version.art))assert.deepEqual(test.assets[p],asset);
    assert.deepEqual(test.assets['/art/v4/spine/assault.png'],[index.source.bytes,index.source.sha256]);
  }
  const m=results.probes[stage];
  assert.equal(m.threshold.leftLeg.bright,0);assert.equal(m['stride-2632'].rightLeg.bright,0);
  assert(m.threshold.rightSole.mean<m.threshold.belowSole.mean);
  assert(m.under.exposedBeam>200);
  assert.equal(passage.enter.frames.length,12);assert.equal(passage.exit.frames.length,12);
  assert(turn.patches.every(p=>p.fogOverLit.every(r=>Math.abs(.5-r)<.015)));
  version.checks=['desktop near-post crossing','signed-off actor index, bytes and hashes','client Chrome material requests','desktop walk and turn material requests','occluded samples','contact','unobstructed lamp','fog samples'];
  console.log('Approved',stage,version.art,version.environment);
}
function emit(name,bytes){
  const file=resolve(here,stage+'-'+name);
  if(process.argv.includes('--check')) assert(readFileSync(file).equals(Buffer.from(bytes)),file);
  else writeFileSync(file,bytes);
}
if(stage==='final'&&process.argv.includes('--approved')){
  // Do not duplicate the already saved comparison sheet. Check each new
  // client crop at both viewport sizes, not just the old large proof.
  assert(encode(w,h,sheet).equals(readFileSync(resolve(here,'floor-review.png'))));
  const counts={},shared={};
  for(const mode of ['webgl2-1624','webgl2-844','canvas-1624','canvas-844']){
    const r=read('final/'+mode+'.json'),o=read('before-exact/'+mode+'.json');
    assert.equal(r.data.length,11);
    assert.equal(r.data.length,o.data.length);
    for(const pose of r.data){
      assert.deepEqual(camera(pose),camera(o.data.find(p=>p.tag===pose.tag)));
      const name=pose.tag+'-detail.png';
      const data=readFileSync(resolve(evidence,'final',name));
      if(mode==='webgl2-1624'){
        assert(data.equals(readFileSync(resolve(evidence,'floor',name))),name);
        shared[name]=hash(data);
      }
    }
    counts[mode]=r.data.length;
  }
  results.final={samePositions:counts,identicalToFloor:shared,sheet:'floor-review.png'};
}else emit('review.png',encode(w,h,sheet));
emit('review.json',JSON.stringify(results,null,2)+'\n');
for(const [key,p] of Object.entries(results.probes)){
  console.log(key,results.verified[key],'bright behind wall, still / stride',p.threshold.leftLeg.bright,p['stride-2632'].rightLeg.bright,
    'right boot / below',p.threshold.rightSole.mean,p.threshold.belowSole.mean,'exposed header',p.threshold.exposedBeam,p.under.exposedBeam);
}
