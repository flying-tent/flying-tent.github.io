// Flying Tent Atelier — 静的サイトのビルドスクリプト
//
// data/*.json の内容から HTML を生成して _site/ に書き出します。
// 外部パッケージは使いません(Node.js 標準機能のみ)。
//
//   node scripts/build.mjs        … _site/ を作る
//
// 安全のための決まりごと:
//   - JSON の文字列は必ず esc() でエスケープしてから HTML に入れる
//     (html`` テンプレートが自動でエスケープします。raw() で包んだものだけが素通り)
//   - URL は safeUrl() で検証する(https: か、サイト内の "/" 始まりのパスのみ許可)
//   - 検証に失敗したらビルドを止める(壊れた/危険なデータを公開しないため)

import { readFile, writeFile, mkdir, rm, cp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "_site");

// ---------------------------------------------------------------------------
// エスケープと URL 検証

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Raw(String(s));

// 値を HTML に埋め込む。Raw 以外はすべてエスケープ、配列は連結
const embed = (v) => {
  if (v === null || v === undefined || v === false) return "";
  if (Array.isArray(v)) return v.map(embed).join("");
  if (v instanceof Raw) return v.s;
  return esc(v);
};

export const html = (strings, ...values) =>
  raw(strings.reduce((acc, s, i) => acc + s + (i < values.length ? embed(values[i]) : ""), ""));

export function safeUrl(u, where) {
  if (typeof u !== "string" || u.length === 0) throw new Error(`${where}: URL が空です`);
  // サイト内パス("/" 始まり、"//" や "/\" は別ホストになり得るので不可)
  if (u.startsWith("/") && !u.startsWith("//") && !u.startsWith("/\\")) return u;
  let parsed;
  try { parsed = new URL(u); } catch { throw new Error(`${where}: URL として読めません: ${u}`); }
  if (parsed.protocol !== "https:") throw new Error(`${where}: https 以外の URL は使えません: ${u}`);
  if (parsed.username || parsed.password) throw new Error(`${where}: 認証情報つき URL は使えません`);
  return parsed.href;
}

const isExternal = (u) => /^https:/.test(u);

// ---------------------------------------------------------------------------
// データの読み込みと検証

const STATUSES = {
  released: { label: "Released", section: "selected" },
  "in-development": { label: "In Development", section: "workshop" },
  paused: { label: "Paused", section: "workshop" },
};

const readJson = async (name) => JSON.parse(await readFile(join(ROOT, "data", name), "utf8"));

const str = (v, where, { optional = false } = {}) => {
  if (v === undefined || v === null) {
    if (optional) return undefined;
    throw new Error(`${where} がありません`);
  }
  if (typeof v !== "string" || !v.trim()) throw new Error(`${where} は空でない文字列にしてください`);
  return v;
};
const strList = (v, where) => {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Error(`${where} は配列にしてください`);
  return v.map((x, i) => str(x, `${where}[${i}]`));
};
const slugOf = (v, where) => {
  str(v, where);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)) throw new Error(`${where} は半角英小文字・数字・ハイフンのみです: ${v}`);
  return v;
};

function validateSite(s) {
  str(s.name, "site.name"); str(s.url, "site.url"); str(s.description, "site.description");
  safeUrl(s.url, "site.url");
  s.links ||= {};
  for (const k of Object.keys(s.links)) if (s.links[k] !== null) s.links[k] = safeUrl(s.links[k], `site.links.${k}`);
  return s;
}

function validateWorks(list) {
  if (!Array.isArray(list)) throw new Error("works.json は配列にしてください");
  const seen = new Set();
  return list.map((w, i) => {
    const at = `works[${i}]`;
    const slug = slugOf(w.slug, `${at}.slug`);
    if (seen.has(slug)) throw new Error(`${at}.slug が重複しています: ${slug}`);
    seen.add(slug);
    if (!STATUSES[w.status]) throw new Error(`${at}.status は ${Object.keys(STATUSES).join(" / ")} のどれかです`);
    const links = {};
    for (const [k, v] of Object.entries(w.links || {})) links[k] = safeUrl(v, `${at}.links.${k}`);
    return {
      slug,
      status: w.status,
      title: str(w.title, `${at}.title`),
      category: str(w.category, `${at}.category`, { optional: true }),
      summary: str(w.summary, `${at}.summary`),
      description: strList(w.description, `${at}.description`),
      cover: w.cover ? safeUrl(w.cover, `${at}.cover`) : undefined,
      coverAlt: str(w.coverAlt, `${at}.coverAlt`, { optional: true }) ?? "",
      links,
      tags: strList(w.tags, `${at}.tags`),
    };
  });
}

