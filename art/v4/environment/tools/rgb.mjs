// Native 8-bit PNG I/O and area-weighted atlas slicing. Node 24.
import {readFileSync as read} from 'node:fs';
import {crc32,inflateSync,deflateSync} from 'node:zlib';
import {strict as assert} from 'node:assert';
const sig = Buffer.from('89504e470d0a1a0a','hex');
function paeth(a,b,c) {
  const ax=Math.abs(b-c), bx=Math.abs(a-c), cx=Math.abs(a+b-2*c);
  return ax<=bx && ax<=cx ? a : bx<=cx ? b : c;
}
export function decode(name) {
  const raw=read(name), idats=[];
  assert(raw.subarray(0,8).equals(sig));
  let w,h;
  for (let pos=8; pos<raw.length;) {
    const size=raw.readUInt32BE(pos), type=raw.toString('ascii',pos+4,pos+8);
    const data=raw.subarray(pos+8,pos+8+size);
    assert.equal(crc32(raw.subarray(pos+4,pos+size+8)),raw.readUInt32BE(pos+8+size));
    if (type==='IHDR') {
      w=data.readUInt32BE(0);h=data.readUInt32BE(4);
      assert.deepEqual([...data.subarray(8)],[8,2,0,0,0],name+' must be opaque noninterlaced RGB8');
    } else if(type==='IDAT') idats.push(data);
    else if(type==='tRNS') throw Error('Transparent color in '+name);
    pos+=12+size;
  }
  const bytes=inflateSync(Buffer.concat(idats)), stride=w*3, rgb=Buffer.alloc(stride*h);
  assert.equal(bytes.length,(stride+1)*h);
  let p=0, j=0;
  for(let y=0;y<h;y++){
    const f=bytes[p++];
    assert(f<=4);
    for(let i=0;i<stride;i++,j++){
      const a=i<3?0:rgb[j-3], b=y?rgb[j-stride]:0, c=y && i>=3 ?rgb[j-stride-3]:0;
      rgb[j]=bytes[p++]+(f===0?0:f===1?a:f===2?b:f===3?(a+b)>>1:paeth(a,b,c));
    }
  }
  return {w,h,rgb};
}
function chunk(tag,data) {
  const b=Buffer.alloc(data.length+12);
  b.writeUInt32BE(data.length,0);b.write(tag,4);data.copy(b,8);
  b.writeUInt32BE(crc32(b.subarray(4,b.length-4)),b.length-4);
  return b;
}
export function encode(w,h,rgb,channels=3) {
  assert((channels===3 || channels===4) && rgb.length===w*h*channels);
  const hdr=Buffer.alloc(13);
  hdr.writeUInt32BE(w,0);hdr.writeUInt32BE(h,4);hdr[8]=8;hdr[9]=channels===4?6:2;
  const stride=w*channels, body=Buffer.alloc((stride+1)*h);
  let p=0, j=0;
  for(let y=0;y<h;y++){
    body[p++]=4;
    for(let i=0;i<stride;i++,j++){
      const a=i<channels?0:rgb[j-channels], b=y?rgb[j-stride]:0, c=y && i>=channels?rgb[j-stride-channels]:0;
      body[p++]=rgb[j]-paeth(a,b,c);
    }
  }
  return Buffer.concat([sig,chunk('IHDR',hdr),chunk('sRGB',Buffer.of(0)),
    chunk('IDAT',deflateSync(body,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
// Exact box footprints. Never sample the gutter or an adjacent cell.
function samples(start,extent,count) {
  const scale=extent/count;
  return Array.from({length:count},(_,i)=>{
    const lo=start+i*scale, hi=start+(i+1)*scale, taps=[];
    for(let k=Math.floor(lo);k<Math.ceil(hi);k++) {
      const weight=(Math.min(hi,k+1)-Math.max(lo,k))/scale;
      if(weight>1e-10)taps.push([k,weight]);
    }
    return taps;
  });
}
export function slice(src,{rect:[x,y,sw,sh],size:[w,h]}) {
  assert(x>=0 && y>=0 && x+sw<=src.w && y+sh<=src.h);
  const xs=samples(x,sw,w),ys=samples(y,sh,h),out=Buffer.alloc(w*h*3);
  let p=0;
  for(const row of ys) for(const col of xs) {
    let r=0,g=0,b=0;
    for(const [v,wy] of row) for(const [u,wx] of col) {
      const i=3*(v*src.w+u), f=wy*wx;
      r+=src.rgb[i]*f;g+=src.rgb[i+1]*f;b+=src.rgb[i+2]*f;
    }
    out[p++]=Math.round(r);out[p++]=Math.round(g);out[p++]=Math.round(b);
  }
  return out;
}
