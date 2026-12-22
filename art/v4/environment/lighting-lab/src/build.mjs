// node art/v4/environment/lighting-lab/src/build.mjs [--check]
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import {dir,textures,save,sample,publish} from './surface.mjs';
import {garage,passage} from './garage.mjs';
import {floor,street} from './ground.mjs';
import {pharmacy} from './pharmacy.mjs';
import {van} from './van.mjs';

import {south,shutter,repeat,object} from './auxiliary.mjs';
import {elevation} from './elevations.mjs';
import {roof,curb} from './projected.mjs';

const layout={
  'repair-van':van,'garage-north':garage,'garage-floor':floor,
  'garage-east-north':garage,'garage-east-south':garage,'east-passage':passage,
  'pharmacy-east':pharmacy,'pharmacy-south':pharmacy,asphalt:street,pavement:street,
  'garage-south':south,'west-shutter-closed':shutter,'west-shutter-open':shutter,
  'metal-wall':repeat,'concrete':repeat,'metal-roof':repeat,
  'ammo-crate':object,'medical-crate':object,'commander-ammo':object,'commander-supplies':object,'engineer-device':object,
  'store-south':elevation,'store-east':elevation,'north-south':elevation,'north-east':elevation,
  'warehouse-south':elevation,'warehouse-east':elevation,
  'store-roof':roof,'warehouse-roof':roof,'north-roof':roof,'pharmacy-roof':roof,curbs:curb
};
const changed=['garage-north','garage-east-north','garage-east-south','pharmacy-east',
  'warehouse-south','store-south','west-shutter-closed'];
const index={version:2,folder:'./art/v4/environment/lighting-lab/',base:'../ember/',
  format:'RGBA8, straight alpha, unrotated, top left, 1:1 source pixels',
  normal:{r:'tangent +X',g:'tangent +Y',b:'outward +Z',a:'source coverage',flat:[128,128,255],
    sprite:['screen-right','screen-up','to-camera'],wall:['image-right','image-up','wall-out'],ground:['world +X','world -Y','sky']},
  material:{r:'roughness',g:'specular',b:'emission mask',a:'source coverage',wet:'ground with low R and high G'},
  overrides:changed,
  passive:{'repair-van-shadow':'contact shadow','wet-amber':'reflection','wet-mint':'reflection','wet-sky':'reflection'},
  textures:{},totals:{files:0,bytes:0,rgbaBytes:0}};
const checks={};
const map=JSON.parse(readFileSync(resolve(dir,'../../../../shared/config/maps/garage-district.json')));
assert.deepEqual(map.walls.find(w=>w.id==='garage-repair-van'),{id:'garage-repair-van',x:14344,y:14316,width:144,height:64});
for(const [id,fn] of Object.entries(layout)){
  const data=sample(id,fn),out=publish(data);
  if(id==='asphalt'||id==='pavement'){
    const ref=(x,y,l)=>{const d=fn({id,i:x,j:y,l});return [d.r,d.s,...d.n]};
    for(let k=0;k<384;k+=3)for(const light of [29,57,86]){
      assert.deepEqual(ref(k,0,light),ref(k,384,light));
      assert.deepEqual(ref(0,k,light),ref(384,k,light));
    }
  }
  const {w,h}=data,src=textures[id],basis=src.projected?'sprite':src.layer==='ground'?'ground':'wall';
  assert.equal(!!out.albedo,changed.includes(id));
  const item=index.textures[id]={source:out.source.file,size:[w,h],basis,normal:out.normal.file,material:out.material.file,
    albedo:out.albedo?.file??out.source.file,anchor:src.anchor??'top-left',layer:src.layer,repeat:!!src.tile,tile:src.tile,origin:src.origin};
  for (const key of ['id','world','worldLength','footprint','height','mask','aperture','corner','cells','from','to',
    'kind','cell','states','fit','x']) if(src[key]!==undefined)item[key==='id'?'owner':key]=src[key];
  if(id==='curbs')item.cell=[704,384];
  if(src.layer==='gate')item.face='east';
  let subtotal=0;
  for(const file of [out.normal,out.material,out.albedo].filter(Boolean)){
    subtotal+=file.bytes;index.totals.files++;index.totals.rgbaBytes+=w*h*4;
  }
  item.bytes=subtotal;index.totals.bytes+=subtotal;
  checks[id]=out;
  console.log(id,w,h,subtotal+' B',out.summary.emitting+' luminous');
}
assert.equal(index.totals.files,71);
assert.equal(Object.keys(index.textures).length,32);
assert.equal(Object.values(index.textures).filter(t=>t.source.startsWith('../ember/')).length,24);
save('index.json',JSON.stringify(index,null,2)+'\n');
save('proof/checks.json',JSON.stringify(checks,null,2)+'\n');
console.log(index.totals);
