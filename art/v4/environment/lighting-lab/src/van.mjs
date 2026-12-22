// The original 192×208 sprite already includes the camera projection.
// All paths below are drawn in its untrimmed pixel coordinates. No rotation
// by a wall tangent or mirror is valid for these view-space normals.
import {make,unit,tilt,clamp,polygon,grain,segment,stripe} from './surface.mjs';
const roof=polygon(30,48,66,22,142,73,106,101);
const caseTop=polygon(45,29,58,19,80,32,65,42);
const caseSide=polygon(45,29,65,42,65,54,45,40);
const caseEnd=polygon(65,42,80,32,80,40,65,54);
const sidePanes=[
  polygon(39,59,62,74,59,94,36,78),
  polygon(68,78,84,89,81,109,65,98),
  polygon(91,95,104,104,110,126,88,112)
];
const windshield=polygon(107,102,139,78,152,100,116,128);
const bonnet=polygon(116,129,152,100,156,101,166,115,122,145);
const bumper=polygon(121,162,169,130,170,140,121,172);
const grille=polygon(132,144,159,126,159,139,132,156);
const front=polygon(104,101,143,71,158,96,169,114,169,142,122,174,119,144);
const mirror=polygon(100,122,107,118,108,129,101,133);
const rail=[
 [39,40,101,83],[101,83,126,64],[76,64,101,48],
 [78,31,126,63],[39,40,47,34],[100,82,100,91],
 [46,45,46,51],[60,55,60,63],[75,65,75,73],[118,70,119,75]
];
const side=unit(-.67,-.42,.65),nose=unit(.65,-.42,.64),top=unit(0,.76,.65);
const rib=unit(.12,.46,.88);
function wheel(x,y,cx,cy,l){
  const a=x-cx,b=y-cy-.38*a;
  const u=a/8.8,v=b/12.5,t=Math.hypot(u,v),p=Math.atan2(v,u);
  const ax=(a-4)/8.9,by=(b+.6)/13.3;
  if(t>1.3&&ax*ax+by*by>1.06){
    if(t<1.49&&b<0)return make('painted',tilt(side,.22*u,-.31*v));
    return;
  }
  if(t<.29)return make('chrome',tilt(side,.81*u,-.64*v),5);
  if(t<.56){
    const k=t>.47||Math.cos(p*6)>.38?.22:-.4;
    return make(l<23?'iron':'steel',tilt(side,k*u,k*-v),7);
  }
  if(t<.72)return make('gasket',tilt(side,-.26*u,.26*v));
  if(t<1.11){
    const k=clamp((t-.87)*2.9,-.22,.55);
    return make('rubber',tilt(side,u*k,-v*k),Math.cos(p*24)>0?6:-4);
  }
  const n=unit(.35+.78*u,-.55-.68*v,.46);
  if(!(ax*ax+by*by>1.06))return make('tread',n,Math.cos(p*28)>.3?9:0);
  return make('shade',side);
}
export function van(p){
  const {x,y,l,r,g,b}=p;
  const pat=grain(x,y,2,11),wear=pat>.89?14:pat<.15?-9:0;
  if(y>95){
    const tyre=wheel(x,y,46.3,119.6,l)||wheel(x,y,96.6,157.7,l);
    if(tyre)return tyre;
  }
  if(mirror(x,y)||x>150&&x<157&&y>83&&y<95){
    return make(l>73?'chrome':'painted',unit(.25,.36+(123-y)*.012,.8));
  }
  if(y<93){
    for(const [a,b,c,d] of rail){
      if(segment(x,y,a,b,c,d)<1.34){
        const dist=((x-a)*(d-b)-(y-b)*(c-a))/Math.hypot(c-a,d-b);
        return make(l<34?'iron':'steel',unit(.12,-.15+dist*.86,.72),wear);
      }
    }
    // Blue travel roll. The folds and two leather straps wrap a diagonal
    // cylinder whose end faces the near left corner of the van.
    const u=(x-72)*.82-(y-54)*.57,v=(x-72)*.57+(y-54)*.82;
    const end=Math.hypot((x-72)/6,(y-54-.24*(x-72))/7.8);
    if(end<=1.07)return make('canvas',tilt(side,(x-72)*.037,(54-y)*.035),wear);
    if(u>1&&u<23&&Math.abs(v)<7.6){
      const a=clamp(v/7,-1,1),strap=(r>b||u>11&&u<13.8);
      return make(strap?'leather':'canvas',unit(.52*a,.22-.91*a,.82),wear);
    }
    if(caseTop(x,y)||caseSide(x,y)||caseEnd(x,y)){
      const n=caseTop(x,y)?top:caseSide(x,y)?side:nose;
      const strap=stripe(x*1.04+y*.12,10)<1.9 || (l<67&&y<35);
      return make(l>141?'steel':strap?'leather':'wood',n,wear);
    }
  }
  if(roof(x,y)){
    const cross=(x-30)*.57-(y-48)*.82;
    const t=clamp((cross-21)/21,-1,1);
    const along=(x-30)*.82+(y-48)*.57;
    const n=unit(.30*t+.10,.72-.24*Math.abs(t)-.21*Math.max(0,(along-82)/10),.66);
    if(l<33)return make('iron',tilt(n,.05,-.18),7);
    if(y>46&&stripe(y-x*.68,9.1)<1.2)return make('trim',tilt(n,.14,-.17),-7);
    return make((g>r*.8||r<87)&&l<85?'rust':'enamel',n,wear);
  }
  if(windshield(x,y)){
    if(l<36||(y>117&&b<55))return make('gasket',rib);
    const a=clamp((x-129)/24,-1,1);
    const wiper=y-127+(x-116)*.69;
    if(wiper>-3&&wiper<-1&&x<146)return make('iron',unit(.38,.35,.85));
    return make('glass',unit(.50+a*.16,.14+(107-y)*.005,.82),-4);
  }
  if(bonnet(x,y)){
    const across=clamp((x-140)/21,-1,1),lip=y-143+(x-122)*.711;
    const n=unit(.25+.25*across,.5-.31*clamp((lip+6)/4),.76);
    return make(l<56?'iron':l>159?'chrome':'enamel',n,wear);
  }
  if(bumper(x,y)||y>99&&x<36&&y>91){
    const k=y+.68*(x-123)-161;
    return make(l<34?'iron':'chrome',k<2?rib:tilt(x<40?side:nose,.06,-.04),wear);
  }
  if(grille(x,y)){
    const rib=stripe(y+.67*x,2.4);
    return make(l<39?'shade':'chrome',tilt(nose,-.17,rib>.9?.36:-.21),8);
  }
  if(front(x,y)){
    if((x<132&&y>145&&y<157)||(x>=158&&y>=121&&y<138)){
      // The vehicle is parked. The headlamp lenses are reflective, unlit.
      return make(l<45?'trim':'glass',tilt(nose,.10,.29),3);
    }
    return make(l<36?'iron':'enamel',nose,wear);
  }
  for(const pane of sidePanes)if(pane(x,y)){
    return make(l<18||r>b?'gasket':'glass',unit(-.61+.006*(x%19),-.19,.82),5);
  }
  const belt=y-.69*(x-28);
  if(belt>79&&belt<88)return make('trim',tilt(side,-.06,.15),wear);
  if(belt>99)return make(l<30?'gasket':'iron',tilt(side,.05,-.08));
  const n=tilt(side,.08*clamp((x-31)/12,-1,1),.26*clamp((62-belt)/14));
  if(belt<52)return make('painted',tilt(n,.22,.34),wear);
  if(l<26)return make('gasket',n);
  if(l>100&&b>r*.76)return make('chrome',n,6);
  return make(r<g*1.1?'rust':'enamel',n,wear);
}
