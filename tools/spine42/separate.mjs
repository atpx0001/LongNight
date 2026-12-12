// Atlas-space cut masks for the editable 4.2 rigs. No extra animation frames.
// The final silhouette is sampled at integer pixels so adjacent regions do not
// share translucent antialiased edges. A buried joint gets a small underlap.

const w=256, h=200;
function canvas(width,height) {
  const c=document.createElement('canvas');
  c.width=width; c.height=height;
  return c;
}

function mask(owners,poly,n) {
  if (!Array.isArray(poly) || poly.length<6 || poly.length%2 || !poly.every(Number.isFinite))
    throw Error('Bad part polygon '+poly);
  const ys=poly.filter((_,i)=>i%2);
  for(let y=Math.max(0,Math.floor(Math.min(...ys)));y<Math.min(h,Math.max(...ys));y++) {
    const scan=y+.5, xs=[];
    for(let i=0,j=poly.length-2;i<poly.length;j=i,i+=2) {
      const a=poly[i+1], b=poly[j+1];
      if ((a>scan)!==(b>scan)) xs.push(poly[i]+(scan-a)*(poly[j]-poly[i])/(b-a));
    }
    xs.sort((a,b)=>a-b);
    for(let k=0;k<xs.length;k+=2) {
      const x0=Math.max(0,Math.ceil(xs[k]-.5)), x1=Math.min(w,Math.ceil(xs[k+1]-.5));
      if(x1>x0) owners.fill(n,y*w+x0,y*w+x1);
    }
  }
}

// A couple of isolated outline pixels left by the original walk hem should
// move with the hand, not stay in the air once the arm swings away.
function collectEdges(owners,data,pieces) {
  const seen=new Uint8Array(owners.length);
  for(let i=0;i<owners.length;i++) {
    if(seen[i] || owners[i]!==1 || !data[i*4+3]) continue;
    const group=[i], neighbours=new Map();
    seen[i]=1;
    for(const p of group) for(const j of [p-1,p+1,p-w,p+w]) {
      if(!data[j*4+3]) continue;
      if(owners[j]===1) {
        if(!seen[j]) { seen[j]=1; group.push(j); }
      } else if(pieces[owners[j]-2]?.name.endsWith('lower')) {
        neighbours.set(owners[j],(neighbours.get(owners[j])||0)+1);
      }
    }
    if(group.length<40 && neighbours.size) {
      const target=[...neighbours].sort((a,b)=>b[1]-a[1])[0][0];
      for(const p of group) owners[p]=target;
    }
  }
}

function layer(data, owners, n, depth, elbows) {
  const src=new Uint32Array(data.buffer);
  const colors=new Uint32Array(src.length);
  let left=w, right=0, top=h, bottom=0;
  let edge=[];
  for(let i=0;i<src.length;i++) if(owners[i]===n && data[4*i+3]) {
    const x=i%w, y=Math.floor(i/w);
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
    colors[i]=src[i];
    if(data[4*i+3]>127 && (owners[i-1]>n || owners[i+1]>n || owners[i-w]>n || owners[i+w]>n))
      edge.push(i);
  }
  if(left===w) return null;
  // Grow only beneath foreground pixels, never beyond the original outline.
  // Carry the local fabric colour into a joint instead of duplicating the arm.
  for(let d=1;d<=depth && edge.length;d++) {
    const next=[];
    for(const i of edge) for(const j of [i-1,i+1,i-w,i+w]) {
      if(owners[j]>n && data[4*j+3]>127 && !colors[j]) {
        const elbow=elbows?.[owners[j]];
        if(elbow && d>1 && Math.hypot(j%w-elbow[0],Math.floor(j/w)-elbow[1])>11) continue;
        colors[j]=colors[i]; next.push(j);
      }
    }
    edge=next;
  }
  const x=Math.max(0,left-depth), y=Math.max(0,top-depth);
  const width=Math.min(w,right+1+depth)-x, height=Math.min(h,bottom+1+depth)-y;
  const image=canvas(width,height);
  const bytes=new Uint8ClampedArray(colors.buffer);
  image.getContext('2d').putImageData(new ImageData(bytes,w,h),-x,-y);
  return {image,rect:[x,y,width,height]};
}

export function separate({id,action,row,col,image,walkCut,seam,pieces}) {
  if (!pieces.length) throw Error('No upper body layout '+[id,action,row,col]);
  const ink=canvas(w,h).getContext('2d',{willReadFrequently:true});
  if(walkCut) ink.drawImage(walkCut.image,...walkCut.rect);
  else ink.drawImage(image,col*w,row*h,w,h,0,0,w,h);
  const data=ink.getImageData(0,0,w,h).data;
  const owners=new Uint8Array(w*h).fill(1);
  if(seam) owners.fill(0,seam*w);
  pieces.forEach(({poly},i)=>mask(owners,poly,i+2));
  const swinging=(walkCut || action==='charge') && id.startsWith('zombie_');
  const elbows={};
  if(swinging) {
    collectEdges(owners,data,pieces);
    pieces.forEach(({name,pivot},i)=>{ if(name.endsWith('lower')) elbows[i+2]=pivot; });
  }
  const layers=[{name:'stance'},{name:'torso'},...pieces].map((part,n)=>{
    const pad=action==='slam' && col===0?7:n<2?5:part.name.endsWith('upper')?4:3;
    const sprite=layer(data,owners,n,pad,n<2?elbows:null);
    return {...part,sprite};
  });
  if (!layers[1].sprite) throw Error('Lost torso '+[id,action,row,col]);
  return layers;
}
