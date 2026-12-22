// Offline art pass after the ordinary Spine 4.2 pack. No editor, code change
// or extra texture is needed in the game. Input is always the editable RGBA
// attachment art, never a previously processed page.
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {ink} from './ember-paint.mjs';
import {temper} from './ember-neutral.mjs';

const {PNG} = createRequire(import.meta.url)('pngjs');
const v4 = new URL('../', import.meta.url);
const get = path => readFileSync(new URL(path,v4));
const ids = Object.keys(JSON.parse(get('actors.json')).actors);
const digest = data => createHash('sha256').update(data).digest('hex');

export function pageFor(id, {neutral=true}={}) {
  assert(ids.includes(id));
  const file = 'spine/'+id;
  const labels = get(file+'.atlas').toString().trim().split(/\r?\n/);
  assert.equal(labels.shift(), id+'.png');
  const [width,height] = labels.shift().substring(5).split(',').map(Number);
  const original = new PNG({width,height}), paint = new PNG({width,height});
  const actual = PNG.sync.read(get(file+'.png'));
  assert.deepEqual([actual.width,actual.height],[width,height]);
  const boxes = new Map();
  for (let i=0; i<labels.length; i+=2) {
    const key = labels[i];
    assert.match(key,/^[a-zA-Z0-9_-]+$/);
    assert.match(labels[i+1],/^bounds:\d+,\d+,\d+,\d+$/);
    const rect = labels[i+1].slice(7);
    const [x,y,w,h] = rect.split(',').map(Number);
    const sprite = PNG.sync.read(get('../spine42/'+id+'/images/'+key+'.png'));
    assert.deepEqual([sprite.width,sprite.height],[w,h],id+'/'+key);
    assert(x+w<=width && y+h<=height);
    const hash = digest(sprite.data);
    // Multiple clips can use exactly the same packed stance or boot.
    if (boxes.has(rect)) {
      assert.equal(boxes.get(rect),hash,'Diverging alias '+id+'/'+key);
      continue;
    }
    boxes.set(rect,hash);
    PNG.bitblt(sprite,original,0,0,w,h,x,y);
    ink(id,key,sprite);
    if(neutral) temper(id,key,sprite);
    PNG.bitblt(sprite,paint,0,0,w,h,x,y);
  }
  const counts = {width,height,regions:labels.length/2,unique:boxes.size,clips:Object.keys(JSON.parse(get(file+'.json')).animations).length,
    painted:0, alphaChanges:0};
  for (let n=0; n<paint.data.length; n+=4) {
    const a=original.data[n+3];
    if (a!==paint.data[n+3] || a!==actual.data[n+3]) counts.alphaChanges++;
    if(a && original.data.readUInt32LE(n)!==paint.data.readUInt32LE(n)) counts.painted++;
  }
  assert.equal(counts.alphaChanges,0,id+' alpha differs from source');
  return {original, paint, actual, counts, file};
}

export function run(write) {
  const report={};
  const pages=[];
  for (const id of ids) {
    const {paint,actual,counts,file} = pageFor(id);
    // Our indexed ramps repeat across poses. Filter 0 compresses those exact
    // byte runs better than inter-row differences, without palette reduction.
    const png=PNG.sync.write(paint,{filterType:0,deflateLevel:9,deflateStrategy:0});
    assert.equal(PNG.sync.read(png).data.equals(paint.data),true);
    if (!write) assert(actual.data.equals(paint.data),id+' page out of date');
    pages.push([file+'.png',png]);
    report[id]={...counts,bytes:png.length,rgba:digest(paint.data),
      skeleton:digest(get(file+'.json')),atlas:digest(get(file+'.atlas'))};
    console.log(id,counts.regions+' regions',counts.painted+' texels',png.length+' B');
  }
  if (write) {
    for(const [file,bytes] of pages) writeFileSync(new URL(file,v4),bytes);
    writeFileSync(new URL('proof/ember-checks.json',v4),JSON.stringify(report,null,2)+'\n');
  }
  return report;
}

if(import.meta.main) run(process.argv.includes('--write'));
