(function () {
  'use strict';
  var key = 'xiaoming-blog-local-article-v1';
  var form = document.getElementById('write-form');
  var fields = ['title', 'slug', 'date', 'tags', 'folder', 'summary', 'body'];
  var preview = document.getElementById('write-preview');
  var status = document.getElementById('write-status');
  var fallback = document.getElementById('write-fallback');
  var fallbackWrap = document.getElementById('write-fallback-wrap');
  var timer;
  var githubCreate = 'https://github.com/xiaoming-0x0/xiaoming-0x0.github.io/new/main/posts';

  function field(name) { return document.getElementById('write-' + name); }
  function value(name) { return field(name).value.trim(); }
  function restore() {
    var date = new Date();
    field('date').value = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    try {
      var draft = JSON.parse(localStorage.getItem(key) || '{}');
      fields.forEach(function (name) {
        if (draft && typeof draft[name] === 'string') field(name).value = draft[name];
      });
    } catch (error) {
      status.textContent = '无法读取本地草稿。建议先下载 Markdown 备份。';
    }
  }
  function save() {
    try {
      var draft = {};
      fields.forEach(function (name) { draft[name] = field(name).value; });
      localStorage.setItem(key, JSON.stringify(draft));
    } catch (error) {
      status.textContent = '浏览器未保存草稿。请复制或下载 Markdown 备份。';
    }
  }
  function folderPath() {
    var name = value('folder');
    if (!name) return '';
    var parts = name.replaceAll('／', '/').split('/').map(function (part) { return part.trim(); });
    if (parts.length > 4 || parts.some(function (part) {
      return !part || [...part].length > 40 || part === '.' || part === '..' || part.includes(String.fromCharCode(92))
        || [...part].some(function (c) { return c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127; });
    })) return null;
    return parts.join('/');
  }
  function validateFolder() {
    field('folder').setCustomValidity(folderPath() === null ? '请用 / 分隔有效的分类名，最多四层，每层最多 40 字。' : '');
  }

  function markdown() {
    // The existing build parser strips one matching pair of outer quotes.
    function quoted(text) { return '"' + text.replace(/[\r\n]/g, ' ') + '"'; }
    var lines = ['---', 'title: ' + quoted(value('title')), 'date: ' + value('date')];
    var tags = value('tags').split(/[,，]/).map(function (tag) { return tag.trim(); }).filter(Boolean);
    if (tags.length) lines.push('tags: [' + tags.join(', ') + ']');
    var folder = folderPath();
    if (folder) lines.push('folder: ' + quoted(folder));
    if (value('summary')) lines.push('summary: ' + quoted(value('summary')));
    return lines.concat(['---', '', field('body').value.trimEnd(), '']).join('\n');
  }
  function ready() {
    field('title').setCustomValidity(value('title') ? '' : '请输入文章标题。');
    field('body').setCustomValidity(value('body') ? '' : '请输入正文。');
    validateFolder();
    return form.reportValidity();
  }
  function renderPreview() {
    var source = field('body').value;
    var renderer = new marked.Renderer();
    renderer.html = function (text) { return Blog.esc(text); };
    renderer.link = function (_href, _title, label) { return label; };
    renderer.image = function (_href, _title, alt) { return '<span class="image-note">图片 · ' + Blog.esc(alt || '无说明') + '</span>'; };
    var content = source.trim() ? marked.parse(source, {renderer: renderer}) : '<p class="placeholder">输入正文后，这里会实时预览文章。</p>';
    var csp = '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; form-action &#39;none&#39;; base-uri &#39;none&#39;">';
    var dark = document.documentElement.getAttribute('data-theme') !== 'light';
    var palette = dark
      ? 'color-scheme:dark;--text:#e7eaf1;--muted:#a6aec1;--line:#283143;--accent:#50e2b9;--panel:#161d29'
      : 'color-scheme:light;--text:#111827;--muted:#556274;--line:#d5dde9;--accent:#007351;--panel:#eef3f8';
    var css = '<style>:root{' + palette + '}*{box-sizing:border-box}body{margin:0 auto;padding:clamp(16px,5%,32px);max-width:760px;color:var(--text);background:transparent;font:16px/1.82 "Noto Sans SC","PingFang SC","Microsoft YaHei","Hiragino Sans GB","Segoe UI",system-ui,sans-serif;overflow-wrap:anywhere}header{border-bottom:1px solid var(--line);padding-bottom:14px;margin-bottom:19px}header h1{font-size:clamp(22px,6vw,32px);margin:5px 0 0;line-height:1.35}header span{font-size:12px;color:var(--accent)}p{margin:.65em 0}main h2,main h3{line-height:1.4;margin:1.2em 0 .45em}.placeholder{color:var(--muted)}blockquote{margin:1em 0;border-left:3px solid var(--accent);padding:.15em 0 .15em 14px;color:var(--muted)}pre{overflow:auto;white-space:pre;padding:12px;border-radius:8px;background:var(--panel)}pre,code{font:inherit}code:not(pre code),.image-note{background:var(--panel);padding:.15em .4em;border-radius:4px}table{display:block;overflow:auto;border-collapse:collapse}th,td{padding:.25rem .5rem;border:1px solid var(--line)}</style>';
    var heading = '<header><span>' + Blog.esc((folderPath() || '未分类').split('/').join(' / ')) +
      '</span><h1>' + Blog.esc(value('title') || '文章标题') + '</h1></header>';
    preview.srcdoc = '<!doctype html><html lang="zh-CN"><meta charset="utf-8">' + csp + css + '<body>' + heading + '<main>' + content + '</main></body></html>';
  }
  form.addEventListener('input', function (event) {
    event.target.setCustomValidity && event.target.setCustomValidity('');
    if (event.target === field('folder')) validateFolder();
    save();
    clearTimeout(timer);
    timer = setTimeout(renderPreview, 150);
  });
  document.getElementById('write-copy').addEventListener('click', function () {
    if (!ready()) return;
    var text = markdown();
    fallbackWrap.hidden = true;
    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      showCopyFallback(text);
      return;
    }
    navigator.clipboard.writeText(text).then(function () {
      status.textContent = '已复制 Markdown。现在可以去 GitHub 粘贴并提交。';
    }, function () { showCopyFallback(text); });
  });
  document.getElementById('write-download').addEventListener('click', function () {
    if (!ready()) return;
    var url = URL.createObjectURL(new Blob([markdown()], {type: 'text/markdown;charset=utf-8'}));
    var link = document.createElement('a');
    link.href = url;
    link.download = value('slug') + '.md';
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    status.textContent = '已准备下载 Markdown。';
  });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!document.getElementById('write-github') || !ready()) return;
    // Do not put draft text in a URL, browser history, or a remote request.
    var url = new URL(githubCreate);
    url.searchParams.set('filename', value('slug') + '.md');
    window.open(url.href, '_blank', 'noopener,noreferrer');
    status.textContent = '已尝试打开 GitHub。请确认文件名，粘贴 Markdown，然后手动提交。';
  });
  restore();
  validateFolder();
  renderPreview();
  new MutationObserver(renderPreview).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
})();
