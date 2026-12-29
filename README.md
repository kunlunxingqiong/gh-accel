# 链接加速下载 · 部署包

一套「GitHub 链接加速」的可自建方案：静态转换页 + 自建代理 + 源码托管。

---

## 先搞清楚一件事

| 平台 | 能做什么 | 不能做什么 |
| --- | --- | --- |
| **GitHub** | 放源码仓库、用 GitHub Pages 上线静态转换页 | 不能跑常驻代理服务（Pages 只有静态文件，Actions 不接收入站请求） |
| **GitHub 镜像站**（gh-proxy.com 等） | 加速下载**你的仓库**的 zip / Release / raw | 别人的服务器，你不能往上部署东西；只是「用它的前缀」 |
| **Gitee** | 放仓库、国内 clone 秒下、Gitee 的 raw 文件可直连 | **Gitee Pages 已下线**（官方 2026-08 回复「暂无上线计划」），无法托管网页，也不能跑代理 |
| **Cloudflare Workers / Deno Deploy** | 真正跑代理服务，免费、手机就能部署 | 需要注册账号（邮箱即可） |

所以「三条腿」的正确分工是：**代码放 GitHub + Gitee，页面放 GitHub Pages，加速服务跑在 Workers。**

---

## 文件说明

```
gh-accel/
├─ index.html   静态转换页：粘一条链接 → 出 7 条加速链接（可离线打开，直接扔 GitHub Pages）
├─ worker.js    Cloudflare Workers / Deno Deploy 通用代理（单文件，粘进去就能跑）
└─ README.md    本文件
```

---

## 路线 A：自建加速服务（推荐，10 分钟，手机浏览器可完成）

真正的「加速下载」靠这一段，公益站失效了也只有自建线路不受影响。

1. 手机浏览器打开 <https://dash.cloudflare.com/sign-up>，邮箱注册（不需要信用卡）。
2. 左侧进 **Workers & Pages** → **Create** → 选 **Start with Hello World** → 起个名字（如 `gh`）→ **Deploy**。
   - 首次会让你设一个 `workers.dev` 子域名，记下来，例如 `abc.workers.dev`。
3. 部署完点 **Edit code**（或 Continue to project → Edit code），把左侧 `worker.js` 的**全部内容**覆盖进去。
4. 右上 **Deploy**（旧界面叫 Save and deploy）。
5. 验证（把 `abc` 换成你的子域名）：

```bash
# raw 文件，应返回 Hello-World 的 README 内容
curl -L "https://gh.abc.workers.dev/https://raw.githubusercontent.com/octocat/Hello-World/master/README"

# Release 附件，应看到 200 / 206
curl -I -L "https://gh.abc.workers.dev/https://github.com/2dust/v2rayNG/releases/download/1.9.1/v2rayNG_1.9.1_arm64-v8a.apk"

# clone
git clone https://gh.abc.workers.dev/https://github.com/hunshcn/gh-proxy.git
```

**免费额度**：每天 10 万请求，流量不计费（Cloudflare 按请求计费，不按字节），单请求 CPU 限 10 ms — 代理全程在等 GitHub，不占 CPU。手机上下 APK 完全够用。

**注意**：`workers.dev` 域名在国内部分网络会被 DNS 污染，遇到 `port 443: Connection timed out` 就在 Worker 的 **Settings → Domains & Routes → Custom domain** 绑一个自己的域名（域名需先接入 Cloudflare，免费）。

---

## 路线 B：Deno Deploy（备选，5 分钟）

`worker.js` 同一份代码可以直接跑，因为两者都用 `export default { fetch }`。

1. <https://dash.deno.com> → 用 GitHub 账号登录 → **New Playground**。
2. 粘贴 `worker.js` 全文 → **Save & Deploy**，拿到 `xxx.deno.dev`。
3. 用法与验证命令同路线 A，把域名换掉即可。

免费额度按请求数 + 流量计，个人下载够用。若控制台改版找不到 Playground，就用 Cloudflare。

