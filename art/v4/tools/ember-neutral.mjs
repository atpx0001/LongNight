// Local material pass for the rain scene. Run after ink(), before packing.
// Source alpha, the skeleton and the editable attachment art stay intact.
// Distinguish clothing/skin from an old, saturated glint at a silhouette.
const unit = v => Math.max(0, Math.min(1,v));
// Keep revised highlights on two-step colour ramps to avoid extra noise
// in the atlas. The original ramp of each untouched channel passes through.
const byte = (v,old) => Math.abs(v-old)<.5 ? old : Math.max(0, Math.min(255, 2*Math.round(v*.5)));
const value = (r,g,b) => r*.25 + g*.625 + b*.125;
export function temper(id, key, image) {
  const {width:w,height:h,data:d}=image;
  const ref=Buffer.from(d);
  const mob=id.startsWith('zombie_');
  const head=key.endsWith('-head');
  const arms=/-(lower|upper)$/.test(key), sleeve=key.endsWith('-upper');
  const boot=key.endsWith('-boot'), leg=boot || /-(stance|shin|thigh|pelvis)$/.test(key);
  const pack=key.endsWith('-pack'), gear=key.endsWith('-gear');
  const plate=id==='zombie_brute' && gear;
  const skin=(mob && (arms || head)) || (id==='gunner' && arms);
  const alpha=(x,y)=>x>=0 && x<w && y>=0 && y<h && ref[(y*w+x)*4+3]>=128;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    if(!ref[i+3])continue;
    const r=ref[i],g=ref[i+1],b=ref[i+2];
    const L=value(r,g,b);
    if(L<25)continue;
    // Leave the eyes, cuff faces, shoulder tape and red thread identifiable.
    const eye=mob && head && !key.includes('_BL') && y>h*.3 && r>195 && r>g*1.35 && b<105;
    const teal=id==='commander' && g>r*1.21 && b>r*1.23;
    const coat=id==='engineer' && !head && !pack && !gear && !leg && r>b*1.51 && g>b*1.12;
    const linen=id==='medic' && (pack || sleeve || gear) && Math.max(r,g,b)-Math.min(r,g,b)<68;
    if(eye)continue;

    // Look both ways: an old warm edge must also be removed after mirroring.
    // Only sample inside this attachment and retain the dark contour.
    const left=!alpha(x-2,y), right=!alpha(x+2,y);
    const top=!alpha(x,y-3),bottom=!alpha(x,y+2);
    const border=left||right||top||bottom;
    const bias=(right?1:0)-(left?1:0);
    const lift=(bottom?1:0)-(top?1:0);
    let base=L;
    if(border && alpha(x-2*bias,y-2*lift)){
      const j=i-8*(bias+lift*w);
      base=value(ref[j],ref[j+1],ref[j+2]);
    }
    const flash=unit((L-base-12)/90);
    const edge=border ? (.37+.63*flash)*unit((L-65)/86) : 0;
    const warm=unit((r-b-16)/62);
    const bright=unit((L-119)/85);
    const rim=edge*(head || plate || sleeve || pack ? 1 : .76);
    const soft=linen ? .65 : teal ? .8 : coat ? .52 : 1;
    let target=L-(Math.max(0,L-158)*(linen ? .23 : .32)+rim*(27+15*warm)+bright*7)*soft;
    if(teal)target-=unit((L-55)/86)*9;
    if(boot || (key.endsWith('-stance') && y>=h-13))target-=bright*10+rim*11;
    if(skin && !boot) target+=unit((L-25)/42)*unit((158-L)/42)*(mob ? 6 : 2);
    // Preserve warm local pigments in cloth and leather. Remove only the
    // orange and ice-blue rim baked into the old material, leaving headroom.
    const fabric=teal || linen || coat || mob && !skin && !plate || leg && !boot;
    const saturation=1-soft*(rim*(warm*(fabric ? .24 : .45)+.19)+bright*.055);
    const cool=(rim*warm*(fabric ? 6 : 10)+bright*(linen?1.7:3.2))*soft;
    d[i]=byte(target+(r-L)*saturation-cool,r);
    d[i+1]=byte(target+(g-L)*saturation,g);
    d[i+2]=byte(target+(b-L)*saturation+cool,b);
  }
}
