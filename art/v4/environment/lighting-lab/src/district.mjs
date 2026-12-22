// Map and client material inventory. Read only. This is a static audit,
// separate from the actual desktop captures in proof/full/.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {rgba,dir,save} from './surface.mjs';
import {repeat} from './auxiliary.mjs';
const read=p=>readFileSync(resolve(dir,p),'utf8');
const root='../../../../';
const idx=JSON.parse(read('index.json')),sets=idx.textures;
const map=JSON.parse(read(root+'shared/config/maps/garage-district.json'));
const ember=JSON.parse(read('../ember/index.json')).textures;
const support=JSON.parse(read('../../../v3/support-classes-art.json')).objects;
const model=read(root+'client/src/surface-model.ts');
// Verify the arrays as data, without executing the client or TS compiler.
const names=str=>Array.from(str.matchAll(/["']([a-z][-a-z]+)["']/g),m=>m[1]);
const catalog=model.split('export const sets = [')[1].split('];')[0];
const series=/\.\.\.\[([^\]]+)\]\.flatMap\(\w+\s*=>\s*\[([^\]]+)\][^\n]*/;
const group=catalog.match(series);assert(group);
const client=[...names(catalog.replace(series,'')),...names(group[1]).flatMap(id=>names(group[2]).map(face=>id+'-'+face))];
const overrides=names(model.split('export const albedos = new Set([')[1].split(']);')[0]);
assert.deepEqual(client.sort(),Object.keys(sets).sort());
assert.deepEqual(overrides.sort(),idx.overrides.slice().sort());
assert.deepEqual(Object.keys(ember).sort(),[...Object.keys(idx.passive),...client.filter(k=>sets[k].source.startsWith('../ember/'))].sort());
assert.deepEqual([map.grid.columns,map.grid.rows,map.grid.tileSize],[300,300,96]);
const report={
  map:map.id,grid:map.grid,world:[map.grid.columns*map.grid.tileSize,map.grid.rows*map.grid.tileSize],
  groups:client.length,overrides,passive:idx.passive,objects:[],footprints:[],roads:[],gates:[],curbs:[],repeats:[],
  floor:['pavement','asphalt','garage-floor'],supplies:map.supplies.map(p=>({...p,image:p.kind+'-crate'})),
  runtime:['roadPaint','garageTracks','rooftop','buildingBase','drizzle','rainRipples','fog','actor and object visibility']
};
for(const x of report.supplies)assert(sets[x.image]);
for(const [kind,a] of Object.entries(support)){
  const id=a.path.split('/').at(-1).split('.')[0],t=sets[id];
  for(const key of ['anchor','cell','size','states'])assert.deepEqual(t[key],a[key]);
  const n=rgba(resolve(dir,t.normal)).rgba,m=rgba(resolve(dir,t.material)).rgba;
  const frames=[];
  for(const [key,column] of Object.entries(t.states)){
    let covered=0,symbol=0,body=0;
    for(let y=0;y<t.cell[1];y++)for(let x=0;x<t.cell[0];x++){
      const j=4*(x+column*t.cell[0]+y*t.size[0]);
      if(!m[j+3])continue;
      covered++;
      if(m[j+2]===255)symbol++;
      if(n[j+1]>154||n[j+1]<100||n[j]>163)body++;
    }
    assert(covered>300&&symbol>5&&body>55,id+' '+key);
    frames.push({key,column,covered,symbol,body});
  }
  report.objects.push({id,kind,frames});
}
const tiles=map.roads;
for(const r of tiles){
  assert(r.x>=0&&r.y>=0&&r.x+r.width<=report.world[0]&&r.y+r.height<=report.world[1]);
  report.roads.push({...r,image:'asphalt',phase:[r.x%384,r.y%384]});
}
const far=map.walls.filter(w=>w.id.startsWith('landmark-'));
assert.deepEqual([map.walls.length,far.length,tiles.length,map.supplies.length],[19,8,15,3]);
const blocks={'store-block':'store','north-block':'north','pharmacy-block':'pharmacy',warehouse:'warehouse'};
for(const w of map.walls){
  const prefix=blocks[w.id],special=w.id==='garage-repair-van';
  const faces=special?{sprite:'repair-van'}:{
    east:prefix?prefix+'-east':w.height>25&&sets[w.id]?w.id:'metal-wall',
    south:prefix?prefix+'-south':w.width>25&&sets[w.id]?w.id:'concrete',
    roof:prefix?prefix+'-roof':'metal-roof'
  };
  for(const [face,id] of Object.entries(faces)){
    const t=sets[id];assert(t);
    if(t.footprint)assert.deepEqual(t.footprint,[w.width,w.height]);
    if(t.worldLength)assert.equal(t.worldLength,face==='east'?w.height:w.width);
    if(t.layer==='roof'){
      // Project corners to the same screen UVs as scene.prism(), then
      // invert them as the shader does. Unequal widths must not shear.
      const W=w.width,H=w.height,D=W+H;
      for(const [x,y] of [[0,0],[W,0],[W,H],[0,H],[W*.35,H*.69]]){
        const u=(x-y+H)/D,v=(x+y)/D;
        assert(Math.abs((u*D-H+v*D)*.5-x)<1e-8);
        assert(Math.abs((v*D-u*D+H)*.5-y)<1e-8);
      }
    }
    if(t.world)assert.deepEqual(t.world,[w.x+w.width/2,w.y+w.height/2]);
  }
  report.footprints.push({...w,faces});
}
for(const id of ['east-passage','west-shutter-open','west-shutter-closed']){
  const t=sets[id],r=id==='east-passage'?map.passages.find(p=>p.id===t.owner):map.door;
  assert.equal(t.x,r.x+r.width/2);
  assert.equal(t.worldLength,r.height);
  const [x0,y0,x1,y1]=id==='east-passage'?t.aperture:sets['west-shutter-open'].aperture;
  const n=rgba(resolve(dir,t.normal)),m=rgba(resolve(dir,t.material));
  let count=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const at=4*(y*n.w+x)+3;
    const a=id.endsWith('closed')?255:0;
    assert.equal(n.rgba[at],a);assert.equal(m.rgba[at],a);count++;
  }
  report.gates.push({id,center:[t.x,r.y+.5*r.height],checked:count,clear:!id.endsWith('closed')});
}
const sheet=sets.curbs,c=rgba(resolve(dir,sheet.material));
for(const [row,cell] of sheet.cells.entries()){
  const r=row===0?map.garage:map.walls.find(q=>q.id===cell.id);
  assert.deepEqual(cell.rect,[0,row*384,704,384]);
  assert.deepEqual(cell.footprint,[r.width,r.height]);
  assert.deepEqual(sheet.anchor,[352,244]);
  let wet=0,pixels=0,drain=0;
  for(let y=0;y<384;y++)for(let x=0;x<704;x++){
    const k=4*((row*384+y)*704+x);
    if(!c.rgba[k+3])continue;
    pixels++;
    assert(x>1&&y>1&&x<702&&y<382);
    assert.equal(c.rgba[k+2],0);
    if(c.rgba[k]===104&&c.rgba[k+1]===132)drain++;
    if(c.rgba[k]<100&&c.rgba[k+1]>120)wet++;
  }
  assert(wet>100&&drain>10);
  report.curbs.push({id:cell.id,row,anchorWorld:[r.x+r.width,r.y+r.height],pixels,wet,drain});
}
for(const id of ['metal-wall','metal-roof','concrete']){
  const [w,h]=sets[id].size;
  const args={id,w,h,l:52,r:37,g:50,b:70};
  for(let y=.5;y<h;y+=2)for(let x=.5;x<w;x+=2){
    const base=repeat({...args,x,y});
    assert.deepEqual(base,repeat({...args,x:x+w,y}));
    if(id==='metal-roof')assert.deepEqual(base,repeat({...args,x,y:y+h}));
  }
  report.repeats.push({id,size:[w,h],period:sets[id].tile});
}
save('proof/district.json',JSON.stringify(report,null,2)+'\n');
console.log({groups:client.length,overrides:overrides.length,passive:Object.keys(idx.passive).length,
  walls:map.walls.length,landmarks:far.length,roads:tiles.length,gateStates:report.gates.length,
  curbRows:report.curbs.length,states:report.objects.flatMap(o=>o.frames).length,sites:report.supplies.length});
