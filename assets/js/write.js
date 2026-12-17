(function () {
  'use strict';
  var key = 'xiaoming-blog-local-article-v1';
  var form = document.getElementById('write-form');
  var fields = ['title', 'slug', 'date', 'tags', 'summary', 'body'];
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
  function markdown() {
    // The existing build parser strips one matching pair of outer quotes.
    function quoted(text) { return '"' + text.replace(/[\r\n]/g, ' ') + '"'; }
    var lines = ['---', 'title: ' + quoted(value('title')), 'date: ' + value('date')];
    var tags = value('tags').split(/[,，]/).map(function (tag) { return tag.trim(); }).filter(Boolean);
    if (tags.length) lines.push('tags: [' + tags.join(', ') + ']');
    if (value('summary')) lines.push('summary: ' + quoted(value('summary')));
    return lines.concat(['---', '', field('body').value.trimEnd(), '']).join('\n');
  }
  function ready() {
    field('title').setCustomValidity(value('title') ? '' : '请输入文章标题。');
    field('body').setCustomValidity(value('body') ? '' : '请输入正文。');
    return form.reportValidity();
  }
  function renderPreview() {
    var source = field('body').value;
    var renderer = new marked.Renderer();
    renderer.html = function (text) { return Blog.esc(text); };
    renderer.link = function (_href, _title, label) { return label; };
    renderer.image = function (_href, _title, alt) { return '[图片：' + Blog.esc(alt) + ']'; };
    var content = source.trim() ? marked.parse(source, {renderer: renderer}) : '<p>输入正文后，这里会显示预览。</p>';
    var csp = '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; form-action &#39;none&#39;; base-uri &#39;none&#39;">';
    var css = '<style>:root{color-scheme:light dark}body{margin:14px;font:16px/1.65 "Noto Sans SC","PingFang SC","Microsoft YaHei","Hiragino Sans GB","Segoe UI",system-ui,sans-serif;overflow-wrap:anywhere}pre{overflow:auto;white-space:pre;font:inherit}code{font:inherit}table{display:block;overflow:auto}th,td{padding:.25rem .5rem;border:1px solid #888}</style>';
    preview.srcdoc = '<!doctype html><html lang="zh-CN"><meta charset="utf-8">' + csp + css + '<body>' + content + '</body></html>';
  }
  function showCopyFallback(text) {
    fallbackWrap.hidden = false;
    fallback.value = text;
    fallback.focus();
    fallback.select();
    status.textContent = '请手动复制 Markdown。';
  }
  form.addEventListener('input', function (event) {
    event.target.setCustomValidity && event.target.setCustomValidity('');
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
  renderPreview();
})();
