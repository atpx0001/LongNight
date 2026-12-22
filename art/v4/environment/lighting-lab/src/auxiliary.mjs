// Continuous trim, sectional gate and the small projected inventory sprites.
// Relief is authored in the coordinates of the source art. Never use the
// brightness of lettering as a height field.
import {make,flat,unit,clamp,grain,bell,stripe,localColour} from './surface.mjs';
import {tube,raised,ribbed,box} from './garage.mjs';

export function shutter(p){
  const {x,y,w,r,g,l,warm,rgb,id}=p;
  const side=Math.min(x,w-x),sgn=x>w/2?-1:1;
  if(y<25){
    if(side>37&&side<40&&y>6&&y<18)return make('steel',tube(side-38,2.5));
    if(side>=39&&y>=8&&y<17&&r>129){
      return make('neon',tube(y-12.4,5,false),0,clamp((g-88)/96)*255);
    }
    if(x>198&&warm>.45)return make('trim',tube(stripe(x+1,6)-3,3.3));
    if(side>=26&&y>=5&&y<18)return make('iron',unit(0,y<10?.52:-.43));
    return make(l<17?'gasket':'painted',unit(0,y>20?.54:.04));
  }
  if(side<18){
    if(side<2||side>15)return make('iron',unit(sgn*(side<2?-.6:.48),.04));
    return make(warm>.36?'trim':'painted',unit(sgn*(side>13?.55:side<5?-.43:.04),.03));
  }
  if(id==='west-shutter-open')return make('gasket',unit(0,-.38));
  if(box(x,y,100,150,132,159))return make(l>58?'steel':'gasket',raised(x,y,100,150,132,159));
  const v=stripe(y-25,8.03);
  const n=unit(side<23?sgn*.47:0,v<1.3?.69:v<2.7?.28:v<6?-.067:-.41);
  const d=make(l<16?'gasket':v<1.3?'steel':'painted',n,grain(x,y,4)>.85?9:0);
  const halo=bell((side-38)/28,(y-53)/40);
  d.colour=localColour(rgb,halo*warm,[.61,.81,1.23],0);
  return d;
}
export function south(p){
  const {x,y,r,b,g,l,warm}=p;
  if(x<38&&g>r*.95&&b<g*.97)return make('leaf',unit(grain(x,y,4)-.45,grain(x,y,5)-.18));
  if(y<4||y>=120)return make('iron',unit(0,y<2||y<122&&y>=120?.58:-.22));
  if(x>=103&&x<122&&y>=11)return make(warm>.24?'rust':'iron',tube(x-112,10));
  if(x>570&&x<581&&y<85)return make('steel',tube(x-575,6));
  if(box(x,y,36,45,94,105)||box(x,y,203,76,224,91)||box(x,y,532,64,563,87)||box(x,y,127,61,148,79)){
    const box=x<97?[36,45,94,105]:x<150?[127,61,148,79]:x<225?[203,76,224,91]:[532,64,563,87];
    if(x>62&&x<82&&y>53&&y<72)return make(l<28?'shade':'steel',unit(0,stripe(y,3)<1?.59:-.27));
    return make(warm>.24?'rust':'painted',raised(x,y,...box));
  }
  if(x>=148&&x<570&&y>15&&y<54){
    const t=stripe(x-155,140);
    if(y<21||y>=48||t<3||t>125||y>=32&&y<35||stripe(t+1,23.4)<2.7){
      return make('iron',unit(0,y<20||y>=48||y<34?.5:-.32));
    }
    return make(l<23?'shade':'glass',unit(.025,.075),14,clamp((g-26)/125)*warm*192);
  }
  if(x>=120&&y>=79&&y<88&&x>214)return make('iron',tube(y-83,5,false));
  if(x>139&&x<208&&Math.abs(y-(97-(x-175)**2*.013))<3)return make('rubber',unit(0,.28));
  return ribbed(p,7,2);
}
// Repetition in world-space uses material phase 0 on each repeat. Neither
// roof ridges nor wall beams should fade in or slide as the camera moves.
export function repeat(p){
  const {id,w,h,l,r,g,b}=p,x=stripe(p.x,w),y=stripe(p.y,h);
  const age=grain(x,y,5);
  if(id==='metal-roof'){
    const u=stripe(x,24);
    const rib=u<5||u>23;
    const t=rib?(u>23?-.47:u<1.4?-.73:u>2.6?.63:.02):0;
    if(rib)return make(l>59?'steel':'iron',unit(t,.035),2);
    if(y>14&&y<20&&u>13&&u<18&&l>61)return make('steel',unit((u-15)*.28,.38));
    if(age>.58&&l>55)return make('pool',unit(.035,-.025),14);
    return make('painted',unit(0,age>.84?.05:0),age<.25?7:0);
  }
  if(id==='metal-wall'){
    const u=stripe(x-6.6+w/10,w/5)-w/10;
    if(y<5||y>122)return make('iron',unit(0,y<2||y>=123&&y<125?.58:-.33));
    if(Math.abs(u)<3)return make(l<30?'gasket':'painted',tube(u,3.65));
    if(Math.abs(u)>11.2)return make('steel',unit(u<0?.46:-.45,.01),12);
    return make(r>b*.78?'rust':'painted',unit(0,age>.91?.042:0),age>.5?11:4);
  }
  if(box(x,y,29,10,115,29)){
    if(y<12||y>26||stripe(x-30,21)<2.6)return make('iron',unit(0,y<=12?.78:-.3));
    return make(l<18?'shade':'glass',unit(.03,.1),19);
  }
  if(x<6)return make('painted',tube(x-3,3.8));
  if(y<5||y>118)return make('stone',unit(0,y<2||y>=119&&y<121?.57:-.22));
  if(x>29&&x<115&&y>=29&&y<32)return make('steel',unit(0,.67),18);
  const form=Math.floor((y-3)/23.2);
  if(stripe(y-3,23.2)<1.15)return make('concrete',unit(0,-.26),10);
  return make('concrete',unit(form%2?.025:-.04,age>.83?.04:0),l<28?14:age<.29?6:0);
}

