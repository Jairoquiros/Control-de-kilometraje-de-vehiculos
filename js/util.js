/* util.js — helpers generales: ids, fechas, formato numérico y hash de contraseña */
(function () {
  function uid() {
    return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function formatDate(iso) {
    if (!iso) return '-';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    const [y, m, d] = parts;
    return `${d}/${m}/${y}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-CR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // Días desde hoy (00:00) hasta la fecha ISO dada. Negativo = ya pasó.
  function daysUntil(iso) {
    if (!iso) return null;
    const target = new Date(iso + 'T00:00:00');
    if (isNaN(target.getTime())) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((target - now) / 86400000);
  }

  function fmtNum(n, decimals) {
    if (n === null || n === undefined || isNaN(n)) return '-';
    decimals = decimals === undefined ? 1 : decimals;
    return Number(n).toLocaleString('es-CR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  // Hash simple no-criptográfico (FNV-1a) — respaldo si Web Crypto no está disponible.
  function simpleHash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return ('0000000' + (h >>> 0).toString(16)).slice(-8) + str.length.toString(16);
  }

  async function hashPassword(password, salt) {
    const text = salt + ':' + password;
    if (window.crypto && window.crypto.subtle) {
      try {
        const enc = new TextEncoder().encode(text);
        const buf = await window.crypto.subtle.digest('SHA-256', enc);
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (e) {
        return simpleHash(text);
      }
    }
    return simpleHash(text);
  }

  function genSalt() {
    return uid();
  }

  function escapeHtml(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  window.App = window.App || {};
  window.App.Util = {
    uid, todayISO, formatDate, formatDateTime, daysUntil, fmtNum, clamp,
    hashPassword, genSalt, escapeHtml,
  };
})();
