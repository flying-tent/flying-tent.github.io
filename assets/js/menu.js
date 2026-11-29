// スマートフォン用メニューの開閉だけを担当する小さなスクリプト。
// <head> で同期的に読み込み、描画前に .js クラスを付けてメニューを折りたたむ。
// (JS が無効な環境ではメニューは展開されたまま表示される)
// DOM の書き換えは class と aria 属性の切り替えのみで、innerHTML は使わない。
"use strict";

document.documentElement.classList.add("js");

document.addEventListener("DOMContentLoaded", () => {
  const button = document.querySelector(".menu-toggle");
  const nav = document.getElementById("site-nav");
  if (!button || !nav) return;

  const setOpen = (open) => {
    button.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
  };

  button.addEventListener("click", () => {
    setOpen(button.getAttribute("aria-expanded") !== "true");
  });

  // Esc で閉じて、ボタンにフォーカスを戻す
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && button.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      button.focus();
    }
  });

  // メニュー内のリンク(ページ内リンクを含む)を選んだら閉じる
  nav.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("a")) setOpen(false);
  });

  // 画面幅が広がったら状態をリセット
  const wide = window.matchMedia("(min-width: 881px)");
  wide.addEventListener("change", () => setOpen(false));
});
