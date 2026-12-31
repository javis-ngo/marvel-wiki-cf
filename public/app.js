"use strict";
// ===== Cấu hình =====
// true : gọi qua proxy /api (Cloudflare Pages Function) -> có cache edge, không lo CORS
// false: gọi thẳng Fandom từ trình duyệt với origin=* (dùng khi chạy file tĩnh không có Function)
const USE_PROXY = false;
const DIRECT_API = "https://marvel.fandom.com/api.php";
const WIKI_BASE = "https://marvel.fandom.com/wiki/";

const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n || 0).toLocaleString("vi-VN");
const toSlug = (t) => encodeURIComponent(String(t).replace(/ /g, "_"));
const fromSlug = (s) => decodeURIComponent(s).replace(/_/g, " ");

// ===== Gọi API =====
async function api(params) {
  const url = new URL(USE_PROXY ? "/api" : DIRECT_API, location.origin);
  const p = { ...params, format: "json" };
  if (params.action !== "opensearch") p.formatversion = "2";
  if (!USE_PROXY) p.origin = "*";
  for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  if (j && j.error) throw new Error(j.error.info || j.error.code);
  return j;
}

function loading(msg = "Đang tải...") { app.innerHTML = `<div class="loading">${esc(msg)}</div>`; }
function showError(e) { app.innerHTML = `<div class="error">Lỗi: ${esc(e.message || e)}</div>`; }

// ===== Trang chủ =====
async function renderHome() {
  loading();
  const [site, cats] = await Promise.all([
    api({ action: "query", meta: "siteinfo", siprop: "general|statistics" }),
    api({ action: "query", prop: "categoryinfo",
          titles: "Category:Characters|Category:Comics|Category:Teams|Category:Locations" }),
  ]);
  const s = site.query.statistics;
  const catCount = Object.fromEntries((cats.query.pages || []).map((p) =>
    [p.title.replace("Category:", ""), p.categoryinfo ? p.categoryinfo.pages : 0]));
  const stat = (n, label) => `<div class="stat"><b>${fmt(n)}</b><span>${label}</span></div>`;
  const card = (cat, desc) =>
    `<a class="card" href="#/category/${toSlug(cat)}"><b>${esc(cat)}</b><br><small>${fmt(catCount[cat])} ${esc(desc)}</small></a>`;
  document.title = "Marvel Wiki Viewer";
  app.innerHTML = `
    <h1>${esc(site.query.general.sitename)}</h1>
    <p>Trang xem nhanh dữ liệu Marvel Database qua MediaWiki API.</p>
    <div class="stats">
      ${stat(s.articles, "bài viết")}
      ${stat(catCount.Characters, "nhân vật")}
      ${stat(catCount.Comics, "comics")}
      ${stat(s.images, "file đã upload")}
    </div>
    <h2>Khám phá</h2>
    <div class="cards">
      ${card("Characters", "trang")}${card("Comics", "trang")}
      ${card("Teams", "trang")}${card("Locations", "trang")}
    </div>
    <a class="btn" href="#/random">Bài ngẫu nhiên</a>`;
}

// ===== Tìm kiếm =====
function snippetHtml(snippet) {
  const marked = String(snippet || "")
    .replace(/<span class="searchmatch">(.*?)<\/span>/g, "\u0001$1\u0002")
    .replace(/<[^>]+>/g, "");
  return esc(marked).replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>");
}

async function renderSearch(q, offset = 0) {
  if (!q) return renderHome();
  loading(`Đang tìm "${q}"...`);
  const j = await api({ action: "query", list: "search", srsearch: q, srnamespace: 0,
                        srlimit: 20, sroffset: offset, srprop: "snippet|size|wordcount" });
  const items = j.query.search;
  const total = j.query.searchinfo ? j.query.searchinfo.totalhits : items.length;
  document.title = `Tìm: ${q}`;
  app.innerHTML = `
    <h1>Kết quả cho "${esc(q)}"</h1>
    <p class="meta">${fmt(total)} kết quả</p>
    <ul class="results">${items.map((it) => `
      <li><a href="#/wiki/${toSlug(it.title)}"><b>${esc(it.title)}</b></a>
        <div>${snippetHtml(it.snippet)}...</div>
        <div class="meta">${fmt(it.wordcount)} từ</div></li>`).join("") || "<li>Không có kết quả.</li>"}
    </ul>
    ${j.continue ? `<a class="btn" href="#/search?q=${encodeURIComponent(q)}&offset=${j.continue.sroffset}">Trang sau</a>` : ""}`;
}

