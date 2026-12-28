/*
 * 管理员入口：
 *   管理员密钥 → 在浏览器本地用 PBKDF2 派生密钥 →
 *   AES-256-GCM 解密 book.enc → 交给 PDF.js 渲染。
 * 密钥不会发送到任何服务器；站点上只有密文和 KDF 参数。
 */
(function () {
  "use strict";

  var G = window.GZHU;

  var form = document.getElementById("admin-login-form");
  var passInput = document.getElementById("admin-pass");
  var errorEl = document.getElementById("admin-error");
  var statusEl = document.getElementById("admin-status");
  var submitBtn = document.getElementById("admin-submit");
  var loginCard = document.getElementById("admin-login");
  var reader = document.getElementById("reader");
  var readerEnd = document.getElementById("reader-end");
  var viewerStatus = document.getElementById("viewer-status");
  var mount = document.getElementById("pdf-pages");
  var pageStatus = document.getElementById("page-status");
  var prevBtn = document.getElementById("prev-page");
  var nextBtn = document.getElementById("next-page");
  var progressBar = document.getElementById("progress-bar");
  var downloadBtn = document.getElementById("download-full");
  var downloadBtnBottom = document.getElementById("download-full-bottom");
  var logoutBtn = document.getElementById("admin-logout");

  var viewer = null;
  var plainBytes = null;

  function setBusy(busy) {
    submitBtn.disabled = busy;
    submitBtn.textContent = busy ? "正在本地解密，请稍候…" : "解密并打开完整版";
    if (busy) {
      statusEl.hidden = false;
      statusEl.textContent = "正在本地派生密钥并解密（首次约 1–3 秒）…";
    }
  }

  function clearStatus() {
    statusEl.hidden = true;
    statusEl.textContent = "";
  }

  async function decryptBook(encrypted, passcode, cryptoInfo) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("NO_WEBCRYPTO");
    }
    var encoder = new TextEncoder();
    var baseKey = await window.crypto.subtle.importKey(
      "raw",
      encoder.encode(passcode),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    var aesKey = await window.crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: G.b64ToBytes(cryptoInfo.salt),
        iterations: cryptoInfo.iterations,
        hash: "SHA-256"
      },
      baseKey,
      { name: "AES-GCM", length: cryptoInfo.keyBits || 256 },
      false,
      ["decrypt"]
    );
    var plain = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: G.b64ToBytes(cryptoInfo.iv) },
      aesKey,
      encrypted
    );
    return new Uint8Array(plain);
  }

  function downloadPdf() {
    if (!plainBytes) return;
    var blob = new Blob([plainBytes], { type: "application/pdf" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "广州大学计算机复试指导书（2027）完整版.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 30000);
  }

  async function showReader(data) {
    loginCard.hidden = true;
    reader.hidden = false;
    document.body.classList.add("is-reader");
    window.scrollTo(0, 0);
    readerEnd.hidden = true;
    viewerStatus.hidden = false;
    viewerStatus.classList.remove("is-error");
    viewerStatus.textContent = "正在载入完整版…";

    viewer = new G.GzhuViewer({
      mount: mount,
      statusEl: viewerStatus,
      pageStatusEl: pageStatus,
      progressEl: progressBar,
      prevBtn: prevBtn,
      nextBtn: nextBtn,
      onReady: function () {
        readerEnd.hidden = false;
      }
    });

    try {
      await viewer.open(plainBytes);
    } catch (err) {
      console.error(err);
      viewerStatus.hidden = false;
      viewerStatus.classList.add("is-error");
      viewerStatus.textContent = "完整版渲染失败。请刷新页面后重试。";
    }
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    G.clearFormError(errorEl);
    clearStatus();

    var pass = passInput.value.trim();
    if (!pass) {
      G.showFormError(errorEl, "请输入管理员密钥。");
      return;
    }
    if (!window.crypto || !window.crypto.subtle) {
      G.showFormError(errorEl, "当前环境不支持本地解密。请用较新的浏览器，并通过 HTTPS 打开本页。");
      return;
    }

    setBusy(true);
    try {
      var data = await G.loadSiteData();
      var res = await fetch("./" + data.encryptedFile, { cache: "no-store" });
      if (!res.ok) {
        throw new Error("FETCH_" + res.status);
      }
      var encrypted = await res.arrayBuffer();

      var decrypted;
      try {
        decrypted = await decryptBook(encrypted, pass, data.crypto);
      } catch (err) {
        console.warn("decrypt failed", err);
        G.showFormError(errorEl, "密钥不正确。请检查是否复制完整（区分大小写）。");
        passInput.select();
        return;
      }

      plainBytes = decrypted;
      setBusy(false);
      clearStatus();
      await showReader(data);
    } catch (err) {
      console.error(err);
      G.showFormError(errorEl, "加载加密文件失败，请稍后重试或刷新页面。");
    } finally {
      setBusy(false);
    }
  });

  if (downloadBtn) downloadBtn.addEventListener("click", downloadPdf);
  if (downloadBtnBottom) downloadBtnBottom.addEventListener("click", downloadPdf);
  if (logoutBtn) {
    logoutBtn.addEventListener("click", function () {
      plainBytes = null;
      window.location.reload();
    });
  }

  passInput.focus();
})();
