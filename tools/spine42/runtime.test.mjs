// Check the packed files using the same Spine runtime as the browser client.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {pathToFileURL} from 'node:url';

const client=createRequire(new URL('../../client/package.json',import.meta.url));
const S=await import(pathToFileURL(client.resolve('@esotericsoftware/spine-core')));
const art=new URL('../../art/v4/',import.meta.url);
const {actors}=JSON.parse(readFileSync(new URL('actors.json',art),'utf8'));

for(const [id,{actions}] of Object.entries(actors)) test(id+' / published Spine animations',()=>{
  const read=ext=>readFileSync(new URL('spine/'+id+ext,art),'utf8');
  const atlas=new S.TextureAtlas(read('.atlas'));
  assert.equal(atlas.pages.length,1);
  const [page]=atlas.pages;
  assert.equal(page.name,id+'.png');
  assert(!page.pma);
  page.setTexture(new S.FakeTexture({width:page.width,height:page.height}));
  const data=new S.SkeletonJson(new S.AtlasAttachmentLoader(atlas)).readSkeletonData(read('.json'));
  const skeleton=new S.Skeleton(data);
  const active=new Set();
  function sample(clip,t) {
    skeleton.setToSetupPose();
    clip.apply(skeleton,-1,t,false,[],1,S.MixBlend.setup,S.MixDirection.mixIn);
    skeleton.updateWorldTransform(S.Physics.none);
    const order=[], xy=[];
    for(const slot of skeleton.drawOrder) {
      const piece=slot.getAttachment();
      if(!piece) continue;
      assert(piece instanceof S.RegionAttachment);
      active.add(piece.path);
      order.push(slot.data.name);
      piece.computeWorldVertices(slot,xy,xy.length,2);
    }
    assert(xy.length && xy.every(Number.isFinite),clip.name+' invalid coordinates');
    assert(order.includes('head') && order.includes('torso'),clip.name+' missing upper body');
    if(clip.name.startsWith('walk_')) {
      assert(!order.includes('stance'),clip.name+' duplicated legs');
      const far=['far-thigh','far-shin','far-boot'].map(s=>order.indexOf(s));
      const near=['near-thigh','near-shin','near-boot'].map(s=>order.indexOf(s));
      assert(Math.min(...far)>=0 && Math.max(...far)<Math.min(...near),clip.name+' wrong leg depth');
    }
    return xy;
  }
  for(const [action,{rows}] of Object.entries(actions)) {
    for(const suffix of rows===1?['']:['_FL','_BL']) {
      const clip=data.findAnimation(action+suffix);
      assert(clip?.duration>0,'Missing '+action+suffix);
      const initial=sample(clip,0);
      for(let frame=1;frame<clip.duration*60;frame++) sample(clip,frame/60);
      const end=sample(clip,clip.duration);
      if (action==='idle'||action==='walk') {
        assert.equal(end.length,initial.length);
        assert(end.every((v,i)=>Math.abs(v-initial[i])<.05),clip.name+' discontinuous loop');
      }
    }
  }
  for(const region of atlas.regions) assert(active.has(region.name),'Unused region '+region.name);
});