function validateJournal(list) {
  if (!Array.isArray(list)) throw new Error("journal.json は配列にしてください");
  const seen = new Set();
  return list
    .map((p, i) => {
      const at = `journal[${i}]`;
      const slug = slugOf(p.slug, `${at}.slug`);
      if (seen.has(slug)) throw new Error(`${at}.slug が重複しています: ${slug}`);
      seen.add(slug);
      const date = str(p.date, `${at}.date`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Error(`${at}.date は YYYY-MM-DD です`);
      return {
        slug, date,
        title: str(p.title, `${at}.title`),
        summary: str(p.summary, `${at}.summary`),
        body: strList(p.body, `${at}.body`),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

// ---------------------------------------------------------------------------
// 部品(アイコン・ロゴ)

const icon = {
  arrow: raw('<svg class="icon icon-arrow" viewBox="0 0 20 12" width="20" height="12" aria-hidden="true" focusable="false"><path d="M0 6h18M13 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'),
  github: raw('<svg class="icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>'),
  x: raw('<svg class="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.18h1.7L7.4 4.73H5.58l11.09 14.45Z"/></svg>'),
  rss: raw('<svg class="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 4.5v3a12.5 12.5 0 0 1 12.5 12.5h3A15.5 15.5 0 0 0 4 4.5Zm0 6v3a6.5 6.5 0 0 1 6.5 6.5h3A9.5 9.5 0 0 0 4 10.5ZM6.25 15.5a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5Z"/></svg>'),
  sparkle: raw('<svg class="sparkle" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 0c.6 6.2 5.8 11.4 12 12-6.2.6-11.4 5.8-12 12-.6-6.2-5.8-11.4-12-12C6.2 11.4 11.4 6.2 12 0Z"/></svg>'),
};

const logoMark = raw('<svg class="logo-mark" viewBox="0 0 64 40" width="64" height="40" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d="M31 7 3 38h56Z M23 38l8-12 8 12Z"/><path d="M31 7 27 2M31 7l4-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><path class="logo-star" d="M56 0c.3 3 2.7 5.4 5.7 5.7-3 .3-5.4 2.7-5.7 5.7-.3-3-2.7-5.4-5.7-5.7C53.3 5.4 55.7 3 56 0Z"/></svg>');

// ---------------------------------------------------------------------------
// レイアウト

const NAV = [
  { label: "Atelier", href: "/", key: "home" },
  { label: "Creations", href: "/works/", key: "works" },
  { label: "Workshop", href: "/#workshop", key: "workshop" },
  { label: "Journal", href: "/journal/", key: "journal" },
  { label: "About", href: "/#about", key: "about" },
];

// CSP(meta タグで設定できる範囲)。frame-ancestors などは meta では効かないため含めない。
// 詳しくは SECURITY.md を参照。
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'none'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

const extAttrs = (u) => (isExternal(u) ? raw(' rel="noopener noreferrer"') : "");

function layout(ctx, { path, title, description, current, body, ogType = "website" }) {
  const { site, hasFeed } = ctx;
  const pageTitle = title ? `${title} | ${site.name}` : `${site.name} — ${site.tagline}`;
  const canonical = new URL(path, site.url).href;
  const desc = description || site.description;
  const ogImage = new URL("/og-image.png", site.url).href;
  const gh = site.links.github;
  const xUrl = site.links.x;

  return html`<!doctype html>
<html lang="${site.lang || "ja"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${pageTitle}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${canonical}">
<meta name="theme-color" content="#f7f1e8">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${site.name}">
<meta property="og:title" content="${pageTitle}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${site.name} のロゴと「${site.tagline}」の文字">
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/jost-latin.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="/assets/css/style.css">
${hasFeed ? html`<link rel="alternate" type="application/atom+xml" title="${site.name} Journal" href="/feed.xml">` : ""}
<script src="/assets/js/menu.js"></script>
</head>
<body>
<a class="skip-link" href="#main">本文へ移動</a>
<header class="site-header">
  <div class="site-header__inner">
    <a class="logo" href="/" aria-label="${site.name} ホーム">${logoMark}<span class="logo-type">Flying Tent<br>Atelier</span></a>
    <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">
      <span class="menu-toggle__bars" aria-hidden="true"></span><span class="visually-hidden">メニュー</span>
    </button>
    <nav class="site-nav" id="site-nav" aria-label="メインメニュー">
      <ul>
        ${NAV.map((n) => html`<li><a href="${n.href}"${current === n.key ? raw(' aria-current="page"') : ""}>${n.label}</a></li>`)}
        ${gh ? html`<li class="site-nav__icon"><a href="${gh}"${extAttrs(gh)} aria-label="GitHub(flying-tent)">${icon.github}<span class="site-nav__icon-text">GitHub</span></a></li>` : ""}
      </ul>
    </nav>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="site-footer__inner">
    <a class="logo logo--small" href="/" aria-label="${site.name} ホーム">${logoMark}<span class="logo-type">Flying Tent Atelier</span></a>
    <p class="site-footer__note">${site.footerNote}</p>
    <ul class="site-footer__links" aria-label="外部リンク">
      ${gh ? html`<li><a href="${gh}"${extAttrs(gh)} aria-label="GitHub">${icon.github}</a></li>` : ""}
      ${xUrl ? html`<li><a href="${xUrl}"${extAttrs(xUrl)} aria-label="X(${site.nameJa})">${icon.x}</a></li>` : ""}
      ${hasFeed ? html`<li><a href="/feed.xml" aria-label="Journal の RSS フィード">${icon.rss}</a></li>` : ""}
    </ul>
  </div>
</footer>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// ページの部品

const statusChip = (w) =>
  html`<span class="status status--${w.status}"><span class="status__dot" aria-hidden="true"></span>${STATUSES[w.status].label}</span>`;

const cover = (w, cls, { sizes } = {}) =>
  w.cover ? html`<img class="${cls}" src="${w.cover}" alt="${w.coverAlt}" width="640" height="400" loading="lazy" decoding="async">` : "";

function workCard(w) {
  return html`<article class="work-card">
  ${cover(w, "work-card__cover")}
  <div class="work-card__body">
    ${w.category ? html`<p class="pill">${w.category}</p>` : ""}
    <h3 class="work-card__title">${w.title}</h3>
    <p class="work-card__summary">${w.summary}</p>
    <p class="work-card__actions">
      ${w.links.site ? html`<a class="text-link" href="${w.links.site}"${extAttrs(w.links.site)}>サイトを開く<span class="visually-hidden">(${w.title})</span></a>` : ""}
      <a class="text-link text-link--arrow" href="/works/${w.slug}/">詳しく見る<span class="visually-hidden">(${w.title})</span>${icon.arrow}</a>
    </p>
  </div>
</article>`;
}

function workshopItem(w) {
  return html`<li class="workshop-item">
  ${cover(w, "workshop-item__cover")}
  <div>
    <h3 class="workshop-item__title"><a href="/works/${w.slug}/">${w.title}</a></h3>
    ${statusChip(w)}
    <p class="workshop-item__summary">${w.summary}</p>
  </div>
</li>`;
}

const sectionHead = (id, label, extra = "") =>
  html`<div class="section-head"><h2 class="section-label" id="${id}">${label}</h2><span class="section-head__rule" aria-hidden="true"></span>${extra}</div>`;

// ---------------------------------------------------------------------------
// 各ページ

function homePage(ctx) {
  const { site, works } = ctx;
  const selected = works.filter((w) => STATUSES[w.status].section === "selected");
  const workshop = works.filter((w) => STATUSES[w.status].section === "workshop");

  const body = html`
<section class="hero" aria-labelledby="hero-title">
  <div class="hero__art">
    <img src="/assets/img/hero.svg" alt="" width="960" height="600" fetchpriority="high">
  </div>
  <div class="hero__text">
    <h1 class="hero__title" id="hero-title"><span class="hero__line">Curiosity into</span> <span class="hero__line hero__line--accent">Creation.</span></h1>
    <p class="hero__ja">${site.taglineJa}</p>
    <p class="hero__cta"><a class="line-link" href="#works-title">Explore our creations${icon.arrow}</a></p>
  </div>
</section>

<section class="section works" aria-labelledby="works-title">
  ${sectionHead("works-title", "Selected Works", html`<a class="text-link text-link--arrow section-head__more" href="/works/">View all${icon.arrow}</a>`)}
  ${selected.length
    ? html`<div class="work-grid${selected.length === 1 ? raw(" work-grid--single") : ""}">${selected.map(workCard)}</div>`
    : html`<p class="empty">公開中の作品はまだありません。</p>`}
</section>

<div class="section panels">
  <section class="panel panel--workshop" id="workshop" aria-labelledby="workshop-title">
    <div class="panel__text">
      <p class="panel__kicker"><span class="section-label">In the Workshop</span><span class="status status--in-development"><span class="status__dot" aria-hidden="true"></span>Now in Progress</span></p>
      <h2 class="panel__title" id="workshop-title">新しいアイデアを、カタチに。</h2>
      <p>今、こんなものを作っています。ちょっとだけお見せします。</p>
      ${workshop.length ? html`<ul class="workshop-list">${workshop.map(workshopItem)}</ul>` : html`<p class="empty">いま制作中のものはありません。</p>`}
    </div>
    <img class="panel__art" src="/assets/img/workshop.svg" alt="" width="420" height="260" loading="lazy">
  </section>

  <section class="panel panel--about" id="about" aria-labelledby="about-title">
    <div class="panel__text">
      <p class="panel__kicker"><span class="section-label">About the Atelier</span></p>
      <h2 class="panel__title" id="about-title">${site.name} について</h2>
      <p>${site.about}</p>
    </div>
    <img class="panel__art panel__art--tent" src="/assets/img/tent-line.svg" alt="" width="200" height="140" loading="lazy">
  </section>
</div>
`;
  return layout(ctx, { path: "/", current: "home", body });
}

function worksPage(ctx) {
  const { works } = ctx;
  const selected = works.filter((w) => STATUSES[w.status].section === "selected");
  const workshop = works.filter((w) => STATUSES[w.status].section === "workshop");
  const body = html`
<div class="page-intro">
  <h1 class="page-title">Creations</h1>
  <p>てんとのアトリエで作ったもの、いま作っているものの一覧です。</p>
</div>
<section class="section" aria-labelledby="released-title">
  ${sectionHead("released-title", "Selected Works")}
  ${selected.length ? html`<div class="work-grid${selected.length === 1 ? raw(" work-grid--single") : ""}">${selected.map(workCard)}</div>` : html`<p class="empty">公開中の作品はまだありません。</p>`}
</section>
<section class="section" id="workshop" aria-labelledby="workshop-list-title">
  ${sectionHead("workshop-list-title", "In the Workshop")}
  ${workshop.length ? html`<ul class="workshop-list workshop-list--page">${workshop.map(workshopItem)}</ul>` : html`<p class="empty">いま制作中のものはありません。</p>`}
</section>
`;
  return layout(ctx, { path: "/works/", title: "Creations", description: "Flying Tent Atelier の作品と、制作中のプロジェクトの一覧です。", current: "works", body });
}

function workPage(ctx, w) {
  const { site } = ctx;
  const body = html`
<article class="detail">
  <nav class="breadcrumb" aria-label="パンくずリスト"><ol><li><a href="/works/">Creations</a></li><li aria-current="page">${w.title}</li></ol></nav>
  <header class="detail__head">
    <p class="detail__meta">${w.category ? html`<span class="pill">${w.category}</span>` : ""}${statusChip(w)}</p>
    <h1 class="detail__title">${w.title}</h1>
    <p class="detail__lead">${w.summary}</p>
  </header>
  ${w.cover ? html`<img class="detail__cover" src="${w.cover}" alt="${w.coverAlt}" width="640" height="400">` : ""}
  <div class="detail__body">
    ${w.description.map((p) => html`<p>${p}</p>`)}
    ${w.tags.length ? html`<ul class="tags" aria-label="使っている技術・キーワード">${w.tags.map((t) => html`<li>${t}</li>`)}</ul>` : ""}
    <ul class="detail__links">
      ${w.links.site ? html`<li><a class="button" href="${w.links.site}"${extAttrs(w.links.site)}>サイトを開く</a></li>` : ""}
      ${w.links.repository ? html`<li><a class="button button--ghost" href="${w.links.repository}"${extAttrs(w.links.repository)}>${icon.github}GitHub でソースを見る</a></li>` : ""}
    </ul>
  </div>
  <p class="detail__back"><a class="text-link" href="/works/">作品一覧へ戻る</a></p>
</article>
`;
  return layout(ctx, { path: `/works/${w.slug}/`, title: w.title, description: `${w.summary}(${site.name})`, current: "works", body, ogType: "article" });
}

const fmtDate = (d) => {
  const [y, m, day] = d.split("-").map(Number);
  return `${y}年${m}月${day}日`;
};

function journalPage(ctx) {
  const { journal } = ctx;
  const body = html`
<div class="page-intro">
  <h1 class="page-title">Journal</h1>
  <p>制作の記録や、作りながら考えたことを書いていきます。</p>
</div>
<section class="section" aria-label="記事一覧">
  ${journal.length
    ? html`<ul class="journal-list">${journal.map((p) => html`<li><time datetime="${p.date}">${fmtDate(p.date)}</time><h2><a href="/journal/${p.slug}/">${p.title}</a></h2><p>${p.summary}</p></li>`)}</ul>`
    : html`<p class="empty">最初の記事を準備しています。公開したらここに並びます。</p>`}
</section>
`;
  return layout(ctx, { path: "/journal/", title: "Journal", description: "Flying Tent Atelier の制作記録です。", current: "journal", body });
}

function postPage(ctx, p) {
  const body = html`
<article class="detail">
  <nav class="breadcrumb" aria-label="パンくずリスト"><ol><li><a href="/journal/">Journal</a></li><li aria-current="page">${p.title}</li></ol></nav>
  <header class="detail__head">
    <p class="detail__meta"><time datetime="${p.date}">${fmtDate(p.date)}</time></p>
    <h1 class="detail__title">${p.title}</h1>
  </header>
  <div class="detail__body">${p.body.map((t) => html`<p>${t}</p>`)}</div>
  <p class="detail__back"><a class="text-link" href="/journal/">Journal へ戻る</a></p>
</article>
`;
  return layout(ctx, { path: `/journal/${p.slug}/`, title: p.title, description: p.summary, current: "journal", body, ogType: "article" });
}

function notFoundPage(ctx) {
  const body = html`
<div class="page-intro page-intro--center">
  <h1 class="page-title">Page not found</h1>
  <p>お探しのページは見つかりませんでした。URL が変わったか、削除された可能性があります。</p>
  <p><a class="line-link" href="/">トップページへ戻る${icon.arrow}</a></p>
</div>
`;
  return layout(ctx, { path: "/404.html", title: "ページが見つかりません", current: "", body });
}

// ---------------------------------------------------------------------------
// sitemap / robots / feed

const xmlEsc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

function sitemap(site, paths) {
  const urls = paths.map((p) => `  <url><loc>${xmlEsc(new URL(p, site.url).href)}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function atomFeed(site, posts) {
  const base = site.url.replace(/\/$/, "");
  const updated = posts.length ? `${posts[0].date}T00:00:00+09:00` : new Date().toISOString();
  const entries = posts.map((p) => `  <entry>
    <title>${xmlEsc(p.title)}</title>
    <link href="${xmlEsc(`${base}/journal/${p.slug}/`)}"/>
    <id>${xmlEsc(`${base}/journal/${p.slug}/`)}</id>
    <updated>${p.date}T00:00:00+09:00</updated>
    <summary>${xmlEsc(p.summary)}</summary>
  </entry>`).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${xmlEsc(site.name)} Journal</title>
  <link href="${xmlEsc(`${base}/journal/`)}"/>
  <link rel="self" href="${xmlEsc(`${base}/feed.xml`)}"/>
  <id>${xmlEsc(`${base}/journal/`)}</id>
  <updated>${updated}</updated>
  <author><name>${xmlEsc(site.name)}</name></author>
${entries}
</feed>
`;
}

// ---------------------------------------------------------------------------
// 書き出し

async function write(rel, content) {
  const file = join(OUT, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, String(content));
}

async function main() {
  const site = validateSite(await readJson("site.json"));
  const works = validateWorks(await readJson("works.json"));
  const journal = validateJournal(await readJson("journal.json"));
  const ctx = { site, works, journal, hasFeed: journal.length > 0 };

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const pages = [];
  const page = async (path, content) => {
    pages.push(path);
    await write(path.endsWith("/") ? `${path}index.html` : path, content);
  };

  await page("/", homePage(ctx));
  await page("/works/", worksPage(ctx));
  for (const w of works) await page(`/works/${w.slug}/`, workPage(ctx, w));
  await page("/journal/", journalPage(ctx));
  for (const p of journal) await page(`/journal/${p.slug}/`, postPage(ctx, p));

  await write("404.html", notFoundPage(ctx));
  await write("sitemap.xml", sitemap(site, pages));
  await write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${new URL("/sitemap.xml", site.url).href}\n`);
  if (ctx.hasFeed) await write("feed.xml", atomFeed(site, journal));
  // GitHub Pages で Jekyll の処理を通さない
  await write(".nojekyll", "");

  await cp(join(ROOT, "assets"), join(OUT, "assets"), { recursive: true });
  for (const f of ["favicon.svg", "favicon.ico", "apple-touch-icon.png", "og-image.png"]) {
    await cp(join(ROOT, "static", f), join(OUT, f));
  }
  console.log(`built ${pages.length} pages → _site/`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`ビルドを中止しました: ${e.message}`);
    process.exit(1);
  });
}
