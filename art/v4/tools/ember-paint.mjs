// Ember street. Each Spine attachment is its own pixel surface. All strokes,
// uniforms, trim and materials are in local texels, never in screen space.
const rgb = h => [h >> 16, h >> 8 & 255, h & 255];
const clamp = (v, upper = 255) => Math.max(0, Math.min(v, upper));
const blend = (a, b, k) => [a[0] + (b[0]-a[0])*k, a[1] + (b[1]-a[1])*k, a[2] + (b[2]-a[2])*k];
function ramp(line) {
  const colors = line.split(' ').map(h => rgb(parseInt(h, 16)));
  return Array.from({length:256}, (_,v) => {
    const value = v*(colors.length-1)/255, n = Math.floor(value);
    return blend(colors[n], colors[n+1] || colors[n], value-n);
  });
}

// Indigo contact shadows. The high steps are short, broken rain highlights.
// These ramps are intentionally distinct even under the same streetlight.
const materials = {
  slate: ramp('070c19 141c2f 2b3449 414e61 55697b 71889a 90a8ba b5cacf e4e1c9'),
  cord: ramp('090d18 211c2a 403040 654439 875836 ab7045 cd935b eab579 ffda91'),
  webbing: ramp('080d19 181d2b 343a3c 5f5f54 86816b aba17b d9c69d f1d6a1 fff0c2'),
  hair: ramp('090b18 1c1929 39283a 543044 804039 b3583a dc7744 f7a05c ffd888'),
  silver: ramp('090c19 1e1d34 373652 595d7c 777f97 a0aec1 bbcdd6 dededf ffeecc'),
  shoulder: ramp('080e1a 16213a 243951 3e5877 576f89 66859d 92b0cf bfdae1 f9edc8'),
  band: ramp('0a1021 351b28 762632 b83235 ea4f32 ff7541 ff9d5b ffbe7d ffe1a4'),
  orange: ramp('0c0e1c 381d25 71321b a44a19 cd6117 e58922 faa939 ffc65f ffe8aa'),
  box: ramp('0a1220 291d2f 522733 7f3230 ab4430 cd5f3a ed8654 fda56b ffd3a0'),
  milk: ramp('0b1020 201d2b 404251 646878 91959b bbb9b3 d8d5c7 e9e6d5 fff3d9'),
  teal: ramp('070d19 0d2532 0d4b5b 097380 0c9ca0 27c4bf 58ded2 90efdf bbf9e4'),
  ice: ramp('070c18 151a32 263156 364b7d 4d6f9a 7696bf 9dbddc c4e2ef f5eddd'),
  fern: ramp('090d18 151e2a 24353b 354c4e 54675b 788670 a6aa7c d9c589 f6e1a0'),
  steel: ramp('080d1a 191b2a 31354b 526078 728498 92a7b3 aac0c8 cfe2dd fff3ce'),
  flesh: ramp('090c18 251a24 482539 783d38 a35541 c67755 db986f f7b985 ffdfa4'),
  ivory: ramp('090c1a 251d30 4c3541 77504b 9d6457 c88265 e79e73 f7c592 ffe1b7'),
  dead: ramp('090e1b 1d1a2b 392735 523c4a 73515a 926c6a b79383 d6b398 f5d3ae'),
  ash: ramp('080e1a 151626 2e2437 413647 594950 766064 9a7770 b19987 dec2a3'),
  check: ramp('0b101a 261926 512432 76303b 99404a b15a50 d0735e ef936f fabe8c'),
  hood: ramp('070d1d 271827 562233 932b3c b94148 dd5e4d f18259 ef9f6e ffc98c'),
  iron: ramp('080d18 151c2a 22283a 353346 494658 686074 787588 998d91 bdab9f'),
  rivet: ramp('090d18 1a1a29 362732 513039 743338 97433c ab5746 ce8050 f8b77a'),
};
const poseKeys = ['idle_FL','idle_BL','walk_FL','walk_BL','fire_FL-1','fire_FL-2','fire_BL-1','fire_BL-2',
  'support_FL-1','support_FL-2','support_FL-3','support_BL-1','support_BL-2','support_BL-3'];
