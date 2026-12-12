// Local, clockwise degrees in the original atlas coordinate system.
// The exporter converts each matrix to a normal parent-relative Spine track.
const {sin,cos,PI,atan2} = Math;
const tau=2*PI;
const bound=(n,limit)=>Math.max(-limit,Math.min(n,limit));
function pivot([x,y],angle,dx=0,dy=0) {
  return new DOMMatrix().translate(x+dx,y+dy).rotate(angle).translate(-x,-y);
}
const moved=(m,[x,y])=>[m.a*x+m.c*y+m.e,m.b*x+m.d*y+m.f];

export function articulate(layers,{id,action,row,col,phase:p}) {
  const z=id.startsWith('zombie_'), runner=id==='zombie_runner', brute=id==='zombie_brute';
  const bones=Object.fromEntries(layers.map(l=>[l.name,l]));
  const {head,gear,pack}=bones;
  const m={}, b=tau*p, beat=sin(b), bounce=sin(2*b-.7), pulse=sin(PI*p);
  const sign=row ? -1 : 1;
  let gaze=0, dx=0, dy=0, load=0, swing=0, flex=0, trailing=0;
  let gx=0, gy=0, twist=0;
  switch(action) {
    case 'walk': {
      // Stabilise the line of sight relative to the swaying chest. The
      // equipment and elbows respond a little later than foot contact.
      gaze=(z ? -2.9 : -1.85)*beat + (z?1.9:.75)*cos(2*b-.45);
      dy=(z ? .9:.5)*bounce;
      trailing=(id==='commander'?3.6:2.3)*sin(b-.9)+1.1*sin(2*b-1);
      swing=(runner?9:brute?4.5:6)*sin(b-.4)*sign;
      flex=(runner?5:3)*cos(b-.65)*sign;
      gy=.95*sin(2*b-.88); gx=.65*beat; twist=1.6*sin(b-.46);
      break;
    }
    case 'idle':
      gaze=(z?2.7:1.6)*sin(b-.75)+.7*sin(2*b+.3);
      dy=.5*sin(b-.45); trailing=1.35*sin(b-1);
      swing=1.8*sin(b-.65); flex=1.65*cos(b);
      gy=.7*sin(b-.82); twist=.9*sin(b-1.22);
      break;
    case 'fire': {
      const kick=sin(PI*Math.sqrt(p))*(1-p);
      gaze=2.8*kick; dx=.7*kick; dy=-.3*kick;
      gx=2.7*kick; gy=-.9*kick; twist=3.8*kick; trailing=-2*pulse;
      break;
    }
    case 'support':
      gaze=(id==='commander' ? -3.5 : -5.2)*pulse;
      trailing=-2.4*sin(b);
      gx=-1.6*pulse; gy=-1.8*pulse;
      twist=(id==='medic'?4.8:3.2)*sin(b);
      if(id==='engineer') {gx=0;gy=0;twist=0;}
      break;
    case 'charge':
      gaze=3*sin(2*b-.5); dy=1.1*cos(2*b);
      swing=8*sin(2*b)*sign; flex=5*cos(2*b); trailing=4*sin(2*b-.7);
      break;
    case 'windup':
      gaze=-5*pulse+1.3*sin(3*b)*p;
      load=(brute?6:4)*pulse; flex=3*sin(b); trailing=-2.5*pulse;
      break;
    case 'hit':
      gaze=6.5*sin(b); dx=1.1*sin(b);
      swing=-3.5*pulse; load=-4*sin(b); trailing=-4*sin(b-.45)*pulse;
      break;
    case 'swipe': case 'slam':
      gaze=-5*sin(b); trailing=3.2*sin(b-.5)*pulse;
      load=(brute?3:5)*sin(b); flex=3*sin(b);
      break;
    case 'downed': {
      const settle=(1-p)**3;
      gaze=3*settle; dy=-1.3*settle; trailing=2*settle;
      load=-1.4*settle; gy=-.7*settle; twist=1.3*settle;
      break;
    }
  }
  if(head) m.head=pivot(head.pivot,gaze,dx,dy);
  if(pack) m.pack=pivot(pack.pivot,trailing,0,dy*.45);
  const hand=bones['near-lower'] || bones['far-lower'];
  const grip=pivot(gear?.pivot || hand?.tip || [128,80],twist,gx,gy);
  const attack=['swipe','slam'].includes(action);
  const lead=['near-lower','far-lower'].filter(n=>bones[n]).sort((a,b)=>bones[a].tip[0]-bones[b].tip[0])[0];
  for(const side of ['near','far']) {
    const u=side+'-upper', l=side+'-lower';
    const arm=bones[u], fore=bones[l], d=side==='near'?1:-1;
    if(!arm && !fore) continue;
    const elbow=fore?.pivot || arm.tip;
    const shoulder=arm?.pivot || [elbow[0]+8,elbow[1]-16];
    const wrist=fore?.tip || elbow;
    if(!z && (gear?.sprite || action!=='support')) {
      // Both palms follow the same rigid equipment transform. Point each
      // forearm at its palm while maintaining the painted shoulder joint.
      const [tx,ty]=moved(grip,wrist);
      const ax=elbow[0]-shoulder[0], ay=elbow[1]-shoulder[1];
      const da=bound(((ty-wrist[1])*ax-(tx-wrist[0])*ay)/Math.max(30,ax*ax+ay)*32,5);
      m[u]=pivot(shoulder,da);
      const [ex,ey]=moved(m[u],elbow);
      const diff=atan2(ty-ey,tx-ex)-atan2(wrist[1]-elbow[1],wrist[0]-elbow[0]);
      const bend=bound(atan2(sin(diff),cos(diff))*180/PI,9);
      m[l]=pivot(wrist,bend,tx-wrist[0],ty-wrist[1]);
    } else {
      let a=load+d*swing, turn=d*flex;
      if(!z) {a=-3*pulse;turn=4*sin(b);}
      if(attack && col===0 && (l===lead || brute)) {
        const wind=Math.min(1,p/(brute ? .25:.375));
        const drive=(.20-wind*wind*(3-2*wind));
        a+=(brute?14:24)*drive; turn+=(brute?16:27)*drive;
      }
      if(attack && col>0 && brute) {a*=.22;turn*=.18;}
      if(runner && row && action==='hit' && col===1 && side==='far') a*=.25;
      m[u]=pivot(shoulder,a);
      m[l]=m[u].multiply(pivot(elbow,turn));
    }
  }
  if(gear) {
    // Detached equipment remains on the floor. Armour and cloth have inertia.
    if(z) m.gear=pivot(gear.pivot,trailing*.75+load*.32,0,dy*.45);
    else m.gear=grip;
  }
  return m;
}
