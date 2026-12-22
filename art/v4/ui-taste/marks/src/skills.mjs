import {tile,plus,K,M,I,W,A,O,H,B,R} from './ink.mjs';
import {support} from './support.mjs';
import {roles} from './roles.mjs';

const slash=(c,n)=>tile(({poly})=>{
  const rows=n===3?[2,6,10]:[3,9];
  for(const x of rows){
    poly(c,x+3,2,x+5,1,x+3,10,x-1,15,x,9);
    poly(I,x+3,2,x+5,1,x+3,6);
  }
});
export const skills={
  assault_rifle:tile(({poly,rect})=>{
    rect('#FFA389',1,5,6,2);rect('#FFA389',1,9,6,2);
    poly('#F36F59',6,3,10,3,15,8,10,13,6,13,11,8);
    poly(I,5,3,8,3,13,8,8,13,5,13,10,8);
  }),
  assault_mark:tile(({rect,poly})=>{
    poly(R,8,1,15,8,8,15,1,8);
    poly(K,8,4,12,8,8,12,4,8);
    rect(I,7,7,2,2);rect(H,7,1,2,2);rect(H,7,13,2,2);
  }),
  sniper_rifle:roles.sniper,
  sniper_interrupt:tile(({poly,rect})=>{
    rect(B,2,3,4,10);rect(B,10,3,4,10);
    poly(K,1,12,11,2,15,2,5,14);
    poly(I,1,14,12,1,15,1,4,15);
  }),
  gunner_lmg:tile(({rect,poly})=>{
    for(const [x,y] of [[1,2],[3,7],[1,12]]){
      rect(O,x,y,8,2);rect(H,x+4,y,4,2);
      poly(I,x+8,y-1,x+12,y+1,x+8,y+3);
    }
  }),
  gunner_suppress:tile(({poly})=>{
    for(const y of [2,8]){
      poly(O,1,y,8,y+3,15,y,15,y+3,8,y+6,1,y+3);
      poly(H,1,y,8,y+3,15,y,15,y+1,8,y+4,1,y+1);
    }
  }),
  medic_carbine:tile(g=>{
    g.poly(A,6,3,10,3,15,8,10,13,6,13,10,8);
    plus(g,I,5,8,4,2.5);
  }),
  medic_heal:support.heal,
  engineer_smg:tile(({poly,rect})=>{
    poly(O,1,3,4,3,8,8,4,13,1,13,5,8);
    rect(I,9,3,2,10);rect(H,13,5,2,6);
  }),
  engineer_slow_device:support.slow_field,
  commander_rifle:tile(({poly,rect})=>{
    poly(A,1,3,5,3,10,8,5,13,1,13,6,8);
    rect(I,10,7,5,2);rect(B,9,3,4,1.5);rect(B,9,11.5,4,1.5);
  }),
  commander_ammo_crate:support.ammo_crate,
  commander_supply_crate:support.supply_crate,
  zombie_pursuit:tile(({poly,rect})=>{
    poly('#B6DE87',1,3,7,6,6,11,3,10);poly('#B6DE87',15,3,9,6,10,11,13,10);
    rect(K,4,6,1.5,3);rect(K,10.5,6,1.5,3);rect(I,6,12,4,1.5);
  }),
  zombie_swipe:slash(R,3),
  zombie_runner_swipe:slash(H,2),
  zombie_runner_charge:tile(({poly,rect})=>{
    poly(R,1,6,8,6,6,2,10,2,15,8,10,14,6,14,8,10,1,10);
    rect(I,3,7,8,2);rect(O,1,2,3,2);rect(O,1,12,3,2);
  }),
  zombie_brute_smash:tile(({poly,rect})=>{
    for(const x of [2,5,8,11])rect(x===5?I:O,x,x===5?1:2,2.5,6);
    rect(R,3,7,10,3);rect(I,5,7,6,1);
    poly(R,1,10,5,12,11,12,15,10,14,14,9,15,5,15,2,14);
  })
};