// ===== Bài viết =====
function sanitizeAndRewrite(html) {
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, "text/html");
  const root = doc.getElementById("root");
  root.querySelectorAll("script,style,iframe,object,embed,form,link,meta,noscript,input,button")
      .forEach((el) => el.remove());
  root.querySelectorAll("*").forEach((el) => {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith("on") || ((n === "href" || n === "src") && /^\s*javascript:/i.test(a.value))) {
        el.removeAttribute(a.name);
      }
    }
  });
  // Fandom lazy-load: ảnh thật nằm ở data-src
  root.querySelectorAll("img").forEach((img) => {
    const real = img.getAttribute("data-src");
    if (real) img.setAttribute("src", real);
    img.removeAttribute("srcset");
    img.setAttribute("loading", "lazy");
    img.setAttribute("referrerpolicy", "no-referrer");
  });
  // Đổi link nội bộ sang router của trang này
  root.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href");
    const m = href.match(/^(?:https?:\/\/marvel\.fandom\.com)?\/wiki\/([^?#]+)(#.*)?$/);
    if (m) {
      const title = fromSlug(m[1]);
      if (/^Category:/i.test(title)) a.setAttribute("href", `#/category/${toSlug(title.slice(9))}`);
      else if (/^(File|Image|Special|Template|User|Talk|Marvel Database):/i.test(title)) {
        a.setAttribute("href", WIKI_BASE + m[1]); a.target = "_blank"; a.rel = "noopener";
      } else a.setAttribute("href", `#/wiki/${toSlug(title)}`);
    } else if (/^https?:/i.test(href)) {
      a.target = "_blank"; a.rel = "noopener noreferrer";
    } else if (href.startsWith("#")) {
      a.removeAttribute("href"); // anchor TOC: bỏ để không phá router
    }
  });
  return root.innerHTML;
}

async function renderArticle(title) {
  loading(`Đang tải "${title}"...`);
  const j = await api({ action: "parse", page: title, prop: "text|displaytitle|categories",
                        redirects: "1", disableeditsection: "1", disablelimitreport: "1" });
  const p = j.parse;
  document.title = p.title;
  const cats = (p.categories || []).filter((c) => !c.hidden);
  app.innerHTML = `
    <div class="article-head">
      <h1>${esc(p.title)}</h1>
      <a class="src" href="${WIKI_BASE + toSlug(p.title)}" target="_blank" rel="noopener">Xem trên Fandom ↗</a>
    </div>
    <article class="wiki">${sanitizeAndRewrite(p.text)}</article>
    ${cats.length ? `<div class="tags"><b>Danh mục:</b> ${cats.map((c) =>
      `<a href="#/category/${toSlug(c.category)}">${esc(fromSlug(c.category))}</a>`).join("")}</div>` : ""}`;
  window.scrollTo(0, 0);
}

// ===== Danh mục =====
async function renderCategory(cat, cont) {
  loading(`Đang tải danh mục "${cat}"...`);
  const params = { action: "query", list: "categorymembers", cmtitle: `Category:${cat}`,
                   cmlimit: 100, cmtype: "page|subcat", cmprop: "title|type" };
  if (cont) params.cmcontinue = cont;
  const j = await api(params);
  const members = j.query.categorymembers;
  const subcats = members.filter((m) => m.type === "subcat");
  const pages = members.filter((m) => m.type === "page");
  document.title = `Danh mục: ${cat}`;
  app.innerHTML = `
    <h1>Danh mục: ${esc(cat)}</h1>
    ${subcats.length ? `<h3>Danh mục con</h3><ul class="cols">${subcats.map((m) =>
      `<li><a href="#/category/${toSlug(m.title.replace(/^Category:/, ""))}">${esc(m.title.replace(/^Category:/, ""))}</a></li>`).join("")}</ul>` : ""}
    <h3>Trang</h3>
    <ul class="cols">${pages.map((m) => `<li><a href="#/wiki/${toSlug(m.title)}">${esc(m.title)}</a></li>`).join("") || "<li>Trống</li>"}</ul>
    ${j.continue ? `<a class="btn" href="#/category/${toSlug(cat)}?cont=${encodeURIComponent(j.continue.cmcontinue)}">Trang tiếp →</a>` : ""}`;
}

// ===== Ngẫu nhiên =====
async function goRandom() {
  loading("Đang chọn bài ngẫu nhiên...");
  const j = await api({ action: "query", list: "random", rnnamespace: 0, rnlimit: 1 });
  location.replace(`#/wiki/${toSlug(j.query.random[0].title)}`);
}

// ===== Router =====
async function router() {
  const hash = location.hash.slice(1) || "/";
  const [path, qs] = hash.split("?");
  const q = new URLSearchParams(qs || "");
  try {
    if (path === "/" ) return await renderHome();
    if (path === "/search") return await renderSearch(q.get("q") || "", Number(q.get("offset")) || 0);
    if (path === "/random") return await goRandom();
    if (path.startsWith("/wiki/")) return await renderArticle(fromSlug(path.slice(6)));
    if (path.startsWith("/category/")) return await renderCategory(fromSlug(path.slice(10)), q.get("cont"));
    app.innerHTML = `<div class="error">Không tìm thấy trang.</div>`;
  } catch (e) { showError(e); }
}

// ===== Tìm kiếm + gợi ý =====
const form = document.getElementById("search-form");
const input = document.getElementById("q");
const datalist = document.getElementById("suggest");
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = input.value.trim();
  if (v) location.hash = `#/search?q=${encodeURIComponent(v)}`;
});
let timer;
input.addEventListener("input", () => {
  clearTimeout(timer);
  const v = input.value.trim();
  if (v.length < 2) return;
  timer = setTimeout(async () => {
    try {
      const [, titles] = await api({ action: "opensearch", search: v, limit: 8, namespace: 0 });
      datalist.innerHTML = titles.map((t) => `<option value="${esc(t)}">`).join("");
    } catch { /* bỏ qua lỗi gợi ý */ }
  }, 300);
});

window.addEventListener("hashchange", router);
router();