const eyes = {
  zombie_common: {idle:[9,12], walk:[10,13], windup:[10,13,11,13], swipe:[10,14,9,14]},
  zombie_runner: {idle:[11,18], walk:[11,17], windup:[10,18,10,18], hit:[16,13,13,21],
    charge:[11,17,11,17,12,17,10,16]},
  zombie_brute: {idle:[16,19], walk:[17,19], windup:[17,19,18,18], hit:[19,12,17,24], slam:[20,24,16,21,16,22,16,20]},
};
const insignia = {
  assault:[[13,19,-.16],[13,19,.25],[12,19,-.08],[13,20,.13],[14,18,.63],[12,18,.55],[11,18,.84],[13,18,.89]],
  commander:[[14,13,0],[18,14,.26],[13,13,.05],[16,15,.19],[25,14,.43],[24,14,.4],[18,14,.68],[19,14,.6],
    [15,14,-.35],[14,13,-.18],[14,14,.12],[16,16,.18],[22,16,.66],[16,15,.38]],
  gunner:[[14,12,.1],[21,13,.2],[14,13,.1],[22,14,.2],[16,13,.22],[16,13,.24],[18,13,.45],[19,13,.43]],
  sniper:[[15,15,-.05],[17,17,.2],[17,14,-.05],[18,18,.2],[19,11,.51],[18,11,.55],[15,15,.58],[13,14,.53]],
};
// Position and tangent of the glove cuff at the wrist. A few fully hidden
// wrists are skipped, notably under the cloak and behind the ammo belt.
const cuffs = {
  assault:[[18,9,-.15],null,[16,9,-.13],null,[15,10,.45],[14,10,.4],[12,11,.79],[13,11,.84]],
  sniper:[[17,10,-.14],null,[15,10,-.14],null,[17,11,.57],[16,11,.51],null,null],
  gunner:[[19,16,-.44],null,[18,15,-.44],null,[18,11,.19],[18,11,.17],null,null],
  medic:[[16,13,-.63],[11,19,-1.06],[13,9,.03],null,[17,10,.68],[16,10,.61],[13,11,.68],[12,11,.68],
    null,[19,12,-.04],null,[14,14,.88],[13,9,.04],null],
  engineer:[[17,15,-.51],[11,18,-1.05],[20,11,.02],null,[18,13,.37],[18,13,.39],[12,13,1.09],[12,13,1.09],
    [12,18,-1.53],[19,16,-.68],[15,17,-1.02],[12,17,-1.39],[15,20,-1.01],[11,18,-1.06]],
  commander:[[17,14,-.48],[12,18,-.99],[18,10,.02],[11,8,.7],[17,10,.49],[16,10,.49],[12,10,.84],[12,10,.84],
    [17,12,-.51],[12,15,-1.52],[16,13,-.52],[11,16,-1.34],[12,19,-1.09],[10,12,-1.31]],
};
const bagCross = [[21,23,5,7,-.29],[31,23,7,7,-.12],null,[36,19,7,7,-.13],null,null,
  [38,17,7,7,-.05],[37,19,6,7,-.27],null,null,null,[33,18,8,7,-.14],[36,18,7,7,-.16],[35,18,7,7,-.1]];

