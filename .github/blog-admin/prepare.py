"""Build the administrator-only editor assets; never copy blog posts or secrets."""
from pathlib import Path
import re
import shutil

HERE = Path(__file__).resolve().parent
BLOG = HERE.parent.parent
DIST = HERE / "dist"
DIST.mkdir(exist_ok=True)
for path in (
    "assets/css/style.css", "assets/css/write.css", "assets/js/common.js",
    "assets/js/write.js", "assets/vendor/marked.min.js",
    "assets/icons/favicon-m.svg", "assets/icons/brand-mark.svg",
):
    target = DIST / path
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(BLOG / path, target)
shutil.copyfile(HERE / "src/admin.js", DIST / "admin.js")

html = (BLOG / "write.html").read_text(encoding="utf-8")
existing_theme = re.search(r"<script>([\s\S]*?)</script>", html)
if not existing_theme:
    raise RuntimeError("Expected theme script in write.html")
(DIST / "theme.js").write_text(existing_theme[1], encoding="utf-8")
html = html[:existing_theme.start()] + '<script src="/theme.js"></script>' + html[existing_theme.end():]
html = re.sub(r'<link rel="alternate"[^>]+>\s*', "", html, count=1)
for file in ("index.html", "tags.html", "about.html"):
    html = html.replace('href="./' + file + '"', 'href="https://xiaoming-0x0.github.io/' + file + '"')
html = html.replace('href="./write.html"', 'href="/"')
entry = '    <p id="writer-admin-entry"><a class="writer-admin-link" href="https://xiaoming-blog-admin.177674883.workers.dev/">管理员登录 / 管理文章</a></p>'
if html.count(entry) != 1:
    raise RuntimeError("Expected the administrator entry in write.html")
html = html.replace(entry, """    <div class="write-actions" aria-label="管理员操作">
      <a class="writer-admin-link" id="admin-login" href="/auth/login">用 GitHub 登录</a>
      <a class="writer-admin-link" id="admin-delete-jump" href="#admin-articles" hidden>删除文章</a>
      <button type="button" id="admin-logout" hidden>退出登录</button>
    </div>
    <p id="admin-session" role="status"></p>
    <p id="admin-publish-status" role="status"></p>""", 1)
html = html.replace(
    "在这里写 Markdown。草稿只保存在当前浏览器，不会上传。写好后，复制 Markdown，再到 GitHub 粘贴并提交。",
    "草稿保存在当前浏览器。管理员登录后可以直接发表，内容将提交到公开博客仓库。"
)
html = html.replace(
    '<button type="submit" id="write-github">去 GitHub 提交</button>',
    '<button type="button" id="admin-publish" disabled>发表到公开博客</button>'
)
html = html.replace(
    '<p class="write-help">GitHub 提交前先确认文件放在 <code>posts/</code>。配图请传到 <code>images/</code>，再用 Markdown 引用。仓库是公开的，私密内容不要提交。</p>',
    '<p class="write-help">发表后会自动提交到 <code>posts/</code>，不会覆盖已有文章。站点会在 GitHub Pages 构建后更新。</p>'
)
manager = '''
    <section id="admin-articles" class="admin-articles" aria-labelledby="admin-articles-title" hidden>
      <h2 id="admin-articles-title">删除文章</h2>
      <p>只删除 GitHub 中选中的 Markdown 文件，配图不受影响。旧版本仍保存在 Git 历史里。</p>
      <div class="write-actions">
        <button type="button" id="admin-articles-load">刷新文章列表</button>
      </div>
      <label for="admin-articles-list">文章文件</label>
      <select id="admin-articles-list" disabled><option value="">请选择文章</option></select>
      <p><a id="admin-articles-view" target="_blank" rel="noopener noreferrer" hidden>查看线上文章</a></p>
      <label for="admin-articles-confirm">输入完整文件名（含 .md）确认</label>
      <input id="admin-articles-confirm" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" disabled>
      <div class="write-actions">
        <button type="button" id="admin-articles-delete" disabled>确认删除</button>
      </div>
      <p id="admin-articles-status" role="status"></p>
    </section>
'''
html = html.replace("  </main>", manager + "  </main>", 1)
html = html.replace("</body>", '<script src="/admin.js?v=admin-entry"></script>\n</body>')

if "去 GitHub 提交" in html or 'id="admin-publish"' not in html or 'id="admin-login"' not in html:
    raise RuntimeError("Writer markup changed; update the admin template")
(DIST / "index.html").write_text(html,encoding="utf-8")
