const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();
const REPO = 'xiaoming-0x0/xiaoming-0x0.github.io';
const REPO_ID = '1452357320';
const BRANCH = 'main';
const AUTH = '__Host-blog-oauth';
const SESSION = '__Host-blog-session';
const AUTH_TTL = 600;
const SESSION_TTL = 3600;
const MAX_BODY = 128 * 1024;

function base64(bytes) {
  let result = '';
  for (let i = 0; i < bytes.length; i += 8192) result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
}
function url64(bytes) { return base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''); }
function from64(value) { return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), x => x.charCodeAt(0)); }
function random(size) { return crypto.getRandomValues(new Uint8Array(size)); }
function now() { return Math.floor(Date.now() / 1000); }

async function encryptionKey(env) {
  const key = String(env.SESSION_KEY || '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error('Invalid session key');
  return crypto.subtle.importKey('raw', from64(key), 'AES-GCM', false, ['encrypt','decrypt']);
}
async function seal(name, value, env) {
  const iv = random(12);
  const bytes = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:ENCODER.encode(name)},
    await encryptionKey(env), ENCODER.encode(JSON.stringify(value)));
  return url64(iv) + '.' + url64(new Uint8Array(bytes));
}
async function readCookie(request, name, env) {
  const raw = (request.headers.get('Cookie') || '').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));
  if (!raw) return null;
  try {
    const [left,right,...rest] = raw.slice(name.length+1).split('.');
    if (rest.length || !/^[\w-]{16}$/.test(left) || !/^[\w-]{20,3700}$/.test(right)) return null;
    const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(left),additionalData:ENCODER.encode(name)},
      await encryptionKey(env),from64(right));
    const value=JSON.parse(DECODER.decode(bytes));
    return Number.isInteger(value.exp) && value.exp > now() ? value : null;
  } catch { return null; }
}
function cookie(name,value='',ttl=0) { return name+'='+value+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age='+ttl; }
function headers() {
  return new Headers({
    'Cache-Control':'no-store',
    'Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
  });
}
function json(status,value) {
  const h=headers();
  h.set('Content-Type','application/json; charset=utf-8');
  return new Response(JSON.stringify(value),{status,headers:h});
}
function redirect(location,...cookies) {
  const h=headers();
  h.set('Location',location);
  cookies.forEach(x=>h.append('Set-Cookie',x));
  return new Response(null,{status:303,headers:h});
}
function allowed(id,env) {
  return /^\d+$/.test(String(id)) && String(env.ADMIN_GITHUB_IDS || '').split(',').map(s=>s.trim()).includes(String(id));
}
async function current(request,env) {
  const session=await readCookie(request,SESSION,env);
  return session && allowed(session.id,env) ? session : null;
}
function github(fetcher,path,token,options={}) {
  return fetcher('https://api.github.com'+path, {
    ...options, redirect:'manual', signal:AbortSignal.timeout(15000),
    headers:{
      'User-Agent':'xiaoming-blog-admin',
      'X-GitHub-Api-Version':'2026-03-10',
      Accept:'application/vnd.github+json',
      'Content-Type':'application/json',
      Authorization:'Bearer '+token
    }
  });
}
function articleFile(name) {
  return typeof name==='string' && name.length>=4 && ENCODER.encode(name).length<=255
    && !/^[._]/.test(name) && !/[\/\\\x00-\x1f\x7f]/.test(name)
    && !/[\ud800-\udfff]/u.test(name) && name.endsWith('.md');
}
function fileSha(sha) { return typeof sha==='string' && /^[a-f0-9]{40}$/.test(sha); }
async function readBody(request) {
  if (!request.body || Number(request.headers.get('Content-Length') || 0) > MAX_BODY) throw new Error('size');
  const reader=request.body.getReader();
  let len=0;
  let text='';
  const decoder=new TextDecoder('utf-8',{fatal:true});
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    len+=value.byteLength;
    if (len>MAX_BODY) { await reader.cancel(); throw new Error('size'); }
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}
function compose(draft) {
  if (!draft || typeof draft!=='object') return null;
  const {slug,title,date,body}=draft;
  const tags=draft.tags ?? '';
  const summary=draft.summary ?? '';
  const folder=draft.folder ?? '';
  const single=(x,max)=>typeof x==='string' && x.length<=max && !/[\r\n\u0000]/.test(x);
  if (!single(slug,80) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
      || !single(title,160) || !title.trim()
      || !single(date,10) || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !single(tags,160) || !single(summary,200) || !single(folder,160)
      || typeof body!=='string' || !body.trim() || body.includes('\0')) return null;
  const timestamp=Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0,10)!==date) return null;
  const parts=folder.trim() ? folder.replaceAll('／','/').split('/').map(part=>part.trim()) : [];
  if (parts.length>4 || parts.some(part=>!part || [...part].length>40 || part==='.' || part==='..'
    || part.includes(String.fromCharCode(92)) || [...part].some(c=>c.charCodeAt(0)<32 || c.charCodeAt(0)===127))) return null;
  const list=tags.split(/[,，]/).map(item=>item.trim()).filter(Boolean);
  const head=['---','title: "'+title.trim()+'"','date: '+date];
  if (list.length) head.push('tags: ['+list.join(', ')+']');
  if (parts.length) head.push('folder: "'+parts.join('/')+'"');
  if (summary.trim()) head.push('summary: "'+summary.trim()+'"');
  return {slug,content:ENCODER.encode(head.concat(['---','',body.trimEnd(),'']).join('\n'))};
}

