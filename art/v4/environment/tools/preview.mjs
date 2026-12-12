// Renders offline review boards in a temporary, isolated Chrome profile.
// Reads the local client geometry and art, never starts the client or a server.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from '../../../../client/node_modules/typescript/lib/typescript.js';
const dir=resolve(dirname(fileURLToPath(import.meta.url)),'..'),root=resolve(dir,'../../..');
const read=path=>readFileSync(path,'utf8');
const chrome=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const db=JSON.parse(read(resolve(dir,'source/rects.json')));
const map=JSON.parse(read(resolve(root,'shared/config/maps/garage-district.json')));
const files={};
function include(key,path) {files[key]='data:image/png;base64,'+readFileSync(path).toString('base64')}
for(const id of Object.keys(db))include(id,resolve(dir,id+'.png'));
for(const id of ['metal-roof','asphalt','pavement','garage-floor','wet-amber','wet-mint'])
  include(id,resolve(dir,id+'.png'));
for(const id of ['weeds','oil-spill'])include(id,resolve(root,'art/v3/scene',id+'.png'));
for(const k of ['junction','demo-before'])include(k,resolve(dir,'proof',k+'.png'));
const actors=['commander','medic','engineer','sniper'];
for(const id of actors)include(id,resolve(dir,'../sprites',id+'.png'));
const engine=['model','district-art','scene-depth','scene'].map(id=>{
  const code=ts.transpileModule(read(resolve(root,'client/src',id+'.ts')),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText;
  return '(function(exports,require){\n'+code+'\n})(mods["./'+id+'.js"]={},key=>mods[key]??{});';
}).join('\n');
const task=read(resolve(dir,'tools/layout.js'));
const profile=mkdtempSync(resolve(dir,'.preview-'));
try{
  const html=resolve(profile,'proof.html');
  const body='<meta charset="utf-8"><style>body{margin:0;background:#0b1222}</style>'+
    '<canvas></canvas><script>window.onerror=(e,s,l)=>document.body.innerHTML=\'<pre id="problem">\'+e+" at "+l+"</pre>";\nconst mods={};\n'+engine+'\nconst data='+JSON.stringify({files,map,db,actors})+
    ';\n'+task+'\n</script>';
  writeFileSync(html,body);
  for(const [name,w,h] of [['facades',1168,696],['projection',1048,1120],['compare',1360,676]]){
    const dest=resolve(dir,'proof',name+'.png');
    const output=execFileSync(chrome,['--headless=new','--disable-gpu','--disable-background-networking',
      '--disable-sync','--disable-component-update','--disable-extensions','--no-first-run','--no-default-browser-check',
      '--user-data-dir='+profile,'--hide-scrollbars','--force-color-profile=srgb','--force-device-scale-factor=1',
      '--window-size='+w+','+h,'--virtual-time-budget=4000','--dump-dom',
      pathToFileURL(html).href+'#'+name],{maxBuffer:40000000,encoding:'utf8',stdio:'pipe',timeout:30000});
    const result=output.match(/<pre id="proof">([A-Za-z0-9+/=]+)<\/pre>/);
    if(!result)throw Error(output.match(/<pre id="problem">([\s\S]*?)<\/pre>/)?.[1]||'No render returned: '+output.slice(0,180)+' '+output.slice(-100));
    const image=Buffer.from(result[1],'base64');
    if(image.readUInt32BE(16)!==w||image.readUInt32BE(20)!==h)throw Error('Incorrect proof size');
    writeFileSync(dest,image);console.log(name,w,h,image.length);
  }
}finally{
  rmSync(profile,{recursive:true,force:true,maxRetries:3});
}
