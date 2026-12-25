/*
 * 站点公开配置。
 *
 * 管理员入口不放在公开导航里，只把 /admin.html 发给团队成员；
 * 进管理员页只需要一个专属密钥。安全边界是 book.enc 的 AES-256-GCM 加密：
 * 解密密钥由管理员密钥经 PBKDF2 派生，站点和 git 历史里都没有密钥。
 */
window.GZHU_CONFIG = Object.freeze({
  pdf: Object.freeze({
    workerSrc: "./assets/pdfjs/pdf.worker.min.js",
    cMapUrl: "./assets/pdfjs/cmaps/",
    standardFontDataUrl: "./assets/pdfjs/standard_fonts/"
  })
});
