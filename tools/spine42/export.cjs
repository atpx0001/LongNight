// Run after npm --prefix client run build. All requests are intercepted locally.
const {chromium} = require('playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
const {existsSync} = require('node:fs');
const root = path.resolve(__dirname,'../..');
const out = path.resolve(process.argv[2] || path.join(root,'art/spine42'));
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const safeName = name => {
  if (!/^[a-z0-9_-]+$/i.test(name)) throw Error('Unexpected name '+name);
  return name;
};

async function serve(route) {
  const url = new URL(route.request().url());
  if (url.origin !== 'http://longnight.local') return route.abort();
  const src = url.pathname;
  if (src === '/') return route.fulfill({contentType:'text/html',
    body:'<!doctype html><title>LongNight</title><script type="importmap">{"imports":{"@esotericsoftware/spine-core":"/vendor/spine-core.mjs"}}</script>'});
  if (src === '/vendor/spine-core.mjs') return route.fulfill({contentType:'text/javascript',
    path:path.join(root,'client/node_modules/@esotericsoftware/spine-core/dist/esm/spine-core.min.mjs')});
  if (!/^\/(client\/dist|art\/v[34]|shared\/config\/skills|tools\/spine42)\/[\w./-]+$/.test(src) || src.includes('..'))
    return route.abort();
  const file = path.join(root,src);
  if (!existsSync(file)) return route.fulfill({status:404,body:'Missing '+src});
  if (/\.m?js$/.test(src)) {
    // Expose authoring metadata only in this offline copy of the modules.
    let body = await fs.readFile(file,'utf8');
    if (src==='/client/dist/actor-rig.js') body += '\nexport { bind, gait };';
    if (src==='/client/dist/animation.js') body += '\nexport { timings };';
    return route.fulfill({contentType:'text/javascript',body});
  }
  return route.fulfill({path:file});
}

async function main() {
  const {actors} = JSON.parse(await fs.readFile(path.join(root,'art/v4/actors.json'),'utf8'));
  const browser = await chromium.launch({headless:true,
    executablePath:process.env.CHROME_PATH || (existsSync(mac) ? mac : undefined)});
  try {
    const page = await browser.newPage({serviceWorkers:'block'});
    await page.route('**/*', serve);
    await page.goto('http://longnight.local/');
    const ids = process.argv.slice(3);
    for (const id of ids.length ? ids : [...Object.keys(actors),'cover']) {
      if (!(id in actors) && id!=='cover') throw Error('Unknown skeleton '+id);
      const dir = path.join(out,safeName(id));
      if (existsSync(path.join(dir,id+'.spine'))) throw Error('Choose a clean output folder, found project in '+dir);
      const {json,png} = await page.evaluate(async id=>{
        const {compile} = await import('/tools/spine42/compile.mjs');
        const source = id==='cover' ? await (await import('/tools/spine42/cover.mjs')).cover()
          : await (await import('/tools/spine42/actors.mjs')).actor(id);
        return compile(source);
      },id);
      await fs.mkdir(path.join(dir,'images'),{recursive:true});
      for (const [key,bytes] of Object.entries(png))
        await fs.writeFile(path.join(dir,'images',safeName(key)+'.png'),Buffer.from(bytes,'base64'));
      await fs.writeFile(path.join(dir,id+'.json'),json+'\n');
      const data = JSON.parse(json);
      console.log(id, data.bones.length+' bones,', Object.keys(data.animations).length+' clips,', Object.keys(png).length+' PNG');
    }
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
