/* 共用小工具：DOM、base64 解码、错误提示。 */
(function () {
  "use strict";

  var G = (window.GZHU = window.GZHU || {});

  G.$ = function (selector, root) {
    return (root || document).querySelector(selector);
  };
  G.$$ = function (selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  };

  G.b64ToBytes = function (b64) {
    var binary = window.atob(b64);
    var out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  };

  G.loadSiteData = async function () {
    var res = await fetch("./site-data.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error("读取站点数据失败（HTTP " + res.status + "）");
    }
    return res.json();
  };

  G.showFormError = function (el, message) {
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
  };

  G.clearFormError = function (el) {
    if (!el) return;
    el.textContent = "";
    el.hidden = true;
  };

  G.debounce = function (fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      var self = this;
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        fn.apply(self, args);
      }, wait);
    };
  };

  G.bytesToMb = function (bytes) {
    return (bytes / (1024 * 1024)).toFixed(1);
  };
})();