export function ink(id, name, image) {
  const {data, width:w, height:h} = image;
  const source = Buffer.from(data);
  const [pose, part] = name.split(/-(?=[a-z])/u,2);
  const [action] = pose.split('_');
  const key = poseKeys.indexOf(pose);
  const back = pose.includes('_BL');
  const down = action === 'downed';
  const mob = id.startsWith('zombie_'), brute = id === 'zombie_brute', fast = id === 'zombie_runner';
  const head = part === 'head', pack = part === 'pack', gear = part === 'gear';
  const hand = name.endsWith('-lower'), arm = hand || name.endsWith('-upper');
  const boot = name.endsWith('-boot'), shin = name.endsWith('-shin');
  const leg = boot || shin || name.endsWith('-thigh') || part === 'stance' || part === 'pelvis';
  const front = name.endsWith('near-upper');
  const at = (x,y) => (y*w+x)*4;
  const mask = (x,y) => x>=0 && x<w && y>=0 && y<h && source[at(x,y)+3]>128;
  const light = (r,g,b) => Math.round(.259*r+.609*g+.132*b);
  const read = i => [source[i],source[i+1],source[i+2]];
  function put(i,c) {
    data[i]=clamp(Math.round(c[0])); data[i+1]=clamp(Math.round(c[1])); data[i+2]=clamp(Math.round(c[2]));
  }
  function dot(x,y,c,k=1) {
    if (!mask(x,y)) return;
    const i=at(x,y);
    put(i,blend([data[i],data[i+1],data[i+2]],rgb(c),k));
  }
  // Reproject a small woven emblem into the axes of the sleeve, including
  // its recoil and support poses. No stamps may escape the original alpha.
  function stitch([cx,cy,roll], rows, colors, opacity=1) {
    const a=Math.cos(roll), b=Math.sin(roll), r=Math.ceil(Math.hypot(rows[0].length,rows.length)/2);
    for(let y=cy-r;y<=cy+r;y++)for(let x=cx-r;x<=cx+r;x++){
      const v=Math.floor((y-cy)*a-(x-cx)*b+rows.length/2);
      const u=Math.floor((x-cx)*a+(y-cy)*b+rows[0].length/2);
      const col = colors[rows[v]?.[u]];
      if (col!==undefined) dot(x,y,col,opacity);
    }
  }

  // Preserve original modelling under the cloth and metal swatches. Regions
  // can contain a hand, a cuff and a strap at once, especially the disjoint
  // far arm behind the weapon. Select materials by both slot and local colour.
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const i=at(x,y);
    if (!source[i+3]) continue;
    const old=read(i), [r,g,b]=old, v=light(r,g,b);
    const cool = b>=r+4, warm = r>b+17;
    const red = r>g*1.55 && r>b*1.23, gold=r>b*1.55 && g>b*1.29 && g>r*.46;
    const bottom = boot || part==='stance' && y>=h-20;
    const toe = bottom && y>=h-10;
    let mat='slate', value=v, density=.76;
    if (mob) {
      if (brute) {
        if (gear) { mat='steel'; value=v*.89; }
        else if (head && (gold || red)) { mat='cord'; value=v*.88; }
        else if (pack) { mat='cord'; value=v*.78; }
        else if (arm || head) { mat='dead'; value=v*1.16; density=.8; }
        else if (gold || red) {
          const harness=!leg && !down && y<(back ? .56 : .45)*h;
          mat=harness?'rivet':'iron'; value=v*(harness?1.16:.84); density=.94;
        } else if (v>125 && warm) { mat='dead'; value=v*1.08; }
        else mat='iron';
      } else if ((gear || pack || red || (!hand && arm && r>g*1.32 && b>g*.82)) && !head && !leg) {
        mat=fast?'hood':'check'; value=v*(fast?1.10:1.05); density=.83;
      } else if (head || hand || (arm && v>110) || leg && v>143 && warm) {
        mat=fast?'ash':'dead'; value=v*(fast?1.19:1.1); density=.78;
      } else if (leg) { mat='iron'; value=v*.97; }
      else mat=warm?'ash':'iron';
      if (bottom) { mat='iron'; value=v*1.06; }
    } else if (head) {
      if(id==='sniper' && (!warm || g/b<1.09 || x>w*.38)) { mat='silver'; value=v*1.06; }
      else if (id==='assault' && (v<117 || y<h*.37)) { mat='hair'; value=v*1.13; }
      else if (id==='engineer' && red && y<h*.53) { mat='cord'; value=v*.72; }
      else if (id==='engineer' && cool && v>92) { mat='teal'; value=v*1.16; }
      else if (warm && v>58) { mat=id==='gunner'?'flesh':'ivory'; value=v*1.03; density=.62; }
      else { mat='slate'; value=v*1.06; }
    } else if (id==='commander' && (pack || g>r*1.19 && b>r*1.22 && g>b*.8)) {
      mat='teal'; value=v*1.25; density=.96;
    } else if (id==='medic' && (pack || arm && !hand || action==='support' && gear) && g>r*1.2 && g>b*.92 && g>45) {
      mat='band'; value=v*1.1; density=1;
    } else if (id==='medic' && (arm && !hand || pack || action==='support' && gear ||
        part==='torso' && v>137 || shin && v>159) && (!red || v>162)) {
      mat='milk'; value=v*1.07; density=.92;
    } else if (id==='engineer' && pack) {
      mat = r>b*1.21?'box':'steel'; value=v*1.05;
    } else if (id==='engineer' && !hand && !leg && !gear && !down && (arm || y<h*.68) && (gold || red)) {
      mat='orange'; value=v*1.04; density=.91;
    } else if (id==='assault' && arm && red && !hand) {
      mat='band'; value=v*1.13; density=.87;
    } else if (id==='gunner' && arm && (warm || v>60)) {
      mat='flesh'; value=v*1.04; density=.68;
    } else if (hand && r>g*1.1 && warm && v>104) {
      mat='ivory'; value=v; density=.56;
    } else if (id==='sniper' && (pack || arm && !hand || part==='torso' && !warm)) {
      mat='ice'; value=v*1.11; density=.81;
    } else if ((id==='assault'||id==='gunner'||id==='medic') && (leg || id==='assault' && !gear && !pack) &&
        !bottom && r<g*1.36 && g>b*.98) {
      mat=id==='medic'?'slate':'fern'; value=v*(id==='medic'?1:1.15);
    } else if (gear && action!=='support' && !down) {
      mat=gold?'cord':'steel'; value=v*1.02; density=.7;
    } else if (warm && (pack || !leg && !arm || bottom || red)) {
      mat=id==='gunner' || id==='assault'?'webbing':'cord'; value=v*1.04;
    } else if (id==='commander' && !leg || id==='medic' && leg || id==='engineer' && leg) {
      mat='shoulder'; value=v*1.01; density=.72;
    } else if (id==='sniper' && leg) { mat='iron'; value=v*1.1; }
    if (bottom) {
      mat=warm && !mob?'cord':'slate'; value=v*(mob ? .98 : 1.1); density=.72;
      if(y>h-5) value*=.82;
    }
    if (v>=28 && v<195 && !mob && (head || leg || hand)) value+=Math.min((v-28)*.33, 8);
    if(v<28) {mat='slate'; value=v*.87; density=.76;}
    // Break long continuous highlights into a few texel clusters.
    // This stays in bone-local coordinates; no random noise per sample.
    const l=clamp(Math.round(value));
    const base=materials[mat][l];
    let c=blend(old,base,density);
    const exposed = mask(x,y) && !mask(x,y-2) && mask(x,y+2);
    const lateral = !mask(x+2,y) && mask(x-2,y);
    const glint = y+1<h && v>96 && v<230 && v>light(...read(at(x,y+1)))+24;
    if (!down && (exposed||lateral||glint)) {
      if ((head && y<h*.43 || arm && !hand && y<h*.32 || pack || gear) && v>46 &&
          (exposed || lateral && glint) && (x+2*y)%13<8) {
        c=blend(c,rgb(mat==='teal'?0xb1fff0:cool?0xaed4ed:0xffca87),exposed ? .31 : .19);
      }
      if (toe && y<h-4 && v>73 && glint) c=blend(c,rgb(0x9cbfce),.42);
      if ((gear || pack) && glint && cool) c=blend(c,rgb(0xc5e3e9),.21);
    }
    // Top planes catch the last glints of the sky. Preserve the ink below
    // a chin and against the ground. Keep each highlight on the inner contour.
    if (!down && v>44 && !bottom && ((head && y<h*.5) || arm && !hand && y<h*.36 ||
        brute && gear || pack && !mob) && mask(x,y-1) && mask(x,y+1) && !mask(x,y-3)) {
      if ((x+Math.floor(y*.4))%17<10) {
        c=blend(c,rgb(gear || mat==='teal' || id==='sniper' ? 0xbce7ea : 0xffbe77),.39);
      }
    }
    put(i,c);
  }

  // Local graphics, not repeated scene lighting. Irregular lines keep details
  // to one or two screen pixels at half resolution.
  if (front && key>=0) {
    const basis = insignia[id]?.[key];
    if (id==='assault' && basis) stitch(basis,[
      '...lllll....','..rrrrrrr...','.rrwrwrwrr..','.rrwrwrwrr..','...rrdrdr...','....dddd....'
    ], {l:0xe97b46,r:0xe04325,w:0xffdb98,d:0x6c1d23},.91);
    if (id==='commander' && basis) stitch(basis,[
      '....llll....','..lttttttl..','.lttttttttl.','.dwttttttwd.','.dwwwoonwwd.','.dttwwwwttd.','.dwttttttwd.','.dtwwttwwtd.',
      '..dttwwttd..','...ddttdd...','.....dd.....'
    ],{l:0x7994a0,t:0x142c3a,d:0x0a131f,w:0x73cabe,o:0xf6d28c,n:0xbd8b53},.87);
    if (id==='gunner' && basis) stitch(basis,[
      '....tttt....','..tt....tt..','.t..tttt..t.','...t...t.t..','..t.t...t...','...tt..t....',
      '....t.t...t.','.....tt..t..','..t...ttt...','...ttt......'
    ],{t:0x302634},.78);
    if (id==='sniper' && basis) stitch(basis,[
      '....l....','...ltl...','.llmlml..','tmmwcmmmt','..lmwml..','...tlt...','....t....'
    ],{t:0x1c2139,l:0x8baecc,m:0x34577e,c:0xf3c488,w:0xe5f7f6},.91);
    if (id==='engineer') {
      // Broken thread between the two halves of the reflective sleeve tape.
      for(let y=3;y<h-3;y++) for(let x=2;x<w-2;x++){
        const [r,g,b]=read(at(x,y));
        if(b>156 && Math.abs(r-b)<68 && g>159 && mask(x,y)){
          const foot=read(at(x,y+1))[2]<134;
          if(foot || (x+3)%11===0) dot(x,y,foot?0x773628:0x517283,.68);
          else dot(x,y,0xc4d9d6,.43);
        }
      }
    }
  }
  if (name.endsWith('near-lower') && cuffs[id]?.[key]) {
    const metal={commander:0x65ddd0, gunner:0xeb9650, engineer:0xffb64c, assault:0xf47b4d,
      medic:0x9fdce0,sniper:0x9cbdda}[id];
    stitch(cuffs[id][key],[
      '..qddq.','..swws.','..hmmh.', '.dhmmhd','.dssssd','..sdds.','..qddq.','..qddq.','...dd..'
    ],{d:0x101829,s:0x393748,h:0x746556,m:metal,w:0xfbe0a7,q:0x46363a},.87);
  }
  if (id==='medic' && pack && bagCross[key]) {
    const [cx,cy,rx,ry,a]=bagCross[key];
    // Red twill patch with a small strip of canvas showing between the stitches.
    for(let y=cy-ry-2;y<=cy+ry+2;y++)for(let x=cx-rx-2;x<=cx+rx+2;x++){
      const u=Math.round((x-cx)*Math.cos(a)+(y-cy)*Math.sin(a));
      const v=Math.round((y-cy)*Math.cos(a)-(x-cx)*Math.sin(a));
      const d=Math.max(Math.abs(u)/rx,Math.abs(v)/ry);
      if (d>1.08) continue;
      if(Math.abs(u)<=rx*.36 || Math.abs(v)<=ry*.36) {
        dot(x,y,v+u<=-5?0xf35c43:v+u>=6?0x85172a:0xc62e31,.98);
      } else dot(x,y,0xffead0,.8);
    }
    for(const t of [-1,1]) {
      dot(cx+t*rx,cy-ry,0x6a5448,.9); dot(cx+t*rx,cy-ry-1,0xfff3d0);
    }
  }
  if (id==='engineer' && pack && !down) {
    // Leather hinges and a vertical cinch tab between the two wrench sockets.
    const anchors=[[26,32],[22,24],[22,28],[24,28],[23,26],[23,26],[23,26],[23,27],
      [18,27],null,[29,25],[23,24],null,[22,29]];
    const pos=anchors[key];
    if(pos) stitch([...pos,back ? .05 : -.12],['.lll.','dmmmd','dmmmd','dwwld','dlmmd','dmmmd','dmrmd','dmmmd','..dd.'],
      {d:0x331d22,m:0x784432,l:0xf7a55e,w:0xffdfa4,r:0xbd834e},.86);
  }
  if (id==='commander' && pack && !down) {
    // Thin repair stitches follow a torn silk edge, including the back view.
    for(let x=6;x<w-4;x++) {
      for(let y=3;y<h-2;y++) {
        if(!mask(x,y)||!mask(x,y+1)||mask(x,y-2)) continue;
        const [r,g,b]=read(at(x,y+1));
        if(g>r*1.3 && g>66 && b>r && (x%13<8 || x%17<2)){
          dot(x,y+1,0x8affdf,.74);
          if(x%9===0) dot(x,y+3,0x53c9b9,.65);
        }
        break;
      }
    }
  }
  if (id==='gunner' && pack && back && w>50) {
    stitch([Math.round(w*.57),Math.round(h*.42),0],
      ['tttttttttttt','tllltllltllt','tmmmtmmmtmmt','tmmmtmmmtmmt','tttttttttttt'],
      {t:0x1e1c27,l:0xe8a859,m:0x87502a},.85);
  }
  if (id==='engineer' && head && !down) {
    // Glass catches teal along the bottom, leaving the warm top edge intact.
    for(let y=1;y<h*.59;y++)for(let x=1;x<w*.36;x++){
      const [r,g,b]=read(at(x,y));
      if(b>r*1.05 && b>98 && g>70) dot(x,y,b>198?0xbbf9f6:0x339da3,.9);
      else if(r>g*1.5 && r>b*1.63 && x>w*.17) dot(x,y,0x322334,.29);
    }
  }
  if (head && mob && !back && !down) {
    const idx=(Number(pose.split('-')[1]||1)-1)*2;
    const point=eyes[id][action];
    if(point) {
      const [x,y]=point.slice(idx,idx+2);
      stitch([x,y,0],['..bbbt.','.brrrb.','.rgggr.','..ttb..'],
        {t:0x341c26,b:0x1c1422,r:fast?0xed4938:0xb95532,g:fast?0xff944f:0xffc771},.86);
      dot(x,y,fast?0xffcc91:0xffecad);
    }
  }
  if (brute && gear && !down) {
    // Dented shoulder plate. The small diagonal pair is visible in windup.
    const cx=Math.round(w*.48), cy=Math.round(h*.48);
    stitch([cx,cy,back?-.35:.35],[
      '...lo...lo...','...lr...lr...','..lr...lr....','..lr...lr....','.lr...lr.....',
      '.ld...ld.....','ld...ld......','d....d.......'
    ],{l:0xe2b579,r:0x993528,d:0x341d26,o:0xf6d8a1},.89);
    dot(cx-7,cy-4,0xddd7c3); dot(cx+7,cy+5,0x151d29);
  }
  if (brute && head && !down) {
    // Break up the shiny factory finish. Leave a battered central rib.
    for (let y=2;y<h;y++) for(let x=2;x<w-2;x++){
      const [r,g,b]=read(at(x,y));
      if(r-b<77 || g-b<52 || g<96 || !mask(x,y)) continue;
      const rib=x+Math.round(y*.22)-Math.round(w*.65);
      if(rib===0 || rib===1) dot(x,y,0x402531,.62);
      if(rib===-1) dot(x,y,0xdf9a63,.84);
      if ((x*13+y*17)%47<4) dot(x,y,0x4b3540,.61);
    }
  }
  if (mob && hand && !down) {
    // Sparse ivory highlights on the tendons, dark contact just below.
    for(let x=2;x<w-1;x++)for(let y=3;y<h-3;y++) {
      const i=at(x,y),v=light(...read(i));
      if (v>151 && mask(x,y) && mask(x+1,y) && light(...read(at(x-1,y)))<v-60
          && ((x+2*y)%17)<5) {
        dot(x,y,0xf2c19f,.68); dot(x+1,y+1,0xb47c71,.36);
      }
    }
  }
  if (!mob && hand && !down) {
    // Pick out the straps crossing dark gloves without spilling onto skin.
    for(let y=2;y<h-2;y++) for(let x=1;x<w-2;x++) {
      if(!mask(x,y)||!mask(x+1,y)) continue;
      const v=light(...read(at(x,y)));
      if(v>54 && v<136 && v>light(...read(at(x,y+1)))+40 && (x+2*y)%11<5)
        dot(x,y,0xdba66c,.58);
    }
  }
  if (boot || part==='stance') {
    // The brass pull and the reversed pale rubber welt are also present on
    // the stationary shoes. Work per actual contact island, not per atlas box.
    const scan = h-9;
    for(let x=0;x<w;){
      if(!mask(x,scan)) { x++; continue; }
      const start=x;
      while (x<w && mask(x,scan)) x++;
      const width=x-start;
      if(width<10 || width>41)continue;
      const left = boot ? name.includes(back?'near-':'far-') : start<w*.5;
      const outer = left ? x-4 : start+3;
      const center = Math.round((start+x)*.5);
      dot(outer,scan-2,0xe0b474,.78);
      dot(outer,scan-1,0x775134,.9);
      for(let j=-4;j<5;j++){
        const u=center+j, v=scan+(boot ? 1 : 0);
        if(!mask(u,v+1)||!mask(u,v-1))continue;
        dot(u,v-1,j===0?0xf0c78d:j<0?0xb1bcc2:0x797a84,j===2 ? .25 : .57);
        dot(u,v,0x201b2c,.52);
      }
    }
    // Toe caps catch wet pavement. Stop before the dark sole and heel.
    for (let x=1;x<w-2;x++)for(let y=Math.max(1,h-14);y<h-4;y++) {
      const i=at(x,y);
      if(!mask(x,y) || !mask(x+1,y) || !mask(x,y+2)) continue;
      const v=light(...read(i));
      if(v<68 || v<light(...read(at(x,y-1)))+23) continue;
      if(v>100 && x%13<8) {dot(x,y,0x9bb7c9,.59); dot(x+1,y,0x87acbe,.52);}
      else if((x+3*y)%7===0) dot(x,y,0xd79d68,.56);
    }
  }
}
