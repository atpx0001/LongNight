// Compile rigid Canvas draws into standard Spine 4.2 bones, region attachments
// and rotation / translation / attachment timelines. No runtime is bundled.
const rad = Math.PI / 180;
const round = v => Math.round(v*1e5)/1e5;
const angle = a => a - 360*Math.floor((a+180)/360);
const root = { x:0, y:0, rotation:0 };
function local(parent, point) {
  const a = parent.rotation*rad, c = Math.cos(a), s = Math.sin(a);
  const x = point.x-parent.x, y = point.y-parent.y;
  return { x:x*c+y*s, y:y*c-x*s, rotation:angle(point.rotation-parent.rotation) };
}

// Sort bones parent-first and slots back-to-front. Blink layers and action
// cutouts can be absent in the initial pose, so merge orders from every frame.
function order(graph) {
  const done = new Set();
  while (done.size < graph.size) {
    const n = done.size;
    for (const [key,deps] of graph) if (deps.every(d=>done.has(d))) done.add(key);
    if (done.size === n) throw Error('Cyclic order or missing parent: '+[...graph.keys()].filter(k=>!done.has(k)));
  }
  return [...done];
}

function asPng(image) {
  if (image.toDataURL) return image.toDataURL('image/png').split(',')[1];
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d').drawImage(image,0,0);
  return asPng(canvas);
}

// Remove redundant linear keys within the tolerance, retaining stepped cuts.
function simplify(keys, fields, tolerance) {
  if (keys.length < 3) return keys;
  const keep = new Set([0,keys.length-1]);
  function visit(a,b) {
    let worst = tolerance, at;
    for (let i=a+1; i<b; i++) {
      if (keys[i].curve || keys[i-1].curve) { at=i; break; }
      const f = (keys[i].time-keys[a].time)/(keys[b].time-keys[a].time);
      for (const k of fields) {
        const err = Math.abs(keys[i][k] - (keys[a][k]*(1-f)+keys[b][k]*f));
        if (err > worst) { worst=err; at=i; }
      }
    }
    if (at !== undefined) { keep.add(at); visit(a,at); visit(at,b); }
  }
  visit(0,keys.length-1);
  const list = keys.filter((_,i)=>keep.has(i));
  if (list.length===2 && fields.every(k=>Math.abs(list[0][k]-list[1][k]) < 1e-4))
    return list.slice(0,1);
  return list;
}

function sampleTimes({duration, fps, breaks=[]}) {
  const ends = [...breaks,duration];
  const result = [];
  let from = 0;
  for (const to of ends) {
    const n = Math.max(1, Math.ceil((to-from)*fps));
    for (let i=0; i<n; i++) {
      // Preserve the side of an abrupt pose change. Never interpolate between
      // different pivots while still showing the previous drawing.
      result.push({time:from+(to-from)*i/n, step:i===n-1 && to<duration});
    }
    from=to;
  }
  result.push({time:duration});
  return result;
}

function animation(clip, frames, bones, slots) {
  const out = {bones:{}, slots:{}};
  for (const bone of bones) {
    const move = [], turn = [];
    let prev;
    for (const {time,step,pose} of frames) {
      const p = pose[bone.name];
      if (!p) continue;
      const key = step ? {time,curve:'stepped'} : {time};
      let a = angle(p.rotation-bone.rotation);
      if (prev !== undefined) a = prev+angle(a-prev);
      prev = a;
      move.push({...key,x:round(p.x-bone.x),y:round(p.y-bone.y)});
      turn.push({...key,value:round(a)});
    }
    const track = {};
    if (move.some(k=>Math.abs(k.x)+Math.abs(k.y)>.0005))
      track.translate = simplify(move,['x','y'],.025);
    if (turn.some(k=>Math.abs(k.value)>.0005))
      track.rotate = simplify(turn,['value'],.035);
    if (Object.keys(track).length) out.bones[bone.name] = track;
  }
  for (const slot of slots) {
    const attachment = [];
    let prev = slot.attachment ?? null;
    for (const {time,visible} of frames) {
      const name = visible[slot.name] ?? null;
      if (name !== prev) attachment.push({time,name});
      prev = name;
    }
    if (attachment.length) out.slots[slot.name] = {attachment};
  }
  // Pose-specific overlaps (sleeves, grip, scarf) can reverse with facing.
  // Keep hidden slots stationary and encode only the changed visible slots.
  const drawOrder = [];
  let previous='[]';
  for (const {time,visible} of frames) {
    const used=slots.map((s,i)=>visible[s.name]?i:-1).filter(i=>i>=0);
    const desired=Object.keys(visible);
    const offsets=used.flatMap(i=>{
      const slot=slots[i].name;
      const offset=used[desired.indexOf(slot)]-i;
      return offset ? [{slot,offset}] : [];
    });
    const signature=JSON.stringify(offsets);
    if(signature!==previous) drawOrder.push(offsets.length?{time,offsets}:{time});
    previous=signature;
  }
  if(drawOrder.length) out.drawOrder=drawOrder;
  // An attachment-only pose (downed) has no natural end key.
  const end = round(clip.duration);
  const last = Object.values(out.bones).flatMap(b=>Object.values(b)).some(t=>t.at(-1).time===end);
  if (!last) out.bones.root = {rotate:[{time:0,value:0},{time:end,value:0}]};
  return out;
}

