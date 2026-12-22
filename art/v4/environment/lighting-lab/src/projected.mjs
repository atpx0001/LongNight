// Surfaces that are already projected. Normals must be expressed in the
// camera basis, *not* the UV basis used by the floor tiles. The positive Z
// component stays visible at thin silhouettes and under bilinear sampling.
import {textures,make,unit,tilt,polygon,segment,clamp,stripe,grain} from './surface.mjs';
const m=Math.SQRT1_2;
const top=[0,m,m],east=[m,-.5,.5],south=[-m,-.5,.5];
const edgeE=unit(.64,.25,.72),edgeS=unit(-.64,.25,.72);
const panel=(key,n,...points)=>[polygon(...points),key,n];
const decks={
  'warehouse-roof':[
    panel('steel',top,192,102,237,72,291,107,246,140),
    panel('painted',east,246,140,291,106,296,163,250,191),
    panel('grille',south,192,103,246,139,250,191,198,157),
    panel('iron',east,250,192,296,162,309,169,309,181,251,215),
    panel('rack',south,184,151,252,192,252,215,186,172),
    panel('painted',top,139,105,171,82,212,107,179,133),
    panel('trim',south,139,105,180,132,181,166,141,142),
    panel('iron',east,179,132,206,117,207,149,181,166)
  ],
  'pharmacy-roof':[
    panel('steel',top,214,91,252,65,304,99,265,127),
    panel('grille',south,214,91,265,127,274,177,224,146),
    panel('vent',east,265,127,304,100,314,151,274,177),
    panel('ventTop',top,87,115,122,93,178,130,140,151),
    panel('panels',south,87,115,140,151,151,204,101,169),
    panel('painted',east,140,151,178,130,185,183,151,204)
  ],
  'store-roof':[
    panel('steel',top,281,145,329,110,370,137,317,174),
    panel('panels',south,281,145,317,174,304,233,270,208),
    panel('grille',east,317,174,370,137,359,197,304,233),
    panel('stone',top,156,134,206,97,244,119,190,157),
    panel('brick',south,46,128,72,108,67,164,45,150)
  ],
  'north-roof':[
    panel('steel',top,260,183,301,155,369,199,327,228),
    panel('painted',south,260,183,328,228,333,249,268,207),
    panel('iron',east,327,228,369,199,377,221,333,250),
    panel('ventTop',top,137,77,163,60,209,90,182,109),
    panel('grille',south,137,77,182,109,194,150,150,118),
    panel('grille',east,182,109,209,90,221,134,194,150),
    panel('steel',top,259,273,281,257,331,291,307,307),
    panel('painted',south,259,273,307,307,318,346,271,311),
    panel('iron',east,308,307,331,291,340,331,318,346),
    panel('stone',top,63,151,102,123,168,166,137,196),
    panel('stone',top,368,261,394,242,432,270,404,289)
  ]
};
const ducts={
  'warehouse-roof':[[285,123,381,187,4.2],[287,139,368,195,4.3]],
  'pharmacy-roof':[[183,252,209,234,5.3],[209,234,201,191,5.2],[201,191,248,160,5.2],
    [182,157,226,127,4.9],[182,157,198,233,3.6],[169,216,176,248,6.8]],
  'store-roof':[[216,233,228,193,5],[228,193,271,221,5.5],[271,221,262,260,5.4],
    [237,243,246,198,5],[246,198,282,172,5.8]],
  'north-roof':[[436,273,427,237,3.4],[427,237,434,230,3.2],[434,230,449,242,3.1],
    [449,242,463,285,3.4],[459,263,452,220,3.3],[452,220,462,221,3.5],
    [462,221,475,235,3.5],[475,235,484,267,3.7]]
};
function pipe(x,y,id,l){
  for(const [u,v,a,b,r] of ducts[id]){
    if(segment(x,y,u,v,a,b)>r)continue;
    const d=Math.hypot(a-u,b-v),dx=(a-u)/d,dy=(b-v)/d;
    const s=(x-u)*dx+(y-v)*dy,t=clamp(((x-u)*dy-(y-v)*dx)/r,-.94,.94);
    const ring=stripe(s+.7,17)<2.6;
    const n=unit(t*dy+(ring?dx*.36:0),t*dx-(ring?dy*.36:0),Math.sqrt(1-t*t));
    return make(id==='north-roof'?'trim':ring?'steel':l>48?'iron':'rust',n,ring?-7:4);
  }
}
function hvac(p){
  const {id,x,y,l,g,r,b}=p;
  if(id==='warehouse-roof'||id==='pharmacy-roof'){
    const big=id==='warehouse-roof',cx=big?242:260,cy=big?103:95;
    const u=(x-cx)/(big?23.5:21.5),v=(y-cy)/(big?16.5:14.8),d=Math.hypot(u,v);
    if(d<=1.11){
      if(d>.9)return make('steel',tilt(top,.51*u,-.48*v));
      if(d<.195)return make('trim',tilt(top,.57*u,-.56*v),-9);
      const slope=Math.sin(11*Math.atan2(v,u)+1.6*d)>.06?.53:-.27;
      return make(l<23?'shade':'iron',tilt(top,slope*v,slope*u),-4);
    }
  }
  if(id==='north-roof'){
    // Turbine vent: curved pleated aluminium cap on a cylindrical base.
    const u=(x-297)/38,v=(y-137-.56*(x-297))/25;
    const d=Math.hypot(u,v);
    if(d<1.025){
      const rib=Math.sin(14*Math.atan2((x-290)*.65,y-119)+v*1.2)<0?-.21:.23;
      const n=unit(.66*u-.29*v+rib,.42-.77*v+.16*ridge(u),.25+Math.sqrt(Math.max(0,1-d*d)));
      return make(l<39?'iron':'steel',n,l>130?-13:4);
    }
    if(x>=278&&x<=340&&y>152&&y<=206){
      const s=(x-302-.31*(y-151))/25;
      if(Math.abs(s)<1&&y<207-s*s*11)return make('painted',unit(s,.08,.92));
    }
  }
  for(const [inside,key,n] of decks[id]){
    if(!inside(x,y))continue;
    if(key==='panels'){
      const u=stripe(x-y*(id==='store-roof'?-.22:.24),10.3);
      return make(r>b*.78&&g<r?'rust':'painted',tilt(n,u<2?-.26:u>8?.21:0,.02));
    }
    if(key==='grille'||key==='vent'&&x>294){
      const u=stripe(y+(n===east?.63:-.63)*x,5.2);
      return make(l<27?'shade':'iron',tilt(n,.02,u<2?.48:-.32));
    }
    if(key==='ventTop'){
      const u=stripe(y-.63*x,5.7);
      return make(l<30?'shade':'iron',tilt(n,u<2?.36:-.12,u<2?.12:-.18));
    }
    if(key==='rack')return make(l<30?'shade':'trim',n);
    if(l<18)return make('shade',n);
    return make(key==='vent'?'painted':key,n,l>117?-9:0);
  }
  if(id==='warehouse-roof'){
    for(const [cx,cy] of [[248,245],[365,148]]){
      const dx=x-cx,dy=y-cy;
      if(Math.abs(dx)<15&&Math.abs(dy)<11-.66*Math.abs(dx))return make('steel',top);
      if(Math.abs(dx)<14&&dy>0&&dy<37-.66*Math.abs(dx))return make('painted',dx>0?east:south);
    }
  }
  if(id==='pharmacy-roof'&&Math.hypot((x-169)/11,(y-215)/8)<1)return make('iron',top);
  return pipe(x,y,id,l);
}
const ridge=u=>Math.abs(u)<.23?.8:.04;
export function roof(p){
  const {id,x,y,w,h,r,g,b,l}=p;
  const fixture=hvac(p);
  if(fixture)return fixture;
  const [W,H]=textures[id].footprint,D=W+H;
  const a=(x/w*D-H+y/h*D)*.5,beta=(y/h*D-x/w*D+H)*.5;
  const cold=id==='pharmacy-roof',store=id==='store-roof';
  const u=Math.min(a,W-a),v=Math.min(beta,H-beta),t=Math.min(u,v);
  if(t<(store?12:9)){
    const normal=t<1.6?(u<v?edgeE:edgeS):top;
    const j=stripe(u<v?beta:a,store?18:24);
    return make(store?'brick':'stone',j<1.4?tilt(normal,.21,-.18):normal,l>78?-20:-6);
  }
  if(Math.min(a,beta)<(store?29:17)){
    const n=a<beta?east:south;
    return make(l<18?'shade':store?'brick':'stone',n);
  }
  if(g>b*1.11&&g>r*.61&&l>28)return make('leaf',tilt(top,grain(x,y,3)-.5,grain(y,x,4)-.47));
  const seamX=stripe(a-9,store?39.6:33.8),seamY=stripe(beta-9,cold?31.4:33.8);
  if(l<24&&Math.min(seamX,seamY)<3.2)return make('gasket',seamX<seamY?edgeE:edgeS);
  const roll=grain(x,y,6);
  if(l>57&&roll>.44)return make('pool',tilt(top,.04,-.017),16);
  if(l>43&&roll>.69)return make('tar',tilt(top,-.073,.045),-16);
  return make('tar',top,roll>.79?-4:7);
}

