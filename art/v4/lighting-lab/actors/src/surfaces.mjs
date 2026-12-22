import {regional,swatches} from './crew.mjs';
// Hand-placed landmarks are in untrimmed attachment texels, +x right, +y down.
// Use the geometry of the art and the rig, never a luminance/emboss filter.
// The little planar changes should be legible even at 1/2 scale.
const clamp = (x,a=0,b=1) => Math.max(a,Math.min(x,b));
const mix = (a,b,k) => a+(b-a)*k;
const roundTo = (v,n=6) => Math.round(v*n)/n;
const circle = (x,y,cx,cy,rx,ry) => ((x-cx)/rx)**2+((y-cy)/ry)**2;
const smooth = a => { const t=clamp(a); return t*t*(3-2*t); };

// [roughness, specular, exposure to rain, emission]. Small hard surfaces have a
// deliberately separate response from the cloth, even when the RGB matches.
export const finishes={
  ...swatches,
  ink:     [.95,.04,.02,0],
  hair:    [.65,.18,.19,0],
  face:    [.74,.13,.08,0],
  skin:    [.76,.12,.09,0],
  scar:    [.67,.17,.16,0],
  scarf:   [.79,.11,.14,0],
  twill:   [.89,.06,.06,0],
  canvas:  [.83,.09,.11,0],
  leather: [.69,.17,.17,0],
  rubber:  [.92,.06,.05,0],
  shell:   [.45,.38,.24,0],
  buckle:  [.33,.62,.20,0],
  iron:    [.49,.41,.19,0],
  plate:   [.40,.52,.28,0],
  rolled:  [.31,.64,.33,0],
  enamel:  [.43,.44,.29,0],
  eye:     [.63,.10,.03,.25]
};

// Commander: hair crown centre, temple, cheek and jaw. The back poses have
// only a strip of skin on the left. Include both independent fire exposures.
const commanderHead={
  idle_FL:      [23,13, 13,15,14,22, 8,26],
  idle_BL:      [18,14,  6,19, 8,23, 7,27],
  walk_FL:      [19,12, 10,15,12,22, 8,26],
  walk_BL:      [19,14,  8,20,10,23, 8,26],
  'fire_FL-1':  [22,13, 13,17,15,22,11,29],
  'fire_FL-2':  [21,13, 11,16,13,22,10,28],
  'fire_BL-1':  [17,14,  8,19, 9,24, 8,26],
  'fire_BL-2':  [17,14,  7,19, 8,24, 7,26],
  'support_FL-1':[19,13,10,15,12,22, 9,27],
  'support_FL-2':[19,13,10,15,12,22, 9,27],
  'support_FL-3':[19,13,10,15,12,22, 9,27],
  'support_BL-1':[19,14, 9,20,11,23, 9,26],
  'support_BL-2':[19,14, 9,19,10,24,10,27],
  'support_BL-3':[19,14, 8,19, 9,24, 9,27],
  downed:       [16,14,18,17,21,22,26,21]
};

// Brute: line where brim meets skull, then point below the eye. A helmet
// tilts steeply during hit and slam, so each exposure has its own hinge.
const hardHat={
  idle_FL: [4,20,39,17,16,21], idle_BL:[3,19,39,19],
  walk_FL: [3,20,37,16,17,21], walk_BL:[3,21,38,14],
  'windup_FL-1':[4,20,38,16,17,21], 'windup_FL-2':[3,19,38,16,18,20],
  'windup_BL-1':[4,20,38,16], 'windup_BL-2':[4,17,35,13],
  'slam_FL-1':[4,24,41,18,20,26], 'slam_FL-2':[3,22,38,14,16,23],
  'slam_FL-3':[3,23,38,14,16,24], 'slam_FL-4':[3,21,37,15,16,22],
  'slam_BL-1':[4,25,38,17], 'slam_BL-2':[3,23,34,12],
  'slam_BL-3':[3,23,32,12], 'slam_BL-4':[3,22,36,12],
  'hit_FL-1':[17,5,39,26,19,14], 'hit_FL-2':[4,27,39,13,17,26],
  'hit_BL-1':[17,5,20,31], 'hit_BL-2':[3,23,33,7],
  downed_FL:[3,25,31,10,17,23], downed_BL:[4,20,28,7]
};

