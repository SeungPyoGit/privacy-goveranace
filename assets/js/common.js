/* 공통 유틸 — 모든 페이지에서 먼저 로드 */
(function () {
  const burger = document.getElementById('navBurger');
  const links = document.querySelector('.nav-links');
  if (burger && links) {
    burger.addEventListener('click', () => {
      const open = links.classList.toggle('open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
})();

const PM = {
  esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  /* law.go.kr 바로가기. kind: 'law'(법령) | 'admrul'(행정규칙)
     조문은 "제28조의2" 형식. 항·호가 붙은 표기(제15조①6호)는 조 단위까지만 링크한다. */
  lawUrl(name, art, kind) {
    const base = kind === 'admrul' ? 'https://www.law.go.kr/행정규칙/' : 'https://www.law.go.kr/법령/';
    let url = base + encodeURIComponent(name);
    if (art && kind !== 'admrul') {
      const m = String(art).match(/제\d+조(의\d+)?/);
      if (m) url += '/' + encodeURIComponent(m[0]);
    }
    return url;
  },

  /* 20260911 / 2026-09-11 / 2026.9.11 → 2026.9.11 */
  fmtDate(s) {
    if (!s) return '';
    const d = String(s).replace(/[^0-9]/g, '');
    if (d.length !== 8) return String(s);
    return `${d.slice(0, 4)}.${+d.slice(4, 6)}.${+d.slice(6, 8)}`;
  },

  ymd(s) { return String(s || '').replace(/[^0-9]/g, '').slice(0, 8); },

  todayYmd() {
    const t = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}`;
  },

  async json(path) {
    const r = await fetch(path + (path.includes('?') ? '&' : '?') + 't=' + Date.now());
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return r.json();
  },

  store: {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 불가 환경은 무시 */ } }
  }
};
