/* 개인정보 법 지도 — data/lawmap.json(내용) + data/law-snapshot.json(자동 갱신 개정 이력)
 * 개정 상태는 브라우저에서 오늘 날짜와 비교해 계산하므로, 시행일이 지나면
 * 데이터 갱신을 기다리지 않고 '시행 예정' → '현행'으로 바뀐다. */
(async function () {
  const $ = id => document.getElementById(id);
  const esc = PM.esc;
  const TODAY = PM.todayYmd();
  const NODE_W = 170, NODE_H = 44;

  let MAP, SNAP;
  try {
    [MAP, SNAP] = await Promise.all([PM.json('data/lawmap.json'), PM.json('data/law-snapshot.json')]);
  } catch (e) {
    $('panel').innerHTML = '<p class="notice">데이터를 불러오지 못했습니다. 로컬 파일로 열었다면 간단한 웹 서버(예: <code>python -m http.server</code>)로 열어 주세요.</p>';
    return;
  }

  const LAWS = MAP.laws;
  const byId = Object.fromEntries(LAWS.map(l => [l.id, l]));
  const BASIS = PM.ymd(MAP.basis_date);
  const state = { sel: null, q: '', group: 'all', aiOnly: false };

  /* ── 개정 상태 계산 ── */
  function revInfo(law) {
    const rec = (SNAP.laws || {})[law.name];
    const hist = (rec && rec.history ? rec.history.slice() : [])
      .sort((a, b) => PM.ymd(a['시행일자']).localeCompare(PM.ymd(b['시행일자'])) || PM.ymd(a['공포일자']).localeCompare(PM.ymd(b['공포일자'])));
    const future = hist.filter(h => PM.ymd(h['시행일자']) > TODAY);
    const past = hist.filter(h => PM.ymd(h['시행일자']) && PM.ymd(h['시행일자']) <= TODAY);
    const current = past[past.length - 1] || null;
    const reviewed = new Set(law.reviewed || []);
    const unreviewed = hist.filter(h => PM.ymd(h['공포일자']) > BASIS && !reviewed.has(String(h['공포번호'])));
    return { rec, hist, future, current, unreviewed, notFound: rec && rec.status === 'not_found' };
  }
  const REV = Object.fromEntries(LAWS.map(l => [l.id, revInfo(l)]));

  /* ── 상단 요약 ── */
  const futureAll = LAWS.flatMap(l => REV[l.id].future.map(h => ({ law: l, h })));
  const unrevAll = LAWS.filter(l => REV[l.id].unreviewed.length);
  const auto = SNAP.checked_at;
  $('heroMeta').innerHTML = [
    `<span class="chip">법령·고시 ${LAWS.length}개</span>`,
    `<span class="chip">핵심 조문 ${LAWS.reduce((n, l) => n + l.articles.length, 0)}개</span>`,
    `<span class="chip">시행 예정 ${futureAll.length}건</span>`,
    auto ? `<span class="chip">마지막 자동 확인 ${esc(PM.fmtDate(auto))}</span>` : `<span class="chip">자동 갱신 전 초기값</span>`,
    unrevAll.length ? `<span class="chip" style="background:#fef3c7;color:#78350f">새 개정 감지 ${unrevAll.length}개 법령</span>` : ''
  ].join('');
  $('footBasis').textContent = `조문 해설 기준일 ${PM.fmtDate(MAP.basis_date)} · 개정 이력 ${auto ? '자동 확인 ' + PM.fmtDate(auto) : '초기값(첫 자동 갱신 전)'}`;

  /* ── 다가오는 시행 ── */
  const upcoming = [];
  futureAll.forEach(({ law, h }) => upcoming.push({
    date: PM.ymd(h['시행일자']), title: `${law.label} ${h['제개정구분명'] || '개정'} 시행`,
    desc: `${h['구분'] || ''} 제${h['공포번호']}호 · ${PM.fmtDate(h['공포일자'])} 공포`, id: law.id
  }));
  (MAP.pending || []).forEach(p => {
    const d = PM.ymd(p.date);
    if (d && d <= TODAY) return;
    if (upcoming.some(u => u.date === d && d)) {
      const u = upcoming.find(x => x.date === d);
      u.desc += ` · ${p.note}`;
      return;
    }
    upcoming.push({ date: d, title: p.title, desc: `${p.status} · ${p.note}` });
  });
  upcoming.sort((a, b) => (a.date || '99999999').localeCompare(b.date || '99999999'));
  $('upcoming').innerHTML = upcoming.length ? upcoming.map(u => `
    <li><time>${u.date ? esc(PM.fmtDate(u.date)) : '일정 미정'}</time>
      <div><div class="tl-title">${u.id ? `<a href="#${u.id}" data-go="${u.id}">${esc(u.title)}</a>` : esc(u.title)}</div>
      <div class="tl-desc">${esc(u.desc)}</div></div></li>`).join('')
    : '<li><div class="tl-desc">예정된 시행이 없습니다.</div></li>';

  /* ── 필터 ── */
  const groups = MAP.groups;
  $('groupFilter').innerHTML = [`<button data-g="all" class="on">전체</button>`]
    .concat(Object.entries(groups).map(([k, g]) => `<button data-g="${k}">${esc(g.label)}</button>`)).join('');
  $('legend').innerHTML = Object.values(groups).map(g => `<span><i style="background:${g.color}"></i>${esc(g.label)}</span>`).join('');
  $('groupFilter').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.group = b.dataset.g;
    $('groupFilter').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    drawGraph(); renderPanel();
  });
  $('q').addEventListener('input', e => { state.q = e.target.value.trim(); drawGraph(); renderPanel(); });
  $('aiOnly').addEventListener('change', e => { state.aiOnly = e.target.checked; renderPanel(); });

  function norm(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
  function lawMatches(l) {
    if (state.group !== 'all' && l.group !== state.group) return false;
    if (!state.q) return true;
    const q = norm(state.q);
    return [l.name, l.label, l.summary, ...l.articles.map(a => a.no + a.title + a.desc)].some(t => norm(t).includes(q));
  }
  function articleMatches(a) {
    if (state.aiOnly && !(a.tags || []).includes('AI')) return false;
    if (!state.q) return true;
    return norm(a.no + a.title + a.desc).includes(norm(state.q));
  }

  /* ── 관계도 ── */
  const svg = $('graph');
  function anchor(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) * NODE_H > Math.abs(dy) * NODE_W) {
      return { x: a.x + Math.sign(dx) * NODE_W / 2, y: a.y, horiz: true };
    }
    return { x: a.x, y: a.y + Math.sign(dy) * NODE_H / 2, horiz: false };
  }
  // 두 상자 사이 직선이 다른 상자를 지나가는지 (지나가면 옆으로 휘어 그린다)
  function blocked(a, b) {
    return LAWS.some(n => {
      if (n === a || n === b) return false;
      for (let t = 0.1; t < 0.95; t += 0.05) {
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        if (Math.abs(x - n.x) < NODE_W / 2 + 4 && Math.abs(y - n.y) < NODE_H / 2 + 4) return true;
      }
      return false;
    });
  }
  function edgePath(a, b) {
    if (blocked(a, b) && Math.abs(a.x - b.x) < NODE_W) {
      const off = 56;
      const p = { x: a.x + NODE_W / 2, y: a.y }, q = { x: b.x + NODE_W / 2, y: b.y };
      return `M${p.x},${p.y} C${p.x + off},${p.y} ${q.x + off},${q.y} ${q.x},${q.y}`;
    }
    const p = anchor(a, b), q = anchor(b, a);
    if (p.horiz) {
      const mx = (p.x + q.x) / 2;
      return `M${p.x},${p.y} C${mx},${p.y} ${mx},${q.y} ${q.x},${q.y}`;
    }
    const my = (p.y + q.y) / 2;
    return `M${p.x},${p.y} C${p.x},${my} ${q.x},${my} ${q.x},${q.y}`;
  }
  function wrapLabel(t) {
    if (t.length <= 12) return [t];
    const cut = t.lastIndexOf(' ', 12);
    const i = cut > 3 ? cut : 12;
    return [t.slice(0, i).trim(), t.slice(i).trim()];
  }
  function drawGraph() {
    const sel = state.sel;
    const linked = new Set();
    if (sel) MAP.edges.forEach(e => { if (e.from === sel) linked.add(e.to); if (e.to === sel) linked.add(e.from); });
    const edges = MAP.edges.map(e => {
      const a = byId[e.from], b = byId[e.to];
      const hl = sel && (e.from === sel || e.to === sel);
      const dim = (sel && !hl) || !lawMatches(a) || !lawMatches(b);
      return `<path class="edge${hl ? ' hl' : ''}${dim && !hl ? ' dim' : ''}" d="${edgePath(a, b)}"><title>${esc(a.label)} → ${esc(b.label)}: ${esc(e.label)}</title></path>`;
    }).join('');
    const nodes = LAWS.map(l => {
      const g = groups[l.group];
      const r = REV[l.id];
      const flag = r.future.length || r.unreviewed.length;
      const dim = !lawMatches(l) || (sel && sel !== l.id && !linked.has(l.id) && !state.q);
      const lines = wrapLabel(l.label);
      const tx = l.x + 6;
      const text = lines.length === 1
        ? `<text x="${tx}" y="${l.y + 5}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0f172a">${esc(lines[0])}</text>`
        : `<text x="${tx}" y="${l.y - 3}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0f172a">${esc(lines[0])}</text>
           <text x="${tx}" y="${l.y + 12}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0f172a">${esc(lines[1])}</text>`;
      return `<g class="node${sel === l.id ? ' sel' : ''}${dim ? ' dim' : ''}" data-id="${l.id}" tabindex="0" role="button" aria-label="${esc(l.label)}">
        <rect x="${l.x - NODE_W / 2}" y="${l.y - NODE_H / 2}" width="${NODE_W}" height="${NODE_H}" rx="10" fill="#fff" stroke="${g.color}" stroke-width="${l.group === 'core' ? 2.6 : 1.6}"/>
        <rect x="${l.x - NODE_W / 2}" y="${l.y - NODE_H / 2}" width="8" height="${NODE_H}" rx="4" fill="${g.color}"/>
        ${text}
        ${flag ? `<circle class="rev-dot" cx="${l.x + NODE_W / 2 - 4}" cy="${l.y - NODE_H / 2 + 4}" r="6"><title>시행 예정 또는 새 개정</title></circle>` : ''}
      </g>`;
    }).join('');
    svg.innerHTML = edges + nodes;
  }
  svg.addEventListener('click', e => { const g = e.target.closest('.node'); if (g) select(g.dataset.id); });
  svg.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.node')) { e.preventDefault(); select(e.target.closest('.node').dataset.id); }
  });

  /* ── 상세 패널 ── */
  function revRow(label, value) { return `<div class="row"><span class="lbl">${label}</span><span>${value}</span></div>`; }
  function fmtEntry(h) {
    return `${esc(h['제개정구분명'] || '')} · ${esc(h['구분'] || '')} 제${esc(h['공포번호'])}호 (${esc(PM.fmtDate(h['공포일자']))} 공포, ${esc(PM.fmtDate(h['시행일자']))} 시행)`;
  }
  function renderPanel() {
    const l = byId[state.sel];
    if (!l) {
      $('panel').innerHTML = `
        <div class="muted small">법령을 선택하세요</div>
        <h2>어디서부터 볼까요?</h2>
        <p class="small">가운데 <b>개인정보 보호법</b>이 일반법이고, 오른쪽 특별법과 아래 데이터법은 "개인정보는 개인정보 보호법을 따른다"는 연결로 묶여 있습니다. 위쪽 <b>인공지능기본법</b>은 2027.3.9 시행 AI 특례와 '인공지능기술' 정의로 이어집니다.</p>
        <div class="rel-list">
          <button data-go="pipa"><b>개인정보 보호법</b>장 구성과 AI 특례(제28조의12~15)</button>
          <button data-go="aibasic"><b>인공지능기본법</b>고영향 AI·투명성과 개인정보의 접점</button>
          <button data-go="credit"><b>신용정보법</b>자동화평가 설명·금융 가명처리</button>
        </div>`;
      return;
    }
    const g = groups[l.group];
    const r = REV[l.id];
    const arts = l.articles.filter(articleMatches);
    const rels = MAP.edges.filter(e => e.from === l.id || e.to === l.id).map(e => {
      const other = byId[e.from === l.id ? e.to : e.from];
      return `<button data-go="${other.id}"><b>${esc(other.label)}</b>${esc(e.label)}</button>`;
    }).join('');

    let revHtml;
    if (r.hist.length) {
      revHtml = (r.current ? revRow('현행', fmtEntry(r.current)) : '') +
        r.future.map(h => revRow('<span class="badge warn">시행 예정</span>', fmtEntry(h))).join('') +
        (r.unreviewed.length ? revRow('<span class="badge danger">검토 필요</span>', '기준일 이후 공포된 개정이 있어 아래 조문 해설이 최신이 아닐 수 있습니다') : '') +
        revRow('확인', r.rec && r.rec.checked ? `자동 확인 ${esc(PM.fmtDate(r.rec.checked))}` : '초기값(첫 자동 갱신 전)');
    } else if (r.notFound) {
      revHtml = revRow('상태', 'Open API에서 같은 이름을 찾지 못했습니다. 법령명을 확인하세요.');
    } else {
      revHtml = revRow('상태', '첫 자동 갱신 때 개정 이력이 채워집니다');
    }

    const chapters = l.chapters ? `
      <h3>장 구성</h3>
      <div class="chapters">${l.chapters.map(c => `<div class="chapter${c.new ? ' new' : ''}"><span class="rng">${esc(c.no)} · ${esc(c.range)}</span><b>${esc(c.title)}</b>${esc(c.desc)}</div>`).join('')}</div>` : '';

    const artHtml = l.articles.length ? `
      <h3>핵심 조문 ${state.q || state.aiOnly ? `<span class="badge">${arts.length}/${l.articles.length}개 표시</span>` : ''}</h3>
      ${arts.length ? `<ul class="art-list">${arts.map(a => {
        const future = a.from && PM.ymd(a.from) > TODAY;
        const tags = (a.tags || []).map(t => `<span class="badge ${t === 'AI' ? 'brand' : (t.includes('예정') ? 'warn' : 'info')}">${esc(t)}</span>`).join('');
        return `<li><a class="art-no" href="${PM.lawUrl(l.name, a.no, l.kind)}" target="_blank" rel="noopener">${esc(a.no)}</a><span class="art-title">${esc(a.title)}</span>
          ${future ? ` <span class="badge warn">${esc(PM.fmtDate(a.from))} 시행</span>` : ''}
          <div class="art-desc">${esc(a.desc)}</div>${tags ? `<div class="art-tags">${tags}</div>` : ''}</li>`;
      }).join('')}</ul>` : '<p class="small muted">조건에 맞는 조문이 없습니다.</p>'}
      ${l.articles.some(a => a.from && PM.ymd(a.from) > TODAY) ? '<p class="small muted">시행 전 조문은 국가법령정보센터 현행 본문에 아직 나오지 않을 수 있습니다. 이 경우 연혁·시행예정 법령에서 확인하세요.</p>' : ''}` : '';

    $('panel').innerHTML = `
      <div class="meta" style="margin:0"><span class="badge" style="border-color:${g.color};color:${g.color}">${esc(g.label)}</span><span class="badge">${esc(l.type)}</span></div>
      <h2>${esc(l.label)}</h2>
      ${l.label !== l.name ? `<div class="small muted">${esc(l.name)}</div>` : ''}
      <div class="meta"><span class="badge">소관 ${esc(l.ministry)}</span>
        <a class="badge brand" href="${PM.lawUrl(l.name, null, l.kind)}" target="_blank" rel="noopener">국가법령정보센터 원문 ↗</a></div>
      <div class="rev-box">${revHtml}</div>
      <p class="small" style="margin-top:12px">${esc(l.summary)}</p>
      ${chapters}
      ${artHtml}
      ${rels ? `<h3>연결된 법령</h3><div class="rel-list">${rels}</div>` : ''}`;
  }

  function select(id) {
    if (!byId[id]) return;
    state.sel = id;
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    drawGraph(); renderPanel();
    if (window.innerWidth < 980) $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    e.preventDefault();
    select(b.dataset.go);
    if (b.closest('#upcoming')) $('graph').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ── 개정 이력 표 ── */
  const rows = [];
  LAWS.forEach(l => {
    const r = REV[l.id];
    r.hist.forEach(h => {
      const eff = PM.ymd(h['시행일자']);
      let st = '이전', cls = '';
      if (eff > TODAY) { st = '<span class="badge warn">시행 예정</span>'; cls = 'future'; }
      else if (r.current === h) st = '<span class="badge ok">현행</span>';
      if (r.unreviewed.includes(h)) st += ' <span class="badge danger">검토 필요</span>';
      rows.push({ l, h, st, cls, key: PM.ymd(h['공포일자']) });
    });
  });
  rows.sort((a, b) => b.key.localeCompare(a.key));
  $('revBody').innerHTML = rows.length ? rows.map(x => `
    <tr class="${x.cls}"><td><a href="#${x.l.id}" data-go="${x.l.id}">${esc(x.l.label)}</a></td>
    <td>${esc(x.h['제개정구분명'] || '')}</td><td>${esc(PM.fmtDate(x.h['공포일자']))}</td>
    <td>${esc(PM.fmtDate(x.h['시행일자']))}</td><td>${esc(x.h['구분'] || '')} 제${esc(x.h['공포번호'])}호</td><td>${x.st}</td></tr>`).join('')
    : '<tr><td colspan="6" class="muted">아직 개정 이력이 없습니다.</td></tr>';
  if (SNAP.mode === 'seed') $('revDesc').innerHTML = '법령별 공포·시행 이력입니다. 노란 행은 아직 시행 전입니다. <span class="badge warn">초기값</span> 첫 자동 갱신 전이라 일부 법령만 채워져 있습니다.';

  /* ── 안내서 ── */
  $('guides').innerHTML = (MAP.guides || []).map(g => `
    <li><time>${g.date ? esc(g.date.replace('-', '.')) : '수시 개정'}</time>
    <div><div class="tl-title">${esc(g.title)}</div><div class="tl-desc">${esc(g.note)}</div></div></li>`).join('');

  /* ── 시작 ── */
  const start = location.hash.slice(1);
  if (byId[start]) state.sel = start;
  drawGraph(); renderPanel();
  window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (byId[id] && id !== state.sel) select(id); });
})();
