import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
const host='https://bassdrum4.github.io';
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const bridge=readFileSync('C:/Users/Lowe/bored-f14-account/src/hub/f14-bridge.js','utf8');
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const calls=[];
try{
 for(const signed of [true,false]){
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await context.route(host+'/**',async route=>{
  const url=new URL(route.request().url());
  const path=url.pathname;
  if(path==='/bored/qa')return route.fulfill({contentType:'text/html',body:`<!doctype html><style>iframe{width:100vw;height:100vh;border:0}body{margin:0}</style><iframe id="frame"></iframe><script type="module">import {createF14Bridge} from './f14-bridge.js';const frame=document.querySelector('iframe');addEventListener('message',createF14Bridge(frame,()=>true));frame.src='/f-14-4/?bored=1';</script>`});
  if(path==='/bored/f14-bridge.js')return route.fulfill({contentType:'text/javascript',body:bridge});
  if(path==='/bored/backend.js')return route.fulfill({contentType:'text/javascript',body:`export const ANON_TOKEN='public';export const hasIdentity=()=>${signed};export const getHandle=()=>${signed?"'Sky🛩Ace'":"''"};export const ensureProfile=async()=>getHandle();export const freshSession=async()=>({access_token:'mock-token-not-for-frame'});export async function request(path,opt){window.__requests??=[];window.__requests.push(opt);const b=opt.body;if(b.action==='profile_get')return {ok:true,profile:null};if(b.action==='profile_save')return {ok:true,profile:b.state};if(b.action==='list')return {ok:true,rows:[{id:'example',title:'Verified mission',description:'Test',author:'Sky🛩Ace',verified:true,created_at:'2026-11-29',rating_count:0,rating_sum:0}],more:false};if(b.action==='publish')return {ok:true,id:'12345678-qa'};if(b.action==='rate')return {ok:true,rating_count:1,rating_sum:b.value};throw Error('Unexpected action');}`});
  if(path==='/bored/invites.js')return route.fulfill({contentType:'text/javascript',body:"export async function loadMedals(){} export const medalFor=name=>name==='Sky🛩Ace'?3:0;"});
  if(path==='/f-14-4/')return route.fulfill({contentType:'text/html',body:html});
  return route.fulfill({status:404,body:'not found'});
 });
 await context.route('https://djdpttltfmwkofdrvkem.supabase.co/**',route=>route.fulfill({json:{ok:true},headers:{'access-control-allow-origin':'*'}}));
 await page.goto(host+'/bored/qa');
 const frame=page.frameLocator('#frame');
 await frame.getByRole('dialog',{name:'Community missions are here'}).waitFor({timeout:60000});
 await frame.getByRole('button',{name:'NOT NOW'}).click();
 if(signed){
   await frame.locator('.acct-strip-name .inv-name-3').waitFor({timeout:25000});
   assert.equal(await frame.locator('.acct-strip-name').innerText(),'Sky🛩Ace');
   await frame.getByRole('button',{name:'BORED PROFILE'}).click();
   await frame.getByRole('button',{name:'SAVE FLIGHT SETTINGS'}).click();
   await frame.getByText('Flight settings saved to your Bored account.').waitFor();
   await frame.getByRole('button',{name:'BACK',exact:true}).click();
 }else{
   assert.equal(await frame.locator('.acct-strip-name').innerText(),'GUEST PILOT');
   assert.equal(await frame.getByRole('button',{name:'BORED PROFILE'}).count(),0);
 }
 await frame.getByRole('button',{name:/COMMUNITY MISSIONS/}).click();
 await frame.locator('.community-entry .inv-name-3').waitFor();
 await frame.getByRole('button',{name:'BUILD A MISSION'}).click();
 await frame.locator('.community-map').click({position:{x:180,y:120}});
 await frame.getByText('1/24 targets',{exact:false}).waitFor();
 await frame.getByRole('button',{name:'PUBLISH PUBLICLY'}).click();
 await frame.getByText('Verified mission',{exact:true}).waitFor();
 const reqs=await page.evaluate(()=>window.__requests);
 const publish=reqs.find(r=>r.body.action==='publish');assert(publish);
 assert.equal(publish.token,signed?'mock-token-not-for-frame':'public');
 assert.equal(publish.body.account,signed?true:undefined);
 assert.equal(publish.body.author,'Guest','hub ignores claimed author');
 assert.equal(publish.body.code.startsWith('H4sI'),true);
 await frame.getByRole('button',{name:'BACK',exact:true}).click();
 await frame.getByRole('button',{name:/MULTIPLAYER/}).click();
 if(signed)await frame.getByText('Bored name',{exact:true}).waitFor();else await frame.getByText('Callsign',{exact:true}).waitFor();
 await frame.getByRole('button',{name:'BACK',exact:true}).click();
 await frame.getByRole('button',{name:'TUTORIAL',exact:true}).click();
 await frame.getByRole('button',{name:'YOUR CALLSIGN'}).count().then(n=>assert.equal(n,0));
 assert.equal(await frame.locator('.intro-bg').count(),0);
 assert.deepEqual(errors,[]);
 calls.push({signed,requests:reqs.map(r=>r.body.action)});
 await context.close();
 }
 console.log('PASS signed-in and guest Bored bridge: badge, identity, profile save, direct publish, multiplayer name, no solo gate',JSON.stringify(calls));
}finally{await browser.close();}
