/*
 * 学生试读：直接把构建好的 WebP 页面图片拼成可滚动阅读器。
 * 不加载 PDF.js / worker，首屏只下载 HTML、CSS、少量 JS 和第 1 张图。
 */
(function () {
  "use strict";

  var G = window.GZHU;

  var mount = document.getElementById("pdf-pages");
  var viewerStatus = document.getElementById("viewer-status");
  var readerEnd = document.getElementById("reader-end");
  var pageStatus = document.getElementById("page-status");
  var prevBtn = document.getElementById("prev-page");
  var nextBtn = document.getElementById("next-page");
  var progressBar = document.getElementById("progress-bar");

  var pages = [];
  var nav = document.getElementById("preview-nav");
  var bar = document.querySelector(".reader-bar");
  var current = 0;
  var rafPending = false;

  function setCurrent(n) {
    if (n === current) return;
    current = n;
    Array.from(nav.children).forEach(function (button, i) {
      if (i === n - 1) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    pageStatus.textContent = "第 " + n + " / " + pages.length + " 页";
    if (prevBtn) prevBtn.disabled = n <= 1;
    if (nextBtn) nextBtn.disabled = n >= pages.length;
  }

  function updateFromScroll() {
    if (!pages.length) return;
    var mid = window.innerHeight * 0.42;
    var cur = 1;
    for (var i = 0; i < pages.length; i++) {
      if (pages[i].getBoundingClientRect().top <= mid) cur = i + 1;
      else break;
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      cur = pages.length;
    }
    setCurrent(cur);

    if (progressBar) {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
      progressBar.style.width = pct.toFixed(1) + "%";
    }
  }

  function onScroll() {
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(function () {
      rafPending = false;
      updateFromScroll();
    });
  }

  function goTo(n) {
    if (n < 1 || n > pages.length) return;
    var top = window.scrollY + pages[n - 1].getBoundingClientRect().top - bar.offsetHeight - 12;
    window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
    setCurrent(n);
  }

  function buildPages(images) {
    var frag = document.createDocumentFragment();
    images.forEach(function (info, i) {
      var label = info.label || "第 " + (i + 1) + " 页";
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", function () { goTo(i + 1); });
      nav.appendChild(button);
      var el = document.createElement("article");
      el.className = "pdf-page preview-page-item";
      el.setAttribute("data-page", String(i + 1));
      el.setAttribute("aria-label", label);
      el.style.aspectRatio = info.width + " / " + info.height;

      var img = document.createElement("img");
      img.src = "./" + info.file;
      img.alt = "《广州大学计算机复试指导书（2027）》" + label;
      img.width = info.width;
      img.height = info.height;
      img.loading = i === 0 ? "eager" : "lazy";
      img.decoding = "async";
      if (i === 0) img.setAttribute("fetchpriority", "high");

      el.appendChild(img);
      frag.appendChild(el);
      pages.push(el);
    });
    mount.appendChild(frag);
  }

  function bind() {
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        goTo(current - 1);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        goTo(current + 1);
      });
    }
    document.addEventListener("keydown", function (event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(current - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(current + 1);
      }
    });
  }

  async function start() {
    try {
      var data = await G.loadSiteData();
      var images = data.previewImages || [];
      if (!images.length) throw new Error("没有试读页面");

      buildPages(images);
      viewerStatus.hidden = true;
      readerEnd.hidden = false;

      bind();
      current = 0;
      setCurrent(1);
      updateFromScroll();
    } catch (err) {
      console.error(err);
      viewerStatus.hidden = false;
      viewerStatus.classList.add("is-error");
      viewerStatus.textContent = "试读载入失败。请刷新页面重试。";
    }
  }

  start();
})();
