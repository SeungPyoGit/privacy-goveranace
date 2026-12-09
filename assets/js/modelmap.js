/* 보호기술 모델 맵 — 질문 진행, 기술 카드, 전체 트리 */
(async function () {
  const $ = id => document.getElementById(id);
  const esc = PM.esc;
  const techIds = Object.keys(TECH);

  // 법 지도 내부 링크용: 법령명 → lawmap id (없어도 동작)
  let lawIdByName = {};
  try {
    const lm = await PM.json('data/lawmap.json');
    lm.laws.forEach(l => { lawIdByName[l.name] = l.id; });
  } catch (e) { /* 법 지도 데이터가 없으면 외부 링크만 쓴다 */ }

  const qCount = Object.keys(FLOW).length;
  $('heroMeta').innerHTML = `<span class="chip">질문 ${qCount}개</span><span class="chip">보호기술 ${techIds.length}개</span><span class="chip">기술군 ${Object.keys(FAMILIES).length}개</span>`;
  $('footBasis').textContent = `내용 기준일 ${MM_BASIS}`;

  /* ── 경로 계산: 각 기술에 도달하는 질문·답 목록 ── */
  const pathsTo = {};
  (function walk(id, trail) {
    const node = FLOW[id];
    ['yes', 'no'].forEach(ans => {
      const nx = node[ans];
      const t = trail.concat([{ q: id, a: ans }]);
      if (nx.startsWith('tech:')) (pathsTo[nx.slice(5)] = pathsTo[nx.slice(5)] || []).push(t);
      else walk(nx, t);
    });
  })(FLOW_START, []);

  /* ── 질문 진행 ── */
  let trail = [];   // [{q, a}]
  let current = FLOW_START;
  let shownTech = null;

  function renderQuestion() {
    const trailHtml = trail.map((s, i) => `<button data-back="${i}" title="이 질문으로 돌아가기">${esc(shorten(FLOW[s.q].text))}<span class="ans">${s.a === 'yes' ? '예' : '아니오'}</span></button>`).join('');
    if (current.startsWith('tech:')) {
      const t = TECH[current.slice(5)];
      $('qBox').innerHTML = `
        ${trail.length ? `<div class="mm-trail">${trailHtml}</div>` : ''}
        <div class="mm-step">결과</div>
        <div class="mm-question">${esc(t.name)}</div>
        <p class="mm-hint">${esc(t.one)} 오른쪽 카드에서 근거 조문과 주의할 점을 확인하세요.</p>
        <div class="mm-answers"><button class="btn line" id="restart">처음부터 다시</button><button class="btn ghost" data-back="${trail.length - 1}">한 단계 뒤로</button></div>`;
      showTech(current.slice(5), true);
    } else {
      const q = FLOW[current];
      $('qBox').innerHTML = `
        ${trail.length ? `<div class="mm-trail">${trailHtml}</div>` : ''}
        <div class="mm-step">질문 ${trail.length + 1}</div>
        <div class="mm-question">${esc(q.text)}</div>
        <p class="mm-hint">${esc(q.hint || '')}</p>
        <div class="mm-answers"><button class="btn" data-ans="yes">예</button><button class="btn line" data-ans="no">아니오</button></div>
        ${trail.length ? '<p style="margin:14px 0 0"><button class="btn ghost" id="restart">처음부터 다시</button></p>' : ''}`;
      if (!shownTech) renderEmpty();
    }
    writeHash();
  }
  function shorten(s) { return s.length > 26 ? s.slice(0, 25) + '…' : s; }

  $('qBox').addEventListener('click', e => {
    const a = e.target.closest('[data-ans]');
    if (a) { trail.push({ q: current, a: a.dataset.ans }); current = FLOW[current][a.dataset.ans]; renderQuestion(); return; }
    const b = e.target.closest('[data-back]');
    if (b) { const i = +b.dataset.back; if (i < 0) return; current = trail[i].q; trail = trail.slice(0, i); shownTech = null; renderQuestion(); return; }
    if (e.target.closest('#restart')) { trail = []; current = FLOW_START; shownTech = null; renderQuestion(); }
  });

  /* ── 기술 카드 ── */
  function renderEmpty() {
    $('resultBox').innerHTML = `<div class="mm-empty"><div style="font-size:34px">🧭</div><p>질문에 답하면 여기에 맞는 보호기술이 나옵니다.<br/>아래 <b>기술 전체 보기</b>에서 바로 골라도 됩니다.</p></div>`;
  }
  function lawLink(l) {
    const url = PM.lawUrl(l.name, l.art, l.kind);
    const inner = lawIdByName[l.name] ? ` · <a href="lawmap.html#${lawIdByName[l.name]}">법 지도</a>` : '';
    return `<li><a href="${url}" target="_blank" rel="noopener">${esc(l.name)}${l.art ? ' ' + esc(l.art) : ''}</a> — ${esc(l.note || '')}${inner}</li>`;
  }
  function showTech(id, fromFlow) {
    const t = TECH[id]; if (!t) return;
    shownTech = id;
    const f = FAMILIES[t.fam];
    const paths = (pathsTo[id] || []).map(p => p.map(s => `${shorten(FLOW[s.q].text)} <b>${s.a === 'yes' ? '예' : '아니오'}</b>`).join(' → '));
    $('resultBox').innerHTML = `
      <div class="mm-result">
        <span class="badge" style="color:${f.color};border-color:${f.color}">${esc(f.label)}</span>
        <h2>${esc(t.name)}</h2>
        <p class="muted">${esc(t.one)}</p>
        <h3>무엇인가</h3><p>${esc(t.what)}</p>
        <h3>이럴 때 씁니다</h3><ul>${t.when.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <h3>주의할 점</h3><ul>${t.caution.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <h3>관련 법령</h3><ul>${t.law.map(lawLink).join('')}</ul>
        ${t.guide.length ? `<h3>참고 안내서</h3><ul>${t.guide.map(g => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
        ${t.next.length ? `<h3>함께 볼 기술</h3><div class="fam" style="padding:0"><div class="techs">${t.next.map(n => `<button data-tech="${n}">${esc(TECH[n].name)}</button>`).join('')}</div></div>` : ''}
        ${!fromFlow && paths.length ? `<h3>이 기술로 오는 질문 경로</h3><ul class="small">${paths.map(p => `<li>${p}</li>`).join('')}</ul>` : ''}
      </div>`;
    document.querySelectorAll('#famGrid [data-tech]').forEach(b => b.classList.toggle('on', b.dataset.tech === id));
    if (!fromFlow) writeHash();
  }

  /* ── 기술 전체 보기 ── */
  $('famGrid').innerHTML = Object.entries(FAMILIES).map(([k, f]) => `
    <div class="card fam">
      <h3><i style="background:${f.color}"></i>${esc(f.label)}</h3>
      <p>${esc(f.desc)}</p>
      <div class="techs">${techIds.filter(id => TECH[id].fam === k).map(id => `<button data-tech="${id}">${esc(TECH[id].name)}</button>`).join('')}</div>
    </div>`).join('');

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-tech]');
    if (!b) return;
    showTech(b.dataset.tech, false);
    if (b.closest('#famGrid') || b.closest('#tree')) $('resultBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ── 전체 트리 ── */
  function treeHtml(id) {
    const n = FLOW[id];
    const branch = ans => {
      const nx = n[ans];
      const tag = `<span class="yn ${ans === 'yes' ? 'y' : 'n'}">${ans === 'yes' ? '예' : '아니오'}</span>`;
      if (nx.startsWith('tech:')) return `<li>${tag}<span class="leaf" data-tech="${nx.slice(5)}">${esc(TECH[nx.slice(5)].name)}</span></li>`;
      return `<li>${tag}<span class="q">${esc(FLOW[nx].text)}</span><ul>${treeHtml(nx)}</ul></li>`;
    };
    return branch('yes') + branch('no');
  }
  $('tree').innerHTML = `<ul><li><span class="q"><b>${esc(FLOW[FLOW_START].text)}</b></span><ul>${treeHtml(FLOW_START)}</ul></li></ul>`;

  /* ── 주소로 상태 공유: #path=ynny 또는 #tech=id ── */
  function writeHash() {
    let h = '';
    if (trail.length) h = '#path=' + trail.map(s => s.a === 'yes' ? 'y' : 'n').join('');
    else if (shownTech) h = '#tech=' + shownTech;
    if (location.hash !== h) history.replaceState(null, '', h || location.pathname);
  }
  function readHash() {
    const m = location.hash.match(/^#path=([yn]+)$/);
    const t = location.hash.match(/^#tech=([\w-]+)$/);
    if (m) {
      for (const c of m[1]) {
        if (current.startsWith('tech:')) break;
        const a = c === 'y' ? 'yes' : 'no';
        trail.push({ q: current, a }); current = FLOW[current][a];
      }
    }
    renderQuestion();
    if (t && TECH[t[1]]) showTech(t[1], false);
  }
  readHash();
})();
