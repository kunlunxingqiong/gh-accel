/**
 * 链接加速 · Cloudflare Workers / Deno Deploy 通用代理
 * ---------------------------------------------------------------
 * 用法：把本文件整个贴进 Worker 编辑器，Save and deploy 即可。
 *   仓库主页   https://你的域名/https://github.com/owner/repo
 *   Release    https://你的域名/https://github.com/owner/repo/releases/download/v1/app.apk
 *   raw 文件   https://你的域名/https://raw.githubusercontent.com/owner/repo/main/a.txt
 *   源码包     https://你的域名/https://github.com/owner/repo/archive/refs/heads/main.zip
 *   git clone  git clone https://你的域名/https://github.com/owner/repo.git
 *   ?q= 写法   https://你的域名/?q=https://github.com/owner/repo
 *
 * 兼容 Workers 新模块语法，也能直接跑在 Deno Deploy（同为 export default { fetch }）。
 * 只允许公开的 GitHub 域名，避免被当成开放代理刷流量。
 */

const ALLOW_HOSTS = new Set([
  "github.com",
  "raw.githubusercontent.com",
  "gist.githubusercontent.com",
  "gist.github.com",
  "codeload.github.com",
  "objects.githubusercontent.com",
  "github-releases.githubusercontent.com",
  "media.githubusercontent.com",
  "api.github.com",
]);

const LANDING = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>链接加速 · 已就绪</title>
<style>body{background:#0b0f14;color:#e8eef6;font:15px/1.8 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;
padding:28px 20px;max-width:720px;margin:auto}code{background:#131a22;border:1px solid #243040;border-radius:6px;
padding:2px 6px;color:#38d39f;font-family:ui-monospace,Menlo,monospace;font-size:13px;word-break:break-all}
h1{font-size:19px}p{color:#8a9bb0;font-size:13px}b{color:#e8eef6}</style>
<h1>链接加速 · 已就绪</h1>
<p>把 GitHub 链接整条拼在域名后面即可：</p>
<p><code>https://本域名/https://github.com/owner/repo/releases/download/v1/app.apk</code></p>
<p><b>clone：</b><code>git clone https://本域名/https://github.com/owner/repo.git</code></p>
<p>仅代理公开资源，请勿用于私仓或携带 Token 的请求。</p></html>`;

function corsHeaders(extra) {
  return Object.assign(
    {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS",
      "access-control-allow-headers": "*",
      "access-control-expose-headers": "*",
      "access-control-max-age": "1728000",
    },
    extra || {}
  );
}

function text(body, status) {
  return new Response(body, {
    status: status || 200,
    headers: corsHeaders({ "content-type": "text/plain;charset=utf-8" }),
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    // 根路径：落地页
    const q = url.searchParams.get("q");
    if (!q && (url.pathname === "/" || url.pathname === "")) {
      return new Response(LANDING, {
        headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" },
      });
    }

    // ?q= 形式 → 301 到前缀形式
    if (q) {
      const dest = url.origin + "/" + q;
      return Response.redirect(dest, 301);
    }

    // 取出目标地址（Cloudflare 会把路径里的 // 折叠成 /，这里补回）
    let path = url.pathname.slice(1);
    path = path.replace(/^(https?):\/+/, "$1://");
    if (!path) return text("缺少目标地址", 400);
    if (!/^https?:\/\//i.test(path)) path = "https://" + path;

    let target;
    try {
      target = new URL(path + url.search);
    } catch (e) {
      return text("目标地址不合法", 400);
    }

    if (!ALLOW_HOSTS.has(target.hostname.toLowerCase())) {
      return text("仅允许 GitHub 相关域名：" + target.hostname, 403);
    }
    if (!/^https?:$/.test(target.protocol)) return text("协议不允许", 403);

    // 组装回源请求头
    const headers = new Headers(request.headers);
    headers.set("Host", target.hostname);
    ["cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor", "cf-worker",
     "cdn-loop", "x-forwarded-for", "x-real-ip"].forEach((h) => headers.delete(h));
    headers.delete("referer");

    let method = request.method;
    let body = null;
    if (method !== "GET" && method !== "HEAD") {
      body = request.body;
    }

    let resp;
    try {
      resp = await fetch(target.toString(), {
        method,
        headers,
        body,
        redirect: "manual",
        // 关键：断点续传 / clone 需要原始 Range 与流式回传
      });
    } catch (e) {
      return text("回源失败：" + e.message, 502);
    }

    // 处理跳转：GitHub 会跳到 release 资产域名，这里接着代理，客户端始终留在本域名
    let hops = 0;
    while (resp.status >= 300 && resp.status < 400 && hops < 3) {
      const loc = resp.headers.get("location");
      if (!loc) break;
      let next;
      try { next = new URL(loc, target); } catch (e) { break; }
      if (!ALLOW_HOSTS.has(next.hostname.toLowerCase())) break;
      target = next;
      try {
        resp = await fetch(next.toString(), { method, headers, redirect: "manual" });
      } catch (e) {
        return text("跳转回源失败：" + e.message, 502);
      }
      hops++;
    }

    // 若是仍在白名单内的 3xx，改写成自己的前缀，避免客户端跑出代理
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get("location");
      if (loc && ALLOW_HOSTS.has(new URL(loc, target).hostname.toLowerCase())) {
        const out = new Headers(corsHeaders());
        out.set("location", url.origin + "/" + new URL(loc, target).toString());
        return new Response(null, { status: resp.status, headers: out });
      }
    }

    const outHeaders = new Headers(resp.headers);
    ["content-security-policy", "content-security-policy-report-only", "x-frame-options",
     "strict-transport-security", "set-cookie"].forEach((h) => outHeaders.delete(h));
    Object.entries(corsHeaders()).forEach(([k, v]) => outHeaders.set(k, v));

    return new Response(resp.body, {
      status: resp.status,
      statusText: resp.statusText,
      headers: outHeaders,
    });
  },
};
