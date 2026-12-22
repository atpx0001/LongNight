import {tile,plus,check,palettes,K,I,W,M,B,H,A,O} from './ink.mjs';
const opened='#7894A2';
export const support={
  heal:tile(g=>{
    const {rect,poly}=g;
    plus(g,'#20826B',7,9,6,4);
    plus(g,A,7,8,6,4);plus(g,I,7,7.5,5,2.5);
    poly(W,12.5,1,13.5,2.5,15,3.5,13.5,4,12.5,6,11.5,4,10,3.5,11.5,2.5);
    rect('#B8FFDA',12,12,2,2);
  }),
  slow_field:tile(({rect,poly,line,box})=>{
    line('#57CFE7',1.8,3,2,1.75,5,3,8);
    line('#57CFE7',1.8,13,2,14.25,5,13,8);
    rect(A,4,4,1.5,3);rect(A,10.5,4,1.5,3);
    rect(I,7,3,2,7);box('#2D6D84',3,9,10,6);rect(A,4,9,8,2);
    rect(B,3,12,2,2);rect(B,11,12,2,2);rect(I,7,12,2,2);
  }),
  voucher:tile(({poly,rect})=>{
    poly('#427894',1,4,15,4,15,7,13,8,13,10,15,11,15,14,1,14,1,11,3,10,3,8,1,7);
    poly(B,1,3,15,3,15,6,13,7,13,9,15,10,15,13,1,13,1,10,3,9,3,7,1,6);
    rect('#D8F5FC',1,3,13,1);rect('#D8F5FC',4,4,4,1);
    for(const y of [3,7,11])rect(K,9,y,1.5,2);
    poly(K,6,5,8,8,6,11,4,8);
    rect(I,11,4,2,1);
  }),
  ready:tile(({poly,rect})=>{
    poly(A,8,1,15,8,8,15,1,8);poly(K,8,4,12,8,8,12,4,8);rect(I,7,7,2,2);
  }),
  waiting:tile(({disk,rect})=>{
    disk(H,8,8,7);disk(K,8,8,5);rect(O,7,4,2,5);rect(I,8,7,4,2);
  }),
  claimed:tile(g=>{g.box('#205C59',1,2,14,12,2);check(g,A,8,8,10.5);})
};

// The three brass tabs and the wide ticket cut stay visible below the status symbol.
// Waiting and claimed carry different top edges, even at 16px and without colour.
function crate(supply,state){
  return tile(g=>{
    const {rect,poly,box,disk}=g,live=state==='available'||state==='skill';
    const [d,m,c,h]=palettes[live?(supply?'blue':'sand'):'steel'];
    const b=state==='skill'?5:7;
    if(state==='skill'){
      box(c,5,2,6,4,1);rect(K,6.5,3.5,3,2);
    }else if(state==='available'){
      poly(A,4,1,8,2.5,12,1,12,3,8,5.5,4,3);
      rect(W,7,3,2,1.5);
    }else if(state==='claimed'){
      poly(opened,1,2,3,1,9,5,7,7,1,4);
      poly(M,1,2,3,1,8,4,6,4);
    }
    box(d,1,b,14,10-(b-5),1);
    rect(c,1,b,14,2);
    rect(h,2,b,9,1);
    rect(K,2,b+2,12,5-(b-7));
    rect(m,1.5,b+2,1,5-(b-7));rect(m,13.5,b+2,1,5-(b-7));
    rect(c,2,13.5,12,1);
    const paint=live?h:M;
    if(!supply){
      for(const x of [4,7,10]){
        const y=b+2.5;
        rect(paint,x,y+1,2,12.5-y);rect(paint,x+.5,y,1,1);
        if(live)rect(O,x+1.5,y+1,.5,12.5-y);
      }
    }else{
      const y=b+2.5;
      rect(paint,4,y,8,13-y);
      rect(K,4,y+1,1.5,2);rect(K,10.5,y+1,1.5,2);
      rect(K,8,y,1,1.5);rect(K,8,12,1,1);
      if(live)rect(B,5,y,3,1);
    }
    if(state==='waiting'){
      disk(K,10.5,5.5,4.5);disk(H,10.5,5.5,4);disk(K,10.5,5.5,2.65);
      rect(W,9.5,3,1.5,3.5);rect(W,10,5,2.5,1.5);
    }else if(state==='voucher_capacity'){
      box(K,5,1,10,9,1);rect(O,6,1,3,7);rect(O,11,1,3,7);
      rect(H,6,1,3,1);rect(H,11,1,3,1);
    }else if(state==='claimed'){
      // Raised lid and a separate check, not the same glyph as 'ready'.
      check(g,A,10,5,7.5);
    }
  });
}
for(const kind of ['ammo_crate','supply_crate']){
  support[kind]=crate(kind==='supply_crate','skill');
  for(const s of ['waiting','available','claimed','voucher_capacity']){
    if(kind==='ammo_crate'&&s==='voucher_capacity')continue;
    support[kind+'.'+s]=crate(kind==='supply_crate',s);
  }
}
// Reserved grid cell cannot be selected via index.json. Fail safe if a client
// takes the ticket-only column on the first row by mistake.
support['ammo_crate.reserved']=support['ammo_crate.waiting'];
