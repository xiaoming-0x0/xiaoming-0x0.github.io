import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../src/worker.mjs';

const origin='https://editor.example.com';
const owner='350359231';
const repo='xiaoming-0x0/xiaoming-0x0.github.io';
const token='ghu_'+ 'T'.repeat(32);
const good={slug:'my-post',title:'中文标题',date:'2026-12-17',tags:'后端，随笔',summary:'摘要',body:'正文。'};
const env={PUBLIC_ORIGIN:origin,GITHUB_CLIENT_ID:'mock-id',GITHUB_CLIENT_SECRET:'mock-secret',
  SESSION_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'), ADMIN_GITHUB_IDS:owner};
function req(path,init={}) { return new Request(origin+path,init); }
function pub(data,cookie='',from=origin) {
  return req('/api/publish',{method:'POST',headers:{Origin:from,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(data)});
}
const silent=()=>{throw new Error('unexpected external call');};
function cookies(response) { return response.headers.getSetCookie().map(c=>c.split(';')[0]); }
async function login(id=owner,result=201) {
  const calls=[];
  const mock=async (href,init)=>{
    calls.push([href,init]);
    if (href==='https://github.com/login/oauth/access_token') return Response.json({access_token:token,expires_in:28800});
    if (href==='https://api.github.com/user') return Response.json({id:Number(id),login:'test-owner'});
    if (href==='https://api.github.com/repos/'+repo+'/contents/posts?ref=main') {
      return Response.json([
        {name:'示例.md',path:'posts/示例.md',sha:'a'.repeat(40),type:'file'},
        {name:'../README.md',path:'posts/../README.md',sha:'b'.repeat(40),type:'file'},
        {name:'_hidden.md',path:'posts/_hidden.md',sha:'b'.repeat(40),type:'file'},
        {name:'link.md',path:'posts/link.md',sha:'b'.repeat(40),type:'symlink'},
        {name:'index.json',path:'posts/index.json',sha:'b'.repeat(40),type:'file'}
      ]);
    }
    if (href==='https://api.github.com/repos/'+repo+'/contents/posts/my-post.md'
      || href==='https://api.github.com/repos/'+repo+'/contents/posts/'+encodeURIComponent('示例.md')) {
      return Response.json({commit:{sha:'9'.repeat(40)}},{status:result});
    }
    throw new Error('unexpected target');
  };
  const start=await handle(req('/auth/login'),env,mock);
  assert.equal(start.status,303);
  assert.equal(calls.length,0);
  const location=new URL(start.headers.get('Location'));
  assert.equal(location.origin,'https://github.com');
  assert.equal(location.searchParams.get('code_challenge_method'),'S256');
  assert.equal(location.searchParams.get('scope'),'offline_access');
  const state=location.searchParams.get('state');
  const authCookie=cookies(start)[0];
  const mismatch=await handle(req('/auth/callback?state=wrong&code=example',{headers:{Cookie:authCookie}}),env,mock);
  assert.equal(mismatch.headers.get('Location'),'/?login=expired');
  assert.equal(calls.length,0);
  const done=await handle(req('/auth/callback?code=example&state='+state,{headers:{Cookie:authCookie}}),env,mock);
  const exchange=calls[0][1].body;
  assert.equal(exchange.get('repository_id'),'1452357320');
  const recomputed=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(exchange.get('code_verifier')))).toString('base64url');
  assert.equal(recomputed,location.searchParams.get('code_challenge'));
  const session=cookies(done).find(c=>c.startsWith('__Host-blog-session='));
  return {done,session,mock,calls};
}