export function compile({origin,clips,flexOrder=false}) {
  const boneGraph = new Map([['root',[]]]), slotGraph = new Map();
  const setup = {root:{name:'root',...root}}, slots = {}, attachments = {}, png = {};
  let x0=Infinity, y0=Infinity, x1=-Infinity, y1=-Infinity;
  const point = (m,[x,y],r=0) => ({
    x:m.a*x+m.c*y+m.e-origin[0], y:origin[1]-(m.b*x+m.d*y+m.f),
    rotation:-(Math.atan2(m.b,m.a)+r)/rad
  });
  function record(parts, first) {
    const world = {root}, pose = {}, visible = {};
    let behind;
    for (const {bone,parent,slot,pivot,tip,matrix:m,boneOnly,key=slot} of parts) {
      if (bone !== 'root') {
        const dx=tip[0]-pivot[0], dy=tip[1]-pivot[1];
        world[bone] = point(m,pivot,Math.atan2(dy,dx));
        if (!boneGraph.has(bone)) boneGraph.set(bone,[parent]);
        if (boneGraph.get(bone)[0] !== parent) throw Error('Parent changed: '+bone);
      }
      if (boneOnly) continue;
      if (!slotGraph.has(slot)) slotGraph.set(slot,[]);
      const deps = slotGraph.get(slot);
      if (!flexOrder && behind && !deps.includes(behind)) deps.push(behind);
      behind = slot;
      if (visible[slot] || (slots[slot] && slots[slot].bone !== bone)) throw Error('Conflicting slot '+slot);
      slots[slot] ??= {name:slot,bone,...(first ? {attachment:key} : {})};
      visible[slot] = key;
    }
    for (const {bone,parent,slot,pivot,tip,matrix:m,boneOnly,key=slot,image,rect} of parts) {
      if (bone !== 'root') {
        if (!world[parent]) throw Error('Missing parent '+parent+' for '+bone);
        pose[bone] = local(world[parent],world[bone]);
        setup[bone] ??= {name:bone,parent,length:Math.hypot(tip[0]-pivot[0],tip[1]-pivot[1]),...pose[bone]};
      }
      if (boneOnly) continue;
      attachments[slot] ??= {};
      if (attachments[slot][key]) continue;
      if (png[key]) throw Error('Duplicate PNG '+key);
      const [x,y,width,height] = rect;
      if (image.width!==width || image.height!==height) throw Error('Image dimensions: '+key);
      const center = point(m,[x+width/2,y+height/2]);
      attachments[slot][key] = {type:'region',...local(world[bone],center),width,height};
      png[key] = asPng(image);
      if (first) for (const i of [x,x+width]) for (const j of [y,y+height]) {
        const p = point(m,[i,j]);
        x0=Math.min(x0,p.x); y0=Math.min(y0,p.y); x1=Math.max(x1,p.x); y1=Math.max(y1,p.y);
      }
    }
    return {pose,visible};
  }
  const samples = clips.map((clip,i)=>{
    const frames = sampleTimes(clip).map(({time,step},j)=>({
      time:round(time), step, ...record(clip.sample(time),i===0 && j===0)
    }));
    if (clip.name==='lobby') {
      // Independent breathing periods in the live cover don't end together.
      // Return smoothly to the first pose over the last half second.
      for (const frame of frames) {
        const t = Math.max(0,1-(clip.duration-frame.time)/.5);
        if (!t) continue;
        const f = t*t*(3-2*t);
        for (const [name,p] of Object.entries(frame.pose)) {
          const initial = frames[0].pose[name];
          for (const k of ['x','y','rotation']) p[k] += f*(initial[k]-p[k]);
        }
      }
    }
    return frames;
  });
  const data = {
    skeleton:{spine:'4.2.43',x:x0,y:y0,width:x1-x0,height:y1-y0,fps:60,images:'./images/'},
    bones:order(boneGraph).map(name=>{
      const color=name.includes('head')?'ffd166ff':name.startsWith('far-')?'ad91ffff':
        name.startsWith('near-')?'50dfb9ff':name==='gear'||name==='radio'||name==='placed-kit'?'ff6e7dff':
        name==='pack'||name==='belt'?'ffa44aff':undefined;
      return {...setup[name],color};
    }),
    slots:order(slotGraph).map(name=>slots[name]),
    skins:[{name:'default',attachments}], animations:{}
  };
  clips.forEach((clip,i)=>{
    data.animations[clip.name] = animation(clip,samples[i],data.bones,data.slots);
  });
  const json = JSON.stringify(data, (k,v)=>{
    if (typeof v !== 'number') return v;
    if (!Number.isFinite(v)) throw Error('Non-finite '+k);
    return round(v);
  },2);
  return {json,png};
}
