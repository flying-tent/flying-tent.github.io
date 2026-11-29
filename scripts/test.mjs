// ビルド結果の自動チェック(外部パッケージなし)
//
//   node scripts/build.mjs && node scripts/test.mjs
//
// 1. エスケープ・URL 検証の単体テスト
// 2. _site/ の HTML に、XSS につながる書き方や外部読み込みが紛れていないか
// 3. サイト内リンク・画像のリンク切れ

import { readFile, readdir, stat } from "node:fs/promises";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { esc, html, raw, safeUrl } from "./build.mjs";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "_site");
let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failures++; console.error(`FAIL ${name}\n     ${e.message}`); }
};

// --- 1. 単体テスト -----------------------------------------------------------

check("esc はHTMLの特殊文字をすべて置き換える", () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
});
check("html`` は値を自動でエスケープし、raw() だけを素通しする", () => {
  assert.equal(String(html`<p>${"<b>"}</p>`), "<p>&lt;b&gt;</p>");
  assert.equal(String(html`<p>${raw("<b>")}</p>`), "<p><b></p>");
  assert.equal(String(html`<p title="${'" onmouseover="x'}"></p>`), '<p title="&quot; onmouseover=&quot;x"></p>');
});
check("safeUrl は https とサイト内パスだけを通す", () => {
  assert.equal(safeUrl("https://github.com/flying-tent", "t"), "https://github.com/flying-tent");
  assert.equal(safeUrl("/works/", "t"), "/works/");
  for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", " javascript:alert(1)", "data:text/html,x",
    "http://example.com", "//evil.example", "/\\evil.example", "https://user:pass@example.com", "vbscript:x", ""]) {
    assert.throws(() => safeUrl(bad, "t"), undefined, `通ってしまった: ${bad}`);
  }
});

// --- 2 & 3. 生成物のチェック -----------------------------------------------

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}
const exists = async (p) => { try { await stat(p); return true; } catch { return false; } };

const files = await walk(OUT);
const htmlFiles = files.filter((f) => f.endsWith(".html"));

for (const file of htmlFiles) {
  const rel = relative(OUT, file);
  const src = await readFile(file, "utf8");

  check(`${rel}: CSP の meta がある`, () => {
    const m = src.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/);
    assert.ok(m, "CSP の meta がない");
    const csp = m[1].replace(/&#39;/g, "'");
    for (const d of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "object-src 'none'", "base-uri 'self'"]) {
      assert.ok(csp.includes(d), `${d} がない`);
    }
    assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), "unsafe-* が含まれている");
  });
  check(`${rel}: インラインスクリプト・イベント属性・javascript: URL がない`, () => {
    assert.doesNotMatch(src, /<script(?![^>]*\ssrc="\/assets\/js\/)[^>]*>/i, "外部ファイル以外の <script>");
    assert.doesNotMatch(src, /\son[a-z]+\s*=/i, "on* 属性");
    assert.doesNotMatch(src, /javascript:/i);
    assert.doesNotMatch(src, /\sstyle\s*=/i, "style 属性(CSP で無効になる)");
  });
  check(`${rel}: 外部から読み込むリソースがない`, () => {
    const loads = [...src.matchAll(/<(?:script|img|link|iframe|source|video|audio)\b[^>]*\s(?:src|href)="([^"]+)"/gi)]
      .filter((m) => !/rel="(?:canonical|alternate)"/.test(m[0]))
      .map((m) => m[1]);
    const external = loads.filter((u) => !u.startsWith("/"));
    assert.deepEqual(external, []);
  });
  check(`${rel}: 外部リンクは https で rel="noopener noreferrer" つき`, () => {
    for (const m of src.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)) {
      const [tag, href] = m;
      if (href.startsWith("/") || href.startsWith("#")) continue;
      assert.ok(href.startsWith("https://"), `https でないリンク: ${href}`);
      assert.match(tag, /rel="noopener noreferrer"/, `rel がない: ${href}`);
    }
  });
  const internal = [...src.matchAll(/\s(?:href|src)="(\/[^"#?]*)/g)].map((m) => m[1]).filter((u) => !u.startsWith("//"));
  for (const u of new Set(internal)) {
    const target = u.endsWith("/") ? join(OUT, u, "index.html") : join(OUT, u);
    if (!(await exists(target))) { failures++; console.error(`FAIL ${rel}: リンク切れ ${u}`); }
  }
}

if (failures) {
  console.error(`\n${failures} 件の問題が見つかりました`);
  process.exit(1);
}
console.log(`\nすべてのチェックに合格しました(HTML ${htmlFiles.length} ファイル)`);
