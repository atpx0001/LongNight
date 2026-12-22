import {jacket} from './assault.mjs';
import {marks} from './landmarks.mjs';

// Additional finishes target the same calibrated response as the pilot.
// [roughness, specular, rain exposure (design note only), emission].
export const swatches={
  frost:[.65,.19,.12,0], braid:[.68,.155,.10,0],
  cotton:[.93,.045,.10,0], tape:[.74,.135,.15,0], waxed:[.78,.16,.17,0],
  hide:[.71,.18,.16,0], cord:[.86,.08,.11,0], jersey:[.88,.095,.12,0],
  wound:[.68,.18,.14,0], ash:[.73,.145,.13,0], sinew:[.65,.19,.15,0],
  beard:[.91,.075,.075,0], bronze:[.43,.46,.18,0],
  glass:[.24,.62,.29,0], steel:[.39,.55,.32,0], device:[.56,.34,.22,0]
};
const clamp=(a,b=-1,c=1)=>Math.max(b,Math.min(c,a));
const step=(n,f=6)=>Math.round(n*f)/f;
const mix=(x,y,k)=>x*(1-k)+y*k;
const span=(t,a,b)=>t>=a && t<b;
const ellipse=(x,y,rx,ry)=>(x/rx)**2+(y/ry)**2;
const falloff=d=>{const v=clamp(2-2*d,0,1);return v*v*(3-2*v);};
const build={
  // chest radius, biceps radius, wrist radius, forearm + hand, head roll
  assault:      [21,10,7,28,-.12],
  sniper:       [18,9,6,28,-.22],
  gunner:       [29,14,9,34,-.08],
  medic:        [21,11,7,28,-.14],
  engineer:     [25,12,8,29,-.06],
  zombie_common:[20,10,6,47,.20],
  zombie_runner:[17,10,6,49,.35]
};

