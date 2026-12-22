// East elevation is mapped left-to-right along world +Y by facade().
// The UV basis already accounts for the direction of the wall. Do not flip R.
import {make,unit,flat,clamp,smooth,grain,byte,localColour,stripe,bell,polygon,segment} from './surface.mjs';
const canopy=polygon(-1,40,210,42,181,78,-1,72);
const crateTop=polygon(211,142,234,129,259,129,239,146);
const crateSide=polygon(211,142,239,146,239,177,212,177);
const crateEnd=polygon(239,146,259,129,259,174,239,177);
const plantBox=polygon(0,158,36,166,54,156,56,177,-1,177);
const acLid=polygon(135,117,161,101,210,101,181,119);
const acSide=polygon(180,118,209,100,209,132,182,148);
const acPanel=polygon(135,117,181,118,181,146,135,146);
const breakerTop=polygon(231,137,250,126,283,126,266,137);
const breakerSide=polygon(265,137,283,126,283,166,265,178);
function leaf({x,y,r,g,b}){
  return make('leaf',unit(grain(x,y,4)*1.12-.55,grain(x,y,4,9)*.75-.1,.86),g<47?14:0);
}
function stone(p,step){
  const {x,y,warm,l}=p;
  const row=Math.floor(y/step),col=Math.floor((x+(row%2)*step*.76)/(step*1.6));
  const a=stripe(x+(row%2)*step*.76,step*1.6),b=stripe(y,step);
  const f=grain(col,row,1,25),k=grain(x,y,4,2);
  if(l<19||b<1.1)return make('shade',unit(0,-.23));
  if(a<.8||b<2.2)return make('stone',unit(a<1?-.29:0,b<2.2?.28:-.04));
  if(warm>.26&&l>48)return make('rust',unit(0,.14));
  return make('brick',unit(.19*(f-.5)+(k-.5)*.087,.12*(k-.55)),(k>.8?9:0)-(f<.3?11:0));
}
function cross(x,y){
  // Bevels follow the cross, not the boundary of the green halo.
  const a=x-98.7-(y-27)*.135,b=y-28-(x-98)*.008;
  return Math.min(Math.max(Math.abs(a)-8.5,Math.abs(b)-19.6),Math.max(Math.abs(a)-24.7,Math.abs(b)-6.4));
}
function front(p){
  const {x,y,r,g,b,l,mint}=p;
  const dist=cross(x,y);
  if(dist<5&&x>68&&x<135){
    const nx=(cross(x+1,y)-cross(x-1,y))*.5,ny=(cross(x,y-1)-cross(x,y+1))*.5;
    if(dist<1.2&&g>120&&g>r*.99){
      return make('neon',unit(nx*.13,ny*.13),0,clamp((g-108)/118)*255);
    }
    return make('sign',unit(.67*nx,.67*ny),6,g>100?32:0);
  }
  if((x>191&&y<83||x>204&&y>=83||y>128&&x<54||y>144&&x>176)
    &&g>b*1.13&&g>r*.8)return leaf(p);
  if(plantBox(x,y)||y>166&&x>=179&&x<221){
    return make('stone',unit((x>38&&x<56)?.44:-.12,y>170?.05:.58));
  }
  if(crateTop(x,y))return make('wood',unit(0,.93,.35));
  if(crateSide(x,y)||crateEnd(x,y)){
    const side=crateEnd(x,y);
    return make(l>81&&stripe(y,14)<2?'iron':'wood',unit(side?.89:.09,stripe(y-1,21)<2?.41:0,side?.47:1));
  }
  if(canopy(x,y)){
    const k=stripe(x+1.03*y,16.5);
    const ns=k<2?-.52:k>14.5?.58:0;
    return make(l<23?'iron':'painted',unit(ns,.79+.17*ns,.57),g>125?-13:4);
  }
  if(y<74&&x<209){
    if(y<3||y>=39)return make('steel',unit(.04,y<3?.7:-.38));
    const s=stripe(x,35);
    return make(r>b&&r>45?'rust':'ceramic',unit(s<2?-.28:s>33?.23:0,.04),l<67?11:0);
  }
  if(x<214&&y>71){
    if(y<79)return make('iron',unit(0,-.61));
    const u=x-(y-80)*.082;
    const v=y-.052*x;
    // Steel sash, headers, flashing, recessed door and raised handles.
    const d=Math.min(...[6,33,70,102,129,169,205].map(c=>Math.abs(u-c)));
    const rail=Math.min(...[77,91,155].map(c=>Math.abs(v-c)));
    if((Math.abs(x-104)<2||Math.abs(x-113)<2||Math.abs(x-132)<1.6)&&y>128&&y<143){
      return make('chrome',unit(stripe(x,3)-1.5,.13),2);
    }
    if(d<1.93||rail<1.9||l<19){
      return make(l<20?'gasket':'steel',unit(d<2?.57-d*.62:0,rail<2?.61-rail*.66:0),4);
    }
    if(v<91)return make('glass',unit(.02,.04),-2,clamp((g-42)/187)*98);
    if(u>70&&u<130){
      if(Math.abs(x-92)<7&&Math.abs(y-116)<7&&mint>.8&&g>139)return make('sign',flat,0,73);
      return make('glass',unit(u<102?-.16:.13,.08),4,clamp((g-49)/156)*64);
    }
    if(v>=154)return make('ceramic',unit(.06,.13));
    const shelf=Math.min(...[106,119,134,148].map(c=>Math.abs(v-c)));
    if(shelf<1.55&&l<115)return make('painted',unit(0,.53));
    // The interior shelves sit behind the glass, preserving the broad
    // window reflection even where small bright bottle labels are visible.
    const e=clamp((g-55)/161)*(mint>.75?98:51);
    return make('glass',unit(u<33?-.25:u>169?.22:-.04,.09),l<71?11:0,e);
  }
  return stone(p,21);
}
export function pharmacy(p){
  const {x,y,g,r,b,l,id}=p;
  if(id==='pharmacy-east'){
    const d=front(p);
    const sign=bell((x-99)/64,(y-28)/41),windows=bell((x-110)/123,(y-125)/54);
    const spill=clamp(sign*.96+windows*.64)*clamp((g-r-3)/50);
    if(d.key==='glass'){
      // Keep the jamb readable behind the commander's teal scarf. Glass
      // only receives a sharp mint rim at the edge of the window panel.
      const middle=bell((x-104)/52,(y-130)/46);
      d.s*=.85-.20*middle;
      d.r+=8+10*middle;
    }
    const tint=d.key==='glass'?[1.02,.63,.73]:[1.07,.62,.80];
    d.colour=localColour(p.rgb,spill,tint,d.e);
    if(spill>.10&&d.e<150){
      d.colour[0]=byte(d.colour[0]+Math.min(13,g*.07)*spill);
      d.colour[1]=Math.max(byte(d.colour[2]*.91),d.colour[1]);
      if(d.key==='glass'&&x>72&&x<141&&y>92&&y<165){
        const shade=1-.17*bell((x-107)/37,(y-129)/36);
        d.colour=d.colour.map(c=>byte(c*shade));
      }
    }
    return d;
  }
  if(x<181&&g>b*1.11&&g>r*.79)return leaf(p);
  if(acLid(x,y)||breakerTop(x,y))return make('steel',unit(0,.86,.54));
  if(acSide(x,y)||breakerSide(x,y))return make('iron',unit(.87,.08,.48));
  if(acPanel(x,y)){
    if(x<174&&x>=143&&y<141&&y>120)return make('iron',unit(0,stripe(y,3.2)<1.35?.58:-.55));
    return make('painted',unit(x<139?-.44:.07,y>142?-.29:.14));
  }
  if(x>=233&&x<266&&y>=136)return make('painted',unit(x<236?-.55:.08,y<140?.42:0));
  if(segment(x,y,221,17,245,3)<4.8||segment(x,y,246,15,264,2)<5.7)return make('iron',unit(.38,.49));
  if((Math.abs(x-221)<6&&y>=17)||Math.abs(x-244)<6){
    const u=(x-(x<232?221:244))/6.3;
    const ring=stripe(y+x*.21,47);
    return make(ring<4?'steel':'iron',unit(u,ring<4?.52:0,Math.sqrt(1-u*u)),l>75?-9:5);
  }
  if(x>=80&&x<113&&y>61&&y<119||x>=168&&x<198&&y>59&&y<95){
    if(b>g*1.19&&l>19)return make('glass',unit(-.06,.07),0,clamp((b-47)/155)*71);
    return make('iron',unit(.28,.31));
  }
  return stone(p,26);
}
