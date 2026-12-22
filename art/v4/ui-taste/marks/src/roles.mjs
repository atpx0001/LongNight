// Arm patch, optic, heavy plate, medical cross, wrench and split pennant.
// Broad silhouettes are drawn first. The outer light is a single source pixel.
import {tile,plus,palettes,K,I,W} from './ink.mjs';
const glyph={
  assault(g,[d,m,c,h]){
    const {poly,rect}=g;
    for(const y of [1,7]){
      poly(d,1,y+4,8,y,15,y+4,15,y+8,8,y+4,1,y+8);
      poly(m,1,y+4,8,y,15,y+4,15,y+7,8,y+3,1,y+7);
      poly(c,1,y+4,8,y,15,y+4,15,y+6.5,8,y+2.5,1,y+6.5);
      poly(h,1,y+4,8,y,12,y+2.3,8,y+1,1,y+5);
    }
    rect(h,7,1.5,2,1);
  },
  sniper(g,[d,m,c,h]){
    const {disk,rect}=g;
    disk(d,8,8,6);disk(c,8,7.5,5.5);disk(K,8,8,4);
    rect(h,7,1,2,4);rect(h,1,7,4,2);
    rect(m,7,11,2,4);rect(c,7,11,2,3.5);rect(c,11,7,4,2);
    rect(h,7,7,2,2);rect(h,4,3,2,1);rect(h,3,4,1,2);
  },
  gunner(g,[d,m,c,h]){
    const {rect,poly}=g;
    poly(d,1,2,15,2,15,10,11,14,8,15,5,14,1,10);
    poly(m,1,2,15,2,15,9,11,13,8,14,5,13,1,9);
    poly(c,1,2,15,2,15,4,12,4,12,9,10,11,8,12,6,11,4,9,4,4,1,4);
    rect(h,1,2,12,1);rect(h,2,4,1,4);
    for(const x of [4,7,10])rect(K,x,4,2,x===7?6:4);
    rect(h,6,10,4,1);
  },
  medic(g,[d,m,c,h]){
    plus(g,d,8,8.5,6.5,5);plus(g,c,8,7.5,6.5,5);
    plus(g,h,8,7,5,3);plus(g,I,8,7.5,4.5,2);
    g.rect(m,10,5.5,4.5,1);g.rect(m,9.5,10,1,3.5);
    g.rect(W,5.5,1,4,1);
  },
  engineer(g,[d,m,c,h]){
    const {line,poly,rect,disk}=g;
    line(d,4,3,13,9.5,6.5);line(c,3.5,3,12.5,10,5.5);
    disk(c,3.5,12.5,2.5);disk(K,3.5,12.5,1);
    poly(m,7,4,9,2,11,2,9.5,5,11.5,7,15,5,15,8,12,10,8,10,6,8);
    poly(c,6,4,9,1,11,1,9,4,11.5,6.5,15,4,15,7,12,9,8,9,6,7);
    poly(h,6,4,9,1,10.5,1,7,4.5,7,6,6,6);
    line(h,1,3,10.5,7,6.5);rect(h,13,5,1,1);
  },
  commander(g,[d,m,c,h]){
    const {poly,rect}=g;
    rect(d,2,1,2,14);rect(h,1.5,1,1.5,14);rect(W,1,1,3,2);
    poly(d,4,3,9,2,14.5,4,12,7,15,11,10,11,7,10,4,11);
    poly(c,4,2,8,1.5,11,2,15,3,12,6,15,9.5,11,10,7.5,9,4,10);
    poly(h,4,2,8,1.5,11,2,15,3,14,4,9,3,4,4);
    poly(m,4,8,8,7,12,8,14,9,11,10,8,9,4,10);
    rect(K,7,4,2,3);rect(K,6.5,5,3,1);
    poly(c,4,11.5,9,10.5,13,12,10,13.5,7,12,4,13);
  }
};
export const roles={};
for(const [id,glyphFn] of Object.entries(glyph)){
  const base=tile(g=>glyphFn(g,palettes[id]));
  roles[id]=base;
  // The corners remain visible in greyscale and don't cover the name or portrait.
  roles[id+'.selected']=tile(g=>{
    g.stamp(base,1.5,1.5,13);
    for(const [x,y] of [[1,1],[10,13]]){
      g.rect(I,x,y,5,2);g.rect(I,x===1?1:13,x===1?1:10,2,5);
    }
  });
}
