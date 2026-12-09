# 개인정보보호 거버넌스 맵

개인정보 보호법을 중심으로 한 **법 지도**, 상황별 **보호기술 모델 맵**, **개인정보보호 거버넌스 체크리스트**, 그리고 이 데이터를 근거로 내부 문서를 검토하는 **피드백 에이전트(Claude 스킬)** 를 모은 저장소입니다.

사이트: https://seungpyogit.github.io/privacy-goveranace/

| 페이지 | 내용 |
|---|---|
| [개인정보 법 지도](lawmap.html) | 개인정보 보호법·정보통신망법과 각 시행령, 고시 7종, 분야별 특별법, AI·데이터 관련 법 등 20개 법령을 조문 단위로 연결. 개정 이력 매일 자동 갱신 |
| [보호기술 모델 맵](modelmap.html) | 예/아니오 질문 26개를 따라 보호기술 24개 중 하나에 도착. 기술마다 근거 조문·주의점·안내서 |
| [거버넌스 체크리스트](checklist.html) | 조직·데이터·AI 활용을 고르면 7단계 점검표 생성. 진행률 저장, 인쇄, 마크다운 복사 |
| [피드백 에이전트](agent/privacy-review/SKILL.md) | 처리방침·기획서·위탁계약 등 내부 문서를 위 데이터로 검토하는 Claude 스킬 |

## 폴더 구조

```
index.html · lawmap.html · modelmap.html · checklist.html
assets/css/site.css
assets/js/common.js            공통 유틸
assets/js/lawmap.js            법 지도 화면
assets/js/modelmap-data.js     모델 맵 질문 트리·기술 카드 (내용 수정은 여기)
assets/js/modelmap.js          모델 맵 화면
assets/js/checklist.js         체크리스트 화면
data/lawmap.json               법령·조문 해설·법령 관계 (내용 수정은 여기)
data/law-snapshot.json         개정 이력 (자동 갱신 — 직접 고치지 않음)
data/checklist-rules.json      점검 규칙 (내용 수정은 여기)
agent/privacy-review/          피드백 에이전트 스킬 (references/는 자동 생성)
scripts/update_law_snapshot.py 개정 이력 갱신 (국가법령정보 Open API)
scripts/build_agent_refs.mjs   data → 에이전트 참고자료 동기화
.github/workflows/pages.yml        GitHub Pages 배포
.github/workflows/law-update.yml   매일 06:17(한국시간) 개정 확인 → 커밋 → 재배포 → 새 개정이면 이슈 생성
```

## 처음 설정

1. **GitHub Pages**: Settings › Pages › Build and deployment › Source를 **GitHub Actions**로 바꿉니다.
2. **국가법령정보 Open API 키**: [open.law.go.kr](https://open.law.go.kr)에서 Open API 사용을 신청하고, 승인되면 OC 값(가입 아이디의 @ 앞부분)을 Settings › Secrets and variables › Actions에 `LAW_OC`라는 이름으로 등록합니다. 신청서의 서버 IP 칸은 GitHub Actions처럼 고정 IP가 없는 환경이면 대표 IP를 적어도 되는 것으로 안내되고 있지만, 호출이 막히면 법제처에 문의하세요.
3. Actions 탭에서 **법령 개정 자동 갱신**을 한 번 수동 실행(Run workflow)합니다. 첫 실행은 기준선을 잡는 단계라 이슈를 만들지 않고, 초기값을 실제 API 값으로 확인·교체합니다.

## 개정이 감지되면

워크플로가 "새 개정 감지" 이슈를 엽니다. 해당 법령의 조문 해설을 `data/lawmap.json`에서 검토·수정한 뒤,

- 그 법령의 `reviewed`에 새 공포번호를 추가하고
- 맨 위 `basis_date`를 검토한 날짜로 바꾸면

법 지도의 '검토 필요' 표시가 사라집니다. 페이지 본문은 자동으로 다시 쓰지 않고, 데이터(개정 이력)만 자동 갱신합니다. 시행일이 지나면 '시행 예정' → '현행' 전환은 브라우저가 오늘 날짜로 계산하므로 데이터 갱신 없이도 바로 반영됩니다.

## 피드백 에이전트 쓰기

`agent/privacy-review` 폴더가 Claude 스킬입니다. 이 폴더를 zip으로 묶어(`privacy-review.skill`) Claude에 스킬로 추가하면, 내부 문서를 올리고 "개인정보 검토해 줘"라고 할 때 이 사이트의 데이터를 근거로 검토 보고서를 만듭니다. 스킬은 사이트의 최신 데이터를 먼저 읽고, 접근할 수 없으면 `references/`의 사본을 씁니다.

내용(`data/*.json`, `modelmap-data.js`)을 고친 뒤에는 `node scripts/build_agent_refs.mjs`로 사본을 맞춰 주세요. 매일 갱신 워크플로도 이 동기화를 함께 실행합니다.

## 로컬에서 보기

```bash
python3 -m http.server 8000   # http://localhost:8000
python3 scripts/update_law_snapshot.py --selftest   # 갱신 스크립트 점검
```

## 참고

- 구성은 [AI Study](https://yangguibee.github.io/)의 AI관련법 지도·모델 맵·AI거버넌스 체크리스트를 벤치마킹했습니다.
- 법령 원문: 국가법령정보센터(law.go.kr). 이 저장소의 해설은 학습·연구용 요약이며 법률 자문이나 정부기관의 공식 해석이 아닙니다.
