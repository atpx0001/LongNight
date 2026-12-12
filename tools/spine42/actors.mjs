import { separate } from './separate.mjs';
import { articulate } from './articulate.mjs';
// Offline adapter for the actual Canvas rig. Only the part masks are rasterized.
// Every sample retains the unscaled local pivot and world transform of each part.
import { drawActorRig, bind, gait } from '/client/dist/actor-rig.js';
import { poseColumn, strideDuration, timings } from '/client/dist/animation.js';

function recorder() {
  const ctx = document.createElement('canvas').getContext('2d');
  const stack = [];
  let path, clips = [], calls = [];
  const api = {
    save() { ctx.save(); stack.push(clips); },
    restore() { ctx.restore(); clips = stack.pop(); },
    beginPath() { path = new Path2D(); },
    clip(shape = path) { clips = [...clips, { shape, matrix: ctx.getTransform() }]; },
    drawImage(...args) { calls.push({ args, clips, matrix: ctx.getTransform() }); },
  };
  for (const name of ['translate', 'rotate']) api[name] = ctx[name].bind(ctx);
  for (const name of ['roundRect', 'ellipse', 'rect']) api[name] = (...args) => path[name](...args);
  return frame => {
    calls = [];
    drawActorRig(api, frame);
    if (stack.length || clips.length) throw Error('Unbalanced rig transforms');
    return calls;
  };
}

function cut({ args, clips, matrix }) {
  const [x,y,w,h] = args.slice(-4);
  const sheet = document.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  const ink = sheet.getContext('2d', {willReadFrequently:true});
  const offset = new DOMMatrix().translate(-x,-y);
  for (const clip of clips) {
    ink.setTransform(offset.multiply(matrix.inverse()).multiply(clip.matrix));
    ink.clip(clip.shape);
  }
  ink.imageSmoothingEnabled = false;
  ink.setTransform(offset);
  ink.drawImage(...args);
  // Trim transparent margins, keeping original pixel density and offsets.
  const pixels = ink.getImageData(0,0,w,h);
  let left = w, top = h, right = -1, bottom = -1;
  for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
    if (pixels.data[4*(j*w+i)+3] === 0) continue;
    left = Math.min(left,i); right = Math.max(right,i);
    top = Math.min(top,j); bottom = Math.max(bottom,j);
  }
  if (right < 0) return null;
  sheet.width = right-left+1;
  sheet.height = bottom-top+1;
  ink.putImageData(pixels,-left,-top);
  return {image:sheet, rect:[x+left,y+top,sheet.width,sheet.height]};
}

function links(id,row,action,calls) {
  const [split,hip,kl,al,kr,ar] = bind[id][row];
  const heavy = id === 'zombie_brute';
  const knee = id === 'sniper' || (heavy && row) ? 137 : 130;
  const down = action==='downed', walk = action==='walk';
  const parts = [];
  const add = (slot,parent,pivot,tip,bone=slot) => parts.push({slot,bone,parent,pivot,tip});
  const x=walk?split:128, y=down?160:walk?hip:calls.at(-1).args.at(-1)-3;
  add(walk?'pelvis':'stance','root',[split,hip],[split+9,hip],'pelvis');
  if(walk) {
    // The order is the painter's order, independent of the current stride.
    // The front row shows the screen-right leg in front, the back row the left.
    for (const side of ['far','near']) {
      const right = (side === 'near') === (row === 0);
      const hx = split + (right ? 1 : -1) * (heavy ? 12 : 9);
      const kx = right ? kr : kl, ax = right ? ar : al;
      const ankle = [ax,151], joint = [kx,knee];
      add(side+'-boot',side+'-shin',ankle,[ax-16,159]);
      add(side+'-shin',side+'-thigh',joint,ankle);
      // On the engineer the red bag conceals a thigh. The rig reuses
      // the opposite panel, rotated about the original panel's hip.
      const borrow = right && id === 'engineer';
      add(side+'-thigh','pelvis',[borrow ? split-9 : hx,hip],borrow ? [kl,knee] : joint);
    }
    if (calls.length!==8) throw Error('Unexpected walk rig '+id);
  }
  add('torso','pelvis',[x,y],down?[75,160]:[x,55]);
  return parts;
}

