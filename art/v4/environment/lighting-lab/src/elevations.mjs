// The shop's red cloth projects OVER two separate glass cases. The warehouse
// shutter is recessed BETWEEN two lamp housings. Neither should read as a
// uniformly glowing wall. These are local coordinates before projection.
import {make,flat,unit,clamp,grain,stripe,bell,localColour,polygon,segment} from './surface.mjs';
import {box,tube,ribbed,raised} from './garage.mjs';

const awning=polygon(39,67,96,12,312,14,260,70);
const sideCloth=polygon(260,70,309,16,305,57,265,96);
const crate=polygon(225,167,262,149,294,154,293,177,225,177);
const substation=polygon(87,133,123,114,227,116,227,161,193,177,88,177);
const rightUnit=polygon(157,103,187,83,232,84,232,152,205,170,157,170);
const transformer=polygon(77,117,122,88,182,89,180,139,143,163,79,166);
const storeUnit=polygon(234,142,254,133,287,133,285,160,264,169,234,169);
const safe=(p,d,q,k=[.62,.81,1.24])=>{
  // Keep lit glass coloured. Reduce the existing orange bounce only on
  // nearby solid materials, where the world-space light now supplies it.
  d.colour=localColour(p.rgb,q*p.warm,k,d.e);
  if(p.r>p.g&&q*p.warm>.05&&d.e<130){
    d.colour[1]=Math.min(d.colour[1],Math.round(d.colour[0]*(.99-.17*q*p.warm)));
    d.colour[2]=Math.min(d.colour[2],Math.max(p.b,d.colour[1]));
  }
  return d;
};
function hanging(p,dx,dy){
  const {r,g}=p,u=dx,v=dy+.265*dx;
  if(Math.abs(u)<23&&v>-4&&v<6.2&&r>192&&g>114){
    const core=clamp((g-84)/109);
    return make('lamp',unit(u*.021,-.54),-8,core*255);
  }
  if(v<=.1&&v> -16&&Math.abs(u)<4+(v+16)*1.33)return make('iron',unit(u*.037,.55),-13);
  if(dy< -12&&dy> -35&&dx> -4&&dx<28&&p.l<65)return make('iron',unit(.28,.23));
}
function shutter(p){
  const {x,y,l,r,g,b,warm}=p;
  const d=hanging(p,x-88,y-44)||hanging(p,x-241,y-43);
  if(d)return d;
  if(y>=59&&x>=78&&x<=295){
    if(x>=197&&x<210&&y>126&&y<140)return make(l<26?'gasket':'steel',raised(x,y,197,126,210,140));
    const v=stripe(y-59-(x-78)*.006,5.16);
    const n=unit(x<82?-.48:x>290?.58:0,v<.94?.67:v<1.7?.27:v<4.09?-.06:-.53);
    const key=l<24?'gasket':v<1?'steel':r>g*1.3&&b>g*.79&&y>106?'rust':'painted';
    return make(key,n,warm>.43?22:grain(x,y,5)>.89?10:4);
  }
  if(y>=101&&(x>=57&&x<=77||x>=295&&x<=315)){
    const x0=x<80?57:295;
    return make(warm>.25?'trim':'iron',raised(x,y,x0,101,x0+20,177));
  }
  if(y>=98&&y<=137&&x<33)return make('painted',x>20?unit(.72,.13):y<104?unit(0,.71):flat);
  if(y>=30&&x>34&&x<53||y<30&&x>=10&&x<29){
    const collar=[12,36,77,126].some(a=>Math.abs(a-y)<3);
    return make(collar?'steel':'iron',tube(x-(y>=30?43:19),10));
  }
  if(y>23&&y<41&&x>11&&x<47)return make('iron',tube(y-32,10,false));
  if(y>57&&y<65&&x>70&&x<299)return make('steel',unit(0,y<60?.55:-.51));
  if(y>37&&y<43&&x>=54)return make('iron',tube(y-40,4,false));
  if(y<6)return make('iron',unit(0,.62));
  return ribbed(p,16.2,3);
}
function warehouse(p){
  const {x,y,id,l,warm}=p;
  if(id==='warehouse-south'){
    const d=shutter(p);
    const q=bell((x-98)/49,(y-57)/57)+bell((x-241)/49,(y-55)/53);
    return safe(p,d,clamp(q*1.09),[.53,.76,1.27]);
  }
  for(const left of [14,66])if(box(x,y,left,39,left+52,82)){
    if(x<left+5||x>left+47||y<44||y>76)return make('trim',raised(x,y,left,39,left+52,82));
    return make(l<25?'shade':'iron',unit(0,stripe(y-45,5)<2?.75:-.47));
  }
  if(x>=113&&x<=152&&y>72&&y<108){
    const a=x<132?122:143;
    if(Math.abs(x-a)<6)return make('ceramic',tube(y<80?x-a:stripe(y,5)-2.5,y<80?4:3,y<80));
  }
  if(transformer(x,y)){
    if(x>=143&&y>113-(x-143)*.58)return make('iron',unit(.89,.01));
    if(y<=114)return make('steel',unit(0,.91));
    if(x<134)return make(l<21?'shade':'iron',tube(stripe(x-79,6)-3,3.7));
    return make('painted',unit(.23,-.06));
  }
  if(box(x,y,194,114,228,146))return make('painted',x>212?unit(.91,.05):y<124?unit(0,.76):flat);
  if(x>203&&x<219&&y>30||x>=208&&x<223&&y<=30)return make('iron',tube(x-(y<=30?215:211),9));
  if(y>=32&&y<48&&x>166&&x<216)return make('steel',tube(y-40,9,false));
  if(y>=44&&y<97&&x>157&&x<173)return make('iron',tube(x-165,9));
  if(y>160&&y<172&&x>132&&x<216)return make('iron',tube(y-166,7,false));
  return ribbed(p,18.3,3);
}
function clerestory(p){
  const {x,y,r,g,l,warm}=p;
  if(box(x,y,51,34,375,68)){
    const left=x<212?56:227,frame=x<left||x>left+143&&x<221||y<37||y>63||Math.abs(y-49)<1.6||stripe(x-left+1,36.2)<3.5;
    if(frame||g<49)return make('iron',unit(0,y<38||y<50&&y>46?.62:-.25));
    return make('glass',unit(.03,.09),9,clamp((g-42)/141)*212*warm);
  }
  if((Math.abs(y-70)<4||Math.abs(y-30)<4)&&x<390)return make('steel',tube(y-(y<40?30:70),5,false),14);
  if(substation(x,y)){
    if(y<132-(x>195?(x-195)*.45:0))return make('steel',unit(0,.89),9);
    if(x>194)return make('painted',unit(.78,.12));
    if(x>=136&&x<=152)return make('iron',unit(x<144?.66:-.43,.05));
    return make(warm>.43?'trim':'painted',raised(x,y,x<136?88:152,132,x<136?136:194,178));
  }
  if(y>90)for(const [a,rad] of [[191,8],[242,7],[262,10],[437,8]]){
    if(a===191&&y>122)continue;
    if(Math.abs(x-a)<rad)return make('iron',tube(x-a,rad));
  }
  if(y>85&&y<100&&x>248&&x<414)return make('steel',tube(y-92,8,false));
  if(y>=14&&y<91&&x>=403&&x<423)return make('iron',tube(x-413,10));
  if(y>=164&&x>263)return make('concrete',unit(0,y<168?.65:.16));
  return ribbed(p,18.4,2);
}
function north(p){
  if(p.id==='north-south')return clerestory(p);
  const {x,y,l,warm}=p;
  if(x>=65&&x<=105){
    if(x<74||x>96)return make(warm>.21?'trim':'rust',tube(x-(x<74?70:101),5));
    const b=stripe(y-1.7,16.65);
    if(b<4||b>15)return make('trim',tube(b<4?b-1:b-17.65,3,false));
  }
  if(rightUnit(x,y)){
    if(x>205&&y>104-(x-205)*.76)return make('iron',unit(.85,.09));
    if(y<104)return make('steel',unit(0,.85),14);
    if(box(x,y,166,108,198,132))return make(l>37?'steel':'shade',unit(0,stripe(y,4)<1.8?.67:-.37));
    return make('painted',raised(x,y,157,104,205,170));
  }
  if(y>49&&x>245&&x<261)return make('iron',tube(x-252,9));
  if(x>213&&x<227&&y>13&&y<55)return make('steel',tube(x-220,7));
  if(x>106&&x<225&&y>9&&y<23||x>101&&x<255&&y>52&&y<65)return make('iron',tube(y-(y<30?16:58),7,false));
  if(x>286)return make('iron',unit(.56,0));
  return ribbed(p,16.8,4);
}
function masonry(p){
  const {x,y,l,g,b,r}=p;
  const line=stripe(y-.04*x,10.4),bond=stripe(x+Math.floor((y-.04*x)/10.4)%2*13.5,27);
  if(g>b*1.15&&g>r*.67&&l>31)return make('leaf',unit(grain(x,y,5)-.59,grain(x,y,3)-.21));
  const n=unit(bond<2?-.25:bond>25?.28:0,line<1.6?.29:line>9?-.2:0);
  return make(l<17?'shade':'brick',n,grain(x,y,4)<.4?-10:0);
}
function interior(p){
  const {x,y,l,r,g,b,warm}=p;
  const dx=x-8,dy=y-64;
  if(x<36&&y>31&&y<72){
    const fixture=hanging(p,dx,dy);
    if(fixture)return fixture;
  }
  if(awning(x,y)){
    const u=stripe(x+.82*y,43.4);
    return make('canvas',unit(u<=3?-.35:u>39?.38:.026,.79),g>132?-9:0);
  }
  if(sideCloth(x,y))return make('canvas',unit(.82,-.12));
  if(y>=66&&y<95&&x>36&&x<267){
    const t=stripe(x-38,21.1)/21.1;
    if(y<86+(1-Math.abs(t-.5)*2)*8)return make('canvas',unit(.69*(t-.5),y<=71?.43:-.15));
  }
  if(crate(x,y)){
    if(y<=166-.53*Math.max(0,x-257))return make('wood',unit(0,.8));
    return make('wood',unit(x>=260?.76:.05,-.13),10);
  }
  if(box(x,y,80,90,142,176)){
    const v=stripe(y-(x-80)*.06,9.8);
    return make(l<33?'gasket':r>g*1.44?'rust':'iron',unit(0,v<2?.61:v>8?-.52:0),7);
  }
  const cases=box(x,y,153,95,219,175)||box(x,y,230,97,293,172);
  if(cases||box(x,y,16,86,47,148)){
    const shelf=cases?stripe(y-95-.026*(x-151),25.8):stripe(y-81,16.8);
    if(shelf<2.8||l<49)return make('iron',unit(0,shelf<1.4?.55:-.29));
    const k=stripe(x+(y<120?3:7),11.6)-5.8;
    const e=clamp((g-30)/140)*warm;
    if(cases&&Math.abs(k)<4.6&&shelf>7&&g<192)return make(b>66?'glass':'ceramic',tube(k,5.9),12,91*e);
    return make('glass',unit(.025,.11),14,217*e);
  }
  for(const u of [10,52,71,147,224,298])if(Math.abs(x-u)<5&&y>86)return make('iron',tube(x-u,6));
  return masonry(p);
}
function store(p){
  const {x,y,l}=p;
  if(p.id==='store-south'){
    const d=interior(p);
    const glow=bell((x-8)/53,(y-65)/47)+.49*bell((x-224)/91,(y-136)/56);
    return safe(p,d,glow,d.key==='canvas'?[.89,.93,1.04]:[.70,.88,1.14]);
  }
  if(storeUnit(x,y)){
    if(y<143)return make('steel',unit(0,.78));
    if(x>=267)return make('iron',unit(.89,.06));
    return make('painted',raised(x,y,235,143,267,169));
  }
  if(x>134&&x<216&&y>=90){
    if(box(x,y,160,102,197,123))return make(l>24?'steel':'shade',unit(0,stripe(y,4)<2?.77:-.41));
    if(box(x,y,194,129,209,143))return make('steel',tube(y-135,8,false));
    return make('painted',raised(x,y,140,93,212,175));
  }
  if(x>131&&x<221&&y>55&&y<65)return make('iron',unit(0,y<59?.77:-.35));
  if(x>=236&&x<251&&y>77||x>25&&x<42&&y>56)return make('iron',tube(x-(x>200?244:33),9));
  return masonry(p);
}
export function elevation(p){
  return p.id.startsWith('store')?store(p):p.id.startsWith('north')?north(p):warehouse(p);
}
