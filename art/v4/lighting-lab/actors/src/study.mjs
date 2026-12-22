// Artist's isolated WebGL2 inspection rig, not a client render path.
// Uses the real SpineActor draw calls, including walking and raised limbs.
// Only writes into ../proof/. Run with an already built desktop client.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright'), sharp=require('sharp'),{PNG}=require('pngjs');
const home=new URL('../',import.meta.url);
const get=p=>readFileSync(new URL(p,home));
const save=(p,b)=>writeFileSync(new URL('proof/'+p,home),b);
const index=JSON.parse(get('index.json'));
const url=process.env.LONGNIGHT_URL||'http://127.0.0.1:18104/';
if(!['127.0.0.1','localhost'].includes(new URL(url).hostname))throw Error('local desktop only');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1624,height:750},deviceScaleFactor:1});
  const errors=[],served={};
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',async res=>{
    const f=res.url().match(/\/lighting-lab\/actors\/([^/]+\.png)$/);
    if(f)served[f[1]]=createHash('sha256').update(await res.body()).digest('hex');
  });
  await page.goto(url+'?demo=1',{waitUntil:'networkidle'});
  const out=await page.evaluate(async index=>{
    const {SpineActor}=await import('./dist/spine-actor.js');
    const context=(w,h)=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;
      return ctx;
    };
    const glc=document.createElement('canvas');glc.width=256;glc.height=224;
    const gl=glc.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,preserveDrawingBuffer:true});
    if(!gl)throw Error('This desktop Chrome did not expose WebGL2');
    function shader(type,src){
      const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      return sh;
    }
    const program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,`#version 300 es
      layout(location=0) in vec2 pixel;
      layout(location=1) in vec2 coord;
      layout(location=2) in vec4 basis;
      layout(location=3) in float opacity;
      out vec2 uv, pos;
      flat out mat2 axes;
      out float alpha;
      void main(){
        gl_Position=vec4(pixel/vec2(128.,-112.)+vec2(-1.,1.),0.,1.);
        uv=coord;pos=pixel;alpha=opacity;
        axes=transpose(inverse(mat2(basis.xy,basis.zw)));
      }`));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      uniform sampler2D albedo, normalMap, finish;
      uniform vec3 light,colour;
      uniform int mode;
      in vec2 uv,pos;
      flat in mat2 axes;
      in float alpha;
      out vec4 frag;
      void main(){
        vec4 c=texture(albedo,uv);
        if(c.a==0.)discard;
        vec3 n=(texture(normalMap,uv).rgb*255.-128.)/127.;
        n=normalize(vec3(axes*n.xy,n.z));
        vec3 m=texture(finish,uv).rgb;
        vec3 d=light-vec3(pos.x,-pos.y,0.);
        vec3 l=normalize(d);
        float sky=clamp(dot(n,normalize(vec3(-.55,.72,.45))),0.,1.);
        float nl=max(dot(n,l),0.);
        float spec=pow(max(dot(n,normalize(l+vec3(0.,0.,1.))),0.),mix(56.,4.,m.r))*m.g;
        float rim=pow(1.-max(n.z,0.),2.)*nl;
        float detail=smoothstep(.035,.22,max(c.g,c.r));
        float dist=clamp(1.21-length(d)*.0021,.46,1.);
        vec3 base=c.rgb*vec3(.80,.86,.96)+(.02+c.rgb*.19)*sky*vec3(.61,.78,1.);
        vec3 diffuse=(.075+nl*.66)*c.rgb;
        vec3 reflected=detail*(.78*spec+.35*rim)*vec3(1.);
        vec3 rgb=base+(diffuse+reflected)*dist*colour+c.rgb*m.b;
        if(mode==1)rgb=c.rgb;
        if(mode==2)rgb=n*.5+.5;
        if(mode==3)rgb=m;
        if(mode==4)rgb=vec3(m.g*1.55,m.g*1.25,m.g*.64);
        frag=vec4(min(rgb,vec3(1.))*c.a*alpha,c.a*alpha);
      }`));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DITHER);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    const loc=k=>gl.getUniformLocation(program,k);
    const uniforms=[loc('light'),loc('colour'),loc('mode')];
    const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    for(const [i,dim,offset] of [[0,2,0],[1,2,2],[2,4,4],[3,1,8]]){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,dim,gl.FLOAT,false,36,4*offset);
    }
    ['albedo','normalMap','finish'].forEach((name,i)=>gl.uniform1i(loc(name),i));
    function upload(im){
      const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
      for(const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D,name,gl.NEAREST);
      for(const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,im);
      return tex;
    }
    const cast=[];
    for(const [id,meta] of Object.entries(index.actors)){
      const src='./art/v4/spine/'+id;
      const read=ext=>fetch(src+ext).then(r=>r.text());
      const [atlas,json]=await Promise.all([read('.atlas'),read('.json')]);
      const rigs=[],maps=[];
      for(const path of [src+'.png',...['normal','material'].map(k=>'./art/v4/lighting-lab/actors/'+meta[k].file)]){
        const img=new Image();img.src=path;await img.decode();
        rigs.push(new SpineActor(atlas,json,img,id+'.png'));
        maps.push(upload(await createImageBitmap(img,{premultiplyAlpha:'none',colorSpaceConversion:'none'})));
      }
      cast.push({id,meta,rigs,maps,name:({assault:'突击手',sniper:'狙击手',gunner:'火力手',medic:'医疗兵',engineer:'工程兵',commander:'指挥官',zombie_common:'游荡者',zombie_runner:'疾行者',zombie_brute:'重击者'})[id]});
    }
    const command=context(256,224);
    const vertices=[];
    // Capture the current attachment rectangles and their actual 2D bases
    // in draw order, independent of Spine's internal skeleton representation.
    command.drawImage=function(image,x,y,w,h,left,top,rw,rh){
      const {a,b,c,d,e,f}=this.getTransform();
      const z=1/image.naturalWidth,t=1/image.naturalHeight;
      for(const [u,v] of [[0,0],[1,0],[0,1],[1,0],[1,1],[0,1]]){
        const dx=left+rw*u,dy=top+rh*v;
        vertices.push(e+a*dx+c*dy,f+b*dx+d*dy,(x+w*u)*z,(y+h*v)*t,a,-b,-c,d,this.globalAlpha);
      }
    };
    const make=(actor,pose)=>{
      const {action='idle',back=false,mirror=false,phase=.12,gait}=pose;
      return {clip:actor.clip(action,back),actor,phase,mirror,gait};
    };
    const paint=(ctx,rig,pose)=>{
      ctx.save();ctx.translate(128,176);ctx.scale(pose.mirror?-1:1,1);
      rig.paint(ctx,make(rig,pose),0,0);ctx.restore();
    };
    const prepare=(p,pose)=>{
      vertices.length=0;
      paint(command,p.rigs[0],pose);
      if(!vertices.length)throw Error('Empty pose '+p.id);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STREAM_DRAW);
      p.maps.forEach((m,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,m);});
    };
    const lamp=(x,y,z,hex,intensity=1)=>({x,y,z,hex,intensity,
      col:hex.match(/../g).map(k=>parseInt(k,16)*intensity/255)});
    const sky=lamp(0,0,72,'89afd8',0),door=lamp(230,19,60,'ffb86b'),store=lamp(32,25,61,'6bf5c4');
    const flash=lamp(58,81,72,'ffd399',1.62);
    function expose(source=sky,mode=0){
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(uniforms[0],source.x,-source.y,source.z);
      gl.uniform3fv(uniforms[1],source.col);gl.uniform1i(uniforms[2],mode);
      gl.drawArrays(gl.TRIANGLES,0,vertices.length/9);
      return glc;
    }
    const qa={},channels=cast[0].rigs.map(()=>context(256,224));
    const locomotion=(a,phase,mirror,back,aiming)=>({
      action:a,phase,mirror,back,gait:{dx:mirror?.89:-.89,dy:back?-.22:.22,
        speed:200,scale:.5,phase,weight:1,idlePhase:phase,aiming}
    });
    for(const p of cast){
      const report=qa[p.id]={poses:0,alphaMismatch:0,touchingBoundary:0,empty:0};
      const check=pose=>{
        const copies=p.rigs.map((rig,i)=>{
          const ctx=channels[i];ctx.clearRect(0,0,256,224);paint(ctx,rig,pose);
          return ctx.getImageData(0,0,256,224).data;
        });
        let covered=0;
        for(let j=3;j<copies[0].length;j+=4){
          const a=copies[0][j];
          if(copies[1][j]!==a || copies[2][j]!==a)report.alphaMismatch++;
          if(!a)continue;covered++;
          const x=(j>>2)%256,y=j>>10;
          if(x===0||x===255||y===0||y===223)report.touchingBoundary++;
        }
        report.poses++;if(covered===0)report.empty++;
      };
      for(const name of p.meta.clips){
        const [action,facing]=name.split('_'),back=facing==='BL';
        for(const mirror of [false,true]){
          for(let i=0;i<=24;i++)check({action,back,mirror,phase:i/24});
          if(!p.id.startsWith('zombie_') && action==='walk'){
            for(const aiming of [true,false])for(let j=0;j<24;j++)check(locomotion(action,j/24,mirror,back,aiming));
          }
        }
      }
    }
    // Paired fixed-pose readings at the actual 0.5 display scale. A light
    // moving from screen left to right must shift the brightness centroid
    // in that direction even if the hero and every attachment are mirrored.
    const probe=context(128,112);probe.imageSmoothingEnabled=true;probe.imageSmoothingQuality='medium';
    const read=lamp=>{
      probe.clearRect(0,0,128,112);probe.drawImage(expose(lamp),0,0,128,112);
      return probe.getImageData(0,0,128,112).data;
    };
    const checks=[];
    for(const p of cast)for(const mirror of [false,true]){
      for(const clip of p.meta.clips){
        const [action,facing]=clip.split('_'),back=facing==='BL';
        prepare(p,{action,mirror,back,phase:action==='idle'?.12:.56});
        const ambient=read(sky);
        for(const colour of ['ffb86b','6bf5c4','ffd399']){
          const pair=[24,232].map(x=>{
            const burst=colour==='ffd399',lit=read(lamp(x,burst?78:31,58,colour,burst?1.62:1)),i=colour==='6bf5c4'?1:0;
            let gain=0,total=0,area=0,baseline=0,n=0,changed=0,white=0,redClip=0;
            for(let k=0;k<ambient.length;k+=4){
              if(ambient[k+3]!==lit[k+3])changed++;
              if(ambient[k+3]<240)continue;
              const delta=lit[k+i]-ambient[k+i];
              gain+=delta;total+=delta*((k>>2)%128-64);
              if(delta>=16)area++;
              if(lit[k]===255)redClip++;if(Math.min(lit[k],lit[k+1],lit[k+2])>=250)white++;
              baseline+=ambient[k+i];n++;
            }
            return {gain:+(gain/baseline).toFixed(4),pixels16:area,white,redClip,count:n,center:+(total/gain).toFixed(3),changed};
          });
          checks.push({id:p.id,back,mirror,action,colour,pair,shift:+(pair[1].center-pair[0].center).toFixed(3)});
        }
      }
    }

    const rect=(ctx,x,y,w,h,clr)=>{ctx.fillStyle=clr;ctx.fillRect(x,y,w,h);};
    const label=(ctx,text,x,y,size,colour='#eff5fa',align='left',weight=600)=>{
      ctx.fillStyle=colour;ctx.font=weight+' '+size+'px system-ui';ctx.textAlign=align;ctx.fillText(text,x,y);
    };
    function card(ctx,x,y,s){
      ctx.save();ctx.imageSmoothingEnabled=s<1;ctx.imageSmoothingQuality='medium';
      ctx.drawImage(glc,x-128*s,y-176*s,256*s,224*s);ctx.restore();
    }
    const chrome='#0b1421',paper='#17273b',line='#304155',mint='#83e6d5',gold='#ffc481',pale='#b6cada';
    const W=1196,H=1266,sw=context(W,H);
    const labels=['本色','法线','高光强度','街面','暖光 ↗','↖ 药房','← 短闪'];
    const lighting=[[sky,1],[sky,2],[sky,4],[sky,0],[door,0],[store,0],[flash,0]];
    rect(sw,0,0,W,H,chrome);
    label(sw,'LONGNIGHT',24,38,16,mint);label(sw,'全员受光    /    正背面',160,40,23);
    label(sw,'桌面 Chrome   ·   Spine 4.2   /   独立 WebGL2 试光台',W-26,40,14,pale,'right');
    for(let j=0;j<cast.length;j++){
      const p=cast[j],y=89+j*127;
      rect(sw,18,y,W-36,123,paper);
      label(sw,p.name,32,y+49,16,pale);label(sw,p.id.replace('zombie_',''),32,y+73,13,'#8ca2bc');
      for(const back of [false,true]){
        prepare(p,{back});
        for(let i=0;i<labels.length;i++){
          const [src,mode]=lighting[i],x=199+i*149;
          if(!j&&!back)label(sw,labels[i],x,73,15,[pale,pale,pale,'#a7cbf4',gold,mint,gold][i],'center');
          if(!back)rect(sw,x-75,y+9,1,104,line);
          expose(src,mode);card(sw,x+(back?35:-33),y+(back?107:92),.5);
        }
      }
    }
    label(sw,'左右各一人    ·    同一朝向与脚点    ·    游戏 0.5 倍显示    ·    高光列以亮度表示材质 G 通道',22,1253,13,pale);
    label(sw,'无场景、地影和雾',W-23,1253,13,'#93aac0','right');
    const flick=context(1008,544),frames=[];
    const timeline=[
      ['01','固定姿态 · 暖光由左向右','ffb86b',30],
      ['02','行走与镜像 · 药房光固定在左侧','6bf5c4',36],
      ['03','战斗和支援 · 右上暖光与左侧短闪','ffb86b',30]
    ];
    for(const [num,caption,shade,duration] of timeline)for(let i=0;i<duration;i++){
      const t=i/(duration-1);
      const sweeping=num==='01',walking=num==='02';
      const mirror=walking && i>=duration/2;
      const energy=(!sweeping && !walking)?Math.max(0,1-(i-11)/3)*Number(i>=11):0;
      const source=sweeping?lamp(128-Math.cos(t*Math.PI)*118,18,60,shade):walking?store:
        energy?lamp(45,72,56,'ffd399',1.62*energy):door;
      rect(flick,0,0,1008,544,chrome);
      label(flick,'LONGNIGHT    /    '+num,20,32,14,mint);
      label(flick,caption,201,34,17);
      label(flick,'WebGL2   ·   0.5×',987,33,14,pale,'right');
      for(let j=0;j<cast.length;j++){
        const p=cast[j],x=18+(j%3)*326,y=55+Math.floor(j/3)*147,mob=p.id.startsWith('zombie_');
        rect(flick,x,y,320,141,paper);label(flick,p.name,x+15,y+54,15,pale);
        label(flick,p.id.replace('zombie_',''),x+15,y+77,13,'#91abc8');
        for(const back of [false,true]){
          let pose={action:'idle',back,phase:.12,mirror};
          if(walking){
            const phase=(i%18)/18;
            pose=!mob?locomotion('walk',phase,mirror,back,false):{action:'walk',phase,back,mirror};
          }else if(!sweeping){
            const action=mob?['swipe','charge','slam'][j-6]:j<3?'fire':'support';
            pose={action,phase:t,back,mirror};
          }
          prepare(p,pose);
          const cx=x+(back?255:149);
          rect(flick,cx-42,y+18,84,1,line);rect(flick,cx-43+source.x*.33,y+16,5,5,'#'+source.hex);
          rect(flick,cx-34,y+116,68,1,line);
          expose(source);card(flick,cx,y+115,.5);
        }
      }
      label(flick,'正面与背面    /    色点为光源横向位置',20,519,13,pale);
      label(flick,'独立材质试光，场景实测另附',983,519,13,pale,'right');
      rect(flick,20,530,966,2,line);rect(flick,20,530,966*t,2,gold);
      frames.push(flick.canvas.toDataURL());
    }
    return {qa,checks,frames,display:sw.canvas.toDataURL(),lights:{sky,door,store,flash},
      gl:gl.getParameter(gl.VERSION),glError:gl.getError(),timeline};
  },index);
  for(const info of Object.values(index.actors))for(const t of [info.normal,info.material])assert.equal(served[t.file],t.sha256);
  assert.deepEqual(errors,[]);assert.equal(out.glError,0);
  const {frames,display,...measure}=out;
  const shift=measure.checks.map(c=>c.shift);
  console.log(measure.qa,measure.gl,'minimum shift',Math.min(...shift),'of',shift.length);
  const decode=s=>Buffer.from(s.split(',')[1],'base64');
  const raw=Buffer.concat(frames.map(s=>PNG.sync.read(decode(s)).data));
  const motion=await sharp(raw,{raw:{width:1008,height:544*frames.length,pageHeight:544,channels:4}})
    .webp({quality:94,effort:2,loop:0,delay:65,smartSubsample:true}).toBuffer();
  const info=await sharp(motion,{animated:true}).metadata();
  console.log(info.pages,'frames',motion.length,'bytes.');
  save('all-swatches.png',decode(display));save('all-motion.webp',motion);
  save('all-measurements.json',JSON.stringify({chrome:browser.version(),served,errors,frames:info.pages,delay:65,...measure},null,2)+'\n');
  for(const q of Object.values(measure.qa))assert.equal(q.empty+q.touchingBoundary+q.alphaMismatch,0);
  assert(measure.checks.every(c=>c.shift>0 && c.pair.every(a=>a.changed===0)));
}finally{await browser.close();}
