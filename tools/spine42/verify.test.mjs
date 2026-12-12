import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const base = process.env.SPINE_DIR || fileURLToPath(new URL('../../art/spine42/',import.meta.url));
const {actors} = JSON.parse(readFileSync(new URL('../../art/v4/actors.json',import.meta.url)));
for (const id of [...Object.keys(actors),'cover']) {
  test(id+' / Spine 4.2 import bundle',()=>{
    const dir = join(base,id);
    const {skeleton,bones,slots,skins,animations} = JSON.parse(readFileSync(join(dir,id+'.json')));
    assert.match(skeleton.spine,/^4\.2\.\d+$/);
    assert.equal(skeleton.images,'./images/');
    const names = new Set();
    for (const {name,parent} of bones) {
      assert(!names.has(name));
      if (name !== 'root') assert(names.has(parent),'Missing or late parent '+parent);
      names.add(name);
    }
    if(id!=='cover') {
      const parents=Object.fromEntries(bones.map(b=>[b.name,b.parent]));
      for(const name of ['head','near-upper','far-upper']) assert.equal(parents[name],'torso');
      for(const side of ['near','far']) assert.equal(parents[side+'-lower'],side+'-upper');
      assert(parents.gear || parents.pack);
      if (!id.startsWith('zombie_')) assert.equal(parents.gear,'near-lower');
    }
    const expected = id==='cover' ? ['lobby'] : Object.entries(actors[id].actions)
      .flatMap(([a,d])=>d.rows===1 ? [a] : [a+'_FL',a+'_BL']);
    assert.deepEqual(Object.keys(animations).sort(),expected.sort());
    const {attachments} = skins.find(s=>s.name==='default');
    const keys = new Set();
    for (const {name,bone,attachment} of slots) {
      assert(names.has(bone));
      if (attachment) assert(attachments[name][attachment]);
      for (const [key,data] of Object.entries(attachments[name])) {
        const file = key+'.png';
        const png = readFileSync(join(dir,'images',file));
        assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
        assert.equal(png.readUInt32BE(16),data.width);
        assert.equal(png.readUInt32BE(20),data.height);
        keys.add(file);
      }
    }
    assert.deepEqual(readdirSync(join(dir,'images')).filter(s=>s.endsWith('.png')).sort(),[...keys].sort());
    for (const [clip,tracks] of Object.entries(animations)) {
      const visible = new Map(slots.map(s=>[s.name,s.attachment]));
      for (const [slot,{attachment}] of Object.entries(tracks.slots)) {
        assert(visible.has(slot));
        for (const {time,name} of attachment) {
          if (name!==null) assert(attachments[slot][name]);
          if (!time) visible.set(slot,name);
        }
      }
      for (const [bone,transforms] of Object.entries(tracks.bones)) {
        assert(names.has(bone));
        for (const frames of Object.values(transforms)) {
          let prev = -1;
          for (const {time} of frames) {
            assert(time>prev && time>=0,clip+' / '+bone);
            prev=time;
          }
          if (/^(walk_|idle_|lobby)/.test(clip)) {
            for (const field of ['x','y','value']) {
              if (field in frames[0])
                assert(Math.abs(frames[0][field]-frames.at(-1)[field])<.001,clip+' loop '+bone);
            }
          }
        }
      }
      if (clip.startsWith('walk_')) {
        assert.deepEqual([...visible].filter(([,key])=>key).map(([s])=>s).slice(0,8),
          ['pelvis','far-boot','far-shin','far-thigh','near-boot','near-shin','near-thigh','torso']);
        for (const k of tracks.drawOrder || []) for (const change of k.offsets || [])
          assert(!/thigh|shin|boot/.test(change.slot));
        for (const slot of ['head','near-upper','near-lower'])
          assert(visible.get(slot),clip+' / missing '+slot);
        assert(tracks.bones.head.rotate.length>2,clip+' / no head movement');
        for (const side of ['near','far']) for (const part of ['thigh','shin','boot'])
          assert(tracks.bones[side+'-'+part].rotate.length>2);
      }
    }
  });
}
