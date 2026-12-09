/* 개인정보보호 거버넌스 체크리스트 — data/checklist-rules.json의 규칙으로 점검표를 만든다.
 * 같은 규칙 파일을 '개인정보 피드백 에이전트(스킬)'도 읽으므로 규칙은 JSON에만 둔다. */
(async function () {
  const $ = id => document.getElementById(id);
  const esc = PM.esc;
  let R, lawIdByName = {};
  try {
    R = await PM.json('data/checklist-rules.json');
    const lm = await PM.json('data/lawmap.json');
    lm.laws.forEach(l => { lawIdByName[l.name] = l; });
  } catch (e) {
    $('ckForm').innerHTML = '<p class="notice">규칙 데이터를 불러오지 못했습니다. 웹 서버로 열어 주세요.</p>';
    return;
  }
  const LV = R.levels;
  $('heroMeta').innerHTML = `<span class="chip">점검 규칙 ${R.rules.length}개</span><span class="chip">7단계</span><span class="chip">기준일 ${esc(PM.fmtDate(R.basis_date))}</span>`;
  $('footBasis').textContent = `규칙 기준일 ${PM.fmtDate(R.basis_date)}`;

  /* ── 폼 ── */
  ['org', 'data', 'ai'].forEach(sec => {
    $('sec-' + sec).innerHTML = R.fields.filter(f => f.section === sec).map(f => `
      <div class="ck-field">
        <span class="ck-label">${esc(f.label)}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</span>
        <div class="ck-opts">${f.options.map(([v, l]) => `
          <label><input type="${f.type === 'radio' ? 'radio' : 'checkbox'}" name="${f.id}" value="${v}" /> ${esc(l)}</label>`).join('')}</div>
      </div>`).join('');
  });
  $('samples').innerHTML += R.samples.map((s, i) => `<button type="button" data-sample="${i}">${esc(s.label)}</button>`).join('');

  function readForm() {
    const v = {};
    R.fields.forEach(f => {
      const els = [...document.querySelectorAll(`[name="${f.id}"]:checked`)].map(e => e.value);
      v[f.id] = f.type === 'radio' ? (els[0] || '') : els;
    });
    return v;
  }
  function writeForm(v) {
    R.fields.forEach(f => {
      const want = [].concat(v[f.id] || []);
      document.querySelectorAll(`[name="${f.id}"]`).forEach(e => { e.checked = want.includes(e.value); });
    });
  }

  /* ── 규칙 판정 (에이전트 스킬의 설명과 같은 의미) ── */
  function condOk(cond, v) {
    return Object.entries(cond).every(([k, vals]) => [].concat(v[k] || []).some(x => vals.includes(x)));
  }
  function applies(rule, v) {
    if (rule.always) return true;
    if (rule.when && !condOk(rule.when, v)) return false;
    if (rule.whenAny && !rule.whenAny.some(c => condOk(c, v))) return false;
    return !!(rule.when || rule.whenAny);
  }

  /* ── 보고서 ── */
  const STORE_KEY = 'pgm-checklist-v1';
  let saved = PM.store.get(STORE_KEY, { values: null, done: {} });

  function basisHtml(b) {
    if (b[0] === 'guide') return `<span class="badge">안내서 · ${esc(b[1])}</span>`;
    const kind = b[2] || (lawIdByName[b[0]] && lawIdByName[b[0]].kind) || 'law';
    const label = (lawIdByName[b[0]] && lawIdByName[b[0]].label) || b[0];
    return `<a class="badge info" href="${PM.lawUrl(b[0], b[1], kind)}" target="_blank" rel="noopener">${esc(label)}${b[1] ? ' ' + esc(b[1]) : ''}</a>`;
  }
  function techHtml(t) {
    const name = (typeof TECH !== 'undefined' && TECH[t]) ? TECH[t].name : t;
    return `<a class="badge brand" href="modelmap.html#tech=${t}">기술 · ${esc(name)}</a>`;
  }
  function labelOf(fid, val) {
    const f = R.fields.find(x => x.id === fid);
    const o = f && f.options.find(x => x[0] === val);
    return o ? o[1] : val;
  }

  function render(v) {
    const items = R.rules.filter(r => applies(r, v));
    const done = saved.done || {};
    const cnt = { must: 0, cond: 0, rec: 0 };
    items.forEach(i => cnt[i.level]++);
    const summary = R.fields.map(f => {
      const vals = [].concat(v[f.id] || []);
      return `<div class="s"><span class="muted">${esc(f.label)}</span><b>${vals.length ? vals.map(x => esc(labelOf(f.id, x))).join(', ') : '없음'}</b></div>`;
    }).join('');
    const stages = R.stages.map(s => {
      const its = items.filter(i => i.stage === s.id);
      if (!its.length) return '';
      return `<div class="card stage"><div class="stage-head"><h3>${esc(s.label)}</h3><span class="cnt" data-stage-cnt="${s.id}"></span></div>
        ${its.map(i => `
          <label class="ck-item${done[i.id] ? ' done' : ''}" data-item="${i.id}" data-stage="${s.id}">
            <input type="checkbox" data-id="${i.id}" ${done[i.id] ? 'checked' : ''} />
            <div><div class="t">${esc(i.text)}</div>
              <div class="tags"><span class="badge ${i.level === 'must' ? 'danger' : i.level === 'cond' ? 'warn' : 'ok'}">${esc(LV[i.level].label)}</span>${i.basis.map(basisHtml).join('')}${(i.tech || []).map(techHtml).join('')}</div>
            </div>
          </label>`).join('')}</div>`;
    }).join('');

    $('report').innerHTML = `
      <div class="card report-head">
        <div>
          <h2>점검표 <span class="muted small" style="font-weight:500">${items.length}개 항목 · 필수 ${cnt.must} · 해당 시 필수 ${cnt.cond} · 권장 ${cnt.rec}</span></h2>
          <div class="small muted" id="progText"></div>
          <div class="progress"><div id="progBar"></div></div>
        </div>
        <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn line" id="printBtn" type="button">인쇄 / PDF 저장</button>
          <button class="btn line" id="mdBtn" type="button">마크다운 복사</button>
        </div>
        <div class="summary-grid" style="grid-column:1/-1">${summary}</div>
      </div>
      ${stages}
      <p class="legend">${Object.entries(LV).map(([k, l]) => `<span class="badge ${k === 'must' ? 'danger' : k === 'cond' ? 'warn' : 'ok'}">${esc(l.label)}</span>${esc(l.desc)}`).join(' &nbsp; ')}</p>`;
    $('report').hidden = false;
    updateProgress(items);

    $('report').onchange = e => {
      const id = e.target.dataset.id; if (!id) return;
      saved.done = saved.done || {};
      if (e.target.checked) saved.done[id] = true; else delete saved.done[id];
      e.target.closest('.ck-item').classList.toggle('done', e.target.checked);
      PM.store.set(STORE_KEY, saved);
      updateProgress(items);
    };
    $('printBtn').onclick = () => window.print();
    $('mdBtn').onclick = async () => {
      const md = toMarkdown(v, items);
      try { await navigator.clipboard.writeText(md); $('mdBtn').textContent = '복사됨'; }
      catch (e) { const w = window.open('', '_blank'); if (w) { w.document.body.innerText = md; } }
      setTimeout(() => { $('mdBtn').textContent = '마크다운 복사'; }, 1500);
    };
  }

  function updateProgress(items) {
    const done = saved.done || {};
    const n = items.filter(i => done[i.id]).length;
    $('progText').textContent = `완료 ${n} / ${items.length}`;
    $('progBar').style.width = (items.length ? Math.round(n / items.length * 100) : 0) + '%';
    R.stages.forEach(s => {
      const el = document.querySelector(`[data-stage-cnt="${s.id}"]`);
      if (!el) return;
      const its = items.filter(i => i.stage === s.id);
      el.textContent = `${its.filter(i => done[i.id]).length} / ${its.length}`;
    });
  }

  function toMarkdown(v, items) {
    const done = saved.done || {};
    const lines = [`# 개인정보보호 거버넌스 점검표 (${PM.fmtDate(PM.todayYmd())})`, ''];
    R.fields.forEach(f => lines.push(`- ${f.label}: ${[].concat(v[f.id] || []).map(x => labelOf(f.id, x)).join(', ') || '없음'}`));
    R.stages.forEach(s => {
      const its = items.filter(i => i.stage === s.id);
      if (!its.length) return;
      lines.push('', `## ${s.label}`, '');
      its.forEach(i => {
        const b = i.basis.map(x => x[0] === 'guide' ? x[1] : `${x[0]} ${x[1]}`.trim()).join('; ');
        lines.push(`- [${done[i.id] ? 'x' : ' '}] (${LV[i.level].label}) ${i.text} — ${b}`);
      });
    });
    return lines.join('\n');
  }

  /* ── 이벤트 ── */
  $('samples').addEventListener('click', e => {
    const b = e.target.closest('[data-sample]'); if (!b) return;
    writeForm(R.samples[+b.dataset.sample].values);
    make();
  });
  $('make').addEventListener('click', make);
  $('reset').addEventListener('click', () => {
    writeForm({}); saved = { values: null, done: {} }; PM.store.set(STORE_KEY, saved);
    $('report').hidden = true; $('formMsg').textContent = '';
  });
  function make() {
    const v = readForm();
    if (!v.orgType || !v.scale) { $('formMsg').textContent = '조직 유형과 정보주체 수를 골라 주세요.'; return; }
    $('formMsg').textContent = '';
    if (JSON.stringify(saved.values) !== JSON.stringify(v)) { saved.values = v; }
    PM.store.set(STORE_KEY, saved);
    render(v);
    $('report').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (saved.values) { writeForm(saved.values); render(saved.values); }
})();