export async function handle(request,env,fetcher=(input,init)=>globalThis.fetch(input,init)) {
  const url=new URL(request.url);
  const origin=env.PUBLIC_ORIGIN;
  const path=url.pathname;
  if (!origin || !origin.startsWith('https://') || url.origin!==origin) return json(421,{error:'访问地址不正确。'});
  let stage='route';
  try {
    if (path==='/auth/login' && request.method==='GET') {
      if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return json(503,{error:'管理员登录尚未配置。'});
      const state=url64(random(32)), verifier=url64(random(32));
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',ENCODER.encode(verifier)));
      const target=new URL('https://github.com/login/oauth/authorize');
      target.search=new URLSearchParams({
        client_id:env.GITHUB_CLIENT_ID, redirect_uri:origin+'/auth/callback', state,
        code_challenge:url64(digest), code_challenge_method:'S256', allow_signup:'false', scope:'offline_access'
      });
      return redirect(target.href,cookie(AUTH,await seal(AUTH,{state,verifier,exp:now()+AUTH_TTL},env),AUTH_TTL));
    }
    if (path==='/auth/callback' && request.method==='GET') {
      const pending=await readCookie(request,AUTH,env);
      const code=url.searchParams.get('code');
      if (!pending || pending.state!==url.searchParams.get('state') || !code || code.length>256)
        return redirect('/?login=expired',cookie(AUTH));
      stage='github-token';
      const exchange=await fetcher('https://github.com/login/oauth/access_token',{
        method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
        headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({
          client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,
          code,redirect_uri:origin+'/auth/callback', code_verifier:pending.verifier, repository_id:REPO_ID
        })
      });
      if (!exchange.ok) return redirect('/?login=failed',cookie(AUTH));
      stage='token-response';
      const grant=await exchange.json();
      if (typeof grant.access_token!=='string' || !/^ghu_[A-Za-z0-9_]{20,1000}$/.test(grant.access_token)
          || !Number.isInteger(grant.expires_in) || grant.expires_in < 1)
        return redirect('/?login=failed',cookie(AUTH));
      stage='github-identity';
      const userRes=await github(fetcher,'/user',grant.access_token);
      if (!userRes.ok) return redirect('/?login=failed',cookie(AUTH));
      const user=await userRes.json();
      if (!allowed(user.id,env) || typeof user.login!=='string') return redirect('/?login=denied',cookie(AUTH),cookie(SESSION));
      const ttl=Math.min(SESSION_TTL,grant.expires_in);
      stage='save-session';
      const session=await seal(SESSION,{id:user.id,login:user.login,token:grant.access_token,exp:now()+ttl},env);
      return redirect('/',cookie(AUTH),cookie(SESSION,session,ttl));
    }
    if (path==='/api/session' && request.method==='GET') {
      const session=await current(request,env);
      return json(200,session ? {admin:true,login:session.login} : {admin:false});
    }
    if (path==='/api/articles' && request.method==='GET') {
      const session=await current(request,env);
      if (!session) return json(401,{error:'请先用已授权的 GitHub 账号登录。'});
      stage='github-list-articles';
      const response=await github(fetcher,'/repos/'+REPO+'/contents/posts?ref='+BRANCH,session.token);
      if (response.status===401) return json(401,{error:'GitHub 授权已失效，请重新登录。'});
      if (response.status===404 || response.status===403)
        return json(403,{error:'无法读取 posts/，请检查 GitHub 授权和仓库权限。'});
      if (!response.ok) return json(502,{error:'GitHub 暂时无法返回文章列表。'});
      const entries=await response.json();
      if (!Array.isArray(entries)) return json(502,{error:'GitHub 返回的文章列表格式不正确。'});
      const articles=entries.filter(item=>item?.type==='file' && articleFile(item.name)
        && item.path==='posts/'+item.name && fileSha(item.sha))
        .map(({name,sha})=>({name,sha}));
      return json(200,{articles});
    }
    if ((path==='/api/logout' || path==='/api/publish' || path==='/api/delete') && request.method==='POST') {
      if (request.headers.get('Origin')!==origin) return json(403,{error:'请求来源不允许。'});
      if (path==='/api/logout') {
        const h=headers();
        h.append('Set-Cookie',cookie(SESSION)); h.append('Set-Cookie',cookie(AUTH));
        return new Response(null,{status:204,headers:h});
      }
      const session=await current(request,env);
      if (!session) return json(401,{error:'请先用已授权的 GitHub 账号登录。'});
      if ((request.headers.get('Content-Type') || '').split(';')[0].trim()!=='application/json')
        return json(415,{error:'请求格式不正确。'});
      if (path==='/api/delete') {
        let chosen;
        try { chosen=await readBody(request); } catch {}
        if (!chosen || !articleFile(chosen.name) || !fileSha(chosen.sha) || chosen.confirm!==chosen.name)
          return json(400,{error:'请选择文章，并输入和列表完全一致的文件名。'});
        stage='github-delete-article';
        const target='/repos/'+REPO+'/contents/posts/'+encodeURIComponent(chosen.name);
        const deleted=await github(fetcher,target,session.token,{
          method:'DELETE',body:JSON.stringify({branch:BRANCH,sha:chosen.sha,message:'Delete article: '+chosen.name})
        });
        if (deleted.status===200) {
          const object=await deleted.json();
          return json(200,{sha:object.commit?.sha ?? null});
        }
        if (deleted.status===401) return json(401,{error:'GitHub 授权已失效，请重新登录。'});
        if (deleted.status===403) return json(403,{error:'GitHub 拒绝删除。请检查写权限、分支保护或 API 限流。'});
        if ([404,409,422].includes(deleted.status))
          return json(409,{error:'文章已变化、不存在，或 GitHub 拒绝了这次更改。请刷新列表后核对。'});
        return json(502,{error:'GitHub 未确认删除。请先检查仓库，不要重复提交。'});
      }
      let draft;
      try { draft=compose(await readBody(request)); } catch {}
      if (!draft) return json(400,{error:'请检查标题、日期、文件名和正文（请求最多 128 KB）。'});
      const target='/repos/'+REPO+'/contents/posts/'+encodeURIComponent(draft.slug)+'.md';
      // No file sha: GitHub allows creation, never overwriting an existing article.
      stage='github-publish';
      const created=await github(fetcher,target,session.token,{
        method:'PUT',body:JSON.stringify({branch:BRANCH,message:'Publish article: '+draft.slug,content:base64(draft.content)})
      });
      if (created.status===201) {
        const object=await created.json();
        return json(201,{sha:object.commit?.sha ?? null});
      }
      if (created.status===401) return json(401,{error:'GitHub 授权已失效，请重新登录。'});
      if (created.status===403 || created.status===404)
        return json(403,{error:'GitHub 拒绝写入，请检查账号权限、应用安装、分支保护或 API 限流。'});
      if (created.status===409 || created.status===422)
        return json(409,{error:'可能已有同名文件，或提交冲突。未覆盖任何文章，请先检查文件名。'});
      return json(502,{error:'GitHub 未确认提交，请先检查仓库再重试。'});
    }
    if (path.startsWith('/api/') || path.startsWith('/auth/')) return json(404,{error:'页面不存在。'});
    const asset=await env.ASSETS.fetch(request);
    const secured=new Response(asset.body,asset);
    headers().forEach((value,key)=>secured.headers.set(key,value));
    return secured;
  } catch (error) {
    // Only log a fixed stage and error class; callback URLs, codes and tokens are never logged here.
    console.warn('blog-admin handler',stage,error instanceof TypeError?'TypeError':error instanceof DOMException?'DOMException':'Error');
    if (path==='/auth/callback') return redirect('/?login=unavailable',cookie(AUTH));
    return json(503,{error:'服务暂不可用。若刚操作过文章，请先核对仓库再重试。'});
  }
}
export default { fetch(request,env) { return handle(request,env); } };