// [sternum X, Y, belt X, Y]. The torso rectangles contain holes for other
// attachments, buried joints, the belt and occasionally the upper legs.
// The cross harness is modelled on the back independently of those holes.
const core={
  commander:{
    idle_FL:[45,21,44,62], idle_BL:[46,21,47,48],
    walk_FL:[46,20,49,57], walk_BL:[46,21,55,49],
    'fire_FL-1':[54,15,70,51], 'fire_FL-2':[68,14,73,49],
    'fire_BL-1':[42,17,58,52], 'fire_BL-2':[52,16,69,51],
    'support_FL-1':[38,24,33,50], 'support_FL-2':[37,23,34,49],
    'support_FL-3':[39,22,37,49], 'support_BL-1':[36,22,32,51],
    'support_BL-2':[39,20,41,52], 'support_BL-3':[49,23,49,52],
    downed:[44,22,81,22]
  },
  zombie_brute:{
    idle_FL:[45,28,49,65], idle_BL:[56,29,55,64],
    walk_FL:[32,27,39,62], walk_BL:[57,28,60,61],
    'windup_FL-1':[32,25,46,59], 'windup_FL-2':[61,29,69,65],
    'windup_BL-1':[45,24,60,60], 'windup_BL-2':[62,32,74,66],
    'slam_FL-1':[54,36,64,64], 'slam_FL-2':[28,24,61,52],
    'slam_FL-3':[26,21,62,48], 'slam_FL-4':[42,25,55,61],
    'slam_BL-1':[81,26,99,53], 'slam_BL-2':[47,24,75,46],
    'slam_BL-3':[46,21,73,41], 'slam_BL-4':[43,25,66,57],
    'hit_FL-1':[75,33,58,62], 'hit_FL-2':[55,38,69,78],
    'hit_BL-1':[63,27,55,61], 'hit_BL-2':[52,32,65,73],
    downed_FL:[59,24,92,23], downed_BL:[64,22,92,24]
  }
};

// Anchor a cylinder to a bone in attachment space (the atlas is unrotated).
// Direction is along the bone, never relative to a stage light.
function axis(a) {
  const angle=(a.rotation||0)*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
  const px=a.width*.5-(a.x||0)*c-(a.y||0)*s;
  const py=a.height*.5-(a.x||0)*s+(a.y||0)*c;
  return {px,py,c,s};
}
function axes(x1,y1,x2,y2) {
  const length=Math.hypot(x2-x1,y2-y1);
  return {px:x1,py:y1,c:(x2-x1)/length,s:(y2-y1)/length,length};
}

// Interval centres follow the two scarf tails, fingers, leg gap and worn
// edges. A hole cut for another slot is not treated as a surface normal.
function bands(w,h,alpha) {
  const x0=new Uint16Array(w*h),x1=x0.slice(),y0=x0.slice(),y1=x0.slice();
  function scan(a,b,across,step,rows,n){
    for(let i=0;i<rows;i++){
      for(let j=0;j<n;){
        const offset=i*across;
        if(!alpha[offset+j*step]){j++;continue;}
        const start=j++;
        while(j<n && alpha[offset+j*step])j++;
        for(let k=start;k<j;k++){a[offset+k*step]=start;b[offset+k*step]=j;}
      }
    }
  }
  scan(x0,x1,w,1,h,w);scan(y0,y1,1,w,w,h);
  return {x0,x1,y0,y1};
}

