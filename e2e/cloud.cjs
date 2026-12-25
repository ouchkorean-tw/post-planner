const {chromium}=require('playwright');
(async()=>{const res=[];const ok=(n,c,x='')=>res.push((c?'PASS ':'FAIL ')+n+' '+(c?'':x));const U='http://127.0.0.1:8124/';const b=await chromium.launch();
try{
const mk=async e=>(await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:e,password:'test1234',returnSecureToken:true})})).json());
const me=await mk('me@example.com'),other=await mk('other@example.com');
const fs=require('fs');const rules=fs.readFileSync(require('path').join(__dirname,'../firestore.rules'),'utf8').replace('把這裡換成你的使用者UID',me.localId);
const r=await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-planner:securityRules',{method:'PUT',body:JSON.stringify({rules:{files:[{name:'r',content:rules}]}})});ok('rules load',r.ok,await r.text());
const D='http://127.0.0.1:8080/v1/projects/demo-planner/databases/(default)/documents/users/';const st=async(uid,t)=>(await fetch(D+uid+'/posts/x',{method:'PATCH',headers:{'content-type':'application/json',...(t&&{authorization:'Bearer '+t})},body:'{"fields":{}}'})).status;
ok('stranger blocked on mine',await st(me.localId,other.idToken)===403);ok('stranger blocked on own',await st(other.localId,other.idToken)===403);ok('anon blocked',await st(me.localId)===403);
const dev=async(seed)=>{const c=await b.newContext({viewport:{width:1200,height:850}});const p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>ok('pageerror',false,e.message));if(seed)await p.addInitScript(s=>{if(!sessionStorage.x){localStorage['ouch-post-planner-v1']=s;sessionStorage.x=1}},seed);await p.goto(U);await p.fill('#l-mail','me@example.com');await p.fill('#l-pw','wrong99');await p.click('.login .main');await p.waitForFunction(()=>document.querySelector('.login .err').textContent);await p.fill('#l-pw','test1234');await p.click('.login .main');await p.waitForSelector('#grid');return{c,p}};
const a=await dev(JSON.stringify({posts:[{id:'old1',date:new Date().toISOString().slice(0,8)+'15',platform:'G',summary:'舊的',done:[],skip:[]}],series:null}));
await a.p.click('dialog .main');await a.p.waitForSelector('[data-id=old1]');ok('move local to cloud',true);
const z=await dev();await z.p.waitForSelector('[data-id=old1]');ok('second device sees it',true);
await a.p.click('.add .btn:has-text("Reels")');await a.p.fill('#f-sum','同步測試');await z.p.waitForSelector('.sum:text("同步測試")');ok('realtime sync',true);
await a.p.waitForFunction(()=>document.querySelector('#status').dataset.s==='synced');ok('status synced',true);
// 真正離線：停掉網路後重開頁面
await z.p.waitForFunction(()=>navigator.serviceWorker.controller||navigator.serviceWorker.ready.then(()=>true));await z.p.waitForTimeout(500);
await z.c.setOffline(true);await z.p.reload();await z.p.waitForSelector('.sum:text("同步測試")',{timeout:20000});ok('offline reload shows data',true);
ok('offline status',await z.p.evaluate(()=>document.querySelector('#status').dataset.s)==='offline');
await z.p.click('.sum:text("同步測試")');await z.p.fill('#f-cap','離線寫的');await z.p.waitForTimeout(700);await z.p.reload();await z.p.waitForSelector('.sum:text("同步測試")',{timeout:20000});await z.p.click('.sum:text("同步測試")');ok('offline edit survives reload',(await z.p.inputValue('#f-cap'))==='離線寫的');
await z.c.setOffline(false);await a.p.click('.sum:text("同步測試")');await a.p.waitForFunction(()=>document.querySelector('#f-cap').value==='離線寫的',null,{timeout:30000});ok('offline edit syncs later',true);
// 只讀近期；翻到舊月份、匯出時才讀舊的
const H={'content-type':'application/json',authorization:'Bearer '+me.idToken};const put=(id,f)=>fetch(D+me.localId+'/posts/'+id,{method:'PATCH',headers:H,body:JSON.stringify({fields:Object.fromEntries(Object.entries(f).map(([k,v])=>[k,typeof v==='number'?{integerValue:v}:{stringValue:v}]))})});
await put('ancient',{date:'2025-03-10',platform:'G',summary:'去年的'});await put('ancientbin',{date:'2025-03-11',platform:'G',summary:'去年刪的',deletedAt:5});
await a.p.reload();await a.p.waitForSelector('.sum:text("同步測試")');await a.p.waitForFunction(()=>document.querySelector('#bin span').textContent.includes('1'));ok('old deleted post listed',true);
await a.p.click('[aria-label="設定"]');const [dl]=await Promise.all([a.p.waitForEvent('download'),a.p.click('.btn:has-text("匯出備份")')]);const bk=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));ok('export includes old posts',['ancient','ancientbin','old1'].every(i=>bk.posts.some(x=>x.id===i)),bk.posts.length+'');
await z.p.reload();await z.p.waitForSelector('.sum:text("同步測試")');const go=async()=>{for(let i=0;i<40&&!(await z.p.textContent('#month')).startsWith('3月2025');i++)await z.p.click('[data-nav="-1"]')};await go();await z.p.waitForSelector('[data-id=ancient]');ok('old month loads when opened',true);
await z.p.click('#panel header .ib').catch(()=>{});await z.p.click('[data-id=ancient]');await z.p.fill('#f-date','2024/5/6');await z.p.press('#f-date','Enter');await z.p.waitForSelector('.cell[data-date="2024-05-06"] [data-id=ancient]');ok('move further back',true);
}catch(e){ok('script',false,e.message)}
console.log(res.join('\n'));await b.close()})();
