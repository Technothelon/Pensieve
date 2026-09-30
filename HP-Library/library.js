"use strict";
/* Bookshelf: lists prepared books from books/list.json. */

const shelf = document.getElementById("shelf");
const empty = document.getElementById("empty");

(async function init() {
  // native app bridge: show the import button
  if (window.Bookshelf) {
    const bar = document.getElementById("libbar");
    const btn = document.createElement("button");
    btn.id = "btn-import";
    btn.textContent = "+ Import book";
    btn.addEventListener("click", () => window.Bookshelf.importBook());
    bar.appendChild(btn);
  }

  let books = [];
  try { books = await (await fetch("books/list.json")).json(); }
  catch (e) { /* no library index */ }

  if (!books.length) { empty.hidden = false; return; }

  for (const b of books) {
    const pos = localStorage.getItem(`hp:${b.id}:last-chapter`);
    const a = document.createElement("a");
    a.className = "book" + (pos != null ? " has-pos" : "");
    a.href = `reader.html?book=${encodeURIComponent(b.id)}`;
    const cover = document.createElement("div");
    cover.className = "cover";
    if (b.cover) {
      const img = document.createElement("img");
      img.src = b.cover;
      img.alt = "";
      cover.appendChild(img);
    }
    const t = document.createElement("div");
    t.className = "title";
    t.textContent = b.title;
    const au = document.createElement("div");
    au.className = "author";
    au.textContent = b.author;
    a.append(cover, t, au);
    if (pos != null) {
      const p = document.createElement("div");
      p.className = "pos";
      p.textContent = "continue reading";
      a.appendChild(p);
    }
    shelf.appendChild(a);
  }
})();
