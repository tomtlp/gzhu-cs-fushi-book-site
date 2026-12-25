/*
 * 轻量 PDF 阅读器：逐页 canvas 渲染，按需懒加载。
 * 学生试读和管理员完整版共用。文件只在浏览器里读，不做上传。
 */
(function () {
  "use strict";

  var G = (window.GZHU = window.GZHU || {});
  var CONFIG = window.GZHU_CONFIG || {};
  var PDF_CONFIG = CONFIG.pdf || {};

  if (!window.pdfjsLib) {
    throw new Error("PDF.js 没有加载。");
  }
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    PDF_CONFIG.workerSrc || "./assets/pdfjs/pdf.worker.min.js";

  // PDF.js 会把相对的 cMapUrl 当成相对「PDF 文件所在目录」来拼；
  // 这里统一转成绝对地址，避免路径被重复拼一次。
  function absoluteUrl(path) {
    try {
      return new URL(path, window.location.href).href;
    } catch (e) {
      return path;
    }
  }

  /**
   * @param {object} options
   *   mount, statusEl, pageStatusEl, progressEl, prevBtn, nextBtn,
   *   onReady(numPages), onPage(pageNumber)
   */
  function GzhuViewer(options) {
    var opts = options || {};
    this.opts = opts;
    this.mount = opts.mount;
    this.statusEl = opts.statusEl || null;
    this.pageStatusEl = opts.pageStatusEl || null;
    this.progressEl = opts.progressEl || null;
    this.prevBtn = opts.prevBtn || null;
    this.nextBtn = opts.nextBtn || null;

    this.pdf = null;
    this.numPages = 0;
    this.current = 0;
    this.items = [];
    this._chain = Promise.resolve();
    this._bound = false;
    this._rafPending = false;

    this._scrollHandler = this._onScroll.bind(this);
    this._resizeHandler = G.debounce(this._handleResize.bind(this), 220);
    this._keyHandler = this._handleKeys.bind(this);
  }

  GzhuViewer.prototype.open = async function (source) {
    var params = {
      cMapUrl: absoluteUrl(PDF_CONFIG.cMapUrl || "./assets/pdfjs/cmaps/"),
      cMapPacked: true,
      standardFontDataUrl: absoluteUrl(
        PDF_CONFIG.standardFontDataUrl || "./assets/pdfjs/standard_fonts/"
      ),
      // GitHub Pages 的 Range 请求会让 PDF.js 在部分环境下渲染卡住；
      // 体积很小（约 300 KB），直接整份读入更稳。
      disableRange: true,
      disableStream: true,
      useSystemFonts: true
    };

    if (source instanceof Uint8Array) {
      params.data = source;
    } else {
      params.url = source;
    }

    this.pdf = await window.pdfjsLib.getDocument(params).promise;
    this.numPages = this.pdf.numPages;

    this.mount.innerHTML = "";
    this.items = new Array(this.numPages + 1);

    for (var i = 1; i <= this.numPages; i++) {
      var page = await this.pdf.getPage(i);
      var base = page.getViewport({ scale: 1 });

      var el = document.createElement("article");
      el.className = "pdf-page";
      el.setAttribute("data-page", String(i));
      el.setAttribute("aria-label", "第 " + i + " 页");
      el.style.aspectRatio = base.width + " / " + base.height;

      var loading = document.createElement("div");
      loading.className = "page-loading";
      loading.textContent = "载入第 " + i + " 页…";
      el.appendChild(loading);

      this.mount.appendChild(el);
      this.items[i] = {
        page: page,
        base: base,
        el: el,
        canvas: null,
        rendered: false,
        rendering: false
      };
    }

    this._bindOnce();
    this._observePages();
    this._setCurrent(1);
    if (this.statusEl) this.statusEl.hidden = true;

    // IntersectionObserver 会负责懒加载；同时先排第 1 页，避免首屏空白。
    this._queue(1);

    if (typeof this.opts.onReady === "function") {
      this.opts.onReady(this.numPages);
    }
  };

  GzhuViewer.prototype._observePages = function () {
    var self = this;
    this._io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            self._queue(Number(entry.target.getAttribute("data-page")));
          }
        });
      },
      { rootMargin: "700px 0px 700px 0px", threshold: 0.01 }
    );
    for (var i = 1; i <= this.numPages; i++) {
      this._io.observe(this.items[i].el);
    }
  };

  GzhuViewer.prototype._queue = function (i) {
    var it = this.items[i];
    if (!it || it.rendered || it.rendering) return;
    it.rendering = true;
    var self = this;
    this._chain = this._chain
      .then(function () {
        return self._render(i);
      })
      .catch(function (err) {
        console.error("第 " + i + " 页渲染失败", err);
        it.rendering = false;
        it.el.classList.add("is-error");
        var loading = it.el.querySelector(".page-loading");
        if (loading) loading.textContent = "第 " + i + " 页渲染失败，请刷新重试";
      });
  };

  GzhuViewer.prototype._render = async function (i) {
    var it = this.items[i];
    if (!it) return;
    if (it.rendered) {
      it.rendering = false;
      return;
    }

    var width = this.mount.clientWidth || 760;
    width = Math.min(Math.max(width, 280), 1100);
    var cssScale = width / it.base.width;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var viewport = it.page.getViewport({ scale: cssScale * dpr });

    if (!it.canvas) {
      it.canvas = document.createElement("canvas");
      it.el.appendChild(it.canvas);
    }
    it.canvas.width = Math.max(1, Math.floor(viewport.width));
    it.canvas.height = Math.max(1, Math.floor(viewport.height));

    var ctx = it.canvas.getContext("2d", { alpha: false });
    await it.page.render({ canvasContext: ctx, viewport: viewport }).promise;

    it.rendered = true;
    it.rendering = false;
    it.el.classList.add("is-rendered");
    it.el.classList.remove("is-error");
  };

  GzhuViewer.prototype._handleResize = function () {
    if (!this.numPages) return;
    for (var i = 1; i <= this.numPages; i++) {
      if (this.items[i].rendered) {
        this.items[i].rendered = false;
        this._queue(i);
      }
    }
  };

  GzhuViewer.prototype._onScroll = function () {
    if (this._rafPending) return;
    var self = this;
    this._rafPending = true;
    window.requestAnimationFrame(function () {
      self._rafPending = false;
      self._updateFromScroll();
    });
  };

  GzhuViewer.prototype._updateFromScroll = function () {
    if (!this.numPages) return;
    var mid = window.innerHeight * 0.42;
    var current = 1;
    for (var i = 1; i <= this.numPages; i++) {
      var rect = this.items[i].el.getBoundingClientRect();
      if (rect.top <= mid) current = i;
      else break;
    }
    this._setCurrent(current);

    if (this.progressEl) {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
      this.progressEl.style.width = pct.toFixed(1) + "%";
    }
  };

  GzhuViewer.prototype._setCurrent = function (n) {
    this.current = n;
    if (this.pageStatusEl) {
      this.pageStatusEl.textContent = "第 " + n + " / " + this.numPages + " 页";
    }
    if (this.prevBtn) this.prevBtn.disabled = n <= 1;
    if (this.nextBtn) this.nextBtn.disabled = n >= this.numPages;
    if (typeof this.opts.onPage === "function") this.opts.onPage(n);
  };

  GzhuViewer.prototype.goTo = function (n) {
    if (n < 1 || n > this.numPages) return;
    var it = this.items[n];
    if (!it) return;
    // 不用 scrollIntoView 的平滑滚动：翻页期间 current 会滞后，
    // 连点“下一页”容易停在重复的页码上。直接瞬移到页顶（留出吸顶工具条）。
    var top = window.scrollY + it.el.getBoundingClientRect().top - 70;
    window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
    this._setCurrent(n);
  };

  GzhuViewer.prototype.prev = function () {
    this.goTo(this.current - 1);
  };

  GzhuViewer.prototype.next = function () {
    this.goTo(this.current + 1);
  };

  GzhuViewer.prototype._handleKeys = function (event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    var target = event.target;
    if (target && target.closest && target.closest("input, textarea, select, [contenteditable='true']")) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      this.prev();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      this.next();
    }
  };

  GzhuViewer.prototype._bindOnce = function () {
    if (this._bound) return;
    this._bound = true;
    var self = this;

    window.addEventListener("scroll", this._scrollHandler, { passive: true });
    window.addEventListener("resize", this._resizeHandler);
    document.addEventListener("keydown", this._keyHandler);
    window.addEventListener("orientationchange", this._resizeHandler);

    if (this.prevBtn) {
      this.prevBtn.addEventListener("click", function () {
        self.prev();
      });
    }
    if (this.nextBtn) {
      this.nextBtn.addEventListener("click", function () {
        self.next();
      });
    }
  };

  G.GzhuViewer = GzhuViewer;
  window.GzhuViewer = GzhuViewer;
})();