export function model(id,key,a,data){
  const {width:w,height:h}=a;
  const [,pose,part]=key.match(/^(.*?)-([a-z].*)$/);
  const heavy=id==='zombie_brute',rear=pose.includes('_BL'),down=pose.startsWith('downed');
  const upper=part.endsWith('-upper'),lower=part.endsWith('-lower');
  const boot=part.endsWith('boot'),shin=part.endsWith('shin');
  const alpha=Uint8Array.from({length:w*h},(_,i)=>data[4*i+3]);
  const {x0,x1,y0,y1}=bands(w,h,alpha);
  const at=(x,y)=>x>=0 && x<w && y>=0 && y<h && alpha[x+w*y]>120;
  const bone=axis(a);
  if(!core[id])return regional(id,pose,part,data,w,h,bone,axes,{x0,x1,y0,y1},at);
  const head=heavy?hardHat[pose]:commanderHead[pose];
  const body=axes(...core[id][pose]);
  const brim=heavy?axes(...head):null;
  return (i)=>{
    const u=i%w,v=Math.floor(i/w),x=u+.5,y=v+.5;
    const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
    const ax=x-bone.px, ay=y-bone.py;
    const along=ax*bone.c+ay*bone.s, across=ay*bone.c-ax*bone.s;
    const du=x-body.px,dv=y-body.py;
    const toBelt=du*body.c+dv*body.s, lateral=du*body.s-dv*body.c;
    const localX=(2*x-x0[i]-x1[i])/Math.max(5,x1[i]-x0[i]);
    const localY=(2*y-y0[i]-y1[i])/Math.max(5,y1[i]-y0[i]);
    const exposed=!at(u,v-2),sole=!at(u,v+2);
    const width=x1[i]-x0[i],height=y1[i]-y0[i];
    const cool=b>=r+4, rust=r>g*1.32 && r>b*1.20;
    const aqua=g>=r*1.35 && b>=r*1.24 && g>b*.75 && g>40;
    const ink=Math.max(r,g,b)<37;
    let nx=0,ny=0,mat='twill';
    // Normal XY is authored in screen-down here. bake.mjs flips Y once.
    const set=(X,Y,k=1)=>{nx=mix(nx,X,k);ny=mix(ny,Y,k);};
    const dome=(cx,cy,rx,ry,p=.84,k=1)=>set((x-cx)*p/rx,(y-cy)*p/ry,k);
    const bulge=(cx,cy,rx,ry,p,k=1)=>{
      const d=circle(x,y,cx,cy,rx,ry);
      if(d<1) dome(cx,cy,rx*.78,ry*.78,p,k*smooth((1-d)*2));
    };
    const cylinder=(radial,end,k=1)=>set(-bone.s*radial+bone.c*end,bone.c*radial+bone.s*end,k);
    const clothLeg=(boots=false)=>{
      const low=boots || (part==='stance' && v>=h-(heavy?18:16));
      // One leg on either side of the stance. Use a separate front face
      // and angled bevel for the hard knee guard and the tread.
      set(localX*.78,localY*.36-.08);
      if(low){
        mat=v>=h-5?'rubber':'leather';
        set(roundTo(localX*.63,4),v>=h-5?.52:roundTo(localY*.77-.25,4));
        if(sole && v>=h-4)set(0,.74);
      }else if(!heavy && cool && g>93 && b>111){
        mat='shell';set(roundTo(localX*.67,4),roundTo(localY*.46-.2,4));
      }else if(!heavy && rust){
        mat='leather';ny-=.12;
      }else if(heavy && r>90 && r>b+9 && g>b*.95){
        mat=r>165 && g>135?'canvas':'scar';
        nx+=localX*.1;
      }else{
        const fold=Math.sin(x*.16+y*.45);
        ny+=fold>.48?.14:fold<-.46?-.16:0;
      }
    };

    if(part==='head' && !heavy){
      const [cx,cy,tx,ty,mx,my,jx,jy]=head;
      const skin=r>g*1.09 && r>b*1.13 && r>53;
      const temple=circle(x,y,tx,ty,6,5)<1;
      const face=skin && (y>ty-4 || down) && (x<mx+(rear?5:12) || down);
      if(face || (temple && !rear && !cool)){
        mat='face';
        dome(mx+2,my,11,10,.74);
        // The nose has two flat planes, the orbital shadow sits under
        // the brow. Cheek, jaw and ear turn away at different angles.
        if(!down){
          set(-.37,-.05,.24);
          bulge(mx+1,my,7,5,.58,.78);
          bulge(mx+7,my-2,3,4,.64,.83);
          if(x<mx-1 && x>=mx-6 && y>my-5 && y<my+1)
            set(x<mx-3?-.78:-.22,y<my-3?-.4:.19,.84);
          if(Math.abs(x-tx)<5 && y>ty-1 && y<ty+2) set(-.41,.48,.57);
          bulge(jx+2,jy,6,4,.66,.75);
          if(y>my+4) ny+=.24;
        }else{bulge(jx,jy,6,6,.63);}
      }else{
        mat='hair';
        dome(cx,cy,16,14,.82);
        // Five overlapping swept locks and a dark undercut, not a flat cap.
        for(const [dx,dy,rx,ry] of [[-10,1,6,7],[-5,-4,7,6],[2,-5,8,5],[8,-2,8,6],[5,4,10,7]])
          bulge(cx+dx,cy+dy,rx,ry,.77,.45);
        if(y>cy+4)ny+=.11;
        if(exposed && y<cy+1)ny-=.14;
      }
    }else if(part==='head'){
      const bx=x-brim.px,by=y-brim.py;
      const z=bx*brim.c+by*brim.s,dist=by*brim.c-bx*brim.s;
      const [,,,,ex=10,ey=23]=head;
      if(dist<1.8 || (dist<4 && rust && g>b+9)){
        mat='enamel';
        const t=2*z/brim.length-1;
        const crown=roundTo(.84*t,6);
        const arc=dist>-.8?.47:dist>-3?-.79:roundTo((dist+1.5)/16,6);
        set(brim.c*crown-brim.s*arc,brim.s*crown+brim.c*arc);
        if(Math.abs(t-.08)<.11 && dist<-2)nx+=t>.08?.26:-.27;
        if(dist>-2 && dist<0)mat='rolled';
      }else{
        mat='scar';dome(ex+4,ey+2,14,11,.81);
        bulge(ex+4,ey+1,7,5,.66);bulge(ex,ey+6,9,4,.67);
        if(dist<4)ny+=.25;
      }
      // Match the tiny painted eye on every forward frame even where the
      // brim crosses the brow. No emission on the cheek, rear or fallen pose.
      if(!rear && !down && v===ey-2 && Math.abs(u-ex)<=1){
        mat='eye'; set(-.42,.09);
      }
    }else if(heavy && part==='gear'){
      // Rolled rim, central plane, turned return. Rotate the broad facets
      // around the long diagonal so highlights travel across the pauldron.
      const s=rear?-1:1;
      const dx=(x/w-.5)*2,dy=(y/h-.5)*2;
      const q=dx+s*.45*dy, j=dy-s*.37*dx;
      const rib=q<-.43?-.56:q>.38?.62:.03;
      set(rib+.14*dx,j<-.46?-.76:j>.33?.32:-.31);
      mat='plate';
      if(exposed || sole || Math.abs(localX)>.78 || Math.abs(localY)>.84){
        mat='rolled';set(.83*localX,.91*localY,.72);
      }else if(rust){mat='iron';nx-=.16;ny+=.11;}
      bulge(w*.48-7,h*.48-4,2.5,2.5,.91);
      bulge(w*.48+7,h*.48+5,2.5,2.5,.91);
    }else if(!heavy && part==='pack'){
      // Two ribbons split into independent strands. A turned-over edge
      // has a very different surface from the broad silk across the neck.
      mat='scarf';
      const roll=Math.sin((x+.25*y)*.17);
      const band=roundTo(localY*1.02,4);
      set(.42*(2*x/w-1)+roll*.39-.34*band,band*.70-.14);
      if(height<7)set(.55*localX,.73*localY-.14,.51);
      if(y<=y0[i]+2 && g>83)ny-=.16;
    }else if(part==='gear' || part==='pack'){
      const bag=heavy || down || pose.endsWith('-1') && pose.startsWith('support');
      mat=bag?'leather':rust?'leather':'iron';
      const dx=2*x/w-1;
      // Hard changes at the top plane and lower lip, softer leather pouch.
      if(bag){
        const tab=heavy && w>24 ? 2 : 1;
        set(roundTo(((x/w*tab)%1-.5)*1.18,4),y/h<.35?-.63:y/h<.7?-.02:.39);
        if(r>160 && g>96)mat='buckle';
      }else{
        set(roundTo(.39*dx+.25*localX,4),localY<-.36?-.73:localY>.52?.48:-.12);
        if(g>115 || (exposed && g>75))mat='buckle';
      }
    }else if(upper || lower){
      // Collar of a sleeve, biceps, elbow, forearm, palm. The principal
      // axis follows each specific attachment, including raised fists.
      const radius=heavy?(upper?15:12):(upper?11:7.5);
      const len=heavy?(upper?26:45):(upper?23:22);
      const t=along/len;
      const radial=clamp(across/radius,-1,1)*.81;
      const end=clamp(t-.47,-.65,.78);
      cylinder(radial,end);
      set(localX*.86,localY*.8,heavy?.33:.26);
      if(heavy){
        mat='scar';
        const lobe=(t0,a0,ra,rb,k)=>{
          const d=along-t0*len,f=across-a0;
          const norm=(d/ra)**2+(f/rb)**2;
          if(norm<1)cylinder(.85*f/rb,.81*d/ra,k*smooth((1-norm)*2.5));
        };
        if(upper){
          lobe(.15,0,15,17,.68);
          lobe(.59,-5,14,10,.72);
          lobe(.55,7,13,8,.6);
        }else{
          lobe(.23,-4,17,9,.74);
          lobe(.36,5,19,8,.65);
          lobe(.84,0,9,11,.72);
          if(t>.9 || width<8 || height<7)set(.81*localX,.81*localY,.69);
        }
        if(ink || (g<38 && b>=r))mat='ink';
      }else if(upper){
        mat=aqua?'canvas':'twill';
        bulge(bone.px+bone.c*6,bone.py+bone.s*6,13,14,.81,.82);
        if(t>.55 && t<.95){
          mat='canvas';cylinder(radial,t>.78?.27:-.52,.74);
        }
        if(t>.98)mat='leather';
        if(aqua && g>137)mat='shell';
      }else{
        const bare=r>g*1.08 && r>b+18 && g>=55;
        mat=bare?'skin':aqua || g>141?'buckle':'leather';
        if(!bare && t>.32)cylinder(roundTo(radial,4),t>.88?.42:-.28,.75);
        if(bare)ny-=.12;
      }
    }else if(part==='torso'){
      const ly=toBelt-body.length;
      const rib=heavy?33:24;
      const u=clamp(lateral/rib,-1,1);
      const v=clamp(toBelt/(heavy?34:28),-1,1);
      set(.8*u*body.s+.51*v*body.c,-.8*u*body.c+.51*v*body.s-.10);
      if(down || ly>10){
        clothLeg(down && x>w-30);
      }else if(!heavy && aqua && toBelt<12){
        mat='scarf';
        // Neck kerchief changes slope as it wraps under the chin.
        set(u*.81,roundTo(localY*.59-.16+.23*Math.sin(x*.2+y*.43),5));
      }else if(heavy && rust && ly<1){
        mat='canvas';
        // Crossing rust-coloured suspenders. Top strap turns toward the
        // shoulder, the other recedes. Cut independent of painted wear.
        const j=lateral-.74*toBelt+7, k=lateral+.69*toBelt-8;
        const side=Math.abs(j)<Math.abs(k)?1:-1;
        const roll=clamp((side>0?j:k)/7,-1,1);
        nx+=.26*roll;ny-=side*.32*roll+.08;
        if(ly>-7 && r>116 && g>95)mat='buckle';
      }else if(Math.abs(ly)<8 || !heavy && rust){
        mat=(g>109 && r>145) || (b>118 && g>95)?'buckle':'leather';
        set(.57*u+roundTo(Math.sin(.43*lateral)*.21,6),ly<0?-.48:.31,.75);
      }else if(heavy && r>g*1.09 && r>b+5){
        mat='scar';
        bulge(body.px-11,body.py+1,15,17,.69,.74);
        bulge(body.px+11,body.py+1,15,17,.69,.74);
      }else{
        mat='twill';
        if(!down && toBelt<0)ny-=.16;
        ny+=roundTo(Math.sin(.27*toBelt+.15*lateral)*.18,7);
      }
    }else if(part==='stance' || boot){
      clothLeg(boot);
    }else if(part==='pelvis'){
      set(localX*.68,localY*.55);mat=rust?'leather':'twill';
    }else if(shin || part.endsWith('thigh')){
      clothLeg();
      cylinder(clamp(across/(heavy?14:12),-1,1)*.8,(along-12)/36,.46);
    }else throw Error(key);
    if(ink)mat='ink';
    let edge=.945;
    if(heavy && !down && (upper || lower || part==='gear' || part==='head' || part==='torso')){
      // Steeper turning planes at the cap, pauldron, deltoid and outside
      // of the back. Mirror-symmetric. Avoid inset slot cuts at the waist.
      const crown=part==='head' && (mat==='enamel' || mat==='rolled');
      const pauldron=part==='gear';
      const flank=part==='torso' && Math.abs(lateral)>19 && toBelt<body.length-3;
      if((upper || lower || pauldron || crown || flank) && width>6 && height>5){
        const span=upper||flank?4:3;
        const dx=Number(at(u-span,v))-Number(at(u+span,v));
        const dy=Number(at(u,v-span))-Number(at(u,v+span));
        if((dx || dy) && !(dy>0 && !lower && !pauldron)){
          const rx=.52*nx+.79*dx,ry=.54*ny+.77*dy;
          const d=Math.hypot(rx,ry);
          edge=ink ? .949 : (pauldron || crown) ? .986 : .981;
          const reach=(dx && Math.min(x-x0[i],x1[i]-x)<2.1) ||
                      (dy && Math.min(y-y0[i],y1[i]-y)<2.1);
          if(d>.35)set(rx/d*edge,ry/d*edge,reach ? .99 : .72);
        }
      }
    }
    // Keep dark inner outlines, armpits and boot contact in the albedo.
    // No fixed key light, skin colour or shadow is encoded in these maps.
    const mag=Math.hypot(nx,ny);
    if(mag>edge){nx*=edge/mag;ny*=edge/mag;}
    return [nx,ny,mat];
  };
}
