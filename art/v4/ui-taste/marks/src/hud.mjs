import {tile,plus,check,palettes,K,D,S,M,I,W,O,A,R,B,H} from './ink.mjs';
export const hud={
  clock:tile(({box,rect,disk,poly})=>{
    box(S,1,2,14,13,3);box(I,1,1,14,13,3);box(K,3,3,10,9,2);
    rect(H,7,4,2,5);rect(H,8,7,4,2);
    rect(W,4,1,7,1);rect(M,3,12,9,1);
    rect(O,7,12,2,2);
  }),
  health:tile(({poly,rect})=>{
    poly('#A83741',1,5,3,3,6,3,8,5,10,3,13,3,15,5,15,8,8,15,1,8);
    poly('#F05D59',1,4,3,2,6,2,8,4,10,2,13,2,15,4,15,7,8,14,1,7);
    poly(R,1,4,3,2,6,2,8,4,10,2,13,2,15,4,15,6,12,9,5,9,1,6);
    rect('#FFE4B9',3,4,3,1.5);rect('#FFD5AA',3,5,1.5,2);
    rect('#FFD5AA',10,2,2,1);rect('#C64449',7,12,2,1);
  }),
  ammo:tile(({poly,rect})=>{
    for(const x of [1,6,11]){
      const y=x===6?1:3;
      poly(O,x,y+3,x+1.5,y,x+2.5,y,x+4,y+3,x+4,11,x,11);
      rect('#CF7034',x+3,y+3,1,8-y);rect(H,x,y+4,2.5,7-y);
      rect(I,x+1,y+2,1,8-y);rect(O,x,12,4,2);rect(H,x,12,3,1);
    }
  }),
  aim:tile(({rect,poly})=>{
    for(const x of [1,10])for(const y of [1,10]){
      rect(I,x,y===1?1:13,5,2);rect(I,x===1?1:13,y,2,5);
    }
    poly(O,8,5,11,8,8,11,5,8);rect(W,7,7,2,2);
  }),
  hand:tile(({rect,poly,line})=>{
    poly('#B98450',4,6,14,6,14,11,12,15,6,15,1,9,1,7,3,7,4,8);
    poly(I,4,6,14,6,14,10,12,14,6,14,1,9,1,7,3,7,4,8);
    for(const [x,y] of [[4,3],[7,1],[10,2],[13,4]])rect(I,x,y,2,10-y);
    rect(W,7,2,1,6);rect(H,5,12,8,2);rect(K,6,12,6,1);
    line('#C48A55',1,5.5,8.5,8,8.5,9,10);
  }),
  search_available:tile(({disk,line,rect})=>{
    line('#CF8549',3.5,9,9,13.5,13.5);line(H,2.5,9,9,13.5,13.5);
    disk(I,6.5,6.5,5.5);disk('#264755',6.5,6.5,3.5);rect(B,4,5,2,2);
    rect('#D5914A',11,11.5,1.5,1.5);
  }),
  search_active:tile(({rect,poly})=>{
    poly(H,3,3,13,3,9,8,13,13,3,13,7,8);
    poly(K,5,3,11,3,8,6.5);
    poly(O,4,13,8,10,12,13);rect(I,2,1,12,2);rect(I,2,13,12,2);
  }),
  search_complete:tile(g=>check(g,A,8,8,10.5)),
  firepower:tile(({poly})=>{
    poly(R,2,10,5,5,6,8,9,1,12,6,12,8,14,6,14,11,11,15,5,15);
    poly(O,4,11,7,7,8,10,10,5,12,11,10,15,6,15);
    poly(I,6,14,9,10,10,14,9,15,7,15);
  }),
  vitality:tile(g=>{
    const {poly}=g;
    poly(palettes.rose[1],1,2,5,2,8,1,11,2,15,2,14,10,11,13,8,15,5,13,2,10);
    poly(R,1,2,5,2,8,1,11,2,15,2,14,8,9,11,2,9);
    plus(g,I,8,7,4,3);
  }),
  mobility:tile(({poly})=>{
    for(const [x,c] of [[1,B],[8,A]]){
      poly(c,x,2,x+3.5,2,x+7,8,x+3.5,14,x,14,x+3.5,8);
      poly(I,x+3.5,2,x+7,8,x+6,8);
    }
  }),
  look:tile(({poly,disk,rect})=>{
    poly(I,1,7,5,3,11,3,15,7,15,9,11,13,5,13,1,9);
    disk(K,8,8,4.5);disk(A,8,8,2.5);rect(I,6,6,1.5,1.5);
  }),
  rescue:tile(g=>{
    const {poly,rect}=g;
    plus(g,A,9,5,4,3);
    poly(I,1,9,4,9,7,11,11,11,14,9,15,10,12,14,6,14,4,13,1,13);
    rect(O,1,10,2,4);
  }),
  cancel:tile(({line})=>{line(I,3,3,3,13,13);line(I,3,13,3,3,13);}),
  pending:tile(({rect})=>{for(const x of [1,6.5,12])rect(I,x,6.5,3,3);}),
  cooldown:tile(({disk,poly})=>{
    disk(M,8,8,6);disk(K,8,8,4);poly(K,1,1,8,1,8,9,1,7);
    poly(H,1,7,1,1,7,7);poly(H,8,3,11,10,8,8);
  }),
  blocked:tile(({disk,box,rect})=>{
    disk(M,8,6,5);disk(K,8,6,2.5);box(H,2,7,12,8,1);
    rect(K,7,9,2,4);rect(K,6,9,4,2);
  }),
  exhausted:tile(({disk,line})=>{
    disk(M,8,8,7);disk(K,8,8,5);line(R,2.5,4,12,12,4);
  }),
  offline:tile(({poly,line})=>{
    poly(M,1,5,5,2,11,2,15,5,8,14);line(K,4,3,13,13,3);line(R,2,2.5,13.5,13.5,2.5);
  })
};
