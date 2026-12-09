#!/usr/bin/env node
// 피드백 에이전트(스킬)의 참고 자료를 사이트 데이터에서 다시 만든다.
//   node scripts/build_agent_refs.mjs
// data/*.json → agent/privacy-review/references/*.json (복사)
// assets/js/modelmap-data.js → agent/privacy-review/references/protection-tech.md (변환)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF = path.join(ROOT, 'agent', 'privacy-review', 'references');
fs.mkdirSync(REF, { recursive: true });

for (const f of ['lawmap.json', 'law-snapshot.json', 'checklist-rules.json']) {
  fs.copyFileSync(path.join(ROOT, 'data', f), path.join(REF, f));
}

const src = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'modelmap-data.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(src + '\nthis.OUT = { MM_BASIS, FAMILIES, FLOW_START, FLOW, TECH };', ctx);
const { MM_BASIS, FAMILIES, FLOW_START, FLOW, TECH } = ctx.OUT;

const L = [];
L.push('# 보호기술 모델 맵 (에이전트 참고용)', '');
L.push(`기준일 ${MM_BASIS}. 사이트의 assets/js/modelmap-data.js에서 자동 생성한 파일이므로 직접 고치지 말고 원본을 고친 뒤 scripts/build_agent_refs.mjs를 실행하세요.`, '');
L.push('## 질문 트리', '', '각 줄은 `질문 id: 질문 — 예 → 다음 / 아니오 → 다음` 형식입니다. 시작은 `' + FLOW_START + '`입니다.', '');
for (const [id, q] of Object.entries(FLOW)) {
  const nx = v => v.startsWith('tech:') ? `**${TECH[v.slice(5)].name}**(${v.slice(5)})` : v;
  L.push(`- \`${id}\`: ${q.text} — 예 → ${nx(q.yes)} / 아니오 → ${nx(q.no)}`);
}
L.push('', '## 기술 카드', '');
for (const [fk, f] of Object.entries(FAMILIES)) {
  L.push(`### ${f.label}`, '', f.desc, '');
  for (const [id, t] of Object.entries(TECH).filter(([, t]) => t.fam === fk)) {
    L.push(`#### ${t.name} (\`${id}\`)`, '', t.one, '', t.what, '');
    L.push('- 이럴 때: ' + t.when.join(' / '));
    L.push('- 주의: ' + t.caution.join(' / '));
    L.push('- 근거: ' + t.law.map(l => `${l.name}${l.art ? ' ' + l.art : ''}(${l.note})`).join('; '));
    if (t.guide.length) L.push('- 안내서: ' + t.guide.join('; '));
    if (t.next.length) L.push('- 함께 볼 기술: ' + t.next.map(n => TECH[n].name).join(', '));
    L.push('');
  }
}
fs.writeFileSync(path.join(REF, 'protection-tech.md'), L.join('\n'));
console.log('agent references rebuilt:', fs.readdirSync(REF).join(', '));
