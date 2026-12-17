/* 首页的文件夹索引、搜索和文章列表。分类只影响导航，不更改文章网址。 */
(function () {
  'use strict';
  const B = window.Blog;
  const folders = new Map();
  const links = new Map();
  const toggles = new Map();
  const state = { folder: '', tag: '', q: '' };
  let posts = [];
  let serial = 0;
  let input;
  const folderIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  const allIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 6h14M5 12h14M5 18h14"/></svg>';
  const caret = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';

  function el(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function buildTree() {
    const roots = new Map();
    posts.forEach(post => {
      let children = roots;
      post.folder.forEach((name, i) => {
        const path = post.folder.slice(0, i + 1).join('/');
        if (!children.has(name)) {
          const branch = { name, path, count: 0, children: new Map() };
          children.set(name, branch);
          folders.set(path, branch);
        }
        const branch = children.get(name);
        branch.count++;
        children = branch.children;
      });
    });
    const tree = document.getElementById('folder-tree');
    tree.replaceChildren(folderLink('全部文章', '', posts.length, allIcon), branchList(roots));
  }

  function folderLink(label, path, count, icon) {
    const link = el('a', 'folder-link' + (path ? '' : ' library-all'));
    link.href = path ? '#folder=' + encodeURIComponent(path) : '#all';
    const mark = el('span');
    mark.innerHTML = icon; // Icons are static; folder names are inserted as text.
    mark.setAttribute('aria-hidden', 'true');
    link.append(mark.firstElementChild, el('span', 'folder-label', label), el('span', 'folder-count', count));
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
      if (window.matchMedia('(max-width: 760px)').matches) {
        document.getElementById('folder-panel').open = false;
      }
    });
    links.set(path, link);
    return link;
  }

  function branchList(branches) {
    const list = el('ul', 'folder-list');
    const order = Array.from(branches.values()).sort((a, b) => {
      if (a.name === '未分类') return b.name === '未分类' ? 0 : 1;
      if (b.name === '未分类') return -1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    order.forEach(branch => {
      const row = el('li');
      const line = el('div', 'folder-line');
      row.appendChild(line);
      if (branch.children.size) {
        const children = branchList(branch.children);
        children.id = 'folder-children-' + (++serial);
        const button = el('button', 'folder-toggle');
        button.type = 'button';
        button.innerHTML = caret;
        button.setAttribute('aria-controls', children.id);
        function expand(expanded) {
          children.hidden = !expanded;
          button.setAttribute('aria-expanded', String(expanded));
          button.setAttribute('aria-label', (expanded ? '折叠 ' : '展开 ') + branch.name);
        }
        expand(branch.path.split('/').length === 1);
        button.addEventListener('click', () => expand(children.hidden));
        toggles.set(branch.path, expand);
        line.appendChild(button);
        row.appendChild(children);
      } else {
        const indent = el('span', 'folder-indent');
        indent.setAttribute('aria-hidden', 'true');
        line.appendChild(indent);
      }
      line.appendChild(folderLink(branch.name, branch.path, branch.count, folderIcon));
      list.appendChild(row);
    });
    return list;
  }

  function readHash() {
    const query = new URLSearchParams(location.hash.slice(1));
    const requested = query.get('folder') || '';
    state.folder = folders.has(requested) ? requested : '';
    state.tag = state.folder ? '' : (query.get('tag') || '');
    links.forEach((link, path) => {
      if (!state.tag && path === state.folder) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    if (state.folder) {
      const parts = state.folder.split('/');
      parts.slice(0, -1).forEach((_, i) => toggles.get(parts.slice(0, i + 1).join('/'))?.(true));
    }
  }

  function card(post) {
    const article = el('article', 'library-card');
    const link = el('a');
    link.href = './post.html?p=' + encodeURIComponent(post.slug);
    const meta = el('div', 'library-meta');
    const time = el('time', '', post.dateText || B.formatDate(post.date));
    if (/^\d{4}-\d{2}-\d{2}$/.test(post.dateText || '')) time.dateTime = post.dateText;
    meta.append(time, el('span', 'article-folder', post.folder.join(' / ')));
    if (post.readingTime) meta.appendChild(el('span', '', post.readingTime + ' 分钟阅读'));
    link.append(meta, el('h3', '', post.title));
    if (post.summary) link.appendChild(el('p', '', post.summary));
    const next = el('span', 'library-next');
    next.innerHTML = caret;
    link.appendChild(next);
    article.appendChild(link);
    return article;
  }

  function render() {
    const q = state.q.trim().toLowerCase();
    const list = posts.filter(post => {
      const path = post.folder.join('/');
      if (state.folder && path !== state.folder && !path.startsWith(state.folder + '/')) return false;
      if (state.tag && !(post.tags || []).includes(state.tag)) return false;
      return !q || [post.title, post.summary, post.search, path, ...(post.tags || [])]
        .join(' ').toLowerCase().includes(q);
    });
    const branch = folders.get(state.folder);
    const trail = document.getElementById('folder-trail');
    trail.hidden = !branch;
    trail.textContent = branch ? '文章分类 / ' + branch.path.split('/').join(' / ') : '';
    document.getElementById('results-title').textContent =
      branch ? branch.name : (state.tag ? '标签：' + state.tag : '全部文章');
    document.getElementById('results-count').textContent = q ? '找到 ' + list.length + ' 篇文章' : list.length + ' 篇文章';
    document.getElementById('timeline').replaceChildren(...list.map(card));
    const empty = document.getElementById('list-state');
    empty.replaceChildren();
    if (!list.length) {
      const message = el('div', 'empty');
      message.append(el('strong', '', posts.length ? '没有匹配的文章' : '还没有文章'));
      if (posts.length) {
        const reset = el('a', '', '查看全部文章');
        reset.href = '#all';
        reset.addEventListener('click', () => {
          state.q = ''; input.value = '';
          if (location.hash === '#all') render();
        });
        message.append('换一个关键词，或者', reset, '。');
      }
      empty.appendChild(message);
    }
  }

  function bindSearch() {
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.q = input.value; render(); }, 120);
    });
    document.addEventListener('keydown', event => {
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key === '/'
        && !event.target.matches?.('input, textarea, select, [contenteditable]')) {
        event.preventDefault();
        input.focus();
        input.select();
      } else if (event.key === 'Escape' && event.target === input) {
        clearTimeout(timer);
        input.value = ''; state.q = ''; render();
      }
    });
  }

  function bindFolderResize() {
    const layout = document.querySelector('.library-home');
    const divider = document.getElementById('folder-resize');
    if (!layout || !divider) return;
    const desktop = window.matchMedia('(min-width: 761px)');
    const min = 168, max = 360, fallback = 200;
    const key = 'xiaoming-blog-folder-width';
    let preferred = fallback, current = fallback, drag = null;

    try {
      const saved = Number(localStorage.getItem(key));
      if (Number.isFinite(saved) && saved >= min && saved <= max) preferred = saved;
    } catch (_) { /* Width still works in this tab. */ }

    function upperLimit() {
      const style = getComputedStyle(layout);
      const available = layout.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return Math.max(min, Math.min(max, Math.floor(available * 0.45)));
    }
    function apply(width) {
      const upper = upperLimit();
      current = Math.min(upper, Math.max(min, Math.round(width)));
      layout.style.setProperty('--folder-width', current + 'px');
      divider.setAttribute('aria-valuenow', String(current));
      divider.setAttribute('aria-valuemax', String(upper));
      divider.setAttribute('aria-valuetext', current + ' 像素');
    }
    function save() {
      preferred = current;
      try { localStorage.setItem(key, String(preferred)); } catch (_) { /* Optional persistence. */ }
    }
    function finish(event, commit) {
      if (!drag || drag.id !== event.pointerId) return;
      drag = null;
      layout.classList.remove('is-resizing');
      if (commit) save();
      else apply(preferred);
    }

    divider.addEventListener('pointerdown', event => {
      if (!desktop.matches || drag || !event.isPrimary || event.button !== 0) return;
      divider.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, start: current };
      layout.classList.add('is-resizing');
      divider.focus({ preventScroll: true });
      event.preventDefault();
    });
    divider.addEventListener('pointermove', event => {
      if (drag?.id === event.pointerId) apply(drag.start + event.clientX - drag.x);
    });
    divider.addEventListener('pointerup', event => finish(event, true));
    divider.addEventListener('pointercancel', event => finish(event, false));
    divider.addEventListener('lostpointercapture', event => finish(event, false));
    divider.addEventListener('dblclick', () => { apply(fallback); save(); });
    divider.addEventListener('keydown', event => {
      const step = event.shiftKey ? 32 : 8;
      const widths = { ArrowLeft: current - step, ArrowRight: current + step, Home: min, End: upperLimit() };
      if (!Object.hasOwn(widths, event.key)) return;
      event.preventDefault();
      apply(widths[event.key]);
      save();
    });
    window.addEventListener('resize', () => { if (!drag) apply(preferred); });
    apply(preferred);
  }

  bindFolderResize();
  B.getJSON('./posts/index.json').then(data => {
    const site = data.site || {};
    posts = (data.posts || []).map(post => ({
      ...post, folder: Array.isArray(post.folder) && post.folder.length ? post.folder : ['未分类']
    }));
    B.bindChrome(site);
    if (site.subtitle) document.getElementById('hero-eyebrow').textContent = site.subtitle;
    if (site.heroText) document.getElementById('hero-text').textContent = site.heroText;
    if (site.heroTitle) document.getElementById('hero-title').innerHTML = B.esc(site.heroTitle).replace(/\*(.+?)\*/g, '<span class="hl">$1</span>');
    input = document.getElementById('q');
    if (window.matchMedia('(max-width: 760px)').matches) document.getElementById('folder-panel').open = false;
    buildTree();
    readHash();
    render();
    bindSearch();
    window.addEventListener('hashchange', () => { readHash(); render(); });
    document.body.classList.add('is-ready');
  }).catch(() => {
    document.getElementById('folder-tree').replaceChildren(el('p', 'library-wait', '暂时无法加载分类。'));
    document.getElementById('list-state').replaceChildren(el('p', 'empty', '暂时无法加载文章，请稍后刷新。'));
  });
})();
