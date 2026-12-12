// Capture only the local demo, in a fresh browser with no shared profile or WebSocket room.
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const dir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const profile=mkdtempSync(resolve(dir,'.review-'));
const chrome=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url='http://127.0.0.1:8084/?demo=1';
const dest=resolve(dir,'proof',process.argv[2]==='before'?'demo-before.png':'demo-live.png');
try{
  execFileSync(chrome,['--headless=new','--disable-gpu','--disable-background-networking','--disable-extensions',
    '--disable-sync','--disable-component-update','--no-first-run','--no-default-browser-check','--hide-scrollbars',
    '--force-color-profile=srgb','--force-device-scale-factor=1','--window-size=1624,750','--virtual-time-budget=3500',
    '--user-data-dir='+profile,'--screenshot='+dest,url],{stdio:'pipe',timeout:25000});
  const data=readFileSync(dest);
  if(data.length<200000) throw Error('Verify demo and server before using screenshot');
  console.log(dest,data.length);
}finally{rmSync(profile,{recursive:true,force:true,maxRetries:3})}
