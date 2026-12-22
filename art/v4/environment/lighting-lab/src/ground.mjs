// Ground tangent directions are world +X, world -Y, up. Wet runs group
// around the original scuffs. Long shallow ripples follow projected screen
// rows (x+y), not the camera, and are periodic in both world directions.
import {clamp,make,grain,lerp,bell,stripe,unit,flat,smooth} from './surface.mjs';
const length=384;
const wrap=x=>stripe(x,length);
function patch(u,v,size,seed=0){
  const x=wrap(u),y=wrap(v),a=smooth(x%size/size),b=smooth(y%size/size);
  const ax=x-x%size,ay=y-y%size,bx=wrap(ax+size),by=wrap(ay+size);
  return lerp(lerp(grain(ax,ay,1,seed),grain(bx,ay,1,seed),a),
              lerp(grain(ax,by,1,seed),grain(bx,by,1,seed),a),b);
}
function chipped(p,place){
  const i=wrap(p.i),j=wrap(p.j);
  const u=wrap(i+j),v=wrap(i-j);
  // Wind streaks are broken in short runs, so a flash picks up several
  // highlights rather than one solid stripe crossing the entire street.
  const h=grain(Math.floor(v/12),Math.floor(u/2),1,19);
  const q=grain(Math.floor(v/6),u,1,16);
  const island=patch(i,j,48,7)*.45+patch(i,j,16,12)*.30+patch(i,j,8,29)*.15+q*.10;
  const wet=smooth((island+place-.49)/.32);
  const edge=4*wet*(1-wet);
  const glint=wet>.29&&h>.55&&q>.54;
  const rim=stripe(u+Math.floor(h*5),8);
  const bend=glint?.33*clamp((q-.5)*2):edge*.15*(rim<3?-.73:.59);
  const k=glint?.26:0;
  // Quiet large facets in concrete between puddles, then a narrow,
  // broken cluster of grazing normals on the meniscus.
  const dryX=(Math.floor(grain(i,j,8,15)*3)-1)*.039;
  const dryY=(Math.floor(grain(i,j,8,16)*3)-1)*.039;
  const x=dryX*(1-wet)+bend;
  const y=dryY*(1-wet)-bend+(glint?.05:0);
  const d=make('pool',unit(Math.round(x*32)/32,Math.round(y*32)/32));
  d.key=glint?'oil':wet>.56?'pool':p.id==='garage-floor'?'concrete':p.id==='asphalt'?'asphalt':'stone';
  const interior=p.id==='garage-floor';
  const key=Math.round(clamp(wet*.82+k)*16)/16;
  // The two nearby fixtures at the bench overlap. Keep white only on the
  // peaks of ripples. The broad surrounding patch stays blue-grey concrete.
  const peak=interior?(glint?155:110):(glint?183:151);
  d.r=Math.round(lerp(212,interior?76:52,key));
  d.s=Math.round(lerp(interior?17:21,peak,key));
  return d;
}
export function floor(p){
  const {x,y,i,j,l,warm}=p;
  // Bench drain and wall gutter. Recessed channels do not catch the same
  // sharp reflection as the raised steel bars.
  if(i>246&&i<353&&j>54&&j<67){
    const lip=j<57||j>=65||i<249||i>=351,k=stripe(i+.14*(j-20),5);
    if(!lip&&k<2)return make('shade',unit(.02,.04));
    return make('drain',unit(lip?0:k<3?-.48:.46,j<=56?.52:j>=65?-.49:.09));
  }
  if(i>383&&i<398&&j>20&&j<268){
    const high=stripe(j,6);
    return make(high<2?'shade':'iron',unit(i<389?-.22:.22,high<4?.49:-.34));
  }
  if(warm>.24&&j>=60&&j<95&&(i>=71&&i<102||i>201&&i<=231))return make('trim',flat,17);
  const jointX=Math.min(...[115,280,18,386].map(k=>Math.abs(i-k)));
  const jointY=Math.min(...[20,247,278].map(k=>Math.abs(j-k)));
  if((jointX<=1||jointY<=1)&&l<36)return make('iron',unit(jointX<2?.32:.05,jointY<2?-.25:0),42);
  const entry=bell((x-379)/67,(y-151)/44),sill=bell((x-39)/54,(y-143)/54);
  const sink=bell((x-297)/61,(y-62)/38);
  const under=bell((x-151)/83,(y-53)/47);
  const track=bell((y-141)/5,0)+bell((y-162)/7,0);
  const place=-.27+.46*entry+.36*sill+.38*sink+.05*track-.16*under+.12*clamp((l-39)/23);
  return chipped(p,place);
}
export function street(p){
  const l=p.l,i=wrap(p.i),j=wrap(p.j);
  const road=p.id==='asphalt',wetness=clamp((l-(road?40:50))/(road?46:39));
  // Runnels below the garage sill and pharmacy. The profiles are
  // centred on world-space tile remainders. Flashes can reveal them
  // anywhere this surface repeats, never through self illumination.
  const pool=(cx,cy,major,minor)=>{
    const a=wrap(i-cx+192)-192,b=wrap(j-cy+192)-192;
    return bell((a+b)/major,(a-b)/minor);
  };
  const runoff=pool(97,266,85,27)*.24+pool(211,0,76,29)*.21;
  const place=(road?-.117:-.163)+wetness*.37+runoff;
  const d=chipped(p,place);
  const fissure=road?27:33;
  if(l<fissure){
    const n=grain(i,j,3,8)>.56?1:-1;
    return make(road?'tar':'brick',unit(n*.076,n*-.089),9);
  }
  return d;
}
