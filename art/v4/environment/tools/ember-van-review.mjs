// Run with node tools/ember-preview.mjs --van. Desktop Chrome screenshots
// only. Keeps the archived comparison captures intact. No game state access.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import {decode,encode} from './rgb.mjs';

export async function reviewVan({base,profile,dimensions,level,version,send,move,view,take,delay,hud,native,spine,errors,output,log,locate,contrast}){
  const target=resolve(base,'proof/van');
  const material=level.walls.find(w=>w.id==='garage-repair-van');
  assert(material,'The official vehicle footprint is missing');
  const report={chrome:version.product,entry:'/?demo=1',desktop:[1624,750],environment:[...native].sort(),spine:[...spine].sort(),
    material,log,errors,motionMillis:[]};
  const projected=({screenOffset:[dx,dy]})=>{
    const X=material.x+material.width/2-level.garage.x-level.garage.width-65;
    const Y=material.y+material.height/2-level.garage.y-level.garage.height+28;
    return [Math.round(812+dx+(X-Y)*Math.SQRT1_2),Math.round(375+dy+(X+Y)*.5)];
  };
  const unpack=(name,buf)=>{
    const path=resolve(profile,'van-'+name+'.png');
    writeFileSync(path,buf);return decode(path);
  };
  const save=(name,buf)=>writeFileSync(resolve(target,name+'.png'),buf);
  function sheet(name,cols,sw,sh,cells){
    const w=cols*sw+(cols-1)*4,h=Math.ceil(cells.length/cols)*(sh+4)-4;
    const img=Buffer.alloc(w*h*3,12);
    for(const [i,[{rgb,w:stride,h:lines},sx=0,sy=0]] of cells.entries()){
      assert(sx>=0&&sy>=0&&sx+sw<=stride&&sy+sh<=lines,'Invalid crop for '+name+' '+[sx,sy,sw,sh]);
      const ox=i%cols*(sw+4),oy=Math.floor(i/cols)*(sh+4);
      for(let r=0;r<sh;r++){
        const a=((sy+r)*stride+sx)*3;
        rgb.copy(img,((oy+r)*w+ox)*3,a,a+sw*3);
      }
    }
    save(name,encode(w,h,img));
  }
  await view('east');await view('west',575,162);await view('pharmacy',495,552);
  await move('W',650);await view('threshold',685,209);await view('threshold-dark',1170,524);
  await dimensions(844,390);await delay(380);await view('threshold-844',356,109);
  await dimensions(1624,750);await delay(280);
  await move('WA',805);await view('aisle',860,170);
  await move('W',375);await view('contact',845,193);
  await move('WA',250);await view('slide',944,372);
  await move('W',470);await view('behind',1033,477);
  await send('Page.reload',{ignoreCache:true});await delay(1450);
  for(let i=0;i<66&&!(await hud()).includes('换职业');i++)await delay(100);
  assert((await hud()).includes('换职业'));
  log.push({reload:true});
  await move('W',650);await move('WA',745);
  const clip={x:644,y:219,width:336,height:214,scale:1};
  const frames=[];
  async function keys(type){
    for(const k of 'SD')await send('Input.dispatchKeyEvent',{type,key:k.toLowerCase(),code:'Key'+k,windowsVirtualKeyCode:k.charCodeAt(0)});
  }
  const start=performance.now();
  await keys('keyDown');
  try{
    for(let i=0;i<12;++i){
      await delay(Math.max(0,i*110-(performance.now()-start)));
      const t=performance.now()-start;
      frames.push(await take(clip));
      report.motionMillis.push(Math.round((t+(performance.now()-start))/2));
    }
  }finally{await keys('keyUp')}
  log.push({keys:'SD',ms:Math.round(performance.now()-start),clip});
  await delay(160);await view('street',1110,508);
  await move('S',920);await view('dispensary',455,451);
  assert.deepEqual(errors,[]);
  const shots=Object.fromEntries(Object.keys(output).map(id=>[id,unpack(id,output[id])]));
  const at=id=>shots[id].rgb;
  const audit=Object.fromEntries(['threshold','threshold-dark','aisle','contact','slide','behind','street'].map(id=>{
    const position=locate(at('east'),at(id));
    return [id,{...position,van:projected(position)}];
  }));
  const [cx,cy]=audit.threshold.van;
  report.cameraEstimateFromRoof=audit;
  report.fog={
    van:contrast(at('threshold'),at('threshold-dark'),[cx-33,cy-69,58,56]),
    pharmacyRoof:contrast(at('pharmacy'),at('east'),[450,367,54,42]),
    crossing:contrast(at('east'),at('west'),[1000,506,48,50]),
    warehouseDoor:contrast(at('east'),at('west'),[1131,387,68,45]),
  };
  mkdirSync(target,{recursive:true});
  for(const id of ['threshold','threshold-844','aisle','behind'])save(id,output[id]);
  const ref=decode(resolve(target,'history/shadow-01.png'));
  const center=projected(locate(at('east'),ref.rgb));
  const mid=decode(resolve(target,'history/shadow-02.png'));
  const interim=projected(locate(at('east'),mid.rgb));
  const stages=[[ref,center],[mid,interim],[shots.threshold,[cx,cy]]];
  report.shadowComparison={centres:[center,interim,[cx,cy]],size:[368,260],offset:[-178,-131],
    probe:'green, PNG x=143 y=172…182, transparent last apron pixels',
    samples:stages.map(([im,[x,y]])=>Array.from({length:11},(_,i)=>im.rgb[3*(x+47+im.w*(y+32+i))+1]))};
  sheet('shadow-comparison',3,368,260,stages.map(([im,[x,y]])=>[im,x-178,y-131]));
  // Show the artwork from the original issue and the current build, with
  // an identical crop relative to the mapped parking space. RGB copies only.
  const archive=decode(resolve(base,'proof/ember/threshold.png'));
  const previous=JSON.parse(readFileSync(resolve(base,'proof/ember/desktop.json'),'utf8'));
  const [ox,oy]=projected(previous.visualChecks.crossings.threshold);
  const top=Math.min(196,oy,cy);
  report.bayComparison={centres:[[ox,oy],[cx,cy]],size:[504,430],offset:[-236,-top]};
  sheet('bay-comparison',2,504,430,[[archive,ox-236,oy-top],[shots.threshold,cx-236,cy-top]]);
  // A narrow shared edge below the foremost corner of the bumper. A line
  // darker than both neighbours is easy to miss in the downscaled preview.
  report.joint=Array.from({length:5},(_,j)=>{
    const x=cx+26+j;
    let darker=0;
    for(let y=cy+32;y<=cy+48;y++){
      const i=(1624*y+x)*3+1,v=at('threshold');
      if(v[i]<Math.min(v[i-3],v[i+3])-7)darker++;
    }
    return {x,top:cy+32,bottom:cy+48,darker};
  });
  const seamShot=decode(resolve(target,'history/seam.png'));
  const [sx,sy]=projected(locate(at('east'),seamShot.rgb));
  report.previousJoint={center:[sx,sy],samples:[]};
  for(const [frame,x,y] of [[seamShot,sx,sy],[shots.threshold,cx,cy]]){
    const g=frame.rgb;
    const probe=Array.from({length:17},(_,i)=>[27,28,29].map(dx=>g[3*(x+dx+(y+32+i)*1624)+1]));
    report.previousJoint.samples.push(probe);
  }
  sheet('joint-comparison',2,188,116,[[seamShot,sx-72,sy-43],[shots.threshold,cx-72,cy-43]]);
  sheet('motion',4,clip.width,clip.height,frames.map((buf,i)=>[unpack('strip-'+i,buf)]));
  const pairs=['threshold','threshold-dark','aisle','contact','slide','behind'];
  sheet('depth',2,504,354,pairs.map(id=>[shots[id],570,Math.min(215,Math.max(64,audit[id].van[1]-135))]));
  sheet('lights',2,494,320,[[shots.east,750,185],[shots.pharmacy,405,260],[shots.aisle,570,121],[shots.street,558,182]]);
  writeFileSync(resolve(target,'desktop.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({audit,fog:report.fog,ms:report.motionMillis,environment:native.size,spine:spine.size,errors}));
}
