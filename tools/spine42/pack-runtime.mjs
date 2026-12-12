// Publish LongNight's nine battle skeletons from the editable Spine projects.
// Usage: node tools/spine42/pack-runtime.mjs [medic ...] or --check (no editor).
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync} from 'node:fs';
import {crc32, deflateSync, inflateSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const art=fileURLToPath(new URL('../../art/',import.meta.url));
const dest=join(art,'v4/spine');
const {actors}=JSON.parse(readFileSync(join(art,'v4/actors.json'),'utf8'));
const check=process.argv.includes('--check');
const requested=process.argv.slice(2).filter(id=>id!=='--check');
const ids=requested.length?[...new Set(requested)]:Object.keys(actors);
for(const id of ids) assert(Object.hasOwn(actors,id),'Unknown battle skeleton '+id);
const settings={
  pot:false, rotation:false, stripWhitespaceX:false, stripWhitespaceY:false,
  filterMin:'Nearest', filterMag:'Nearest', premultiplyAlpha:false, bleed:false,
  duplicatePadding:false, paddingX:2, paddingY:2, edgePadding:true,
  fast:true, useIndexes:false, maxWidth:2048, maxHeight:2048, alias:true, legacyOutput:false,
};

function publish(dir) {
  const pack=join(dir,'pack.json');
  writeFileSync(pack,JSON.stringify(settings));
  const mac='/Applications/Spine.app/Contents/MacOS/Spine';
  const cli=process.env.SPINE_BIN || (existsSync(mac)?mac:'Spine');
  const args=['-u','4.2.43'];
  for (const id of ids) {
    const src=join(art,'spine42',id);
    args.push('-i',join(src,id+'.spine'),'-o',dir,'-e','json',
      '-i',join(src,'images'),'-o',dir,'-n',id,'-p',pack);
  }
  const result=spawnSync(cli,args,{encoding:'utf8'});
  if(result.error) throw result.error;
  if(result.status!==0) throw Error([result.stdout,result.stderr].join('\n').split('\n')
    .filter(line=>!line.includes('Licensed to:')).join('\n'));
}

// Recompress the editor's existing scanlines without altering any pixel or
// color interpretation. Leave other layouts (e.g. PNGs with profiles) intact.
function recompress(file) {
  const png=readFileSync(file), chunks=[];
  for(let i=33; i<png.length-12; ) {
    if(png.toString('ascii',i+4,i+8)!=='IDAT') return;
    const length=png.readUInt32BE(i);
    chunks.push(png.subarray(i+8,i+8+length));
    i+=12+length;
  }
  const bytes=inflateSync(Buffer.concat(chunks));
  const compressed=deflateSync(bytes,{level:9,memLevel:9});
  if(compressed.length+57>=png.length) return;
  assert(inflateSync(compressed).equals(bytes));
  const idat=Buffer.alloc(compressed.length+12);
  idat.writeUInt32BE(compressed.length);
  idat.write('IDAT',4);
  compressed.copy(idat,8);
  idat.writeUInt32BE(crc32(idat.subarray(4,-4)),idat.length-4);
  writeFileSync(file,Buffer.concat([png.subarray(0,33),idat,png.subarray(-12)]));
}

function verify(dir,id) {
  const get=ext=>readFileSync(join(dir,id+'.'+ext));
  const png=get('png'), json=get('json'), atlas=get('atlas');
  const data=JSON.parse(json);
  assert.match(data.skeleton.spine,/^4\.2\./);
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  const width=png.readUInt32BE(16), height=png.readUInt32BE(20);
  const [page,size,...lines]=atlas.toString().trim().split(/\r?\n/);
  assert.equal(page,id+'.png');
  assert.equal(size,'size:'+width+','+height);
  const regions=new Map();
  for(let i=0;i<lines.length;i+=2) {
    const name=lines[i], bounds=lines[i+1];
    assert.match(bounds,/^bounds:\d+,\d+,\d+,\d+$/,id+' requires untrimmed, unrotated, single-page regions');
    const [x,y,w,h]=bounds.slice(7).split(',').map(Number);
    assert(x+w<=width && y+h<=height && w && h,id+'/'+name+' outside page');
    assert(!regions.has(name),'Duplicate region '+name);
    regions.set(name,[w,h]);
  }
  for(const skin of data.skins) for(const slot of Object.values(skin.attachments)) {
    for(const [name,attachment] of Object.entries(slot)) {
      assert.equal(attachment.type??'region','region');
      const path=attachment.path??attachment.name??name;
      assert(regions.has(path),'Missing '+id+'/'+path);
    }
  }
  const clips=Object.keys(data.animations);
  for(const [action,{rows}] of Object.entries(actors[id].actions))
    for (const suffix of rows===1?['']:['_FL','_BL']) assert(clips.includes(action+suffix),id+'/'+action+suffix);
  console.log(id,clips.length+' clips',regions.size+' regions',width+'x'+height);
  return json.length+atlas.length+png.length;
}

const dir=check?dest:mkdtempSync(join(tmpdir(),'longnight-spine-'));
try {
  if(!check) {
    publish(dir);
    for (const id of ids) recompress(join(dir,id+'.png'));
  }
  const bytes=ids.reduce((total,id)=>total+verify(dir,id),0);
  if(!check) {
    mkdirSync(dest,{recursive:true});
    for(const id of ids) for(const ext of ['atlas','json','png']) {
      const name=id+'.'+ext;
      copyFileSync(join(dir,name),join(dest,name));
    }
  }
  console.log(ids.length+' actors, '+bytes+' bytes');
} finally {
  if(!check) rmSync(dir,{recursive:true,force:true});
}
