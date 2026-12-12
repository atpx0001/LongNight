// Create offline art fixtures with the real Canvas renderer, in an isolated Chrome process.
// Only the fixture entry replaces the lobby bootstrap. TS modules are transpiled in memory.
import {createServer} from "node:http";
import {fileURLToPath} from "node:url";
import {dirname,resolve,join} from "node:path";
import {readFileSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {spawn} from "node:child_process";
import ts from "../../../client/node_modules/typescript/lib/typescript.js";
const art=dirname(dirname(fileURLToPath(import.meta.url))),root=resolve(art,"../..");
const read=(f)=>readFileSync(join(root,f),"utf8");
const flags=process.argv.slice(2);
const files=new Map(),logs=[];
const get=(f)=>JSON.parse(read("shared/config/"+f+".json"));
const setup={map:get("maps/garage-district"),classes:Object.fromEntries(["assault","sniper","gunner","medic","engineer","commander"].map(k=>[k,get("classes/"+k)]))};
const server=createServer((req,res)=>{
  const {pathname,searchParams}=new URL(req.url,"http://127.0.0.1");
  if(pathname==="/log"){ const msg=searchParams.get("text");logs.push(msg);console.log(msg);res.end("ok");return }
  try{
    if(!files.has(pathname)){
      let mime,data;
      if(pathname==="/"){
        mime="text/html; charset=utf-8";
        data=read("client/index.html").replace("./dist/main.js","./art-review.js").replace("</head>",'<script>window.addEventListener("error",e=>fetch("/log?text="+encodeURIComponent(e.message+e.filename+e.lineno)))</script></head>');
      }else if(pathname==="/art-review.js"){
        mime="text/javascript";data="const fixture="+JSON.stringify(setup)+";\n"+read("art/v3/tools/fixture.js");
      }else if(/^\/dist\/[a-z-]+\.js$/.test(pathname)){
        mime="text/javascript";
        data=ts.transpileModule(read("client/src/"+pathname.slice(6,-3)+".ts"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
      }else if(pathname==="/styles.css"){mime="text/css";data=read("client/styles.css")}
      else if(/^\/art\/v3\/(?:[a-z]+\/){0,2}[a-z_-]+\.(?:png|json|svg)$/.test(pathname)){
        mime=pathname.endsWith(".png")?"image/png":pathname.endsWith(".svg")?"image/svg+xml":"application/json";
        data=readFileSync(join(root,pathname));
      }else{res.writeHead(404);res.end();return}
      files.set(pathname,{mime,data});
    }
    const {mime,data}=files.get(pathname);res.setHeader("Content-Type",mime);res.end(data);
  }catch(err){console.warn(err.message);res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const chrome=process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const profile=mkdtempSync(join(tmpdir(),"ln-v3-visual-"));
const cases={main:"longnight-gameplay-1624x750-v3",market:"longnight-district-night-v3",east:"proof/vision-east",west:"proof/vision-west",clean:"proof/vision-west-control",open:"proof/west-open",closed:"proof/west-closed",depth:"proof/shop-depth",front:"proof/shop-front",mobile:"proof/half-scale",engineer:"proof/short-range",sniper:"proof/long-range"};
try{
 for(const id of (flags.length?flags:Object.keys(cases))){
    if(!Object.hasOwn(cases,id))throw Error("Unknown fixture "+id);
    const args=["--headless=new","--disable-gpu","--force-color-profile=srgb","--no-first-run","--disable-extensions","--no-default-browser-check","--disable-sync","--disable-background-networking","--disable-component-update","--mute-audio","--hide-scrollbars","--user-data-dir="+profile,"--force-device-scale-factor=1","--window-size="+(id==="mobile"?"812,375":"1624,750"),"--virtual-time-budget=4500","--screenshot="+join(art,cases[id]+".png"),"http://127.0.0.1:"+server.address().port+"/?id="+id];
    const proc=spawn(chrome,args,{stdio:["ignore","ignore","pipe"]});let err="";
    proc.stderr.on("data",buf=>err+=buf);
    const exit=await new Promise((r,rej)=>{proc.on("exit",r);proc.on("error",rej)});
    if(exit!==0||!logs.at(-1)?.startsWith(id+" OK"))throw Error("Check "+id+" "+err.slice(-1200));
 }
 console.log("Resources observed",files.size);
 writeFileSync(join(art,"proof/chrome-"+(flags.length?"sample":"audit")+".json"),JSON.stringify({logs,images:[...files.keys()].filter(f=>f.endsWith(".png"))},null,2)+"\n");
}finally{
 server.close();
 rmSync(profile,{recursive:true,force:true,maxRetries:3});
}
