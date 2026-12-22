// 16-unit drawing grid at 2 texels/unit. All cuts resolve to whole pixels.
// No vector anti-aliasing, atlas padding or half-transparent seams.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
export const {PNG}=createRequire(import.meta.url)('pngjs');
export const K='#071423',D='#101F30',S='#3B5365',M='#B6C9D4',I='#FFF1D2',W='#FFFFED',
  O='#FFB44B',A='#6FE8CB',R='#FF806E',B='#8BCFF1',H='#FBDA8E';
export const palettes={
  assault:['#AF463A','#EF6451','#FFA389','#FFDEC0'],
  sniper:['#426394','#648CDA','#93BAFF','#DBF1FF'],
  gunner:['#975034','#CD7D40','#EFB673','#FFE6A8'],
  medic:['#26795C','#41C492','#83F1B0','#E4FFE5'],
  engineer:['#A74C27','#E27428','#FF9C3F','#FFDD8A'],
  commander:['#197D85','#30BAAC','#53F1DE','#DCFFF1'],
  sand:['#945532','#D68A3A',O,'#FFE2A0'],
  rose:['#9E3146','#E45254',R,'#FFC8A3'],
  jade:['#25786F','#3BAD9E',A,'#CCFFE7'],
  blue:['#295E85','#4CA9CF',B,'#D6F6FF'],
  paper:['#56697C','#A8BDC9',I,W],
  steel:['#344962','#687E8E','#A5BAC5','#D8E4DF'],
};
const col=new Map();
export function pixel(hex){
  if(!hex)return 0;
  if(!col.has(hex))col.set(hex,parseInt(hex.slice(1),16)*256+255);
  return col.get(hex);
}
export function draw(){
  const a=new Uint32Array(32*32);
  const put=(x,y,c)=>{if(x>=0&&x<32&&y>=0&&y<32)a[x+y*32]=c;};
  // Rect uses inclusive logical start and exclusive end.
  function rect(c,x,y,w,h){
    const X=Math.round(2*x),Y=Math.round(2*y);
    for(let j=Y;j<Y+Math.round(2*h);j++)for(let i=X;i<X+Math.round(2*w);i++)put(i,j,pixel(c));
  }
  function poly(c,...p){
    const n=p.length;
    assert(n>=6&&n%2===0);
    for(let j=0;j<32;j++){
      const y=(j+.5)/2;
      for(let i=0;i<32;i++){
        const x=(i+.5)/2;
        let inside=false;
        for(let b=n-2,t=0;t<n;b=t,t+=2)if((p[b+1]>y)!==(p[t+1]>y)
          &&x<p[t]+(p[b]-p[t])*(y-p[t+1])/(p[b+1]-p[t+1]))inside=!inside;
        if(inside)put(i,j,pixel(c));
      }
    }
  }
  function box(c,x,y,w,h,r=1){
    poly(c,x+r,y,x+w-r,y,x+w,y+r,x+w,y+h-r,x+w-r,y+h,x+r,y+h,x,y+h-r,x,y+r);
  }
  function disk(c,x,y,r){
    for(let j=0;j<32;j++)for(let i=0;i<32;i++){
      const d=Math.hypot((i+.5)/2-x,(j+.5)/2-y);
      if(d<=r)put(i,j,pixel(c));
    }
  }
  function line(c,t,...ps){
    for(let b=2;b<ps.length;b+=2){
      const x=ps[b-2],y=ps[b-1],u=ps[b]-x,v=ps[b+1]-y;
      for(let j=0;j<32;j++)for(let i=0;i<32;i++){
        const dx=(i+.5)/2-x,dy=(j+.5)/2-y;
        const m=Math.max(0,Math.min(1,(u*dx+v*dy)/(u*u+v*v||1)));
        if(Math.hypot(dx-u*m,dy-v*m)<t/2)put(i,j,pixel(c));
      }
    }
  }
  function stamp(src,x=0,y=0,w=16,h=w){
    for(let j=0;j<h*2;j++)for(let i=0;i<w*2;i++){
      const v=src[Math.floor((i+.5)*16/w)+32*Math.floor((j+.5)*16/h)];
      if(v)put(x*2+i,y*2+j,v);
    }
  }
  function edge(c=K,radius=1){
    const b=a.slice();
    for(let i=0;i<1024;i++)if(b[i]){
      const x=i%32,y=i>>5;
      for(let u=-radius;u<=radius;u++)for(let v=-radius;v<=radius;v++){
        if(x+u>=0&&x+u<32&&y+v>=0&&y+v<32&&!b[i+u+v*32])put(x+u,y+v,pixel(c));
      }
    }
  }
  return {a,rect,poly,box,disk,line,stamp,edge};
}
export function tile(fn,r=1){const g=draw();fn(g);if(r)g.edge(K,r);return g.a;}
export function plus(g,c,x,y,r,t){g.rect(c,x-t/2,y-r,t,2*r);g.rect(c,x-r,y-t/2,2*r,t);}
export function check(g,c,x,y,w){
  const p=[x-w*.45,y,x-w*.14,y+w*.27,x+w*.45,y-w*.31];
  g.line(K,w*.36,...p);g.line(c,w*.21,...p);
}
export function atlas(rows,lookup){
  const img=new PNG({width:rows[0].length*32,height:rows.length*32});
  rows.forEach((row,j)=>row.forEach((key,i)=>{
    const a=lookup[key];assert.equal(a?.length,1024,key);
    for(let q=0;q<1024;q++)img.data.writeUInt32BE(a[q],4*((j*32+(q>>5))*img.width+i*32+(q%32)));
  }));
  return PNG.sync.write(img,{colorType:6,deflateStrategy:0,deflateLevel:9,filterType:0});
}
