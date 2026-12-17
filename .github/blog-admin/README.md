# 博客管理后台（可选）

公开博客继续由 GitHub Pages 按原工作流发布。后台使用上一版写作页的 Markdown 编辑和本地草稿；管理员登录后可以直接发表。普通访客没有提交权限。此目录在 .github 下，不会被现有 Pages Actions 发布。

## 首次配置

1. 在 Cloudflare 创建专用 Worker（先确定公开的 HTTPS 地址，例如自己的 workers.dev 子域名）。在 Worker 的运行时变量中设置 PUBLIC_ORIGIN；只填 HTTPS origin，不加路径或尾部斜杠。若用自定义域名，先绑定域名。
2. 在 GitHub 注册一个 GitHub App，Callback URL 填上面的后台地址加 /auth/callback；关闭不需要的 Webhook。Repository permissions 只设置 Contents: Read and write（加上 GitHub 自动要求的只读 Metadata），启用限时用户令牌；只安装到 xiaoming-0x0/xiaoming-0x0.github.io。无需 PAT、私钥或把令牌粘进页面。
3. 在 Worker 的运行时变量中设置 App 的 GITHUB_CLIENT_ID；ADMIN_GITHUB_IDS 填用逗号分隔的**数字**账号 ID，默认仅仓库所有者。管理员还必须在 GitHub 上拥有该仓库的写权限。不要给只读用户提升仓库权限，除非你确实希望他们能发表。
4. 进入本目录运行 `python prepare.py`，把写作页和所需静态文件构建到 dist/。在已登录的 Wrangler 里把 GITHUB_CLIENT_SECRET 和 SESSION_KEY 放进 Worker Secrets。SESSION_KEY 用随机 32 字节的无填充 Base64URL 值，例如在私密终端通过以下命令直接写入（不要在聊天中发送任何密钥）：

   ```sh
   npx wrangler secret put GITHUB_CLIENT_SECRET
   python -c 'import secrets; print(secrets.token_urlsafe(32))' | npx wrangler secret put SESSION_KEY
   npx wrangler deploy
   ```

   如果部署工具要求先创建 Worker，请先在 Cloudflare 控制台创建同名 Worker。检查两个 Secrets 已设置后，再分享管理入口。
5. 测试管理员登录，确认未授权账号不能发表。确认允许公开发布后再上传真实文章；提交成功表示内容已写进 GitHub，不代表 Pages 已部署完成。分支保护若禁止直接提交，后台不会绕过。
6. 确认上线后，在博客根目录的 site.config.json 中确认 `"adminUrl"` 指向部署好的后台，使导航的「写文章」进入后台。没有这个配置时，原静态写作入口保持不变。合并并重新部署博客后入口才会切换。

## 增删管理员

在 Worker 变量 ADMIN_GITHUB_IDS 中添加或移除账号 ID 并部署。后台在每次发表时重新检查名单；移除后现有会话也不能发表。GitHub 会单独校验对目标仓库的写权限。后台的新建和删除只作用于 posts/ 下的 Markdown，不覆盖同名文章，不改 GitHub Actions。请求未确认时先检查仓库，避免重复提交。

## 删除文章

管理员登录后展开「管理文章 / 删除」，加载列表并选择文章，输入完整文件名（含 .md），再点「确认删除」。可以先点「查看线上文章」核对。提交只删除选中的 Markdown，不动配图；文章被改动时需刷新列表重新确认。网站在 GitHub Pages 构建后更新，旧内容仍可在 Git 历史中恢复。

## 本地验证

从博客仓库根目录运行 `python .github/blog-admin/prepare.py` 和 `node --test .github/blog-admin/tests/worker.test.mjs`。测试通过本地模拟调用验证账号、拒绝未授权请求、授权回调、提交格式和文件冲突，不会访问线上 GitHub 或部署。