// Parent chains survive attachment swaps. A hidden upper arm can still carry a
// visible hand. Use a joint without a region where the drawing has no pixels.
function attach(layers,labels,calls,key,info) {
  const moves=articulate(layers,info);
  const base=calls.at(-1).matrix;
  const body=labels.at(-1);
  const walk=info.action==='walk';
  const list=walk ? [] : [{...labels[0],...layers[0].sprite,matrix:calls[0].matrix,
    boneOnly:!layers[0].sprite,key:key+'-stance'}];
  const pieces=layers.slice(2);
  const byName=Object.fromEntries(pieces.map(part=>[part.name,part]));
  const carried=!info.id.startsWith('zombie_');
  const placed=info.id==='engineer' && info.action==='support' && info.col>=1;
  const handDown=info.action==='slam' && (info.col===1 || info.col===2) ||
    placed && info.col===1;
  const farRadio=info.id==='commander' && info.action==='support' && info.col===1 && !info.row;
  for(const side of ['near','far']) {
    const u=side+'-upper',l=side+'-lower';
    function joint(name,pivot,tip) {
      byName[name]={name,pivot,tip};
      pieces.push(byName[name]);
    }
    if(carried && side==='near' && byName.gear && !byName[l]) {
      const g=byName.gear.pivot;
      joint(l,byName[u]?.tip || [g[0]+20,g[1]+8],g);
    }
    if(byName[l] && !byName[u]) {
      const e=byName[l].pivot;
      joint(u,[e[0]+8,e[1]-16],e);
    }
  }
  list.push({...body,...layers[1].sprite,matrix:base,key:key+'-torso'});
  for(const {name,pivot,tip,sprite} of pieces) {
    const ground=placed && name==='gear';
    const radio=farRadio && name==='gear';
    const belt=carried && info.action==='downed' && name==='gear';
    const bone=ground?'placed-kit':radio?'radio':belt?'belt':name;
    const parent=ground?'root':radio?'far-lower':name.endsWith('-lower')?name.replace('-lower','-upper'):
      bone==='gear' && carried?'near-lower':'torso';
    let matrix=moves[name]?base.multiply(moves[name]):base;
    // During ground contact keep the hand in atlas space. Rotate the sleeve
    // between its moving shoulder and planted elbow, rather than sliding it.
    const released=placed && info.col===2 && name.startsWith(info.row?'near-':'far-');
    if (ground || ((handDown || released) && name.endsWith('-lower'))) matrix=new DOMMatrix();
    if((handDown || released) && name.endsWith('-upper')) {
      const [x,y]=pivot;
      const [ex,ey]=byName[name.replace('-upper','-lower')]?.pivot || tip;
      const s=base.transformPoint({x,y});
      const turn=Math.atan2(ey-s.y,ex-s.x)-Math.atan2(ey-y,ex-x);
      matrix=new DOMMatrix().translate(s.x,s.y).rotate(turn*180/Math.PI).translate(-x,-y);
    }
    list.push({slot:bone,bone,parent,pivot,tip,matrix,boneOnly:!sprite,...sprite,key:key+'-'+name});
  }
  return list;
}

const skills = { zombie_common:'zombie_swipe', zombie_runner:'zombie_runner_charge', zombie_brute:'zombie_brute_smash' };
const json = async path => (await fetch(path)).json();
export async function actor(id) {
  const {parts}=await (id.startsWith('zombie_') ? import('./infected-parts.mjs') : import('./crew-parts.mjs'));
  const {actors,anchor} = await json('/art/v4/actors.json');
  const skill = skills[id] && (await json('/shared/config/skills/'+skills[id]+'.json')).params;
  const fire = timings[id];
  const ms = {
    idle:1000/gait[id][3], walk:strideDuration(id), downed:600,
    fire:fire && fire[0]+fire[1], support:315, hit:140, swipe:160, slam:320,
    windup:skill?.windupMs, charge:skill && 1000*skill.length/skill.speed
  };
  const clips = [], images = new Map(), capture = recorder();
  // Use a fully articulated setup pose, so the artist can select both legs.
  const actions = actors[id].actions;
  for (const action of ['walk', ...Object.keys(actions).filter(a => a !== 'walk')]) {
    const {rows,cols,path} = actions[action];
    const image = new Image();
    image.src = '/art/v4/'+path;
    await image.decode();
    if (image.width !== cols*256 || image.height !== rows*200 || !ms[action])
      throw Error('Unexpected sheet or duration: '+path);
    const duration = ms[action]/1000;
    const changes = action === 'walk' ? [] : action === 'fire' ? [fire[0]/ms.fire]
      : action === 'swipe' ? [.375] : action === 'windup' ? [.35]
      : Array.from({length:cols-1},(_,i)=>(i+1)/cols);
    for (let row=0; row<rows; row++) {
      const name = action + (rows === 1 ? '' : row ? '_BL' : '_FL');
      function frame(t) {
        const phase = t/duration;
        const column = action === 'fire' ? +(phase+1e-9 >= changes[0])
          : poseColumn(action,phase+1e-9,cols);
        return { image, row, column, mirror:false, motion:{
          skin:id, action, phase, stride:phase, time:t, move:+(action==='walk'), seed:0
        }};
      }
      clips.push({name, duration, breaks:changes.map(p=>p*duration),
        fps:action==='idle' ? 24 : action==='downed' ? 2 : 120,
        draw:(ctx,t)=>drawActorRig(ctx, frame(t)),
        sample(t) {
          const pose = frame(t);
          const calls = capture(pose);
          const labels = links(id,row,action,calls);
          const walk = action==='walk';
          const col=walk ? 0 : pose.column;
          const key=name+(changes.length?'-'+(col+1):'');
          const info={id,action,row,col,phase:pose.motion.phase};
          if (!images.has(key)) {
            const walkCut=walk?cut(calls.at(-1)):null;
            // The lean in these clips is registered against one planted stance.
            // Changing the legs under it introduces a jump at the knee.
            const fixed=(action==='support' && id!=='engineer') || (id==='zombie_brute' && action==='windup');
            const seam=walk || action==='downed'?0:fixed?calls.at(-1).args.at(-1):calls[0].args.at(-3);
            const layers=separate({...info,image,walkCut,seam,pieces:parts(id,action,row,col)});
            if(fixed) layers[0].sprite=cut(calls[0]);
            const legs=walk?calls.slice(0,-1).map((c,i)=>({
              ...cut(c),...labels[i],key:key+'-'+labels[i].slot
            })):[];
            images.set(key,{layers,legs});
          }
          const {layers,legs}=images.get(key);
          return [...legs.map((piece,i)=>({...piece,matrix:calls[i].matrix})),
            ...attach(layers,labels,calls,key,info)];
        }
      });
    }
  }
  return {origin:anchor,clips,flexOrder:true};
}