test('visitor cannot publish and cross-origin requests do not make GitHub calls',async()=>{
  assert.equal((await handle(pub(good),env,silent)).status,401);
  assert.equal((await handle(pub(good,'','https://other.example'),env,silent)).status,403);
  const status=await handle(req('/api/session'),env,silent);
  assert.deepEqual(await status.json(),{admin:false});
});
test('non-admin login never receives a usable session',async()=>{
  const {done,session,mock,calls}=await login('100');
  assert.equal(done.headers.get('Location'),'/?login=denied');
  assert.equal(session,'__Host-blog-session=');
  assert.equal((await handle(pub(good,session),env,mock)).status,401);
  assert.equal(calls.length,2);
});
test('admin submits new Markdown with minimum permission shape; client never receives token',async()=>{
  const {done,session,mock,calls}=await login();
  assert.equal(done.headers.get('Location'),'/');
  assert.ok(!session.includes(token));
  assert.ok(done.headers.getSetCookie().find(x=>x.startsWith('__Host-blog-session=')).includes('HttpOnly'));
  const status=await handle(req('/api/session',{headers:{Cookie:session}}),env,mock);
  assert.deepEqual(await status.json(),{admin:true,login:'test-owner'});
  const res=await handle(pub(good,session),env,mock);
  assert.equal(res.status,201);
  assert.deepEqual(await res.json(),{sha:'9'.repeat(40)});
  assert.equal(calls.length,3);
  const [path,write]=calls.at(-1);
  assert.equal(path,'https://api.github.com/repos/'+repo+'/contents/posts/my-post.md');
  assert.equal(write.method,'PUT');
  const body=JSON.parse(write.body);
  assert.equal(body.branch,'main');
  assert.equal(Object.hasOwn(body,'sha'),false);
  assert.equal(Buffer.from(body.content,'base64').toString(),'---\ntitle: "中文标题"\ndate: 2026-12-17\ntags: [后端, 随笔]\nsummary: "摘要"\n---\n\n正文。\n');
});
test('removed admins and malformed drafts cannot publish; logout removes browser cookie',async()=>{
  const {session,mock,calls}=await login();
  assert.equal((await handle(pub(good,session),{...env,ADMIN_GITHUB_IDS:'999'},mock)).status,401);
  assert.equal((await handle(pub({...good,slug:'invalid name'},session),env,mock)).status,400);
  assert.equal((await handle(pub({...good,date:'2026-02-31'},session),env,mock)).status,400);
  assert.equal((await handle(pub({...good,body:'x'.repeat(135000)},session),env,mock)).status,400);
  const logout=await handle(req('/api/logout',{method:'POST',headers:{Origin:origin,Cookie:session}}),env,mock);
  assert.equal(logout.status,204);
  assert.ok(logout.headers.get('Set-Cookie').includes('__Host-blog-session=;'));
  assert.equal(calls.length,2);
});
test('a name conflict is reported without retrying or adding a file sha',async()=>{
  const {session,mock,calls}=await login(owner,422);
  const rejected=await handle(pub(good,session),env,mock);
  assert.equal(rejected.status,409);
  assert.equal(calls.length,3);
  assert.equal(Object.hasOwn(JSON.parse(calls.at(-1)[1].body),'sha'),false);
});

const choice={name:'示例.md',confirm:'示例.md',sha:'a'.repeat(40)};
function remove(data,cookie='',source=origin) {
  return req('/api/delete',{method:'POST',headers:{Origin:source,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(data)});
}
test('list and delete require current admin permission; write requires correct origin and typed filename',async()=>{
  assert.equal((await handle(req('/api/articles'),env,silent)).status,401);
  assert.equal((await handle(remove(choice),env,silent)).status,401);
  const {session,mock,calls}=await login();
  assert.equal((await handle(remove(choice,session,'https://other.example'),env,mock)).status,403);
  assert.equal((await handle(remove(choice,session),{...env,ADMIN_GITHUB_IDS:'1'},mock)).status,401);
  for (const bad of [{...choice,confirm:'另一个.md'},{...choice,sha:'wrong'},...['../README.md','sub/item.md','sub\\item.md','index.json'].map(name=>({...choice,name,confirm:name}))]) {
    assert.equal((await handle(remove(bad,session),env,mock)).status,400);
  }
  assert.equal(calls.length,2);
});
test('list returns only post files; deletion is scoped to the chosen file, branch and exact hash',async()=>{
  const {session,mock,calls}=await login(owner,200);
  const listing=await handle(req('/api/articles',{headers:{Cookie:session}}),env,mock);
  assert.deepEqual((await listing.json()).articles,[{name:choice.name,sha:choice.sha}]);
  const deleted=await handle(remove(choice,session),env,mock);
  assert.equal(deleted.status,200);
  assert.deepEqual(await deleted.json(),{sha:'9'.repeat(40)});
  const [target,options]=calls.at(-1);
  assert.equal(target,'https://api.github.com/repos/'+repo+'/contents/posts/'+encodeURIComponent(choice.name));
  assert.equal(options.method,'DELETE');
  assert.equal(options.redirect,'manual');
  assert.deepEqual(JSON.parse(options.body),{branch:'main',sha:choice.sha,message:'Delete article: '+choice.name});
});
test('a changed file produces a conflict; no deletion is retried automatically',async()=>{
  const {session,mock,calls}=await login(owner,409);
  assert.equal((await handle(remove(choice,session),env,mock)).status,409);
  assert.equal(calls.length,3);
});

test('folder metadata is written as a classification without changing the post URL', async () => {
  const {session,mock,calls}=await login();
  const response=await handle(pub({...good,folder:'技术 ／ 后端 / 数据库'},session),env,mock);
  assert.equal(response.status,201);
  const [target,options]=calls.at(-1);
  assert.ok(target.endsWith('/contents/posts/my-post.md'));
  const text=Buffer.from(JSON.parse(options.body).content,'base64').toString('utf8');
  assert.match(text,/^folder: "技术\/后端\/数据库"$/m);
});
test('malformed folder is rejected before touching GitHub',async()=>{
  const {session,mock,calls}=await login();
  const res=await handle(pub({...good,folder:'技术//后端'},session),env,mock);
  assert.equal(res.status,400);
  assert.equal(calls.length,2);
});
