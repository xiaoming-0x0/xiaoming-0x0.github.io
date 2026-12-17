(function () {
  'use strict';
  const form = document.getElementById('write-form');
  const publish = document.getElementById('admin-publish');
  const login = document.getElementById('admin-login');
  const logout = document.getElementById('admin-logout');
  const session = document.getElementById('admin-session');
  const status = document.getElementById('admin-publish-status');
  const names = ['slug','title','date','tags','summary','body'];
  let isAdmin = false;
  let busy = false;
  function render(account) {
    isAdmin = Boolean(account.admin);
    login.hidden = isAdmin;
    logout.hidden = !isAdmin;
    publish.disabled = !isAdmin || busy;
    session.textContent = isAdmin ? '已登录：@' + account.login : '仅授权的管理员可以发表。';
  }

  const error = new URLSearchParams(location.search).get('login');
  if (error) {
    status.textContent = error === 'denied' ? '这个 GitHub 账号不在管理员名单中。' : error === 'unavailable' ? 'GitHub 登录暂时失败，请稍后重试。' : '登录未完成，请重新登录。';
    history.replaceState(null,'','/');
  }
  fetch('/api/session',{credentials:'same-origin'})
    .then(response=>{if(!response.ok) throw new Error(); return response.json();})
    .then(render)
    .catch(()=>{login.hidden=false;session.textContent='暂时无法检查登录，请稍后重试。';});

  logout.addEventListener('click',async ()=>{
    if (busy) return;
    try {
      const response=await fetch('/api/logout',{method:'POST',credentials:'same-origin'});
      if (!response.ok) throw new Error();
      render({admin:false});
      status.textContent='已退出。草稿仍留在这台设备。';
    } catch { status.textContent='退出未确认，请重试。'; }
  });

  publish.addEventListener('click',async ()=>{
    if (!isAdmin || busy || !form.reportValidity()) return;
    busy=true;
    publish.disabled=true;
    logout.disabled=true;
    status.textContent='正在提交到 GitHub…';
    try {
      const draft=Object.fromEntries(names.map(name=>[name,document.getElementById('write-'+name).value]));
      const res=await fetch('/api/publish',{
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)
      });
      const result=await res.json();
      if (!res.ok) {
        if (res.status===401) render({admin:false});
        status.textContent=result.error || '提交未确认，请先检查仓库。';
        return;
      }
      status.textContent='文章已提交，等待 GitHub Pages 更新。';
      if (/^[0-9a-f]{40}$/.test(result.sha || '')) {
        const link=document.createElement('a');
        link.href='https://github.com/xiaoming-0x0/xiaoming-0x0.github.io/commit/'+result.sha;
        link.textContent='查看提交';
        status.append(' ',link);
      }
    } catch { status.textContent='提交结果未知，请先检查 GitHub 仓库再重试。'; }
    finally { busy=false; publish.disabled=!isAdmin;logout.disabled=false; }
  });
})();
