(function () {
  'use strict';
  const form = document.getElementById('write-form');
  const publish = document.getElementById('admin-publish');
  const login = document.getElementById('admin-login');
  const logout = document.getElementById('admin-logout');
  const deleteJump = document.getElementById('admin-delete-jump');
  const session = document.getElementById('admin-session');
  const status = document.getElementById('admin-publish-status');
  const names = ['slug','title','date','tags','folder','summary','body'];
  const panel = document.getElementById('admin-articles');
  const list = document.getElementById('admin-articles-list');
  const confirmation = document.getElementById('admin-articles-confirm');
  const remove = document.getElementById('admin-articles-delete');
  const load = document.getElementById('admin-articles-load');
  const view = document.getElementById('admin-articles-view');
  const articleStatus = document.getElementById('admin-articles-status');
  let articles = [];
  let isAdmin = false;
  let busy = false;
  let loading = false;
  let sessionEpoch = 0;

  function selected() { return articles.find(article => article.name === list.value); }
  function articleControls() {
    const article = selected();
    panel.hidden = !isAdmin;
    load.disabled = !isAdmin || busy || loading;
    list.disabled = !isAdmin || busy || loading || !articles.length;
    confirmation.disabled = !isAdmin || busy || loading || !article;
    remove.disabled = confirmation.disabled || confirmation.value !== article?.name;
    view.hidden = !article;
    if (article) {
      view.href = 'https://xiaoming-0x0.github.io/post.html?p=' + encodeURIComponent(article.name.slice(0,-3));
    } else view.removeAttribute('href');
  }
  function setArticles(next) {
    articles=next;
    list.replaceChildren(new Option('请选择文章',''),...articles.map(article=>new Option(article.name,article.name)));
    confirmation.value='';
    articleControls();
  }
  function mutationState(active) {
    busy=active;
    publish.disabled=!isAdmin || busy;
    logout.disabled=busy;
    articleControls();
  }
  function render(account) {
    isAdmin = Boolean(account.admin);
    login.hidden = isAdmin;
    logout.hidden = !isAdmin;
    deleteJump.hidden = !isAdmin;
    publish.disabled = !isAdmin || busy;
    session.textContent = isAdmin ? '已登录：@' + account.login : '仅授权的管理员可以管理文章。';
    sessionEpoch++;
    if (!isAdmin) {
      loading=false;
      articleStatus.textContent='';
      setArticles([]);
    }
    articleControls();
    if (isAdmin) loadArticles();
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
    mutationState(true);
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
    finally { mutationState(false); }
  });

  list.addEventListener('change',()=>{
    confirmation.value='';
    articleControls();
  });
  confirmation.addEventListener('input',articleControls);
  async function loadArticles() {
    if (!isAdmin || busy || loading) return;
    const epoch=sessionEpoch;
    loading=true;
    setArticles([]);
    articleStatus.textContent='正在读取 GitHub 文章列表…';
    try {
      const response=await fetch('/api/articles',{credentials:'same-origin'});
      const result=await response.json();
      if (epoch!==sessionEpoch) return;
      if (!response.ok) {
        if (response.status===401) render({admin:false});
        else articleStatus.textContent=result.error || '无法读取文章列表。';
        if (response.status===401) status.textContent=result.error || '请重新登录。';
        return;
      }
      setArticles(result.articles);
      articleStatus.textContent=articles.length ? '请选择要删除的一篇文章。' : '仓库中没有可管理的文章。';
    } catch {
      if (epoch===sessionEpoch) articleStatus.textContent='无法读取文章列表，请重试。';
    } finally {
      if (epoch===sessionEpoch) { loading=false;articleControls(); }
    }
  }
  load.addEventListener('click',loadArticles);
  remove.addEventListener('click',async ()=>{
    const article=selected();
    if (!isAdmin || busy || loading || !article || confirmation.value!==article.name) return;
    const data={...article,confirm:confirmation.value};
    mutationState(true);
    articleStatus.textContent='正在提交删除…';
    try {
      const response=await fetch('/api/delete',{
        method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
      });
      const result=await response.json();
      if (!response.ok) {
        if (response.status===401) {
          render({admin:false});
          status.textContent=result.error || '请重新登录。';
          return;
        }
        setArticles([]);
        articleStatus.textContent=result.error || '删除未确认。请先重新加载列表核对。';
        return;
      }
      setArticles(articles.filter(item=>item.name!==article.name));
      articleStatus.textContent='已提交删除 '+article.name+'，等待博客重新部署。';
      if (/^[0-9a-f]{40}$/.test(result.sha || '')) {
        const link=document.createElement('a');
        link.href='https://github.com/xiaoming-0x0/xiaoming-0x0.github.io/commit/'+result.sha;
        link.textContent='查看 Git 提交';
        articleStatus.append(' ',link);
      }
    } catch {
      setArticles([]);
      articleStatus.textContent='删除结果未知。请重新加载列表核对，不要重复提交。';
    } finally { mutationState(false); }
  });
})();