const top=unit(0,1),front=unit(-.11,-.31),side=unit(.86,-.33,.58);
export function object(p){
  const {id,w,l,r,g,b,i,j:y,alpha}=p;
  const strip=w===120,x=strip?i%40:i,col=strip?Math.floor(i/40):1;
  const device=id==='engineer-device',supply=id==='commander-supplies',medical=id==='medical-crate';
  const badge=(strip&&((col===0&&x>=24&&y<16)||(col===2&&!device&&x>=24&&y<15)||
    (col===1&&!device&&x>=25&&y<15))) ||
    (device&&((col===2&&r>150&&g<127&&y<21)||(col===1&&y<20&&(x<14||x>=25)&&g>148)));
  // Floating timers, diamonds, radio arcs, disabled mark and check marks
  // are passthrough identity ink. Alpha comes from the real state column.
  if(badge)return make('sign',flat,0,255);
  if(l<19||alpha<125)return make('shade',flat);
  if(device){
    if(y<=18&&x>=15&&x<25)return make('sign',top,0,col===1?220:20);
    if(x===19||x===20)return make('steel',tube(x-19.5,1.2));
    if(x<13||x>26)return make(y<24?'trim':'iron',unit(x<13?-.68:.68,.12),4,y<24&&r>170?118:0);
    return make(g>b*.84&&g>80?'enamel':'painted',y<24?top:front,0,g>200?149:0);
  }
  const right=strip?(supply?26:30):(medical?22:21),left=strip?(supply?8:5):4;
  const lip=strip?(supply?19:20):14;
  if(col===2&&y<lip-4)return make('painted',unit(-.12,-.13));
  if(x>=right+1&&y>=lip-Math.floor((x-right)*.77))return make('painted',side,5);
  if(y<=lip)return make(y<lip-2&&l>123?'steel':'enamel',y===lip?unit(0,.44):top,4);
  if(x<=left+1||x>=right-1)return make('trim',unit(x<=left+1?-.62:.46,-.13));
  if(l>=105||medical&&g>102)return make('ceramic',front,3,col===1?98:19);
  return make('iron',front,9);
}
