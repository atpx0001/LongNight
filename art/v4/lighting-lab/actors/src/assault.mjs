// BL field jacket. All landmarks are in the unrotated attachment's local pixels.
// X buckle, outer shoulders, first and second belt loops, pouch flap hinge.
// Existing X is across the shoulder blades, several pixels off the skeleton.
const cuts={
  idle_BL:     [36,19, 21,10, 43,11, 26,35, 44,33,  9,13.5],
  walk_BL:     [45,18, 30, 9, 51,10, 37,33, 52,30, 10,13.5],
  'fire_BL-1': [41,26, 27,18, 47,19, 32,42, 50,37, 11,13.5],
  'fire_BL-2': [40,22, 27,14, 46,15, 31,38, 49,34, 10,14.5],
};
// Creases run from a seam to the crotch, knee or gaiter. Coordinates
// belong to each patch, so a raised boot and its light turn together.
const creases={
  idle:[
    [18,20,35,7],[16,28,32,19],[16,34,28,32],
    [50,10,64,20],[53,21,69,28],[56,35,71,30]
  ],
  fire:[
    [26,33,47,20],[21,43,41,35],[18,50,32,47],
    [67,27,84,21],[72,35,94,42],[80,49,98,45]
  ],
  'near-thigh':[[14,12,25,8],[6,26,25,14],[3,35,24,26]],
  'far-thigh':[[3,18,20,11],[10,22,25,27],[15,31,32,35]],
  'near-shin':[[9,6,23,1],[7,10,23,17]],
  'far-shin':[[4,3,18,9],[8,18,23,11]]
};
const clamp=x=>Math.max(-1,Math.min(1,x));
const blend=(a,b,t)=>a+(b-a)*t;
function crease(x,y,lines){
  for(const [ax,ay,bx,by] of lines){
    const k=(x-ax)/(bx-ax);
    if(k<0||k>1)continue;
    const h=y-blend(ay,by,k);
    if(Math.abs(h)<4)return (h<0?-.37:.27)*Math.min(1,k*5,(1-k)*5,4-Math.abs(h));
  }
  return 0;
}

// Y down until bake.mjs. A vertical back or pocket at a 45 degree
// camera angle faces partly down in view coordinates. Its *lid* faces up.
// No lamp direction, world position, color or additional opacity here.
export function jacket(pose,part,w,h){
  const marks=cuts[pose];
  if(!marks)return;
  const [cx,cy,lx,ly,rx,ry,hipL,hemL,hipR,hemR,lip,split]=marks;
  if(part==='pack')return (x,y,tag)=>{
    const row=y-lip+.075*(x-split),cx=split+.095*(row-1);
    const t=(x-cx)/(x<cx?5.1:4.9)+(x<cx?1:-1);
    const side=Math.abs(t)>.64,loop=Math.abs(t)<.22&&row>-2.1&&row<2;
    const nx=side?.73*Math.sign(t):t*.36+.08;
    // Folded canvas cap, turned-under edge, recessed pocket, reinforced underside.
    const ny=row<-4?-.63:row<-1.2?-.22:row<.45?.68:row<2?.25:row<5.5?.49:.77;
    return [nx,loop?.03:ny,loop?'hide':'canvas'];
  };
  if(part==='torso')return (x,y,tag,nx,ny)=>{
    const dy=y-cy,side=x<cx;
    const endX=dy<0?side?lx:rx:side?hipL:hipR;
    const endY=dy<0?side?ly:ry:side?hemL:hemR;
    if(y<Math.min(ly,ry)-2 || dy>Math.max(hemR,hemL)-cy+2 || x<lx-5||x>rx+6)return [nx,ny,tag];
    const slope=(endX-cx)/(endY-cy),across=(x-cx-dy*slope)/Math.hypot(1,slope);
    const t=clamp((x-cx+2-.045*dy)/15),u=clamp((y-ly)/7);
    const wrapped=.84*t+.06,vertical=blend(-.42,.47,u);
    if(Math.abs(x-cx)<3.4 && Math.abs(dy)<2.6)
      return [.19*(x-cx),.27*dy,tag==='cord'?'hide':tag];
    if(Math.abs(across)<2.45 && (dy<0?y>=endY-1:y<=endY+1)){
      const face=Math.abs(across)<1.12?0:Math.sign(across);
      return [.73*wrapped+.42*face,.55*vertical-.32*face*Math.sign(slope), 'cord'];
    }
    const pleat=clamp((Math.abs(x-cx)-6)/4);
    return [wrapped,vertical+.13*pleat,tag==='cord'?'twill':tag];
  };
  const line=part==='stance'?creases[pose==='idle_BL'?'idle':'fire']:creases[part];
  if(!line)return;
  return (x,y,tag,nx,ny)=>{
    const fold=crease(x,y,line),stance=part==='stance';
    const left=x<w*.5;
    const bootAt=stance?(pose==='idle_BL'?38:54):part.endsWith('shin')?21:100;
    if(y>=bootAt){
      if(y<bootAt+3)return [nx,.58,'twill'];
      if(!stance||y<h-16)return [nx,ny*.36+.31,'hide'];
      return [nx,ny,tag];
    }
    // A utility band and side pocket have separate facets from the loose cloth.
    const pocket=stance&&left&&(pose==='idle_BL'?y<11&&x<29:y>7&&y<23&&x<42);
    if(pocket)return [nx*.67-.24,y<(pose==='idle_BL'?3:11)?-.15:.52,'canvas'];
    const t=stance?nx:blend(nx,clamp(nx*1.4),.43);
    const v=ny*.35+.37+fold;
    return [t,v,tag];
  };
}