---

## 路线 C：GitHub 仓库 + Pages（放转换页和源码）

1. GitHub **New repository** → 名字如 `gh-accel` → 勾 Public → Create。
2. 上传 `index.html`、`worker.js`、`README.md`（网页端 Add file → Upload files 即可，手机也能传）。
3. **Settings → Pages** → Source 选 `Deploy from a branch` → Branch 选 `main` + `/ (root)` → Save。
4. 等 1–2 分钟，访问：

```
https://<你的用户名>.github.io/gh-accel/
```

这就是你的「链接加速下载」页面，手机上可以直接加书签/添加到主屏。

---

## 路线 D：Gitee 镜像仓库（国内 clone 快、Pages 不可用）

Gitee Pages 已经下线，所以 Gitee 只承担**代码镜像 + 国内高速 clone**：

```bash
# 方式一：网页端「新建仓库 → 导入 GitHub 仓库」，填 https://github.com/<你>/gh-accel
# 方式二：命令行整仓镜像
git clone --bare https://github.com/<你>/gh-accel.git
cd gh-accel.git
git push --mirror https://gitee.com/<你>/gh-accel.git
```

之后在国内就用：

```bash
git clone https://gitee.com/<你>/gh-accel.git          # 源码，秒下
# Gitee 的 raw 文件也是直连的：
curl -L https://gitee.com/<你>/gh-accel/raw/main/worker.js
```

想让 GitHub 仓库和 Gitee 长期同步，在 GitHub 仓库里加一个 Action（`.github/workflows/gitee.yml`），push 后自动 `git push --mirror` 到 Gitee；需要把 Gitee 的账号密码（或私人令牌）存到仓库 Secrets 里。

---

## 让自己的仓库也走公益镜像加速

仓库建好后，把链接套上前缀就能加速（`worker.js` 不用改）：

```bash
# 源码包
https://gh-proxy.com/https://github.com/<你>/gh-accel/archive/refs/heads/main.zip
# Release 附件
https://gh-proxy.com/https://github.com/<你>/gh-accel/releases/download/v1/app.apk
# raw 单文件
https://gh-proxy.com/https://raw.githubusercontent.com/<你>/gh-accel/main/worker.js
```

页面里的「自建前缀」一栏填上你的 Worker 地址，自己的线路就会排在第一位。

---

## 2026-12-29 实测可用线路

| 前缀 | 状态 |
| --- | --- |
| `https://gh-proxy.com/` | 200 · 0.88s |
| `https://gh-proxy.org/` | 200 · 0.75s |
| `https://xsadwsd.kdns.fr/` | 200 · 1.00s |
| `https://github.ednovas.xyz/` | 200 · 0.93s |
| `https://ghproxy.imciel.com/` | 200 · 1.01s |
| `https://fastgit.cc/` | 200 · 0.92s |
| `https://tvv.tw/` | 200 · 2.13s |

已失效：`ghfast.top`、`ghproxy.net`、`mirror.ghproxy.com` / `ghproxy.com`（关停）、`hub.gitmirror.com`、`gh.llkk.cc`、`github.moeyy.xyz`、fastgit / cnpmjs 老方案。

---

## 排错

| 现象 | 原因与处理 |
| --- | --- |
| `403 Host ... is not allowed` | 目标不是 GitHub 域名，属正常拦截 |
| `502 回源失败` | Worker 到 GitHub 的链路不通，换地区或绑自定义域名 |
| 下载到几百 KB 就断 | 公益站限流，换前缀，或用自建线路 + `curl -C -` 续传 |
| `port 443: Connection timed out` | `workers.dev` 被污染，绑自定义域名 |
| clone 报 `early EOF` | 大仓库浅克隆：`git clone --depth 1` |
| 私仓 clone 失败 | 设计如此：不代理私仓，避免凭据泄漏 |

**安全**：公益镜像不要传 Token / Cookie，也不要用它登录 GitHub。