// Same physical slab depths, grates, planted edges, ramp and cable positions
// as tools/ember-curbs.mjs. Reflection traces beyond the riser remain thin
// passive wet film, never additional orange/mint light emitters.
const strips=[
  [34,26,[[1,100,9,104,8],[0,52,40,34,15]],[0,322,18,10]],
  [32,47,[[0,145,35,29,15],[1,26,53,35,16]]],
  [42,29,[[1,87,36,27,13]]],
  [27,25,[[0,119,22,39,10],[1,72,30,31,14]],[1,201,12,8]],
  [31,21,[[0,164,37,31,13]],[0,41,15,8]]
];
// A narrow irregular pool follows each physical source. Deliberately keep
// the service trench and the gap BETWEEN two lamps dark. s is distance
// along the actual wall, d runs away from it. All noise is in native texels.
const reflected=[
  [[146,314],[41,152,229]],
  [[],[60,86,151]],
  [[7,179,217],[]],
  [[70,193],[]],
  [[105,240],[]]
];
function spillMask(row,E,s,d,x,y){
  let level=0;
  const jitter=(grain(x,y,7,29)-.5)*11;
  for(const pos of reflected[row][+E]){
    const width=row===3?22:row===1?14:19;
    const u=(s-pos+jitter)/width,v=(d-12)/(row===1?19:13);
    level=Math.max(level,1-.83*u*u-.63*v*v);
  }
  return clamp(level);
}
export function curb(p){
  const row=Math.floor(p.j/384),x=p.i-352,y=p.j%384-244;
  const [w,h]=textures.curbs.cells[row].footprint;
  const [ds,de,drains,cable]=strips[row];
  const a=y+x*m,b=y-x*m;
  const {l,r,g,alpha}=p;
  if(l<18&&alpha<252)return make('shade',top);
  for(const [e,s,d,len,depth] of drains){
    const u=(e?h+b:w+a)-s,v=(e?a:b)-d;
    if(u>=-1&&u<len+1&&v>=-1&&v<=depth+1){
      if(l<20)return make('shade',top);
      const lip=v<1.4||v>depth-1.5;
      return make('drain',lip?(e?edgeE:edgeS):tilt(top,stripe(u,4)<2?.39:-.39,.07));
    }
  }
  if(cable){
    const [e,s,d,k]=cable,U=e?d:s-w,V=e?s-h:d;
    const u=(x-(U-V)*m)/(k+1),v=(y-(U+V)*.5+5)/(.55*k+1);
    if(Math.abs(Math.hypot(u,v)-1)<.3&&l<54)return make('rubber',unit(.61*u,-.77*v));
  }
  const E=a/de>=b/ds,s=E?h+b:w+a,d=E?a:b,depth=E?de:ds;
  const flat=row===0&&E&&s>=100&&s<=204,ramp=row===3&&!E&&s>=38&&s<=232;
  const edge=Math.min(de-a,ds-b,(de+ds-11-a-b)*m,a+w+8,b+h+8);
  if(edge<-.5||alpha<170){
    if(l<25)return make('shade',top);
    return make('pool',top,23);
  }
  if(g>p.b*1.18&&g>r*.88||g>p.b*1.36&&g>r*.69&&p.b<72&&r<169)
    return make('leaf',unit(grain(x,y,3)-.5,grain(y,x,2)-.12));
  if(edge<4&&!flat&&!ramp)return make('stone',E?east:south,13);
  if(l<23)return make('shade',top);
  const cap=edge<11&&!flat&&!ramp;
  const joint=stripe(s+row*13+(E?8:3)+(flat?0:ramp?1:4),(cap?31:E?33:36)+row%3);
  if(joint<1.5||cap&&edge<6)return make('stone',E?edgeE:edgeS,-14);
  if(nearPlanter(row,E,s,d))return make('concrete',E?east:south);
  const z=flat?0:ramp?1:4;
  const strip=spillMask(row,E,s+z,d+z,x,y);
  const jointLine=Math.abs((d+z)/(depth-7)-.52)<.031&&depth>36&&!flat&&!ramp;
  if(jointLine||joint>=(cap?31:E?33:36)+row%3-1.55)return make('stone',E?east:south,18);
  // Pale tiles by the mint shop and the warehouse have a painted bounce.
  // The polished layer on those faces is thin and discontinuous.
  const peel=grain(Math.floor(x/7),Math.floor(y/2),1,42)*.62+grain(x,y,3,37)*.38;
  if(l>75&&alpha>197&&strip>.19&&peel>.73-.22*strip)
    return make('oil',tilt(top,grain(x,y,6)>.42?.076:-.065,.017),strip>.68?23:37);
  const chipped=grain(x,y,4,26),weary=chipped>.84||chipped<.13;
  const bevel=weary?tilt(top,chipped>.84?.25:-.25,-.25):top;
  if(strip<=.15&&l>60&&peel<.35)return make('stone',E?edgeE:edgeS,15);
  return make(cap?'stone':'concrete',bevel,strip>.54&&peel>.45?-11:11);
}
function nearPlanter(row,e,s,d){
  return row===1&&e&&s>7&&s<47&&d>=13&&d<=27||row===2&&!e&&s>3&&s<41&&d>12&&d<=25;
}
