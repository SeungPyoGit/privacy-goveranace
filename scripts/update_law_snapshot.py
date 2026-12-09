#!/usr/bin/env python3
"""개인정보 법 지도 — 개정 이력 자동 갱신

data/lawmap.json에 등록된 법령·고시를 국가법령정보 공동활용 Open API(law.go.kr/DRF)로 조회해
data/law-snapshot.json에 공포·시행 이력을 쌓는다. 페이지 본문(조문 해설)은 건드리지 않는다.
새 개정이 감지되면 data/law-changes.md에 요약을 남기고, GitHub Actions 출력 changed=true를 설정한다.

사용법
  LAW_OC=발급받은OC python scripts/update_law_snapshot.py
  python scripts/update_law_snapshot.py --selftest     # API 없이 병합 로직만 점검

OC는 open.law.go.kr에서 Open API 사용 신청 후 받은 아이디(이메일 @ 앞부분)다.
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP_PATH = os.path.join(ROOT, "data", "lawmap.json")
SNAP_PATH = os.path.join(ROOT, "data", "law-snapshot.json")
CHANGES_PATH = os.path.join(ROOT, "data", "law-changes.md")
API = "https://www.law.go.kr/DRF/lawSearch.do"
KST = dt.timezone(dt.timedelta(hours=9))

NAME_KEYS = ("법령명한글", "법령명", "행정규칙명")
DATE_KEYS = {"공포일자": ("공포일자", "발령일자"), "시행일자": ("시행일자",)}
NO_KEYS = ("공포번호", "발령번호")
KIND_KEYS = ("법령구분명", "행정규칙종류")


def today():
    return dt.datetime.now(KST).strftime("%Y-%m-%d")


def norm(s):
    return "".join(str(s or "").split())


def ymd_dash(s):
    d = "".join(ch for ch in str(s or "") if ch.isdigit())[:8]
    return f"{d[:4]}-{d[4:6]}-{d[6:8]}" if len(d) == 8 else ""


def first(item, keys):
    for k in keys:
        if item.get(k) not in (None, ""):
            return str(item[k]).strip()
    return ""


def fetch_json(params):
    url = API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "privacy-gov-map/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read().decode("utf-8", "replace")
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        raise RuntimeError("JSON이 아닌 응답: " + raw[:200].replace("\n", " "))


def find_items(obj):
    """응답 구조가 target마다 조금씩 달라서, 이름 키를 가진 dict 목록을 재귀로 찾는다."""
    out = []
    if isinstance(obj, dict):
        if any(k in obj for k in NAME_KEYS):
            out.append(obj)
        for v in obj.values():
            out.extend(find_items(v))
    elif isinstance(obj, list):
        for v in obj:
            out.extend(find_items(v))
    return out


def to_entry(item, source):
    return {
        "제개정구분명": first(item, ("제개정구분명", "제개정구분")),
        "공포일자": ymd_dash(first(item, DATE_KEYS["공포일자"])),
        "시행일자": ymd_dash(first(item, DATE_KEYS["시행일자"])),
        "공포번호": first(item, NO_KEYS).lstrip("제").rstrip("호"),
        "구분": first(item, KIND_KEYS),
        "id": first(item, ("법령ID", "행정규칙ID")),
        "serial": first(item, ("법령일련번호", "행정규칙일련번호")),
        "source": source,
    }


def query(oc, name, kind, fetch=fetch_json):
    """법령: target=law(현행) + target=eflaw(시행일 기준, 시행예정 포함). 행정규칙: target=admrul."""
    calls = []
    if kind == "admrul":
        calls.append(("admrul", {"target": "admrul"}))
    else:
        calls.append(("law", {"target": "law"}))
        calls.append(("eflaw", {"target": "eflaw"}))
        calls.append(("eflaw-nw2", {"target": "eflaw", "nw": "2"}))
    found, errors = [], []
    for tag, extra in calls:
        params = {"OC": oc, "type": "JSON", "query": name, "display": "100"}
        params.update(extra)
        try:
            data = fetch(params)
        except Exception as e:  # 한 호출이 실패해도 나머지로 계속 진행
            errors.append(f"{tag}: {e}")
            continue
        for it in find_items(data):
            if norm(first(it, NAME_KEYS)) == norm(name):
                ent = to_entry(it, tag)
                if ent["공포번호"] or ent["시행일자"]:
                    found.append(ent)
        if fetch is fetch_json:
            time.sleep(0.4)
    return found, errors


def key(e):
    return (e.get("공포번호", ""), e.get("시행일자", ""))


def merge(snapshot, name, entries, checked):
    rec = snapshot.setdefault("laws", {}).setdefault(name, {"history": []})
    hist = rec.setdefault("history", [])
    existing = {key(e): e for e in hist}
    added = []
    for e in entries:
        k = key(e)
        if k in existing:
            old = existing[k]
            # 초기값(seed)을 API 값으로 확인·보강한다
            if str(old.get("source", "")).startswith("seed"):
                old.update({kk: vv for kk, vv in e.items() if vv})
            continue
        # 같은 공포번호인데 시행일만 바뀐 경우(시행일 정정·분할 시행)도 새 행으로 남긴다
        hist.append(e)
        existing[k] = e
        added.append(e)
    hist.sort(key=lambda x: (x.get("시행일자", ""), x.get("공포일자", "")))
    rec["checked"] = checked
    rec["status"] = "ok" if hist else "not_found"
    return added


def main():
    if "--selftest" in sys.argv:
        return selftest()
    oc = os.environ.get("LAW_OC", "").strip()
    if not oc:
        print("LAW_OC가 없습니다. 저장소 Settings › Secrets › Actions에 LAW_OC를 등록하세요.", file=sys.stderr)
        return 2

    with open(MAP_PATH, encoding="utf-8") as f:
        lawmap = json.load(f)
    with open(SNAP_PATH, encoding="utf-8") as f:
        snapshot = json.load(f)

    checked = today()
    changes, problems = [], []
    # 초기값(seed)에서 처음 자동 갱신하는 실행은 기준선을 잡는 단계라 '새 개정'으로 보고하지 않는다
    baseline = snapshot.get("mode") != "auto"
    for law in lawmap["laws"]:
        name, kind = law["name"], law.get("kind", "law")
        entries, errors = query(oc, name, kind)
        if errors:
            problems.append(f"- {name}: " + "; ".join(errors))
        # 처음 확인하는 법령은 과거 연혁이 한꺼번에 들어오므로 보고하지 않고 기록만 한다.
        # 이미 이력이 있으면, 기존 최신 공포일 이후에 공포된 개정만 '새 개정'으로 보고한다.
        prev = snapshot.get("laws", {}).get(name, {}).get("history") or []
        prev_max = max((e.get("공포일자", "") for e in prev), default="")
        added = merge(snapshot, name, entries, checked)
        if not entries and not errors:
            problems.append(f"- {name}: 같은 이름의 법령을 찾지 못함")
        if added and prev and not baseline:
            for e in (x for x in added if x.get("공포일자", "") >= prev_max):
                changes.append(f"- **{name}** {e['제개정구분명']} · {e['구분']} 제{e['공포번호']}호 "
                               f"({e['공포일자']} 공포, {e['시행일자']} 시행)")
        print(f"{name}: {len(entries)}건 조회, 신규 {len(added)}건" + (f" (오류 {len(errors)})" if errors else ""))

    snapshot["checked_at"] = checked
    snapshot["mode"] = "auto"
    snapshot["note"] = "국가법령정보 공동활용 Open API로 자동 확인한 값입니다."
    with open(SNAP_PATH, "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=2)
        f.write("\n")

    if changes:
        body = [f"# 개인정보 법 지도 — 새 개정 감지 ({checked})", "",
                "아래 개정이 새로 확인되었습니다. 조문 해설(data/lawmap.json)을 검토한 뒤 "
                "해당 법령의 `reviewed`에 공포번호를 추가하고 `basis_date`를 갱신하세요.", ""] + changes
        if problems:
            body += ["", "### 조회 경고", ""] + problems
        with open(CHANGES_PATH, "w", encoding="utf-8") as f:
            f.write("\n".join(body) + "\n")
    elif os.path.exists(CHANGES_PATH):
        os.remove(CHANGES_PATH)

    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"changed={'true' if changes else 'false'}\n")
    if problems:
        print("\n조회 경고:\n" + "\n".join(problems))
    print(f"\n완료: 새 개정 {len(changes)}건")
    return 0


def selftest():
    """가짜 응답으로 조회·병합 로직을 점검한다."""
    fake = {
        "law": {"LawSearch": {"law": [
            {"법령명한글": "개인정보 보호법", "법령ID": "011357", "법령일련번호": "1", "공포일자": "20260310",
             "공포번호": "21445", "제개정구분명": "일부개정", "시행일자": "20260911", "법령구분명": "법률"},
            {"법령명한글": "개인정보 보호법 시행령", "공포일자": "20260910", "공포번호": "36671",
             "제개정구분명": "일부개정", "시행일자": "20260911", "법령구분명": "대통령령"}]}},
        "eflaw": {"LawSearch": {"law": {"법령명한글": "개인정보 보호법", "공포일자": "20260908", "공포번호": "21910",
                                        "제개정구분명": "일부개정", "시행일자": "20270309", "법령구분명": "법률"}}},
        "admrul": {"AdmRulSearch": {"admrul": [{"행정규칙명": "개인정보의 안전성 확보조치 기준", "발령일자": "20250101",
                                                 "발령번호": "2025-1", "제개정구분명": "일부개정", "시행일자": "20250101",
                                                 "행정규칙종류": "고시"}]}},
    }

    def fetch(params):
        t = params["target"]
        if params.get("nw"):
            raise RuntimeError("nw 미지원(테스트)")
        return fake.get(t, {})

    snap = {"laws": {"개인정보 보호법": {"history": [
        {"제개정구분명": "일부개정", "공포일자": "2026-03-10", "시행일자": "2026-09-11", "공포번호": "21445",
         "구분": "법률", "source": "seed"}]}}}
    ents, errs = query("TEST", "개인정보 보호법", "law", fetch)
    assert len(ents) == 2, ents
    assert len(errs) == 1, errs
    added = merge(snap, "개인정보 보호법", ents, "2026-12-09")
    assert [a["공포번호"] for a in added] == ["21910"], added
    h = snap["laws"]["개인정보 보호법"]["history"]
    assert h[0]["source"] == "law" and h[0]["id"] == "011357", h[0]
    assert h[-1]["시행일자"] == "2027-03-09"
    again = merge(snap, "개인정보 보호법", ents, "2026-12-10")
    assert again == [], again
    ents2, _ = query("TEST", "개인정보의 안전성 확보조치 기준", "admrul", fetch)
    assert ents2 and ents2[0]["공포번호"] == "2025-1" and ents2[0]["구분"] == "고시", ents2
    none, _ = query("TEST", "없는 법", "law", fetch)
    assert none == []
    print("selftest ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