// Called per unrotated atlas rectangle. Positive Y here is down.
// The data encoder converts to the shader's +up convention once.
export function regional(id,pose,part,data,w,h,bone,axes,band,at) {
  const [cx,cy,ex,ey,...trunk]=marks[id][pose],body=axes(...trunk);
  const {x0,x1,y0,y1}=band;
  const [chest,arm,wrist,reach,tilt]=build[id];
  const runner=id==='zombie_runner',walker=id==='zombie_common',mob=walker||runner;
  const gunner=id==='gunner',sniper=id==='sniper',assault=id==='assault';
  const medic=id==='medic',engineer=id==='engineer';
  const rear=pose.includes('_BL'),down=pose.startsWith('downed'),aid=pose.startsWith('support');
  const upper=part.endsWith('-upper'),lower=part.endsWith('-lower');
  const leg=part.endsWith('thigh')||part.endsWith('shin'),boot=part.endsWith('boot');
  const name=part==='gear' && aid && !pose.endsWith('-1')?'kit':part;
  const victim=runner&&pose==='hit_FL-1';
  const rot=victim?-.96:down?1.1:tilt;
  const fit=assault&&jacket(pose,part,w,h);
  const C=Math.cos(rot),S=Math.sin(rot);
  return i=>{
    const ix=i%w,iy=i/w|0,x=ix+.5,y=iy+.5,X=x/w,Y=y/h;
    const r=data[i*4],g=data[i*4+1],b=data[i*4+2];
    const ink=Math.max(r,g,b)<37,red=r>g*1.37&&r>b*1.15,cold=b>r+6;
    const warm=r>b+11&&r>g*1.06,pale=g>=95&&b>r*.72;
    const gold=r>b*1.3&&g>b*1.15&&g>=64;
    const width=x1[i]-x0[i],height=y1[i]-y0[i];
    const lx=(2*x-x1[i]-x0[i])/Math.max(5,width),ly=(2*y-y1[i]-y0[i])/Math.max(5,height);
    const a=(x-bone.px)*bone.c+(y-bone.py)*bone.s;
    const b0=(y-bone.py)*bone.c-(x-bone.px)*bone.s;
    const u=(x-body.px)*body.s-(y-body.py)*body.c;
    const v=(x-body.px)*body.c+(y-body.py)*body.s,d=v-body.length;
    let nx=0,ny=0,tag='twill',rim=false;
    function aim(X,Y,k=1){nx=mix(nx,X,k);ny=mix(ny,Y,k);}
    function roll(t,z,k=1){aim(bone.c*z-bone.s*t,bone.s*z+bone.c*t,k);}
    function vest(t,z,k=1){aim(body.s*t+body.c*z,body.s*z-body.c*t,k);}
    function ball(x0,y0,rx,ry,k=.82,p=.95){
      const tx=(x-x0)/rx,ty=(y-y0)/ry;
      const e=tx*tx+ty*ty;
      if(e<1)aim(tx*p,ty*p,k*falloff(e));
    }
    function muscle(t,z,rx,ry,k=.75){
      const e=(a-t)/rx,f=(b0-z)/ry;
      roll(.93*f,.84*e,k*falloff(e*e+f*f));
    }
    function bevel(rx,ry,k=.75){
      aim(rx<-.64?-.62:rx>.65?.58:.21*rx,
        ry<-.62?-.78:ry>.65?.49:-.1+.15*ry,k);
    }
    function rag(axis,freq,dy){
      const f=step(Math.sin(axis*freq+.057*y),4);
      aim(lx*.43+f*.34,ly*.61+dy-.20*f);
      if(width<8||height<9)aim(.79*lx,.78*ly,.61);
    }
    if(name==='head'){
      const fx=(x-ex)*C+(y-ey)*S,fy=(y-ey)*C-(x-ex)*S;
      const face=(t,z,k=1)=>aim(C*t-S*z,S*t+C*z,k);
      const nose=fx<0&&fx>-5.5&&span(fy,-2,5);
      const cheek=(q,z,rx,ry,k)=>{
        const dx=(fx-q)/rx,dy=(fy-z)/ry;
        face(dx*.92-.13,dy*.82,k*falloff(dx*dx+dy*dy));
      };
      // Eye coordinates match the paint file. Shading is much lower in
      // the orbital recess. No emission on a fallen creature or rear view.
      const lens=engineer && (cold && g>79 || b>148&&g>142) &&
        (down||ellipse(x-ex+1,y-ey+8,13,7)<1);
      const facePatch=ellipse(fx-3,fy-2,10,10)<1;
      const flesh=walker || (runner? warm&&g>49 || facePatch&&r>g&&r>49 :
        warm && (gunner?g>41:r>89) && (down || y>ey-(rear?4:7)) &&
        (x<ex+(rear?8:13)||down) && (!assault||g>74) && (!engineer||fy>-4));
      if(lens){
        tag='glass';
        const j=down?y-ey+5:x-ex+3,k=down?x-ex+5:y-ey+8;
        aim(clamp(j/5)*.67,clamp(k/5)*.69-.09);
      }else if(flesh || (facePatch&&!rear&&!cold&&fy>-2&&r>60)){
        tag=mob?(runner?'ash':'wound'):'face';
        if(walker&&(rear||fy<-2||fx>9)){
          aim(.81*(x-cx)/13,.79*(y-cy)/11);
          ball(cx-4,cy,9,10,.58);ball(cx+6,cy-2,8,7,.49);rim=true;
        }else{
          face(.68*(fx-3)/10-.22,.76*(fy-2)/10);
          if(!rear){
            cheek(4,4,7,5,.72);cheek(9,1,3.6,4,.77);
            if(nose)face(fx< -2.7?-.76:-.24,fy<2?-.26:.4,.85);
            if(Math.abs(fx)<5&&span(fy,-2,1.6))face(-.28,.51,.66);
            if(Math.abs(fx)<7&&span(fy,-4,-2))face(-.43,-.57,.8);
            cheek(1,8,6,4,.82);
            if(mob&&fy>5){face((fx-2)*.15,fy>8?-.21:.56,.56);tag='sinew';}
          }else aim(lx*.58,ly*.72,.32);
        }
      }else{
        const pony=sniper||medic||engineer;
        const roots=sniper?14:engineer?18:15;
        tag=sniper?'frost':medic?'braid':'hair';rim=true;
        aim(.84*(x-cx)/roots,.81*(y-cy)/(gunner?10:13));
        if(pony&&x>cx+roots-4&&!down){
          const wave=sniper?y-.74*x:y+.19*x;
          const fold=step(Math.sin(wave*(sniper?.6:.8)),4);
          aim(.68*lx+.31*fold,.62*ly-.26*fold);
          if(medic||engineer)ball(w*.74,h*.49,9,8,.59);
          if(sniper&&y>cy+10)aim(lx*.76-.23*fold,ly*.4+.25*fold,.65);
        }else if(!gunner){
          for(const [t,q] of [[-9,0],[-4,-4],[3,-6],[8,-1],[5,4]])
            ball(cx+t,cy+q,7,5,.48);
        }
        if((engineer||gunner)&&fy>3&&fx<10){
          tag='beard';face(clamp((fx-2)/9)*.59,.14+.49*ly);
        }
        if(engineer&&!down&&red&&span(y,ey-11,ey-4))tag='hide';
      }
      if(!rear && !down && mob && iy===ey && Math.abs(ix-ex)<=1){
        tag='eye';aim(-.43,.06);
      }
    }else if(name==='pack' || name==='gear' && mob){
      if(mob){
        // Both slots are cloth on the two lean infected. The runner's
        // trailing hood rolls over once, then breaks into torn points.
        const hood=runner&&name==='pack';
        tag=runner?'jersey':'cotton';
        const diag=runner?(rear?.55:.88):.38;
        rag(hood?y+.21*x:x-y*diag,hood?.46:.51,hood?-.15:.02);
        if(hood)aim(.53*lx+.15,ly*.85-.12,.54);
        if(!runner&&rear)aim(.77*(2*X-1),ly*.49,.32);
        rim=hood;
      }else if(sniper){
        // Cape: heavy fold over the left shoulder. Pleats fan out radially;
        // the worn lower fibres turn downward and stay matte.
        tag='twill';
        const q=x-(rear?.30:.19)*w,t=y+h*.16;
        const f=step(Math.sin(27*Math.atan2(q,t)+.05*t),5);
        aim(.4*lx+.48*f-.16,.44*ly-.26*f);
        if(rear&&Y<.34){
          const band=y-.52*x;
          aim(.56*lx-.14,.51*ly+.44*step(Math.sin(.56*band),5)-.21,.79);
        }
        if(Y>.72&&g>90){tag='cotton';ny+=.15;}
        rim=true;
      }else if(medic){
        const side=!rear&&!down&&w<37;
        const tab=(rear&&X<.31&&Y>.53)||(side&&Y>.62)||(!rear&&!side&&X<.43&&Y>.59);
        tag=tab?(pale?'glass':'shell'):red?'tape':'canvas';
        if(tab){
          const t=(x+Math.floor(y*.14))%7;
          aim((t-3.5)*.2,ly*.47-.08);
          if(red)tag='device';
        }else{
          const u=(X-.58)*2.55+.38*(Y-.46);
          bevel(u,2*Y-1,1);
          if(span(Y,.43,.56))ny=Y<.49?.41:-.44;
          if(red)aim(u*.36,-.24,.59);
        }
        rim=true;
      }else if(engineer){
        // Toolbox and spanners have distinct planes and separate peaks.
        const tool=(!warm&&Y<.66)||cold&&g>80;
        tag=tool?'steel':(r>138&&g>102?'bronze':'hide');
        if(tool){
          aim(step(lx*.66,4),ly<-.47?-.78:ly>.49?.52:-.19);
          if(Y<.36)aim(lx*.86,ly*.82,.56);
        }else{
          bevel((X-.5)*2.1-.29*(Y-.5),Y*2-1,1);
          if(span(Y,.46,.56))ny=Y<.51?.39:-.56;
          if(X<.32)nx-=.19;
        }
        rim=true;
      }else{
        // Assault's split magazine pouches. The gunner has a hooked
        // shoulder strap on the front and stacked boxes on the reverse.
        const chestStrap=gunner&&!rear&&!down;
        tag=gold&&g>149?'bronze':gunner?'cord':'canvas';
        if(chestStrap){
          aim(lx*.69+.14,ly*.67-.18);
          if(gold&&g>88)tag='bronze';
        }else{
          const t=(gunner?Y<.64:X<.5),p=gunner?(t?Y/.64:(Y-.64)/.36):Y;
          bevel(gunner&&t?2*X-1:(2*X%1)*2-1,2*p-1,1);
          if(span(p,.25,.38))ny=p<.31?.39:-.58;
        }
      }
    }else if(name==='kit'||name==='gear'){
      if(medic&&aid){
        tag=red?'tape':'canvas';bevel(2*X-1,2*Y-1,1);
        if(Y<.29)ny=-.71;
      }else if(engineer&&aid){
        tag=gold?'bronze':(red?'hide':name==='kit'?'device':'cord');
        bevel(step(1.9*lx,4),ly*1.4,1);
        if(name==='kit'&&(Y<.35||g>100)){
          tag='steel';ny=Y<.29?-.77:-.26;
        }
      }else{
        const belt=gunner&&gold;
        tag=belt?'bronze':warm?'hide':'iron';
        if(belt){
          aim(step(lx*.56,5),((iy%4)-2)*.32);
        }else{
          const slope=pose.startsWith('fire')?.04:rear?.43:sniper?.59:.30;
          const band=y+x*slope;
          const lip=ly<-.36?-.73:ly>.51?.47:-.08;
          aim(step(.27*lx+.34*(2*X-1)+slope*lip,5),lip);
          if(g>117||ly<-.54&&g>78)tag='steel';
          if(sniper&&Y<.47&&span(X,.4,.81))ny+=.15*step(Math.sin(.55*band));
        }
      }
    }else if(upper||lower){
      const len=upper?(mob?26:gunner?28:23):reach,rad=upper?arm:wrist;
      const f=clamp(b0/rad)*.79,t=a/len;
      roll(f,clamp(t-.45,-.62,.75));aim(lx*.83,ly*.79,.28);
      rim=upper||gunner||mob;
      if(upper&&gunner || lower&&(mob || warm&&g>44)){
        tag=mob?runner?'ash':'wound':'skin';
        if(upper){
          muscle(4,0,15,13,.81);muscle(16,-5,12,9);muscle(15,6,14,8,.65);
        }else{
          muscle(.26*len,-3,.38*len,rad*.92);
          muscle(.38*len,3,.31*len,rad*.78,.64);
          muscle(.78*len,0,.16*len,rad*1.13,.72);
          if(mob){
            if(t>.49&&t<.88&&r>102)tag='sinew';
            if(t>.82||width<7||height<7)aim(.76*lx,.79*ly,.77);
          }
        }
      }else if(upper){
        tag=mob?runner?'jersey':'cotton':engineer?'waxed':medic?'cotton':'twill';
        muscle(5,0,15,arm*1.23,.82);
        if(assault&&red||medic&&red||runner&&pale)tag='tape';
        if(sniper&&cold&&g>85)tag='shell';
        if(span(t,.66,.97)){
          if(engineer&&pale)tag='tape';
          roll(step(f),t<.79?-.57:.36,.76);
        }
        if(mob&&t>.8)aim(lx*.71,ly*.63,.48);
      }else{
        tag=pale?'buckle':(gunner||engineer?'rubber':'hide');
        roll(step(f,4),t<.51?-.22:.26,.65);
        if(t>.68)aim(lx*.67,ly*.55,.56);
      }
    }else if(name==='torso'&&d<8){
      const la=clamp(u/chest),ht=clamp(v/28);
      vest(.78*la,.57*ht-.13);
      rim=Math.abs(la)>.74&&d<-10&&!down;
      if(mob){
        if(red||rear&&!cold&&d<-4){
          tag=runner?'jersey':'cotton';
          const pleat=step(Math.sin(u*.34+v*(runner?.31:.19)));
          vest(.58*la+.34*pleat,.37*ht-.16*pleat-.11,.64);
        }else if(!rear&&!cold&&d<-4){
          tag='wound';
          const rib=step(Math.sin((v+.52*Math.abs(u))*.74));
          vest(.57*la+.27*Math.sign(u),.34*ht+.34*rib,.8);
          if(g>97)tag='sinew';
        }else tag='twill';
      }else if(Math.abs(d)<7){
        tag=gold&&g>131||pale&&r>135?'buckle':'hide';
        vest(.58*la+step(Math.sin(.44*u)*.24),d<0?-.41:.32,.75);
      }else if(warm&&(gunner||assault||sniper)||engineer&&red&&g<69||medic&&warm&&!pale){
        // Independent crossed straps on the vest, even with no arm above.
        const s=u*v>0?1:-1,q=u-s*.75*v;
        const bevel=clamp((q+7*Math.sign(q))/14);
        tag=gunner&&gold&&g>149?'bronze':sniper?'hide':'cord';
        vest(.61*la+.29*bevel,.31*ht-.23*s*bevel-.13,.73);
      }else{
        tag=engineer&&warm?'waxed':medic&&pale?'cotton':'twill';
        const seam=step(Math.sin(u*.19+v*.31));
        vest(.78*la+.11*seam,.36*ht+.22*seam-.14);
        if(rear&&v<2)ny-=.16;
        if(sniper&&pale&&cold)tag='tape';
      }
    }else if(part==='stance'||part==='pelvis'||part==='torso'||leg||boot){
      const soles=boot||part==='stance'&&iy>h-(runner?11:15)||down&&x>w-24;
      if(soles){
        const tread=down?ix>w-8:iy>=h-5;
        tag=tread?'rubber':'hide';
        aim(step(.69*lx,4),tread?.55:step(ly*.66-.17,4));
        if(down)aim(.54*lx,.79*ly,.71);
      }else{
        tag=runner?'jersey':engineer||gunner?'canvas':'twill';
        aim(.72*lx,.42*ly-.09+.14*step(Math.sin(.14*x+.38*y)));
        if(leg)roll(clamp(b0/(gunner?13:10))*.83,clamp((a-14)/36),.48);
        if(mob&&warm&&g>95)tag=runner?'tape':'wound';
        if(!mob&&cold&&g>104&&b>120&&part!=='pelvis'){
          tag=medic?'cotton':'shell';bevel(lx,ly,.55);
        }
        if(!mob&&gold)tag=g>148?'buckle':'hide';
      }
    }else throw Error(id+' '+part);
    if(fit)[nx,ny,tag]=fit(x,y,tag,nx,ny);
    if(ink)tag='ink';
    let edge=.943;
    if(rim && width>6 && height>5 && !ink && !down){
      const dx=Number(at(ix-3,iy))-Number(at(ix+3,iy));
      const dy=Number(at(ix,iy-3))-Number(at(ix,iy+3));
      if((dx||dy<0)&&dy<=0){
        const vx=.52*nx+.79*dx,vy=.54*ny+.77*dy,l=Math.hypot(vx,vy);
        edge=mob||gunner?.978:.97;
        if(l>.36)aim(edge*vx/l,edge*vy/l,Math.max(Math.abs(lx),Math.abs(ly))>.7?.97:.68);
      }
    }
    const f=edge/Math.max(edge,Math.hypot(nx,ny));
    return [f*nx,f*ny,tag];
  };
}
