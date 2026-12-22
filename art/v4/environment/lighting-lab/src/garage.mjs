// Garage. Paint the relief of each object in the unprojected elevation.
// The east workbench is the short, mirrored version of the same tool wall.
import {make,unit,flat,clamp,grain,byte,localColour,stripe,bell} from './surface.mjs';
const box=(x,y,l,t,r,b)=>x>=l&&x<r&&y>=t&&y<b;
function raised(x,y,l,t,r,b,s=.52){
  const edges=[x-l,r-x,y-t,b-y];
  const m=Math.min(...edges);
  return m>1.35?flat:[unit(-s,0),unit(s,0),unit(0,s),unit(0,-s)][edges.indexOf(m)];
}
function tube(pos,width,vertical=true){
  const u=clamp(pos/width,-.97,.97);
  return unit(vertical?u:0,vertical?0:-u,Math.sqrt(1-u*u));
}
function ribbed({x,y,l,warm,b,r},period,phase){
  const u=stripe(x+phase,period)/period;
  const slope=u<.13?-.48:u<.26?.46:u<.75?0:u<.9?.22:-.22;
  const rust=r>b*.99&&warm<.2&&l>32&&grain(x,y,3)>.44;
  return make(l<14?'gasket':rust?'rust':l>86?'steel':'painted',unit(slope,.055),grain(x,y,3,4)>.82?9:0);
}
function pendant(p,x,y){
  if(Math.abs(x)<1&&y< -8)return make('iron',tube(x,1));
  if(y>=-14&&y<=1&&Math.abs(x)<2+(y+14)*.69){
    const a=clamp(x/(2+(y+14)*.7),-1,1);
    if(y>=-.65&&p.r>172)return make('lamp',unit(a*.6,-.58),0,p.g>195?251:143);
    return make('iron',unit(.78*a,.63),-9);
  }
  if(y>0&&y<=4.6&&Math.abs(x)<10.5){
    // Neutral hot cores have no orange chroma. Inside the shade, classify
    // their radiance by value as well as hue, so white pixels do not dim.
    const k=clamp((p.g-97)/125)*Math.max(p.warm,clamp((Math.min(p.r,p.g)-176)/48));
    return make('lamp',unit(x*.061,-.58),0,k*232);
  }
}
function bench(p,short){
  const {x,y,r,g,b,l,warm}=p;
  // u increases towards the red toolbox, regardless of the mounting side.
  const u=short?545-1.49*x:x;
  const v=y;
  const dir=short?-1:1;
  let obj;
  if(short&&x>90&&y>10&&y<18.5||!short&&u>362&&u<417&&v>11&&v<20){
    if(g>120&&r>170)return make('neon',unit(0,-.45),0,clamp((g-110)/112)*255);
    return make('steel',unit(0,.39));
  }
  obj=pendant(p,short?x-63:u-453,v-34);
  if(obj)return obj;
  if(v<8)return make('iron',tube(v-4,5,false));
  if(u>518&&v<40&&warm>.29)return make('leather',unit(.29,.17));
  if(v<42){
    if(v>28&&g>48&&l>61)return make('painted',tube(stripe(u,9)-4.5,5));
    return make('iron',flat,9);
  }
  if([43,84,87,116,120].some(k=>Math.abs(v-k)<1.05))return make('steel',unit(0,stripe(v,3)<1.5?.68:-.52),5);
  if(v<83){
    // Plywood pegboard. The handles, steel shafts, wall rail, parts bins
    // and upright glass jars catch light independently of the orange paint.
    if((u<426||u>504)&&v<70){
      if(v>62&&v<65)return make('steel',unit(0,.72));
      const cx=stripe(u*.99,9)-4.5;
      return make(g>93&&r<1.8*g?'glass':'painted',tube(cx*dir,5),warm>.8?14:0);
    }
    if(v<69&&v>48){
      const k=stripe(u-427,8.75)-4.2;
      if(Math.abs(k)<2.4||g>134&&l>120||g<59&&l<67){
        const n=tube(dir*k,3.1);
        if(g<52||l<41)return make('iron',n,6);
        return make(v>59&&r>2.3*g?'painted':'steel',n,0);
      }
      return make('wood',flat,grain(x,y,3)>.76?7:0);
    }
    if(v>69){
      if(g>122&&b>61)return make('chrome',unit(.19,.47));
      if(r>90&&warm>.41)return make('painted',tube(dir*(stripe(u+6,14)-7),8),2);
      return make('iron',unit(0,.42));
    }
    return make('wood',unit(0,.1));
  }
  if(v<=87)return make('steel',unit(0,.88));
  if(u>484&&u<522&&v<117){
    const j=stripe(v-88,6.3);
    if(j<1.5||l>95&&g>66)return make('chrome',unit(0,.54),11);
    return make('enamel',unit(0,j<3?.19:-.21),6);
  }
  if(u>387&&u<405&&v>95&&v<119)return make('enamel',tube(dir*(u-396),10));
  if(v>=120)return make('concrete',unit(0,.76));
  if([414,440,471,481,525].some(k=>Math.abs(u-k)<1.6))return make('iron',unit(.37,0));
  return make(l<25?'shade':'painted',unit(0,stripe(v,14)<2?.7:.06));
}
function main(p){
  const {x,y,l,warm,r,g,b}=p;
  if(x>=360&&x<537)return bench(p,false);
  if(x>=537){
    if(x>567&&x<594&&y>=62)return make(warm>.48?'trim':'iron',raised(x,y,567,62,594,125));
    if(x<558)return make('iron',tube(x-548,10));
    return ribbed(p,11,3);
  }
  if(x<31&&g>b*1.16)return make('leaf',unit(.62-grain(x,y,5),grain(x,y,3)-.26));
  if(box(x,y,34,23,115,48)){
    const bars=Math.abs(stripe(x+1,13)-1)<1||y>33&&y<36;
    if(bars||l<33)return make('iron',unit(0,.28));
    return make('glass',unit(.03,.08),6,clamp((g-27)/131)*154);
  }
  if(box(x,y,32,73,65,120)){
    if(box(x,y,45,80,59,92))return make('iron',unit(0,stripe(y,3)<1?.57:-.23));
    return make('painted',raised(x,y,32,73,65,120));
  }
  const wheel=Math.hypot((x-132)/11.4,(y-111-.37*(x-132))/13.5);
  if(wheel<1.03)return make(wheel<.5?'shade':'rubber',unit((x-132)*.05,(111-y)*.04));
  if(x>89&&x<124&&y>=83)return make('rubber',tube(stripe(y-82,10)-5,6,false));
  if(x<143){
    if(x>126&&x<142)return make('iron',tube(x-133.5,8));
    if(Math.abs(x-118)<3&&y<63||Math.abs(x-78)<3&&y>61)return make('steel',tube(stripe(x+5,8)-4,5));
    if(x>78&&x<119&&Math.abs(y-62)<3.6)return make('steel',tube(y-62,4,false));
  }
  if(box(x,y,141,17,206,62)){
    const a=(x-171.5)/23.5,b=(y-40.5)/17.3,t=Math.hypot(a,b);
    if(t<1){
      const k=4*Math.atan2(a,b),v=Math.cos(k)>.2?.45:-.31;
      return make(l<22?'shade':'iron',unit(v*b,-v*a));
    }
    if(t<1.13)return make('steel',unit(a*.61,-b*.66));
    return make('painted',raised(x,y,141,17,206,62));
  }
  if(box(x,y,206,19,357,43)||box(x,y,321,1,357,23)){
    const n=raised(x,y,206,19,357,43);
    return make(warm>.23?'rust':'iron',n);
  }
  if(box(x,y,240,62,307,92)){
    const k=stripe(y-63,4.3);
    return make(l<22?'shade':'steel',unit(0,k<2?.79:-.46),9);
  }
  if(x>333&&x<349&&y>54)return make('iron',tube(x-341,8));
  if(y>108&&x>144)return make('concrete',unit(0,y<110?.57:0));
  if(y>13&&y<18)return make('iron',tube(y-16,3,false));
  return ribbed(p,8.2,-1);
}
function side(p){
  const {x,y,l,r,g,b}=p;
  const lamp=pendant(p,x-67,y-23);
  if(lamp)return lamp;
  if(y<27&&x<19){
    if(x>10)return make('steel',tube(x-14,5));
    if(y>=18)return make('iron',tube(y-22,5,false));
  }
  if(y>=64&&x>9&&x<50){
    const a=stripe(x-(y-63)*.16-8,13);
    return make(l<18?'shade':'wood',unit(a<2?-.58:a>10?.49:0,y<69?.44:.08));
  }
  if(y>69&&x>74&&x<103||y>79&&x>49&&x<74){
    const red=x>=74,w=red?13:12,u=(x-(red?88:61))/w,v=y-(red?69:79);
    const t=Math.abs(u),ridge=stripe(v,17.3);
    if(v<3.7)return make('steel',unit(.33*u,.81));
    if(ridge<1.6)return make('steel',unit(u,.36));
    return make(t>.94?'iron':red&&r>g*2.8?'enamel':'barrel',tube(u,1.09),5);
  }
  if(x>100&&g>b*1.24&&y>94)return make('leaf',unit(.45,-.22));
  return ribbed(p,7.3,.8);
}
export function garage(p){
  const {x,y,id,warm,l}=p;
  const wide=id==='garage-north',fuel=id==='garage-east-south';
  const d=wide?main(p):fuel?side(p):bench(p,true);
  const u=wide?453:fuel?67:63,v=fuel?23:34;
  const region=bell((x-u)/(wide?75:34),(y-v-20)/(fuel?34:45));
  const bloom=bell((x-u)/(wide?31:21),(y-v-7)/21);
  const wash=clamp(region*.79+.55*bloom+.26*bell((x-u)/(wide?86:54),(y-v-71)/49));
  const spill=wash*clamp(warm*1.35)*(.77+.21*clamp(l/118));
  const tint=d.key==='enamel'?[.78,.92,1.15]:d.key==='wood'?[.69,.92,1.27]:[.56,.85,1.28];
  if(wide&&x>370&&x<531&&y>43&&y<84){
    // Shelf under the task light. Steel hooks are brighter than the wood,
    // but the rough tool board must not bloom into the lamp.
    d.s*=.89;d.r+=8;
  }
  d.colour=localColour(p.rgb,spill,tint,d.e);
  if(p.r>p.g&&spill>.02&&d.e<118){
    // Preserve the hue order of warm enamel; yellow highlights never
    // become green after the lamp attenuation has been removed.
    d.colour[1]=Math.min(d.colour[1],byte(d.colour[0]*(.96-spill*.17)));
    d.colour[2]=Math.min(byte(d.colour[2]+spill*9),byte(d.colour[1]*1.06));
  }
  return d;
}
export function passage(p){
  const {x,y,r,g,l,warm}=p;
  const u=Math.min(x,208-x);
  if(x>31&&x<178&&y>7&&y<17){
    if(r>175&&g>86)return make('neon',tube(y-12,6,false),0,clamp((g-75)/115)*255);
    return make('chrome',unit(0,.42));
  }
  if(y<25){
    if(x>178&&warm>.3)return make('leather',tube(stripe(x,6)-3,4));
    return make(l>85?'steel':'iron',unit(0,stripe(y,8)<2?.58:-.18));
  }
  if(u>3&&u<13&&y>88)return make(warm>.48?'trim':'painted',unit(.08,.03));
  return make(u<2?'steel':'painted',unit((x>104?1:-1)*(u<3?.69:u>11?-.57:0),.09));
}

// Shared elevation primitives used for the other industrial walls.
export {box,raised,tube,ribbed};
