// 와와학습학원 (wstudycenter.com) 정적 페이지 생성기
// 실행: node build.js  → 폴더 루트에 페이지 생성 (center 저장소와 같은 배포 패턴)
const fs = require('fs');
const path = require('path');
const BRANCHES = require('./data/branches.json');
const VIDEOS = require('./data/videos.json');
const COPY = require('./lib/copy.js');
const SEASON = require('./lib/season.js');
// style.css 내용 해시를 ?v=로 붙여 CSS 변경 시 브라우저·CDN 캐시(max-age 600)를 자동으로 깬다 (2026-09-07)
const CSS_V = require('crypto').createHash('md5').update(fs.readFileSync(path.join(__dirname, 'assets/style.css'))).digest('hex').slice(0, 8);
const GUIDES = [...require('./lib/guides-habit.js'), ...require('./lib/guides-subject.js'), ...require('./lib/guides-grade.js')];
const REVIEWS = fs.existsSync(path.join(__dirname, 'data', 'reviews.json')) ? require('./data/reviews.json') : [];
const SCHOOL_GEO = fs.existsSync(path.join(__dirname, 'data', 'school-geo.json')) ? require('./data/school-geo.json') : {};
// 학교 좌표 찾기. 기준본 district 가 빈 지점(세종)은 빌드가 '세종시'로 채우지만 좌표 파일 키는 빈값('세종||새뜸중')이라 그 키로도 찾는다 (2026-11-10 점검 wstudy-A-4)
function schoolGeo(s) { return SCHOOL_GEO[`${s.region}|${s.district}|${s.name}`] || SCHOOL_GEO[`${s.region}||${s.name}`]; }

const ROOT = __dirname;
const DOMAIN = 'https://wstudycenter.com';
const BRAND = '와와학습학원';
const TEL = '010-4864-5345';
const PRIVACY_EMAIL = 'zskykr@naver.com';
const GAS = 'https://script.google.com/macros/s/AKfycbybsuTZMjzlp3HkkVaUX0IUFnNlSfnnN0DGThb-2BOIwZ8IyZNnMgkwoWOb_muHCEx5/exec';
const TRACKER = '<script defer src="https://xn--vb0by3y5wigqb.com/t.js" data-site="wstudy"></script>';
// 텍스트 선택·우클릭·F12 차단 스크립트(WAWA_AUTO_PROTECT)는 2026-09-17 점검(code#12)으로 뺐다. 학부모가 지점 주소를 복사해 지도 앱에 붙여 넣지 못하는 부작용이 있어
// 과외 4사이트(2026-09-15)와 같은 결정을 따른다. 다시 넣지 말 것.
const SUBJ_SLUG = { 영어: 'english', 수학: 'math', 국어: 'korean', 과학: 'science', 사회: 'social' };

// ── 유틸 ──
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; }
function pick(arr, key) { return arr[hash(key) % arr.length]; }
// 페이지별 날짜 — URL 시드 기반, 월 단위로만 변동 (학교별과외 seo.js pageDates와 같은 방식)
//   dateModified: 이번 달 안에서 시드로 고정한 날(1~28일). 아직 오지 않은 날이면 지난달 같은 날.
//   datePublished: 시드로 2026-07-13 ~ 2026-08-15 사이에 고정 분산 (빌드 시각과 무관).
//   sitemap <lastmod>도 같은 값을 쓴다. 주 단위 랜덤 회전은 넣지 말 것.
const SITE_LAUNCH_EPOCH = Date.UTC(2026, 6, 13);
const LAUNCH_SPAN_DAYS = 34; // 2026-07-13 ~ 2026-08-15
function seedHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
// 시드 발행일 구간(07-13~08-15)보다 뒤에 생긴 페이지와 본문을 다시 쓴 페이지 (data/page-dates.json, 2026-09-17 검증 퇴행 보완)
//   born[주소]    처음 공개한 날. datePublished는 이 날로 둔다(시드 날짜로 만든 날보다 앞선 발행일을 내세우지 않도록).
//   revised[주소] 본문을 크게 다시 쓴 날. 시드 수정일이 이보다 앞서면 이 날로 둔다(다음 달부터는 시드 날짜가 더 늦어 그대로 간다).
//   born은 빌드가 채운다: 직전 sitemap.xml에 없던 색인 페이지를 오늘(KST) 날짜로 적고 파일을 다시 쓴다.
//   revised는 원고를 크게 고쳤을 때 손으로 적는다. 날짜를 앞당기거나 주기적으로 바꾸는 데 쓰지 말 것.
const PAGE_DATES_FILE = path.join(__dirname, 'data', 'page-dates.json');
const PAGE_DATES = (() => { try { return JSON.parse(fs.readFileSync(PAGE_DATES_FILE, 'utf8')); } catch (e) { return {}; } })();
for (const k of ['born', 'revised']) if (!PAGE_DATES[k] || typeof PAGE_DATES[k] !== 'object') PAGE_DATES[k] = {};
const TODAY_KST = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
function dateKey(seed) {
  let s = String(seed == null ? '' : seed);
  try { s = decodeURIComponent(s); } catch (e) {}
  return '/' + s.replace(/^\/+/, ''); // '/busan/bukgu/' 형태로 정규화 (shell·sitemap이 같은 시드를 쓰도록)
}
// 직전 빌드의 사이트맵 주소. 파일이 없거나 비정상적으로 작으면(1,000개 미만) 새 페이지 판정을 하지 않는다.
const PREV_SITEMAP = (() => {
  try {
    const xml = fs.readFileSync(path.join(__dirname, 'sitemap.xml'), 'utf8');
    const set = new Set([...xml.matchAll(/<loc>https:\/\/wstudycenter\.com([^<]*)<\/loc>/g)].map((m) => dateKey(m[1])));
    return set.size >= 1000 ? set : null;
  } catch (e) { return null; }
})();
const PAGE_BORN_NEW = [];
function noteNewPage(seed) {
  if (!PREV_SITEMAP) return;
  const k = dateKey(seed);
  if (PREV_SITEMAP.has(k) || PAGE_DATES.born[k]) return;
  PAGE_DATES.born[k] = TODAY_KST;
  PAGE_BORN_NEW.push(k);
}
function pageDates(seed) {
  const s = dateKey(seed);
  const h = seedHash(s);
  const h2 = seedHash('m:' + s);
  const born = PAGE_DATES.born[s];
  const revised = PAGE_DATES.revised[s];
  const published = born ? new Date(born + 'T00:00:00Z') : new Date(SITE_LAUNCH_EPOCH + (h % LAUNCH_SPAN_DAYS) * 86400000);
  // DATE_FREEZE=YYYY-MM-DD: 월 단위 수정일 회전의 기준일만 고정한다(지점·링크만 바꾸는 빌드에서 1,000장 날짜가 한꺼번에 도는 것 방지).
  // 새 페이지 공개일(born)은 실제 오늘(TODAY_KST)로 적힌다. 2026-10-15 추가 — 전에는 Date.now 자체를 바꿔 돌렸다.
  const nowKst = process.env.DATE_FREEZE ? new Date(process.env.DATE_FREEZE + 'T12:00:00Z') : new Date(Date.now() + 9 * 3600 * 1000); // KST 기준 오늘
  const y = nowKst.getUTCFullYear();
  const m = nowKst.getUTCMonth();
  const dayOff = h2 % 28;
  let modified = new Date(Date.UTC(y, m, 1 + dayOff));
  if (modified.getTime() > nowKst.getTime()) modified = new Date(Date.UTC(y, m - 1, 1 + dayOff));
  if (revised && modified.getTime() < new Date(revised + 'T00:00:00Z').getTime()) modified = new Date(revised + 'T00:00:00Z');
  if (modified.getTime() < published.getTime()) modified = published; // 수정일이 발행일보다 앞설 수 없음
  const iso = (d) => d.toISOString().slice(0, 10);
  return { datePublished: iso(published), dateModified: iso(modified) };
}
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function write(rel, html) {
  const p = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, html, 'utf8');
  urls.push(rel.replace(/index\.html$/, '').replace(/\\/g, '/'));
}
// "초3,초4,초5,중1,중2" → "초3~초5, 중1~중2" (연속 구간 축약)
const GRADE_SEQ = ['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];
function gradeRange(g) {
  if (!g) return g;
  const idx = String(g).split(',').map((s) => GRADE_SEQ.indexOf(s.trim())).filter((i) => i >= 0).sort((a, b) => a - b);
  if (!idx.length) return g;
  const runs = [];
  let s = idx[0], p = idx[0];
  for (let k = 1; k < idx.length; k++) {
    if (idx[k] === p) continue;
    if (idx[k] === p + 1) { p = idx[k]; continue; }
    runs.push([s, p]); s = p = idx[k];
  }
  runs.push([s, p]);
  return runs.map(([a, b]) => (a === b ? GRADE_SEQ[a] : `${GRADE_SEQ[a]}~${GRADE_SEQ[b]}`)).join(', ');
}
// 데이터 공백 정리 — "( 대림프라자" 같은 원본 표기 정돈
function cleanTxt(s) { return String(s || '').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/[ \t]+/g, ' ').trim(); }
// 수업 시간 칸 표시용 정규화 (기준본 branches.json은 그대로 둔다 — 2026-09-17 점검 copy#15)
// 주말 칸은 지점이 손으로 적은 메모('주말불가', '가능함', '조율', 특강 광고 문구 등)라 정해진 표현으로만 옮긴다. wawaguide weekendOf와 같은 규칙.
function weekendTxt(b) {
  const s = String(b.weekend || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/둘\s*다\s*불가/.test(s) || /^주말\s*불가$/.test(s)) return '주말 수업 없음';
  // '토일부가능'은 토요일에 일부 과목만 가능하다는 뜻이다(2026-09-18). '토요일 일부 가능'·'일요일 일부 가능'도 같게 본다
  if (/일부/.test(s)) { const d = /일요일/.test(s) ? (/토요일|토\s/.test(s) ? '토·일' : '일요일') : '토요일'; return `${d} 일부 과목 수업 있음(과목·시간은 상담 시 안내)`; }
  const sat = /토/.test(s) && !/토요일[^,/.]*불가/.test(s);
  const sun = /일요일|토\s*[.,/]\s*일|토일/.test(s) && !/일요일\s*불가/.test(s);
  if (sat && sun && /자습/.test(s)) return '토요일 수업 있음, 시험 기간 일요일 자습 운영(상담 시 안내)';
  if (sat && sun) return '토·일 수업 있음(요일·과목은 상담 시 안내)';
  if (sat) return '토요일 수업 있음(과목·시간은 상담 시 안내)';
  if (sun) return '일요일 수업 있음(과목·시간은 상담 시 안내)';
  if (/시험|내신/.test(s)) return '시험 기간에 주말 수업 운영(상담 시 안내)';
  if (/보강/.test(s)) return '주말 보강 수업 운영(상담 시 안내)';
  if (/조율|협의/.test(s)) return '주말 수업은 상담 시 조율';
  if (/가능/.test(s)) return '주말 수업 있음(상담 시 안내)';
  return '';
}
// 평일 칸: 띄어쓰기 통일('평일오후1시이후' → '평일 오후 1시 이후', '2시반' → '2시 30분').
// 원자료가 '평일 오전 11시 이후'인 지점(반월당·비전·내발산)은 오전 수업을 안내하지 않는 정책이라 시각을 적지 않되,
// 원자료와 어긋나는 '평일 오후'로 바꿔 쓰지도 않는다. '평일'만 두고 시작 시간은 상담 안내로 돌린다 (2026-09-17 검증 퇴행 보완).
function openTimeTxt(b) {
  let t = String(b.open_time || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (/오전/.test(t)) return '평일 수업(시작 시간은 상담 시 안내)';
  return t.replace(/평일\s*오후\s*/, '평일 오후 ').replace(/(\d)시반/, '$1시 30분').replace(/(\d)시(\d)/, '$1시 $2').replace(/(시|분)\s*이후/, '$1 이후').trim();
}
function hoursTxt(b) { return [openTimeTxt(b) || '상담 시 안내', weekendTxt(b)].filter(Boolean).join(' · '); }

// 수강료: wcoachingcenter.com과 동일한 회비 표 (와와회비A/B, 학년 × 주2·3·5회 월액)
const FEE_TABLES = {
  A: { 초등: ['160,000', '230,000', '370,000'], 중등: ['172,000', '247,000', '397,000'], 고등: ['195,000', '280,000', '450,000'] },
  B: { 초등: ['140,000', '200,000', '320,000'], 중등: ['152,000', '217,000', '347,000'], 고등: ['175,000', '250,000', '400,000'] },
};
// 요금 등급: data/branches.json fee_type(원본 엑셀 '회비종류'). 'A'가 들어 있으면 와와회비A, 나머지(오타 '와외회비B' 포함)는 B.
function feeGrade(b) { return /A/.test(b.fee_type || '') ? 'A' : 'B'; }
// 1회 수업 시간(분) — '90분'처럼 단위가 붙은 값도 숫자로 읽는다. 20분 이하(원자료 오기)는 상담 안내로.
function lessonMin(v) { const n = parseInt(String(v == null ? '' : v).replace(/[^\d]/g, ''), 10); return n > 20 ? `${n}분` : '상담 시 안내'; }
// 교습비를 보여 주는 곳마다 붙이는 표기: 정식 학원 명칭 · 교육청 등록번호 · 교습비 공시 자료 (와와 마케팅 가이드 필수 표기)
function feeWho(b) {
  return `<span class="fw-name">${esc(b.office || BRAND + ' ' + b.name)}</span>${b.reg ? `<span class="fw-reg">등록번호 ${esc(b.reg)}</span>` : ''}${b.fee_link ? `<a class="fee-doc" href="${esc(b.fee_link)}" target="_blank" rel="noopener">교습비 공시 자료</a>` : ''}`;
}
function feeSection(b) {
  const t = FEE_TABLES[feeGrade(b)];
  const mins = { 초등: b.time_elem, 중등: b.time_mid, 고등: b.time_high };
  const rows = Object.entries(t).map(([lv, p]) => `<tr><th>${lv}</th><td class="tm">${lessonMin(mins[lv])}</td><td>${p[0]}</td><td>${p[1]}</td><td>${p[2]}</td></tr>`).join('');
  return `<h2 id="fee">수강료 안내</h2><p style="color:var(--ink-soft);font-size:14px;margin-bottom:4px">${esc(b.name)}의 월 교습비 기준표(원)입니다. 지점에 등록된 교습비는 표 아래 교습비 공시 자료에서 확인할 수 있고, 수업 시간과 횟수는 상담에서 정합니다.</p>
<div class="tbl-scroll" tabindex="0" role="region" aria-label="수강료 표"><table class="info-table fee-table"><thead><tr><th>학년</th><th class="tm">1회 수업</th><th>주2회</th><th>주3회</th><th>주5회</th></tr></thead><tbody>${rows}</tbody></table></div><div class="fee-legal">${feeWho(b)}</div>`;
}
// 학교 페이지용: 해당 학교 학년(초/중/고)에 맞춘 지점별 교습비. 지점마다 금액 줄 바로 아래에 그 금액의 학원 명칭·등록번호·공시 자료 줄을 붙인다.
// up: 학교 페이지(깊이 4)는 '../../', 학교 아래 시즌 페이지(깊이 5)는 '../../../' — 시군구 폴더까지 올라가는 경로
function schoolFeeSection(s, up = '../../') {
  const lv = s.level === '초' ? '초등' : s.level === '중' ? '중등' : '고등';
  const minKey = { 초등: 'time_elem', 중등: 'time_mid', 고등: 'time_high' }[lv];
  const many = s.branches.length > 1;
  const rows = s.branches.map((b) => {
    const p = FEE_TABLES[feeGrade(b)][lv];
    return `<tr class="fee-row"><th><a href="${up}${b.branch_slug}/#fee" style="color:var(--brick);font-weight:600">${esc(b.name)}</a></th><td class="tm">${lessonMin(b[minKey])}</td><td>${p[0]}</td><td>${p[1]}</td><td>${p[2]}</td></tr><tr class="fee-who"><td colspan="5"><div class="fee-legal">${feeWho(b)}</div></td></tr>`;
  }).join('');
  return `<h2 id="fee">${esc(s.name)} 학생 수강료 안내</h2><p style="color:var(--ink-soft);font-size:14px;margin-bottom:4px">${lv}부 월 교습비 기준표(원)입니다. ${many ? '지점마다 금액과 1회 수업 시간이 다를 수 있어 지점별로 나눠 적었고, ' : ''}금액 아래에 학원 정식 명칭과 교육청 등록번호, 교습비 공시 자료를 함께 두었습니다. 수업 시간과 횟수는 상담에서 정합니다.</p>
<div class="tbl-scroll" tabindex="0" role="region" aria-label="지점별 수강료 표"><table class="info-table fee-table"><thead><tr><th>지점</th><th class="tm">1회 수업</th><th>주2회</th><th>주3회</th><th>주5회</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ── 데이터 구조화 ──
// 학교명 정규화: "쌍용초.미라초." / "나곡중/보라중/상갈중" / "양덕중 장흥중"처럼 붙은 항목을 분리 (경로 문자 제거)
// 공백·쉼표도 나눈다 — 공백으로 이어 적은 항목이 학교 하나로 묶여 가짜 학교 페이지 18쪽이 생겼다 (2026-09-17 점검 code#1·copy#1, 기준본도 같이 고침)
function normSchools(arr) {
  const out = [];
  for (const s of arr || []) for (const p of String(s).split(/[./\\,\s]+/)) { const t = p.trim(); if (t.length >= 2 && !out.includes(t)) out.push(t); }
  return out;
}
// 본사 시트에 두 학교가 붙어 온 이름 — 나누어 학교급에 맞는 칸에 넣는다 (2026-12-22 점검 21번, 원스텝센터 build-data.mjs SCHOOL_SPLIT 과 같은 표).
// 기준본은 나누어 고쳤지만 본사 시트는 아직 붙어 있어 다음 자료 반영 때 다시 들어올 수 있다 — 이 표는 남겨 둔다.
const SCHOOL_SPLIT = { 오현초호매실중: ['오현초', '호매실중'] };
function splitJoined(b) {
  const F = { 초: 'schools_elem', 중: 'schools_mid', 고: 'schools_high' };
  for (const f of Object.values(F)) for (const s of [...(b[f] || [])]) {
    const parts = SCHOOL_SPLIT[String(s).trim()];
    if (!parts) continue;
    DATA_WARN.push(`${b.name} ${f} 두 학교가 붙은 이름: "${s}" → ${parts.join(', ')} (기준본도 고칠 것)`);
    const i = b[f].indexOf(s);
    b[f].splice(i, 1, ...parts.filter((p) => F[p.slice(-1)] === f));
    for (const p of parts) { const to = F[p.slice(-1)]; if (to !== f) (b[to] = b[to] || []).push(p); }
  }
}
// 데이터 점검 경고 — 기준본 오타가 제목·H1으로 번지기 전에 빌드 로그에서 보이게 한다 (2026-09-17 점검 code#3)
const DATA_WARN = [];
const regions = {}; // region_slug -> {name, districts: {district_slug: {name, branches:[]}}}
for (const [name, b] of Object.entries(BRANCHES)) {
  b.name = name;
  splitJoined(b);
  for (const f of ['schools_elem', 'schools_mid', 'schools_high']) for (const s of b[f] || []) if (/[\s,]/.test(String(s).trim())) DATA_WARN.push(`${name} ${f} 학교 항목에 공백·쉼표: "${s}"`);
  if (!/(동|읍|면|가|리)$/.test(b.dong || '')) DATA_WARN.push(`${name} dong이 동·읍·면·가·리로 끝나지 않음: "${b.dong}"`);
  { const stem = String(b.dong || '').replace(/(동|읍|면|가|리)$/, ''); if (stem && ![b.nearby_text, b.address, name].some((t) => String(t || '').includes(stem))) DATA_WARN.push(`${name} dong "${b.dong}"이 주소·주변 안내·지점명에 없음 (오타인지 확인)`); }
  // 시군구가 없는 세종특별자치시는 '세종시'로 채운다. URL 슬러그(unknown)는 이미 색인된 주소라 바꾸지 않는다 (copy#6)
  if (!b.district) { DATA_WARN.push(`${name} district 빈값 → 대체 표기`); b.district = b.region === '세종' ? '세종시' : b.region; }
  // 동탄 지점은 동 이름만 쓰면 '목동'처럼 다른 지역과 겹친다. 제목·H1·칩에 쓰는 동 표기에 '동탄'을 붙인다 (기준본은 그대로)
  if (/^동탄/.test(name) && b.dong && !b.dong.includes('동탄')) b.dong = '동탄 ' + b.dong;
  b.schools_elem = normSchools(b.schools_elem);
  b.schools_mid = normSchools(b.schools_mid);
  b.schools_high = normSchools(b.schools_high);
  b.address = cleanTxt(b.address);
  // 지점 원문 안내의 느낌표('4층입니다!')는 안내문 톤에 맞춰 마침표로 (표시용, 기준본은 그대로)
  if (b.location_guide) b.location_guide = String(b.location_guide).split(/\n+/).map((x) => cleanTxt(x).replace(/!+/g, '.')).filter(Boolean).join('\n');
  const r = (regions[b.region_slug] = regions[b.region_slug] || { name: b.region, slug: b.region_slug, districts: {} });
  const d = (r.districts[b.district_slug] = r.districts[b.district_slug] || { name: b.district, slug: b.district_slug, branches: [] });
  d.branches.push(b);
}
// 시도+시군구 표기: '세종 세종시'처럼 겹치면 시군구만 쓴다
function rdName(region, district) { return district && district.startsWith(region) ? district : [region, district].filter(Boolean).join(' '); }
// 다른 시도에도 같은 이름이 있는 시군구(북구·중구·서구·남구)는 큰 제목에 시도를 붙인다: '부산 북구' (2026-12-22 점검 116번 — 지점이 있는 시군구끼리 견준다)
const DISTRICT_DUP = (() => { const n = {}; for (const r of Object.values(regions)) for (const d of Object.values(r.districts)) n[d.name] = (n[d.name] || 0) + 1; return n; })();
function districtH1(r, d) { return DISTRICT_DUP[d.name] > 1 ? rdName(r.name, d.name) : d.name; }
// 과목 개설 학교급: grades_by_subject[과목]에 그 학교급(초·중·고) 학년이 있으면 개설. 값이 비면 개설 정보가 없는 것이라 막지 않는다 (2026-09-17 점검 code#2)
function offered(b, subj, level) {
  const g = String((b.grades_by_subject || {})[subj] || '').trim();
  if (!g) return true;
  return g.split(',').some((x) => x.trim()[0] === level);
}
function subjLevels(b, subj) {
  const g = String((b.grades_by_subject || {})[subj] || '').trim();
  if (!g) return null;
  const set = new Set(g.split(',').map((x) => x.trim()[0]));
  const lv = ['초', '중', '고'].filter((c) => set.has(c));
  return lv.length ? lv : null;
}
// ── 자료 조건이 붙은 문구 변형 고르기 (2026-11-25 점검: 과목·학년을 박아 쓴 문구가 지점 자료 grades_by_subject 보다 넓게 말하던 것) ──
// 조건은 lib/copy.js·season.js 의 need(…)(형식은 copy.js 머리말). 지점 묶음(brs) 가운데 한 곳이라도 그 과목을 그 학년에 열면 맞다.
const LV_GRADES = { 초: GRADE_SEQ.slice(0, 6), 중: GRADE_SEQ.slice(6, 9), 고: GRADE_SEQ.slice(9) };
// 지점 b 가 과목 sj 를 학년 grades 가운데 하나라도 여는가(grades 가 없으면 아무 학년이나). 학년 칸이 비면 offered() 처럼 막지 않는다
function opensAt(b, sj, grades) {
  if (!(b.subjects || []).includes(sj)) return false;
  const g = String((b.grades_by_subject || {})[sj] || '').trim();
  if (!g || !grades) return true;
  const set = g.split(',').map((x) => x.trim());
  return grades.some((x) => set.includes(x));
}
// 조건 목록이 모두 맞는가. 조건 { s: 과목, g: 학년·학년 목록·학교급 } — s 가 없으면 scope 과목(없으면 그 지점 과목 전체) 아무거나
function needMet(req, brs, scope = null) {
  return (req || []).every((r) => {
    const grades = r.g == null ? null : LV_GRADES[r.g] || [].concat(r.g);
    return brs.some((b) => (r.s ? [r.s] : scope || b.subjects || []).some((sj) => opensAt(b, sj, grades)));
  });
}
// 해시로 고른 변형이 조건에 맞으면 그대로 둔다(이미 나간 글을 흔들지 않는다). 해시로 고른 것이 needTrim 변형이면 has(과목, 학년)를 넘겨
// 자료에 없는 과목·학년 구절만 덜어 낸다(가장 작은 수정). 그 밖에는 맞는 변형 가운데 같은 키로 고르고, 맞는 변형이 없으면 needTrim 변형으로 덜어 낸다.
// by 는 그 칸이 원래 쓰던 고르기 함수(pick·COPY.pickBy). trim 변형도 없으면 빌드 로그에 남기고 해시로 고른 것을 쓴다.
const NEED_WARN = [];
function pickFit(arr, key, by, brs, scope = null) {
  const ok = (f) => !f.need || needMet(f.need, brs, scope);
  const p = by(arr, key);
  if (ok(p)) return p;
  const has = (sj, g) => needMet([{ s: sj, g }], brs, scope);
  if (p.trim) return (...a) => p(...a, has);
  const fit = arr.filter(ok);
  if (fit.length) return by(fit, key);
  const trims = arr.filter((f) => f.trim);
  if (!trims.length) { NEED_WARN.push(key); return p; }
  const t = by(trims, key);
  return (...a) => t(...a, has);
}
// description: 네이버 권고 80자 안에서 가장 긴 후보를 쓴다 (2026-09-17 점검 code#8). 후보는 긴 것부터 넘긴다.
function fitDesc(...cands) {
  const clean = cands.filter(Boolean).map((c) => String(c).replace(/\s+/g, ' ').trim());
  return clean.find((c) => c.length <= 80) || clean[clean.length - 1];
}
// 학교 인덱스: region/district/학교명 -> {level, branches:[]}
const schools = {};
for (const b of Object.values(BRANCHES)) {
  for (const [field, level] of [['schools_elem', '초'], ['schools_mid', '중'], ['schools_high', '고']]) {
    for (const s of b[field] || []) {
      const key = `${b.region_slug}/${b.district_slug}/${s}`;
      const e = (schools[key] = schools[key] || { name: s, level, region_slug: b.region_slug, district_slug: b.district_slug, region: b.region, district: b.district, branches: [] });
      if (!e.branches.includes(b)) e.branches.push(b);
    }
  }
}
const urls = [];

// ── 공통 레이아웃 ──
// rootAbs: 404.html처럼 어느 깊이의 주소에서든 같은 파일이 뜨는 페이지는 상대경로 대신 '/'로 시작하는 경로를 쓴다
function shell({ title, desc, canonical, body, depth, ld, ogTitle, footExtra, branch = '', robots = '', fixedDate = '', rootAbs = false }) {
  // 지점 페이지에서는 모든 상담 CTA 가 해당 지점을 달고 이동한다
  const cq = branch ? `?지점=${encodeURIComponent(branch)}` : '';
  const base = rootAbs ? '/' : depth ? '../'.repeat(depth) : './';
  // 페이지 LD + 브레드크럼 LD 병합 (@graph)
  const graph = [];
  if (ld) { if (ld['@graph']) graph.push(...ld['@graph']); else { const o = { ...ld }; delete o['@context']; graph.push(o); } }
  if (CRUMB_LD) { graph.push(CRUMB_LD); CRUMB_LD = null; }
  // 페이지 날짜 (URL 시드·월 단위) — WebPage LD + article:*_time 메타 + 브레드크럼 옆 표시 문구
  // fixedDate: 시행일이 본문에 적힌 페이지(개인정보처리방침)는 URL 시드 날짜 대신 그 날짜를 쓴다
  // 새 색인 페이지는 처음 만든 날을 born에 적어 발행일로 쓴다 (noindex 페이지는 사이트맵에 없으니 판정하지 않는다)
  if (!fixedDate && !/noindex/.test(robots)) noteNewPage(canonical.replace(DOMAIN, ''));
  const { datePublished, dateModified } = fixedDate ? { datePublished: fixedDate, dateModified: fixedDate } : pageDates(canonical.replace(DOMAIN, ''));
  graph.push({ '@type': 'WebPage', name: title, description: desc, url: canonical, datePublished, dateModified, inLanguage: 'ko-KR' });
  const ldJson = graph.length ? JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }) : '';
  const bodyOut = body.replace(/__UPD_ISO__/g, dateModified).replace(/__UPD_DOT__/g, dateModified.replace(/-/g, '.'));
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="google-site-verification" content="3P6p9NW99Ly9i5ZQceo8vY71GaL1MPSoS9gVdI0UXKk">
<meta name="naver-site-verification" content="3663cc9fe37352a1d7c03c5375c22ebb4275d9f4">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">${robots ? `\n<meta name="robots" content="${robots}">` : ''}
<meta property="og:type" content="website">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(ogTitle || title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:image" content="${DOMAIN}/assets/wawa-class.jpg">
<meta property="og:image:width" content="900">
<meta property="og:image:height" content="664">
<meta name="twitter:card" content="summary_large_image">
<meta property="article:published_time" content="${datePublished}T00:00:00+09:00">
<meta property="article:modified_time" content="${dateModified}T00:00:00+09:00">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="${DOMAIN}/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${base}assets/style.css?v=${CSS_V}">
${ldJson ? `<script type="application/ld+json">${ldJson}</script>` : ''}
</head>
<body>
<div class="topbar"><span>초·중·고 교과 전문 ${BRAND}</span><a href="tel:${TEL}">전화 상담</a></div>
<header class="site"><div class="in">
<a class="logo" href="${base}">와와학습학원<span class="dot">.</span></a>
<nav class="gnb"><a class="cta" href="${base}inquiry/${cq}">상담 신청</a></nav>
</div></header>
${bodyOut}
<footer class="site"><div class="in">
<div class="brand">${BRAND}</div>
전국 지점에서 초·중·고 교과 수업과 학교별 내신 관리를 합니다.<br>
<a href="tel:${TEL}">전화 상담</a> · <a href="${base}inquiry/${cq}">상담 신청</a> · <a href="${base}review/">수강후기</a> · <a href="${base}guide/">공부법 칼럼</a> · <a href="${base}final-exam/">기말고사 대비</a> · <a href="${base}next-grade/">겨울방학 다음 학년 준비</a> · <a href="${base}grade-calculator/">내신 등급 계산기</a> · <a href="${base}privacy/">개인정보처리방침</a><br>
학원 등록번호는 각 지점 페이지에 표기되어 있습니다. © ${BRAND}
<div style="margin-top:8px;font-size:12px;opacity:.8">광고전화는 정중히 사절합니다.</div>
<div style="margin-top:8px;font-size:12px;opacity:.8"><time datetime="${dateModified}">정보 업데이트 ${dateModified.replace(/-/g, '.')}</time></div>
${/assets\/(illust\/|wawa-class)/.test(body) ? '<div style="margin-top:8px;font-size:11px;opacity:.75">사진 출처: 와와학습코칭센터, AI로 이미지 생성</div>' : ''}
${footExtra ? `<div class="foot-reg">${footExtra}</div>` : ''}
</div></footer>
<div class="float-cta"><a class="f-form" href="${base}inquiry/${cq}">상담 문의</a><a class="f-tel" href="tel:${TEL}">전화 상담</a></div>
<div id="cOv" class="c-ov" hidden><div class="c-box"><button type="button" class="c-x" aria-label="닫기">×</button><iframe id="cFrame" title="상담 신청"></iframe></div></div>
<script>
(function(){
  if(location.search.indexOf('embed=1')>-1)return;
  var ov=document.getElementById('cOv'),fr=document.getElementById('cFrame');
  if(!ov)return;
  function openM(href){
    var u=new URL(href,location.href);
    u.searchParams.set('embed','1');
    fr.src=u.pathname+u.search;
    ov.hidden=false;document.body.style.overflow='hidden';
  }
  function closeM(){ov.hidden=true;fr.src='about:blank';document.body.style.overflow='';}
  document.addEventListener('click',function(e){
    var a=e.target.closest('a[href*="inquiry"]');
    if(!a)return;
    e.preventDefault();openM(a.getAttribute('href'));
  });
  ov.addEventListener('click',function(e){if(e.target===ov)closeM();});
  document.querySelector('.c-x').addEventListener('click',closeM);
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!ov.hidden)closeM();});
})();
(function(){
  // 썸네일 대체: 없는 해상도는 404여도 120x90 자리표시 이미지가 오므로 크기로 판단해 다음 후보로 교체
  function fb(img){var f=(img.dataset.fb||'').split(',').filter(Boolean);if(img.naturalWidth>120||!f.length)return;img.dataset.fb=f.slice(1).join(',');img.src=img.src.replace(/[^/]+\.jpg$/,f[0]+'.jpg');}
  var imgs=document.querySelectorAll('.frame[data-yt] img');
  for(var i=0;i<imgs.length;i++){(function(img){img.addEventListener('load',function(){fb(img)});img.addEventListener('error',function(){fb(img)});if(img.complete&&img.naturalWidth)fb(img);})(imgs[i]);}
  document.addEventListener('click',function(e){
    var f=e.target.closest('.frame[data-yt]');
    if(!f||f.classList.contains('on'))return;
    var ifr=document.createElement('iframe');
    ifr.src='https://www.youtube-nocookie.com/embed/'+f.getAttribute('data-yt')+'?autoplay=1&rel=0&playsinline=1';
    ifr.title=f.getAttribute('data-title')||'와와 영상';
    ifr.setAttribute('allow','accelerometer; autoplay; encrypted-media; picture-in-picture');
    ifr.setAttribute('allowfullscreen','');
    f.classList.add('on');f.innerHTML='';f.appendChild(ifr);
  });
})();
</script>
<script>document.documentElement.classList.add('js');(function(){var io='IntersectionObserver' in window?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('rv-in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px'}):null;document.querySelectorAll('.rv,.st').forEach(function(el){io?io.observe(el):el.classList.add('rv-in')});var hd=document.querySelector('header.site');if(hd){var t=false;window.addEventListener('scroll',function(){var s=window.scrollY>8;if(s!==t){t=s;hd.classList.toggle('hd-s',s)}},{passive:true})}var rm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;document.querySelectorAll('.blk-h').forEach(function(h){h.addEventListener('click',function(){if(window.innerWidth>=768)return;h.parentNode.classList.toggle('blk-open')})});document.querySelectorAll('.hero .stats .n').forEach(function(el){var m=el.textContent.match(/^([\\d,]+)(.*)$/);if(!m||rm)return;var to=parseInt(m[1].replace(/,/g,''),10),suf=m[2],t0=null,dur=1400;function step(ts){if(!t0)t0=ts;var p=Math.min(1,(ts-t0)/dur);p=1-Math.pow(1-p,3);el.textContent=Math.round(to*p).toLocaleString()+suf;if(p<1)requestAnimationFrame(step)}el.textContent='0'+suf;setTimeout(function(){requestAnimationFrame(step)},650)})})();</script>
${TRACKER}
</body>
</html>`;
}
let CRUMB_LD = null; // crumb() 직후 shell()이 소비 (페이지 생성이 동기라 안전)
function crumb(depth, items) {
  const base = '../'.repeat(depth);
  let html = `<div class="crumb"><a href="${base}">홈</a>`;
  let acc = base;
  let accUrl = DOMAIN + '/';
  const ldItems = [{ '@type': 'ListItem', position: 1, name: '홈', item: DOMAIN + '/' }];
  for (let i = 0; i < items.length; i++) {
    if (i < items.length - 1) {
      acc += items[i].slug + '/';
      accUrl += items[i].slug.split('/').map(encodeURIComponent).join('/') + '/';
      html += `<span>›</span><a href="${acc}">${esc(items[i].name)}</a>`;
      ldItems.push({ '@type': 'ListItem', position: i + 2, name: items[i].name, item: accUrl });
    } else {
      html += `<span>›</span>${esc(items[i].name)}`;
      ldItems.push({ '@type': 'ListItem', position: i + 2, name: items[i].name });
    }
  }
  CRUMB_LD = { '@type': 'BreadcrumbList', itemListElement: ldItems };
  // 날짜 토큰은 shell()이 페이지 dateModified로 치환 (crumb는 경로를 모르므로)
  return html + '</div>'; // 정보 업데이트 날짜는 푸터에 표시 (2026-09-07: 브레드크럼 옆 표기 제거)
}
// 유튜브: 썸네일+재생 버튼 파사드(제목바·로고 없이 노출, 누르면 iframe 자동재생). 쇼츠는 세로 크롭(wcoachingcenter와 동일)
// alt·aria-label·iframe title에는 유튜브 원제(v.title) 대신 cap을 쓴다. 원제에 '성적은 우리가 책임진다', '1등급', '합격생' 같은
// 보증·실적 문구가 있어 스크린리더·이미지 검색에 그대로 나가던 것을 막는다 (2026-09-17 점검 copy#12). videos.json의 title은 원제 기록으로만 둔다.
function video(v, cap) {
  if (!v) return '';
  const vert = !!v.shorts;
  const thumbs = vert ? ['oardefault', 'hqdefault'] : ['hq720', 'sddefault', 'hqdefault'];
  const label = cap || '와와 공식 채널 영상';
  return `<div class="video-box rv"><div class="frame${vert ? ' vertical' : ''}" data-yt="${v.id}" data-title="${esc(label)}"><img loading="lazy" src="https://i.ytimg.com/vi/${v.id}/${thumbs[0]}.jpg" data-fb="${thumbs.slice(1).join(',')}" alt="${esc(label)}" width="${vert ? 300 : 1280}" height="${vert ? 533 : 720}"><button type="button" class="yt-play" aria-label="${esc(label)} 재생"><span></span></button></div></div>`;
}
// 브랜드 영상 풀에서 고른 영상의 대체 텍스트 (특정 내용을 약속하지 않는 중립 문구)
const VIDEO_CAPS = ['와와 공식 채널 영상', '와와학습학원 관련 영상', '와와 유튜브 채널 영상'];
function ctaBand(b, depth) {
  const base = '../'.repeat(depth);
  const q = b ? '?지점=' + encodeURIComponent(b.name) : '';
  // 카카오 '장소' 링크는 등록업체 페이지로 연결돼 센터 대표번호가 노출된다.
  // 좌표 길찾기로만 보낸다 (2026-08-20). 되돌리지 말 것.
  // 링크 이름에 쉼표·슬래시가 남으면 카카오가 목적지 없는 화면이나 404로 보낸다 (노형·삼각산 등 7지점, 2026-09-17 점검 code#4).
  // 도로명+건물번호 뒤에 쉼표·괄호가 바로 붙는 주소도 끊고, 남은 쉼표·슬래시는 공백으로 바꾼다. 위치는 좌표가 정한다.
  const _road = (a) => {
    const t = String(a || '').trim();
    const m = t.match(/^(.*(?:로|길)\s*\d+(?:-\d+)?)(?=[\s,(/]|$)/);
    const r = m ? m[1].trim() : t.replace(/\s*(제?\S*\d+호|\S*\d+층)(?=[\s,(]|$).*$/, '').replace(/\s*와와\S*$/, '').replace(/\s+\d+$/, '').trim();
    return r.replace(/[,/]+/g, ' ').replace(/\s+/g, ' ').trim();
  };
  const kko = b && b.lat && b.lng
    ? `https://map.kakao.com/link/to/${encodeURIComponent(_road(b.address) || b.name || '')},${b.lat},${b.lng}`
    : '';
  return `<div class="cta-band"><div class="t">상담 안내</div><div class="d">${pick(['학생의 학교, 학년, 현재 성적을 알려 주시면 필요한 수업을 구체적으로 안내해 드립니다.', '학교와 학년, 궁금한 과목을 남겨 주시면 지점에서 연락드려 수업 방법과 시간을 안내합니다.', '지금 성적과 다니는 학교를 알려 주시면 어느 단원부터 시작하면 좋을지 상담에서 정리해 드립니다.'], ((b && b.name) || 'home') + 'cta')}</div><div class="btns"><a class="tel" href="tel:${TEL}">전화 상담</a><a class="form" href="${base}inquiry/${q}">상담 신청서 작성</a>${kko ? `<a class="map" href="${kko}" target="_blank" rel="noopener">카카오맵 길찾기</a>` : ''}</div></div>`;
}
function faqHtml(items, ctx) {
  const ld = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [] };
  let html = '<h2>자주 묻는 질문</h2><div class="faq">';
  for (const f of items) {
    const a = f.a(ctx);
    html += `<details><summary>${esc(f.q)}</summary><p>${esc(a)}</p></details>`;
    ld.mainEntity.push({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: a } });
  }
  return { html: html + '</div>', ld };
}
// 관련 칼럼 링크 블록
function guideLinks(slugs, depth, title) {
  const base = '../'.repeat(depth);
  const items = slugs.map((s) => GUIDES.find((g) => g.slug === s)).filter(Boolean);
  if (!items.length) return '';
  return `<h2>${title || '함께 읽을 공부법 칼럼'}</h2><div class="chips st">${items.map((g) => `<a href="${base}guide/${g.slug}/">${esc(g.title)}</a>`).join('')}</div>`;
}
const SUBJ_GUIDES = {
  영어: ['english-voca', 'english-grammar', 'exam-4weeks'],
  수학: ['math-wrong', 'math-advance', 'exam-4weeks'],
  국어: ['korean-textbook', 'korean-nonfiction', 'exam-4weeks'],
  과학: ['science-explain', 'science-calc', 'exam-4weeks'],
  사회: ['social-structure', 'social-essay', 'exam-4weeks'],
};
// 전문관 배지 (글로리드=국어, W+=수학·과학). W+ 배지 과목은 그 지점이 여는 과목만 — 은평점(W+)은 수학만 열어 '수학 전문관' (2026-11-25 점검 wplus-badge-science)
function specBadge(b) {
  if (b.name.includes('글로리드')) return '<span class="tag spec">국어 전문관</span>';
  if (b.name.includes('W+')) { const t = ['수학', '과학'].filter((x) => (b.subjects || []).includes(x)).join('·'); return t ? `<span class="tag spec">${t} 전문관</span>` : ''; }
  return '';
}
// 주변 안내 토막('탄현마을12단지 인근 / 일산고등학교 인근')은 구분자를 두고 잇는다 (2026-09-17 점검 code#13)
function nearbyRow(b) {
  const nb = (b.nearby_text || '').split('/').slice(1).map((s) => cleanTxt(s)).filter(Boolean).join(' · ');
  return nb ? `<tr><th>주변</th><td>${esc(nb)}</td></tr>` : '';
}
// 지점 위치 지도 (Leaflet + OSM 래스터 타일 — 키 불필요)
// OSM 임베드(export/embed.html)는 2026-08 MapLibre GL로 바뀌어 WebGL이 꺼진 환경에서
// "브라우저가 WebGL을 지원하지 않습니다"만 뜬다. 허브 지도(branchesMap)와 같은 래스터 방식으로 통일.
function osmMap(b) {
  if (!b.lat || !b.lng) return '';
  return `<h2>오시는 길</h2><div class="mapbox"><div id="bmap" class="bmap"></div><div class="cap">${esc(b.address)}${b.nearby_text ? ' · ' + esc((b.nearby_text.split('/')[1] || '').trim()) : ''}</div></div>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function(){
  var m=L.map('bmap',{scrollWheelZoom:false}).setView([${b.lat},${b.lng}],16);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19}).addTo(m);
  L.marker([${b.lat},${b.lng}]).addTo(m).bindPopup(${JSON.stringify(b.name)});
})();
</script>`;
}
// 주소에서 일반구 추출 — "경기 수원시 장안구 …" → "장안구" (없으면 null)
function guOf(b) {
  const m = (b.address || '').match(/[가-힣]+시\s+([가-힣]{1,6}구)(?=\s)/);
  return m ? m[1] : null;
}
// 지역·시군구 허브용 지점 마커 지도 (Leaflet + OSM 타일, 키 불필요)
// withFilter=true면 시/군/구 선택 셀렉트가 붙고, 고르면 해당 지역 마커만 남기고 확대
function branchesMap(pts, levels, school) {
  const valid = pts.filter((p) => p.la && p.lo);
  if (!valid.length) return '';
  levels = levels || [];
  const LABEL = { city: '시/군/구', gu: '구', dong: '읍/면/동' };
  const selHtml = levels.length
    ? `<div class="sec-sub" style="margin:10px 0 6px">지역을 차례로 선택하면 지도가 그 지역으로 좁혀집니다.</div>
<div class="map-sels">${levels.map((l) => `<select id="ms_${l}"><option value="">${LABEL[l]} 전체</option></select>`).join('')}</div>`
    : '';
  return `<h2>지점 위치</h2>
${selHtml}
<div id="lmap" class="lmap"></div>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function(){
  var pts=${JSON.stringify(valid)};
  var LV=${JSON.stringify(levels)};
  var LB=${JSON.stringify(LABEL)};
  var map=L.map('lmap',{scrollWheelZoom:false});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap'}).addTo(map);
  pts.forEach(function(p){p._m=L.marker([p.la,p.lo]).addTo(map).bindPopup('<b>'+p.n+'</b><br><a href="'+p.u+'">지점 안내 보기 →</a>');});
  var sc=${JSON.stringify(school || null)};
  if(sc){L.circleMarker([sc.la,sc.lo],{radius:9,color:'#b9552f',weight:3,fillColor:'#fff',fillOpacity:1}).addTo(map).bindPopup('<b>'+sc.n+'</b>').bindTooltip(sc.n,{permanent:true,direction:'top',offset:[0,-10],className:'sc-tip'});}
  function fit(list){
    if(list.length===1){map.setView([list[0].la,list[0].lo],15);}
    else{map.fitBounds(L.latLngBounds(list.map(function(p){return [p.la,p.lo]})).pad(0.15));}
  }
  fit(sc?pts.concat([sc]):pts);
  var sels={};LV.forEach(function(l){sels[l]=document.getElementById('ms_'+l);});
  function matchBefore(p,idx){
    for(var i=0;i<idx;i++){var v=sels[LV[i]].value;if(v&&p[LV[i]]!==v)return false;}
    return true;
  }
  function rebuild(){
    var chainOk=true;
    LV.forEach(function(l,i){
      var el=sels[l];
      if(!chainOk){el.innerHTML='<option value="">'+LB[l]+' 전체</option>';el.value='';el.disabled=true;return;}
      var vals=[];
      pts.forEach(function(p){if(matchBefore(p,i)&&p[l]&&vals.indexOf(p[l])<0)vals.push(p[l]);});
      var cur=el.value;
      el.innerHTML='<option value="">'+LB[l]+' 전체</option>'+vals.map(function(v){return '<option'+(v===cur?' selected':'')+'>'+v+'</option>'}).join('');
      if(vals.indexOf(cur)<0)el.value='';
      if(vals.length===0){el.disabled=true;return;}
      el.disabled=false;
      if(el.value==='')chainOk=false;
    });
  }
  function apply(){
    var vis=[];
    pts.forEach(function(p){
      var ok=true;
      for(var i=0;i<LV.length;i++){var v=sels[LV[i]].value;if(v&&p[LV[i]]!==v){ok=false;break;}}
      if(ok){p._m.addTo(map);vis.push(p);}else{map.removeLayer(p._m);}
    });
    fit(vis.length?vis:pts);
  }
  LV.forEach(function(l,idx){
    sels[l].addEventListener('change',function(){
      for(var j=idx+1;j<LV.length;j++)sels[LV[j]].value='';
      rebuild();apply();
    });
  });
  rebuild();
  map.on('click',function(){map.scrollWheelZoom.enable()});
})();
</script>`;
}
// 거리 계산 (하버사인, m)
function distM(a1, o1, a2, o2) {
  const R = 6371000, r = Math.PI / 180;
  const dA = (a2 - a1) * r, dO = (o2 - o1) * r;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
const CLASS_ILLUST = ['illust/c05.jpg', 'illust/c10.jpg', 'illust/c12.jpg', 'illust/c13.jpg', 'illust/c15.jpg', 'illust/c03.jpg'];
// 그림별 설명 (2026-09-22). alt 한 문구를 205쪽이 함께 쓰면 네이버가 불이익 대상으로 본다(report-seo).
// src 는 절대경로로 — 페이지 깊이와 무관하게 같은 주소가 된다. 7장 모두 900x664.
const CLASS_ILLUST_ALT = {
  'illust/c03.jpg': '문이 열린 학습실 입구와 책장, 칸막이 책상에서 공부하는 학생들 일러스트',
  'illust/c05.jpg': '초록 칸막이를 세운 개별 좌석과 선생님 책상 일러스트',
  'illust/c10.jpg': '와와 로고와 게시판이 있는 학원 복도 일러스트',
  'illust/c12.jpg': '세계지도가 걸린 벽과 칸막이 개별 좌석 일러스트',
  'illust/c13.jpg': '화이트보드와 창가 개별 좌석이 있는 교실 일러스트',
  'illust/c15.jpg': '칸막이 책상에서 각자 공부하는 학생들 일러스트',
  'wawa-class.jpg': '개별 칸막이 책상에서 자습하는 교실 모습 일러스트',
};

function classPhoto(depth, key = '') {
  const f = key ? pick(CLASS_ILLUST, key + 'photo') : 'wawa-class.jpg';
  return `<div class="photo"><img loading="lazy" src="${DOMAIN}/assets/${f}" alt="${CLASS_ILLUST_ALT[f]}" width="900" height="664"></div>`;
}
// 수업 방식 강조 블록 — 큰 글씨 선언 + 원칙 3개 (2026-09-07 지시: 자기주도·개별진도·강의식 없음·학습코칭 강조)
// 같은 문장이 2,300페이지에 반복되면 페이지 간 유사도가 오르므로 슬롯별 변형을 페이지 키 해시로 고른다.
// ⚠ hash()는 33배+문자코드라 4개 중 고르는 번호가 슬롯끼리 묶인다: L1[i]가 나오면 L2[(i+1)%4]·WAY_CARDS[1].d[(i+3)%4]·WAY_CARDS[2].d[i]가 같은 페이지에 나온다.
//   변형 문구를 고칠 때 이 짝끼리, 그리고 copy.js wawaWay 문단과 같은 표현('수업 시간의 대부분은', '직접 푸는 시간')이 겹치지 않게 볼 것.
const WAY_L1 = [
  '강의식 수업이 아닙니다.<br>학생마다 자기 진도로 공부합니다.',
  '칠판 강의가 없습니다.<br>학생은 각자 자기 교재를 풉니다.',
  '모르는 문제는<br>그 시간에 바로 묻습니다.',
  '진도는 학생마다 다르고,<br>선생님은 옆에서 봐 줍니다.',
];
const WAY_L2 = [
  '선생님이 칠판 앞에서 진도를 나가고 학생이 받아 적는 수업은 하지 않습니다. 학생은 <em>자기 교재를 직접 풀고</em> 선생님은 <em>옆에서 봐 줍니다</em>. <em>공부 방법과 습관</em>도 같이 잡아 줍니다.',
  '진단으로 정한 <em>자기 진도</em>를 각자 나가고, 막히는 곳은 선생님이 <em>그 자리에서</em> 설명해 줍니다. 계획 짜기와 오답 정리 같은 <em>공부 습관</em>도 수업 안에서 챙깁니다.',
  '같은 교실에 있어도 학생마다 <em>교재와 단원이 다릅니다</em>. 선생님은 앞에서 설명하는 대신 <em>학생 옆에서</em> 확인하고, <em>공부하는 방법</em>까지 같이 잡아 줍니다.',
  '칠판에 쓰고 받아 적는 시간이 없습니다. 학생은 <em>자기 문제를 풀고</em>, 선생님은 <em>막히는 문제를 그때그때</em> 설명합니다. <em>공부 습관</em>은 매 수업 확인하면서 잡습니다.',
];
const WAY_CARDS = [
  { t: ['개별 진도', '학생마다 다른 진도', '자기 진도 수업', '진단 후 개별 진도'], d: [
    '처음에 진단을 해서 어디서부터 할지 정합니다. 교재, 단원, 주당 횟수가 학생마다 다르고, 학기 중간에 와도 그 자리에서 시작하면 됩니다.',
    '등록하면 먼저 진단부터 합니다. 그 결과로 교재와 시작 단원을 정하기 때문에 학생마다 진도가 다르고, 개강일을 기다릴 필요도 없습니다.',
    '정해진 반 진도가 없습니다. 학생의 현재 위치에서 시작해 자기 속도로 나가고, 주당 횟수와 교재도 상담에서 학생에 맞춰 정합니다.',
    '이전 학년에서 빠진 단원이 있으면 거기서부터 시작하고, 그 단원을 메운 뒤 지금 학년 단원으로 이어서 나갑니다.',
  ] },
  { t: ['칠판·판서 수업 없음', '강의식 수업 없음', '판서 수업 없음', '강의 대신 직접 풀기'], d: [
    '앞에서 설명하고 받아 적는 시간이 없습니다. 학생이 푸는 동안 선생님이 옆에서 보고, 막히면 그 자리에서 설명해 줍니다.',
    '학생이 푸는 동안 선생님은 풀이 과정을 보고, 틀린 이유를 같이 찾습니다. 설명은 그 학생에게 필요한 만큼 합니다.',
    '설명을 들을 때는 아는 것 같다가도 혼자 풀면 막히는 경우가 많습니다. 그래서 설명은 막힌 학생에게 개별로 하고, 나머지 시간은 직접 풀게 합니다.',
    '진도를 일괄로 나가는 강의가 없어서, 이해가 안 된 단원은 확인하고 넘어갑니다. 한 문제를 붙잡고 있으면 선생님이 와서 같이 풉니다.',
  ] },
  { t: ['학습코칭', '공부 방법과 습관', '공부 습관 관리', '코칭이 붙는 수업'], d: [
    '계획 짜기, 오답 정리, 그날 분량 확인까지 선생님이 매 수업 챙기면서, 학생이 스스로 공부하는 습관을 들이게 합니다.',
    '과목 수업에 공부 방법 지도가 같이 붙습니다. 오늘 할 분량을 정하고, 틀린 문제를 정리하고, 다음 수업 전까지 할 일을 확인하는 것을 매번 반복합니다.',
    '계획을 세우고 지키는 것, 오답을 다시 보는 것을 선생님이 매 수업 확인하면서 습관으로 만듭니다.',
    '무엇을 얼마나 할지 학생이 정하고 선생님이 확인합니다. 처음에는 선생님이 잡아 주지만, 학년이 올라갈수록 학생이 스스로 계획하는 쪽으로 넘깁니다.',
  ] },
];
function wayBlock(compact = false, key = 'home') {
  const cards = WAY_CARDS.map((c, i) => `<div class="w"><div class="n">0${i + 1}</div><div class="t">${pick(c.t, key + 'wt' + i)}</div><div class="d">${pick(c.d, key + 'wd' + i)}</div></div>`).join('\n');
  return `<div class="say rv${compact ? ' compact' : ''}">
<div class="k">수업 방식</div>
<div class="l1">${pick(WAY_L1, key + 'l1')}</div>
<div class="l2">${pick(WAY_L2, key + 'l2')}</div>
</div>
<div class="way st">
${cards}
</div>`;
}
const LEVEL_GUIDES = {
  초: ['elem-habit', 'pre-middle', 'study-planner'],
  중: ['exam-4weeks', 'performance-assessment', 'wrong-note'],
  고: ['high1-first-exam', 'performance-assessment', 'high23-balance'],
};

// 지점명이 정확히 일치할 때만 지점 영상 (다른 지점 영상이 섞이면 혼란 — 2026-07-14 지시)
function branchVideo(b) {
  return VIDEOS.branch[b.name] || null;
}
// 초·중·고 안내 블록 기준 = 과목별 수업 학년(grades_by_subject). 학교 목록은 보조.
// (2026-09-08 수정: 학교 목록만 보면 동춘점처럼 고등학교만 등록된 42곳이 고등부만 나왔다)
// 지점 페이지 본문을 h2 단위 섹션(.blk)으로 나눈다. 모바일에서는 openTitles 외 섹션을 접어 두고 제목을 누르면 펼친다(스크립트는 shell에).
const BAND_TITLES = ['지점 안내', '오시는 길', '수업은 이렇게 다릅니다', '와와의 수업 방식', '수업 운영 원칙', '수업 방식', '어떻게 수업하나요', '관리 학교'];
function sectionize(html, closedTitles = []) {
  const parts = html.split(/(?=<h2\b)/);
  return parts.map((p) => {
    const m = p.match(/^<h2([^>]*)>([\s\S]*?)<\/h2>([\s\S]*)$/);
    if (!m) return p;
    const title = m[2].replace(/<[^>]+>/g, '').trim();
    const open = !closedTitles.some((t) => t instanceof RegExp ? t.test(title) : title.startsWith(t));
    const band = BAND_TITLES.some((t) => title.startsWith(t));
    return `<section class="blk${open ? ' blk-open' : ''}${band ? ' band' : ''}"><h2 class="blk-h rv"${m[1]}>${m[2]}</h2><div class="blk-b st">${m[3]}</div></section>`;
  }).join('');
}
function levelsOf(b) {
  const g = new Set();
  for (const v of Object.values(b.grades_by_subject || {})) for (const x of String(v).split(',')) { const c = x.trim()[0]; if (c === '초' || c === '중' || c === '고') g.add(c); }
  const byGrade = ['초', '중', '고'].filter((c) => g.has(c));
  if (byGrade.length) return byGrade;
  const l = [];
  if ((b.schools_elem || []).length) l.push('초');
  if ((b.schools_mid || []).length) l.push('중');
  if ((b.schools_high || []).length) l.push('고');
  return l.length ? l : ['초', '중', '고'];
}
// levels를 주면 그 학교급 학교만 쓴다 (과목 페이지: 그 과목이 개설된 학교급만, 2026-09-17 점검 code#2)
function schoolShort(b, levels, n = 3) {
  const has = (c) => !levels || levels.includes(c);
  const mids = [...(has('중') ? b.schools_mid || [] : []), ...(has('고') ? b.schools_high || [] : [])];
  const arr = mids.length ? mids : (has('초') ? b.schools_elem || [] : []);
  return arr.slice(0, n).join('·') || b.dong + ' 인근 학교';
}
// 설명문용 학교 표기: 중·고 학교 우선 2곳 + '등 N개교'
function schoolBrief(b, n = 2) {
  const all = [...(b.schools_mid || []), ...(b.schools_high || []), ...(b.schools_elem || [])];
  if (!all.length) return '';
  return all.slice(0, n).join('·') + (all.length > n ? ` 등 ${all.length}개교` : '');
}

// ── 홈 ──
// 지점·동네·학교 검색 (홈: 전체, 시도 페이지: prefix로 해당 시도만)
function searchScript(base, prefix) {
  return `<script>
(function(){
  var PREFIX='${prefix}';
  var q=document.getElementById('q'),res=document.getElementById('sres'),idx=null,loading=false,waiters=[];
  if(!q)return;
  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
  // 인덱스를 받는 중에 들어온 입력도 받은 뒤 검색되게 콜백을 모아 둔다 (2026-09-17 점검 code#10)
  function load(cb){
    if(idx){cb();return;}
    waiters.push(cb);
    if(loading)return;
    loading=true;
    fetch('${base}assets/search-index.json').then(function(r){return r.json()}).then(function(d){idx=d;loading=false;waiters.splice(0).forEach(function(f){f();});}).catch(function(){loading=false;waiters=[];});
  }
  function run(){
    var v=q.value.trim();
    if(!v){res.innerHTML='';res.classList.remove('on');return;}
    if(!idx){load(run);return;}
    var starts=[],inc=[];
    for(var i=0;i<idx.length&&starts.length<10;i++){
      var e=idx[i];
      if(PREFIX&&e.u.indexOf(PREFIX)!==0)continue;
      if(e.n.indexOf(v)===0)starts.push(e);
      else if(inc.length<10&&(e.n.indexOf(v)>-1||e.s.indexOf(v)>-1))inc.push(e);
    }
    var list=starts.concat(inc).slice(0,10);
    res.classList.add('on');
    res.innerHTML=list.length?list.map(function(e){
      return '<a href="'+e.u+'"><span class="tp'+(e.t==='학교'?' school':'')+'">'+e.t+'</span><span class="nm">'+esc(e.n)+'</span><span class="sb">'+esc(e.s)+'</span></a>';
    }).join(''):'<div class="sr-empty">검색 결과가 없습니다. 다른 이름으로 찾아보세요.</div>';
  }
  q.addEventListener('input',run);
  q.addEventListener('focus',function(){load(function(){})});
  document.addEventListener('click',function(e){if(!res.contains(e.target)&&e.target!==q){res.classList.remove('on');}});
})();
</script>`;
}
function buildHome() {
  const total = Object.keys(BRANCHES).length;
  // 시도 타일 지도 (열, 행) — 대략적 한반도 배치
  const regionInfo = {};
  for (const r of Object.values(regions)) regionInfo[r.name] = { slug: r.slug, n: Object.values(r.districts).reduce((s, d) => s + d.branches.length, 0) };
  const KMAP = [
    ['서울', 2, 1], ['경기', 3, 1], ['강원', 4, 1],
    ['인천', 1, 2], ['세종', 2, 2], ['충북', 3, 2], ['경북', 4, 2],
    ['충남', 1, 3], ['대전', 2, 3], ['대구', 3, 3], ['울산', 4, 3],
    ['전북', 1, 4], ['광주', 2, 4], ['경남', 3, 4], ['부산', 4, 4],
    ['전남', 2, 5], ['제주', 1, 5],
  ];
  const kmapHtml = KMAP.map(([name, c, r]) => {
    const info = regionInfo[name];
    const pos = `style="grid-column:${c};grid-row:${r}"`;
    if (!info) return `<span class="off" ${pos}>${name}<span>준비 중</span></span>`;
    const lv = info.n > 20 ? ' class="lv3"' : info.n > 5 ? ' class="lv2"' : '';
    return `<a href="./${info.slug}/"${lv} ${pos}>${name}<span class="cnt2">${info.n}곳</span></a>`;
  }).join('');
  const totalSchools = Object.keys(schools).length.toLocaleString();
  const WORRIES = [
    { q: '학원을 다니는데 성적이 그대로예요', a: '학생 수준과 진도가 맞지 않으면 수업을 들어도 남는 것이 적습니다. 와와는 칠판 강의 없이 진단으로 시작점을 찾고, 학생마다 교재와 단원을 다르게 잡는 개별 진도로 수업합니다.' },
    { q: '혼자서는 책상에 앉지를 않아요', a: '혼자 계획을 세우고 지키기는 쉽지 않습니다. 와와는 수업마다 계획을 확인하고 테스트를 봐서, 정해진 분량을 끝내는 습관을 학원에서 같이 만듭니다.' },
    { q: '우리 학교 시험 스타일을 아는 곳이 없어요', a: '지점마다 인근 학교 재학생이 다녀서 학교별 진도, 필기, 기출 정보를 학기마다 정리합니다. 중·고등부는 시험 3~4주 전부터 그 자료로 대비합니다.' },
    { q: '수행평가까지 챙겨 주는 곳이 필요해요', a: '학기 초 평가 계획을 확인해 두고, 제출 일정은 마감 전까지 학원 일정에서 같이 챙깁니다. 학기 성적은 지필과 수행평가를 합쳐서 나옵니다.' },
  ];
  const STEPS = [
    ['진단 상담', '학교, 학년, 현재 성적을 보고 어느 단원부터 시작할지 정합니다.'],
    ['개별 진도 수업', '칠판 강의 없이 학생이 자기 교재를 풉니다. 교재와 단원이 학생마다 다르고, 막히면 선생님이 옆에서 설명해 줍니다.'],
    ['숙제·코칭 사이클', '배운 것을 집에서 풀고 다음 수업에서 확인합니다. 계획 짜기, 오답 정리, 그날 분량 확인도 이때 같이 합니다.'],
    ['학교별 내신 대비', '시험 3~4주 전부터 다니는 학교의 자료 기준으로 수업이 바뀝니다.'],
  ];
  const SUBJ_HOME = [
    ['국어', '교과서 지문과 학교 필기 기준으로 내신을 준비합니다.', 'korean-textbook'],
    ['영어', '단어, 문법, 서술형을 학교 시험 스타일에 맞춥니다.', 'english-grammar'],
    ['수학', '진단으로 구멍부터 메우고, 학교 기출로 마무리합니다.', 'math-wrong'],
    ['사회', '단원의 흐름을 먼저 잡아 암기량을 줄입니다.', 'social-structure'],
    ['과학', '개념을 설명할 수 있을 때까지 확인하고 넘어갑니다.', 'science-explain'],
  ];
  const HOME_FAQ = [
    { q: '상담은 어떻게 신청하나요?', a: '화면의 전화 상담 버튼을 누르시거나, 상담 신청 페이지에 학생의 학교와 학년, 희망 과목을 남겨 주시면 해당 지점에서 연락드립니다.' },
    { q: '수업료는 어떻게 되나요?', a: '학년과 주당 횟수에 따라 다릅니다. 각 지점 페이지의 수강료 안내에서 월 교습비 기준표와 학원 등록번호, 교습비 공시 자료를 확인할 수 있고, 수업 시간과 횟수는 상담에서 조율합니다.' },
    { q: '우리 동네에도 지점이 있나요?', a: `전국에 ${total}개 지점이 있습니다. 지역별 지점 찾기에서 시·군·구를 선택하면 지점 위치와 관리 학교를 확인할 수 있습니다.` },
    { q: '다른 학원과 무엇이 다른가요?', a: '칠판·판서 강의가 없습니다. 진단 후 학생마다 교재와 단원을 다르게 잡는 개별 진도로 각자 공부하고, 과목 선생님이 옆에서 확인하며 공부 방법과 습관까지 코칭합니다. 시험 기간에는 학생이 다니는 학교의 기출과 수업 자료 기준으로 내신을 준비합니다.' },
    { q: '강의를 안 하면 학생이 혼자 공부하는 건가요?', a: '아닙니다. 과목 선생님이 소수 인원을 개별로 봐 주면서 막히는 부분을 바로 설명합니다. 계획 짜기, 오답 정리, 그날 분량 확인도 선생님이 챙기기 때문에 혼자 두는 자습과는 다릅니다.' },
    { q: '몇 학년부터 다닐 수 있나요?', a: '지점에 따라 초등 저학년부터 고3까지 받습니다. 각 지점 페이지의 과목별 대상 학년 표에서 확인할 수 있습니다.' },
  ];
  const faqLd = { '@type': 'FAQPage', mainEntity: HOME_FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
  // 수상 표기(copy#18): 정식 명칭은 '2025 소비자가 뽑은 올해의 브랜드대상', 교육 부문(국회 교육위원회 위원장상), 수상은 와와학습코칭센터 브랜드,
  // 주최 (사)한국방송신문연합회, 시상식 2025-11-26. 출처는 메트로신문 2025-11-27 기사(metroseoul.co.kr/article/20251127500865) 기준. 근거 없이 바꾸지 말 것.
  const body = `
<div class="hero w"><div class="in">
<div class="award">2025 소비자가 뽑은 올해의 브랜드대상 교육 부문 수상 (와와학습코칭센터 · 주최 한국방송신문연합회)</div>
<h1>칠판 강의 없이<br><em>자기 진도로 공부하는</em> 학원</h1>
<p>${BRAND}은 전국 ${total}개 지점이 있는 초·중·고 교과 학원입니다. 학생마다 자기 진도로 공부하고 선생님이 옆에서 봐 줍니다. 공부 방법과 습관도 같이 잡고, 시험 기간에는 학교 자료로 내신을 준비합니다.</p>
<div class="btns"><a class="b1" href="./inquiry/">상담 신청</a><a class="b2" href="#regions">가까운 지점 찾기</a></div>
<div class="stats"><div class="s"><div class="n">${total}</div><div class="k">전국 지점</div></div><div class="s"><div class="n">${totalSchools}</div><div class="k">관리 학교</div></div><div class="s"><div class="n">5과목</div><div class="k">국·영·수·사·과</div></div></div>
</div></div>

<section class="w-sec"><div class="in">
<div class="w-head rv"><div class="k">Why</div><h2>이런 고민으로<br>오시는 분들이 많습니다</h2><p>상담에서 자주 듣는 이야기들입니다.</p></div>
<div class="w-rows st">${WORRIES.map((w) => `<div class="rv"><b>${esc(w.q)}</b><p>${esc(w.a)}</p></div>`).join('')}</div>
</div></section>

<section class="w-sec dark"><div class="in">
${wayBlock().replace('class="say"','class="say rv"').replace('class="way"','class="way st"')}
</div></section>

<section class="w-sec"><div class="in">
<div class="w-head rv"><div class="k">How</div><h2>수업은 이렇게 진행됩니다</h2><p>${total}개 지점이 같은 방식으로 운영됩니다.</p></div>
<div class="w-line st">${STEPS.map((s, i) => `<div><em>0${i + 1}</em><div><b>${esc(s[0])}</b><p>${esc(s[1])}</p></div></div>`).join('')}</div>
<article class="body" style="margin-top:40px">
<p>지점마다 인근 학교 재학생들이 다녀서 학교별 진도와 시험 정보를 학기마다 정리하고, 시험 기간에는 그 자료로 수업합니다. 평소 수업은 진단, 개별 진도, 매주 확인으로 이어집니다. 강의를 듣는 시간보다 직접 푸는 시간이 길고, 공부 방법과 습관은 선생님이 옆에서 잡아 줍니다.</p>
</article>
<div class="w-photo rv" style="margin-top:36px">${classPhoto(0)}</div>
</div></section>

<section class="w-sec soft"><div class="in">
<div class="w-head rv"><div class="k">Subject</div><h2>과목별 수업</h2><p>다섯 과목 모두 학교 진도 동기화가 원칙입니다. 과목을 누르면 수업 방식을 자세히 볼 수 있습니다.</p></div>
<div class="w-rows st">${SUBJ_HOME.map(([n, d, g]) => `<a href="./guide/${g}/"><b>${n}학원 수업</b><p>${esc(d)}</p></a>`).join('')}</div>
<div class="w-head rv" style="margin-top:72px"><div class="k">Grade</div><h2>학년별 안내</h2></div>
<div class="w-rows st">
<a href="./guide/elem-habit/"><b>초등부</b><p>진도 경쟁보다 습관과 기본기입니다. 매 수업 정해진 분량을 스스로 끝내는 연습과 연산·어휘 점검으로 중학교를 준비합니다. <span class="more">초등 고학년, 성적보다 습관 →</span></p></a>
<a href="./guide/exam-4weeks/"><b>중등부</b><p>지필고사와 수행평가가 성적을 만드는 시기입니다. 시험 4주 전 대비 일정과 수행 제출 관리까지 학원이 챙깁니다. <span class="more">내신 4주 대비 플랜 →</span></p></a>
<a href="./guide/performance-assessment/"><b>고등부</b><p>내신 지필과 수행평가를 같이 준비합니다. 수행 일정은 학기 초 평가 계획으로 미리 잡아 둡니다. <span class="more">수행평가 관리, 점수 새는 곳 막기 →</span></p></a>
</div>
</div></section>

<section class="w-sec"><div class="in">
<div class="w-head rv"><div class="k">Review</div><h2>다녀 본 학생과<br>학부모의 이야기</h2></div>
<div class="w-quote st">${REVIEWS.slice(0, 3).map((r) => `<div class="rv"><p>${esc(r.text.length > 100 ? r.text.slice(0, 100) + '…' : r.text)}</p><div class="who">${esc(r.author)} · ${esc(r.meta)} · ${esc(r.subject)}</div></div>`).join('')}</div>
<div class="more-link rv"><a href="./review/">수강후기 전체 보기 →</a></div>
</div></section>

<section class="w-sec soft" id="regions"><div class="in">
<div class="w-head rv"><div class="k">Where</div><h2>지역별 지점 찾기</h2><p>지점명, 동네, 학교 이름으로 검색하거나 지도에서 지역을 선택하세요.</p></div>
<div class="sbox"><input id="q" type="search" placeholder="지점·동네·학교 검색 (예: 산본점, 덕풍동, 산본중)" autocomplete="off" aria-label="지점 검색"><div id="sres" class="sres"></div></div>
<div class="kmap st">${kmapHtml}</div>
</div></section>

<section class="w-sec"><div class="in">
${video(VIDEOS.pools.brand[0], '와와 소개 영상')}
<div class="w-head rv" style="margin-top:72px"><div class="k">FAQ</div><h2>자주 묻는 질문</h2></div>
<div class="faq st">${HOME_FAQ.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>
</div></section>

<section class="w-cta"><div class="in"><h2 class="rv">학생의 학교와 학년만 알려 주시면<br>어느 단원부터 시작할지 답해 드립니다</h2><p class="rv">가까운 지점에서 진단 상담 일정을 잡아 연락드립니다. 전화나 상담 신청 어느 쪽이든 괜찮습니다.</p><div class="btns rv"><a class="b1" href="./inquiry/">상담 신청</a><a class="b2" href="tel:${TEL}">전화 상담</a></div></div></section>
${searchScript('./', '')}`;
  write('index.html', shell({
    title: `${BRAND} | 전국 ${total}개 지점, 학교별 내신 전문 초중고 학원`,
    desc: fitDesc(
      `전국 ${total}개 지점의 초·중·고 교과 학원. 진단 후 학생마다 자기 진도로 공부하고, 다니는 학교 진도와 기출 기준으로 내신을 준비합니다.`,
      `전국 ${total}개 지점의 초·중·고 교과 학원. 학생마다 자기 진도로 공부하고, 학교 진도와 기출 기준으로 내신을 준비합니다.`,
    ),
    canonical: DOMAIN + '/', body, depth: 0,
    ld: {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'EducationalOrganization', name: BRAND, url: DOMAIN, telephone: TEL, description: '초중고 교과 수업과 학교별 내신 관리 전문 학원. 전국 지점 운영.', sameAs: ['https://www.youtube.com/@wawacoachingcenter'], award: '2025 소비자가 뽑은 올해의 브랜드대상 교육 부문 (주최 한국방송신문연합회, 와와학습코칭센터 수상)' },
        faqLd,
      ],
    },
  }));
}

// ── 지역 허브 ──
function buildRegion(r) {
  const dists = Object.values(r.districts).sort((a, b) => b.branches.length - a.branches.length);
  const cards = dists.map((d) => `<a href="./${d.slug}/">${esc(d.name)}<span class="cnt">지점 ${d.branches.length}곳 · ${d.branches.map((b) => b.name).slice(0, 3).join(', ')}${d.branches.length > 3 ? ' 외' : ''}</span></a>`).join('');
  const n = dists.reduce((s, d) => s + d.branches.length, 0);
  const tiles = dists.map((d) => { const k = d.branches.length; const lv = k > 12 ? ' class="lv3"' : k > 5 ? ' class="lv2"' : ''; return `<a href="./${d.slug}/"${lv}>${esc(d.name)}<span class="cnt2">${k}곳</span></a>`; }).join('');
  const pts = [];
  for (const d of Object.values(r.districts)) for (const b of d.branches) {
    pts.push({ n: b.name, city: d.name, gu: guOf(b) || '', dong: b.dong || '', la: b.lat, lo: b.lng, u: `/${r.slug}/${d.slug}/${b.branch_slug}/` });
  }
  const body = `<div class="wrap">
${crumb(1, [{ name: r.name }])}
<div class="page-head"><span class="tag">지역 안내</span><h1>${esc(r.name)} ${BRAND} 지점</h1><div class="sub">${esc(r.name)}에는 ${n}개 지점이 있습니다. 검색하거나 시·군·구를 선택하면 지점별 과목과 관리 학교를 볼 수 있습니다.</div></div>
<article class="body">
<h2 id="regions">${esc(r.name)} 지역별 지점 찾기</h2>
<p class="sec-sub">지점명, 동네, 학교 이름으로 검색하거나 시·군·구를 선택하세요.</p>
<div class="sbox"><input id="q" type="search" placeholder="${esc(r.name)} 지점·동네·학교 검색" autocomplete="off" aria-label="지점 검색"><div id="sres" class="sres"></div></div>
<div class="dmap st">${tiles}</div>
<h2>시·군·구별 지점</h2><div class="list-grid st">${cards}</div></article>
${ctaBand(null, 1)}</div>
${searchScript('../', '/' + r.slug + '/')}`;
  write(`${r.slug}/index.html`, shell({
    title: `${r.name} 초중고 학원 | ${BRAND} ${n}개 지점`,
    desc: `${r.name}의 ${BRAND} ${n}개 지점 안내. 시·군·구별 지점 위치, 수업 과목, 관리 학교 목록.`,
    canonical: `${DOMAIN}/${r.slug}/`, body, depth: 1,
  }));
}

// ── 시군구 허브 ──
function buildDistrict(r, d) {
  const bCards = d.branches.map((b) => {
    const subj = (b.subjects || []).join('·');
    return `<a href="./${b.branch_slug}/">${esc(b.name)}<span class="cnt">${esc(b.dong)} · ${esc(subj)}</span></a>`;
  }).join('');
  const schoolsHere = Object.values(schools).filter((s) => s.region_slug === r.slug && s.district_slug === d.slug);
  const byLevel = { 초: [], 중: [], 고: [] };
  schoolsHere.forEach((s) => byLevel[s.level].push(s));
  let schoolHtml = '';
  for (const [lv, arr] of Object.entries(byLevel)) {
    if (!arr.length) continue;
    schoolHtml += `<h3>${lv === '초' ? '초등학교' : lv === '중' ? '중학교' : '고등학교'}</h3><div class="chips st">${arr.sort((a, b) => a.name.localeCompare(b.name, 'ko')).map((s) => `<a href="./school/${encodeURIComponent(s.name)}/">${esc(s.name)}</a>`).join('')}</div>`;
  }
  const body = `<div class="wrap">
${crumb(2, [{ name: r.name, slug: r.slug }, { name: d.name }])}
<div class="page-head"><span class="tag">${esc(r.name)}</span><h1>${esc(districtH1(r, d))} 초중고 학원, ${BRAND}</h1><div class="sub">${esc(d.name)} ${d.branches.length}개 지점에 인근 ${schoolsHere.length}개 학교 학생들이 다니고 있습니다.</div></div>
<article class="body">${DISTRICT_NOTE[`${r.slug}/${d.slug}`] ? `\n<p style="color:var(--ink-soft);font-size:14px">${esc(DISTRICT_NOTE[`${r.slug}/${d.slug}`])}</p>` : ''}
${(() => {
  const dpts = d.branches.map((b) => ({ n: b.name, gu: guOf(b) || '', dong: b.dong || '', la: b.lat, lo: b.lng, u: `/${r.slug}/${d.slug}/${b.branch_slug}/` }));
  const gus = new Set(dpts.map((p) => p.gu).filter(Boolean));
  const dongs = new Set(dpts.map((p) => p.dong).filter(Boolean));
  const lv = gus.size >= 2 ? ['gu', 'dong'] : (dongs.size >= 3 ? ['dong'] : []);
  return branchesMap(dpts, lv);
})()}
<h2>${esc(d.name)} 지점</h2><div class="list-grid">${bCards}</div>
<h2>관리 학교별 안내</h2>
<p>학교 이름을 선택하면 그 학교 학생을 위한 수업 안내 페이지로 이동합니다. 목록에 없는 인근 학교 학생도 수업이 가능합니다.</p>
${schoolHtml}
</article>
${ctaBand(null, 2)}</div>`;
  write(`${r.slug}/${d.slug}/index.html`, shell({
    title: `${rdName(r.name, d.name)} 초중고 학원 | ${BRAND} 지점 ${d.branches.length}곳`,
    desc: (() => {
      const rd = rdName(r.name, d.name);
      const bn = d.branches.map((b) => b.name);
      const names = (k) => bn.slice(0, k).join(', ') + (bn.length > k ? ` 외 ${bn.length - k}곳` : '');
      return fitDesc(
        `${rd} 초중고 학원 ${BRAND} ${names(3)}. 관리 학교 ${schoolsHere.length}곳 내신 대비, 상담 신청.`,
        `${rd} 초중고 학원 ${BRAND} ${names(2)}. 관리 학교 ${schoolsHere.length}곳 내신 대비, 상담 신청.`,
        `${rd} 초중고 학원 ${BRAND} 지점 ${bn.length}곳. 관리 학교 ${schoolsHere.length}곳 내신 대비.`,
      );
    })(),
    canonical: `${DOMAIN}/${r.slug}/${d.slug}/`, body, depth: 2,
  }));
}

// ── 지점 페이지 ──
// 지점 소개 글(strengths, 2026-10-27 회사 시트 '센터강점'에서 정리한 공개용 한두 문장, 111곳). 지점 안내 머리에 평문 한 단락으로만 보인다 — 새 디자인 없음.
//   사람(코치·강사·원장 등)·가격·내부 메모는 기준본을 만들 때 이미 뺐다. 구조화된 칸과 어긋나는 문장은 칸을 믿고 그 문장만 뺀다:
//   주말 칸이 '주말불가'인데 주말·토·일 수업/특강/보강/보충을 말하는 문장, 토요일만 되는데 일요일 수업을 말하는 문장(자습실·독서실 개방은 수업이 아니라 둔다),
//   개설 과목(subjects)에 없는 과목 이름이나 개설 과목 수와 다른 '○ 과목'을 말하는 문장(2026-11-10 점검 wstudy-A-3 — center·와와레슨과 같은 대조).
// 와와 금지어(코칭센터 마케팅 가이드 — 교육청 단속 사유. 1:1·일대일, 입시·대입, 진학·진로, 선행, 컨설팅, 과외, 학원 글의 온라인 수업, 공부방·교습소, 과장 표현)도
//   이 빌드가 거른다(2026-11-10 점검 wstudy-A-1 — 전에는 주말 칸만 대조해 지점 31곳 소개 글에 그대로 실렸다).
//   2026-11-11 기준본 strengths 원문의 금지어 문장(36개·32곳)과 개설 과목·학년과 어긋난 문장(6곳)을 원문에서 고쳤다
//   (금지어 문장은 11-10 와와 코칭센터 화면 문장으로 — 입시 상담은 '대학 입학 상담'처럼 뜻을 살렸다). 아래 ①~④는 안전망으로 남긴다.
//   와와 학습학원은 lib/copy.js 방침대로 입학 상담·설명회 문장을 싣지 않으므로 ①이 고친 기준본 문장을 열쇠로 그 절만 덜어 내고, ④가 남은 그런 문장을 문장째 뺀다.
//   ① STRENGTH_EDIT: 문장 일부만 덜어 낼 문장은 덜어 낸 글로 바꾼다. 기준본 문장과 글자까지 같을 때만 쓰이고,
//      기준본 글이 바뀌어 안 맞게 되면 빌드가 알려 준다(그때는 ②③④가 대신 거른다 — 지우거나 새 문장에 맞춰 고칠 것).
//   ② STRENGTH_BAN: 바꿔 쓸 말이 없는 낱말이 남은 문장은 문장째 뺀다. 입시 상담·진도를 앞서 나간다는 문장은 되살리지 않는다(lib/copy.js 머리말).
//   ③ STRENGTH_SWAP: 1:1·1대1·일대일 → 개별·밀착, 컨설팅 → 상담.
//   '특강'은 금지어 목록에 없어 거르지 않는다.
//   2026-11-25 기준본 원문을 다시 고쳤다(행신·산남·개신·신봉·이곡·가경·영통구청·수진·내발산·동소문·남외 — 과목·학년 자료에 맞춤,
//   고3 을 열지 않는 지점은 수능·대학 입학 대신 모의고사·학교 시험). 원문이 바뀌어 열쇠가 안 맞게 된 줄(신봉 첫 문장·동소문)은 지웠고, 새 원문이 그대로 실린다.
const STRENGTH_LESSON = '(수업|특강|보강|보충|강의|클리닉)';
const STRENGTH_EDIT = new Map([
  ['학생 유형에 맞춘 수업을 하고, 상급 학교에 올라간 뒤의 학습 방향까지 폭넓게 상담합니다.', '학생 유형에 맞춘 수업을 진행합니다.'], // 사동
  ['전문관에서 수업을 진행하며, 대학 입학 상담도 함께 진행합니다.', '전문관에서 수업을 진행합니다.'], // 수지
  ['학교 수행평가와 내신을 관리하고, 매월 정기고사로 성취도를 확인하며 대학 입학 상담도 가능합니다.', '학교 수행평가와 내신을 관리하고, 매월 정기고사로 성취도를 확인합니다.'], // 이곡
  ['국어·영어·수학·사회·과학을 초중고 전 학년 개별 맞춤으로 수업합니다.', '국어·영어·수학·사회·과학을 초중고 전 학년 개별로 수업합니다.'], // 대구도남
  ['수학은 방학 동안 학습한 내용을 개학 후 보완하고 시험 4주 전부터 시험 연습에 들어갑니다.', '수학은 개학 후 보완 학습을 하고 시험 4주 전부터 시험 연습에 들어갑니다.'], // 염창
  ['초중고 내신과 수능 준비를 함께 하며, 내방공부9도 코칭 과정도 운영합니다.', '초중고 내신을 준비하며, 내방공부9도 코칭 과정도 운영합니다.'], // 반월당
  ['대학 입학 설명회와 코칭데이는 정기적으로 열립니다.', '코칭데이는 정기적으로 열립니다.'], // 반월당
  ['단원평가 시스템으로 학습 상황을 점검하고, 전과목 관리와 대학 입학 상담을 진행합니다.', '단원평가 시스템으로 학습 상황을 점검하고, 전과목을 관리합니다.'], // 수지(글로리드)
  ['매월 정기평가 후 보고서와 코칭평가서를 전달하고, 코칭데이와 상급 학교 입학 설명회로 부족한 부분을 짚습니다.', '매월 정기평가 후 보고서와 코칭평가서를 전달하고, 코칭데이로 부족한 부분을 짚습니다.'], // 다산도농
  ['학원 수업에 개별 밀착 지도를 더해, 학생에게 필요한 수업을 맞춤으로 구성합니다.', '학생에게 필요한 수업을 맞춤으로 구성합니다.'], // 송파위례
  ['시험 대비 플랜과 방학 학습 관리를 운영하고, 공부법·상급 학교 입학 상담을 수시로 진행합니다.', '시험 대비 플랜과 방학 학습 관리를 운영하고, 공부법 상담을 수시로 진행합니다.'], // 송파위례
  ['시험 기간에는 시험 대비 집중반을 운영해 학교 시험을 준비하고, 코칭데이를 따로 마련해 상급 학교에 올라간 뒤의 학습 방향을 함께 살핍니다.', '시험 기간에는 시험 대비 집중반을 운영해 학교 시험을 준비합니다.'], // 후곡
  ['대학 입학 설명회와 코칭데이도 정기적으로 진행합니다.', '코칭데이도 정기적으로 진행합니다.'], // 대구역
  ['과목별 수강과 전과목 관리가 모두 가능하고, 내신·수능 대비 특별반과 매주 토요일 국어 특강을 운영합니다.', '과목별 수강과 전과목 관리가 모두 가능하고, 내신 대비 특별반과 매주 토요일 국어 특강을 운영합니다.'], // 신봉
  ['플래너 중심의 학습 지도와 AI 온라인 학습을 병행하며, 시험 기간에는 전 과목을 대비하고 대학 입학 준비도 함께 지도합니다.', '플래너 중심으로 학습을 지도하고, 시험 기간에는 전 과목을 대비합니다.'], // 충주용산
  ['플래너 중심의 학습 관리와 함께 수행평가·대학 입학 준비를 챙깁니다.', '플래너 중심의 학습 관리와 함께 수행평가 관리를 진행합니다.'], // 종암
  ['국어·영어·수학·사회·과학 전 과목을 수업하며, 과목 학습에 그치지 않고 대학 입학 상담까지 이어지는 All Care Class를 운영합니다.', '국어·영어·수학·사회·과학 전 과목을 수업합니다.'], // 영통
]);
const STRENGTH_BAN = /입시|(?<![가-힣])대입(?!니다|하|해)|진학|(?<![가-힣])진로|선행|(?<!교)과외|방문\s*수업|온라인|공부방(?!법)|교습소|종합학원|단과학원|최고(?!\s*학년)|최대(?!한)|제일(?![고중초여])|유일|일타|100\s*%/;
// ④ 이 사이트 방침(lib/copy.js 머리말 — 입시 상담 문장은 싣지 않는다): 기준본이 금지어를 '대학 입학·상급 학교 입학'으로 고쳐 쓴 상담·설명회 문장과
//    생활기록부 관리 문장은 문장째 뺀다. ①이 그 절만 덜어 낸 문장은 여기 걸리지 않는다. '수능'은 넣지 않는다(내신·수능 대비 문장이 지금 실려 있다).
const STRENGTH_POLICY = /대학\s*입학|상급\s*학교|입학\s*(?:상담|설명회|세미나|준비)|생활기록부/;
const STRENGTH_1ON1 = '(?:(?<!\\d)1\\s*:\\s*1(?!\\d)|(?<!\\d)1\\s*대\\s*1(?!\\d)|일대일)';
const STRENGTH_SWAP = [
  [new RegExp(STRENGTH_1ON1 + '에\\s*가깝게\\s*관리', 'g'), '밀착해 관리'],
  [new RegExp('학생\\s*' + STRENGTH_1ON1 + '\\s*', 'g'), '학생별 밀착 '],
  [new RegExp(STRENGTH_1ON1 + '(?:로)?\\s*(?=밀착|개별)', 'g'), ''],
  [new RegExp(STRENGTH_1ON1 + '\\s*(?=맞춤)', 'g'), '개별 '],
  [new RegExp(STRENGTH_1ON1 + '로\\s*', 'g'), '밀착해 '],
  [new RegExp(STRENGTH_1ON1 + '\\s*', 'g'), '밀착 '],
  [/컨설팅/g, '상담'],
];
const STRENGTH_SUBJ = { 국어: /(?<!외)국어/, 영어: /영어/, 수학: /수학(?!여행)/, 과학: /과학(?![고중초])/, 사회: /사회(?![성적])/ };
const STRENGTH_KNUM = { 두: 2, 세: 3, 네: 4, 다섯: 5 };
const STRENGTH_DROPPED = [];
const STRENGTH_EDIT_USED = new Set();
let STRENGTH_SHOWN = 0;
function strengthsPara(b) {
  const raw = String(b.strengths || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const wk = weekendTxt(b);
  const drop = [];
  if (wk === '주말 수업 없음') drop.push(new RegExp('(주말|토요일|일요일|토·일|토일)[^.]*' + STRENGTH_LESSON));
  else if (/^토요일/.test(wk) && !/일요일|토·일/.test(wk)) drop.push(new RegExp('일요일[^.]*' + STRENGTH_LESSON));
  else if (/^일요일/.test(wk)) drop.push(new RegExp('토요일[^.]*' + STRENGTH_LESSON));
  const subs = b.subjects || [];
  const subjBad = (x) => Object.entries(STRENGTH_SUBJ).some(([s, re]) => !subs.includes(s) && re.test(x))
    || (((m) => m && STRENGTH_KNUM[m[1]] !== subs.length)(x.match(/(?<![가-힣])(두|세|네|다섯)\s*과목(?!씩)/)));
  const kept = [];
  const dropped = [];
  for (const orig of raw.split(/(?<=[.!?])\s+/).filter(Boolean)) {
    let s = orig;
    if (STRENGTH_EDIT.has(orig)) { s = STRENGTH_EDIT.get(orig); STRENGTH_EDIT_USED.add(orig); }
    const why = drop.some((re) => re.test(s)) ? '주말' : STRENGTH_BAN.test(s) ? '금지어' : STRENGTH_POLICY.test(s) ? '입학 상담' : subjBad(s) ? '과목' : '';
    if (why) { dropped.push(`[${why}] ${orig}`); continue; }
    for (const [re, to] of STRENGTH_SWAP) s = s.replace(re, to);
    kept.push(s);
  }
  if (dropped.length) STRENGTH_DROPPED.push(`${b.name}: ${dropped.join(' ')}`);
  if (kept.length) STRENGTH_SHOWN++;
  return kept.length ? `<p>${esc(kept.join(' '))}</p>\n` : '';
}
function buildBranch(r, d, b) {
  const key = b.branch_slug;
  const lede = pick(COPY.ledeBranch, key)(b);
  const bv = branchVideo(b);
  const subjectLinks = (b.subjects || []).map((s) => `<a href="./${SUBJ_SLUG[s]}/">${esc(b.dong)} ${esc(s)}학원</a>`).join('');
  const allSchools = [
    ...(b.schools_elem || []).map((s) => [s, '초등']),
    ...(b.schools_mid || []).map((s) => [s, '중등']),
    ...(b.schools_high || []).map((s) => [s, '고등']),
  ];
  const schoolChips = allSchools.map(([s]) => `<a href="../school/${encodeURIComponent(s)}/">${esc(s)}</a>`).join('');
  const subjPills = (b.subjects || []).map((sj) => { const g = (b.grades_by_subject || {})[sj]; return `<span class="sp">${esc(sj)}${g ? `<em>${esc(gradeRange(g))}</em>` : ''}</span>`; }).join('');
  const faq = faqHtml([COPY.faqPool.common[3], COPY.faqPool.common[0], COPY.faqPool.common[1], COPY.faqPool.common[2]], { tel: TEL, branchName: b.name });
  const levels = levelsOf(b);
  // 학년 블록은 지점 자료 조건(연산=수학, 6학년=수학 초6, 자유학기=중1)에 맞는 변형으로 (2026-11-25 점검 — 수학을 열지 않는 지점에 연산 문장이 나가던 것)
  const gradeBlocks = levels.map((lv) => pickFit(COPY.gradeBlock[lv], key + lv, pick, [b])()).join('');
  const body = `<div class="wrap">
${crumb(3, [{ name: r.name, slug: r.slug }, { name: d.name, slug: d.slug }, { name: b.name }])}
<div class="bh"><div class="page-head"><span class="tag">${esc(d.name)} ${esc(b.dong)}</span>${specBadge(b)}<h1>${BRAND} ${esc(b.name)}</h1><div class="sub">${esc(lede)}</div></div>
${classPhoto(3, b.branch_slug)}</div>
<article class="body">
${sectionize(`<h2>지점 안내</h2>
${strengthsPara(b)}<div class="tbl-scroll" tabindex="0" role="region" aria-label="지점 안내 표"><table class="info-table">
<tr><th>주소</th><td>${esc(b.address)}${b.location_guide ? `<br><span style="color:var(--ink-soft);font-size:13.5px">${esc(b.location_guide).replace(/\n/g, '<br>')}</span>` : ''}</td></tr>
${nearbyRow(b)}
<tr><th>수업 과목</th><td><div class="sp-row">${subjPills}</div></td></tr>
<tr><th>수업 시간</th><td>${esc(hoursTxt(b))}<br><span class="td-sub">${pick(['상담 예약제 · 셔틀버스 없음 · 수업비는 아래 <a href="#fee">수강료 안내</a> 참고', '방문 상담은 예약 후 · 셔틀 운행 없음 · 수업비는 <a href="#fee">수강료 안내</a>에서 확인', '상담은 미리 예약 · 셔틀버스 운영 안 함 · 금액은 아래 <a href="#fee">수강료 표</a> 참고'], key + 'ops')}</span></td></tr>
</table></div>
${osmMap(b)}`, [])}
${wayBlock(false, b.branch_slug)}
${bv ? video(bv, `${BRAND} ${b.name} 영상`) : video(pick(VIDEOS.pools.brand, b.branch_slug + 'promo'), pick(VIDEO_CAPS, b.branch_slug + 'vcap'))}
${sectionize(`${pick(COPY.wawaWay, b.branch_slug + 'way')(b.subjects)}
${gradeBlocks}
<h2>과목별 수업 안내</h2>
<p>${pick([`과목을 선택하면 ${esc(b.dong)} 기준의 수업 방식과 내신 대비 흐름을 자세히 볼 수 있습니다.`, `${esc(b.dong)}에서 듣는 과목별 수업 내용과 시험 대비 방식은 과목 이름을 누르면 볼 수 있습니다.`, `아래 과목을 누르면 ${esc(b.name)}의 과목별 수업 순서와 내신 준비 방법을 확인할 수 있습니다.`], key + 'subp')}</p>
<div class="chips st">${subjectLinks}</div>
<h2>관리 학교</h2>
<p>${pick([`${esc(b.name)}에 다니는 학생들의 소속 학교입니다. 학교별 수업 안내는 학교 이름을 눌러 확인하세요. <strong>목록에 없는 인근 학교 학생도 수업이 가능하니</strong> 상담에서 확인해 주세요.`, `${esc(b.name)} 학생들이 다니는 학교입니다. 학교 이름을 누르면 그 학교 기준의 수업 안내가 나옵니다. <strong>목록에 없는 학교도 인근이면 수업할 수 있으니</strong> 상담 때 말씀해 주세요.`, `현재 ${esc(b.name)}에 다니는 학생들의 학교 목록입니다. 학교별 수업 안내는 이름을 눌러 보세요. <strong>여기 없는 학교 학생도 상담 후 수업이 가능합니다.</strong>`], key + 'schp')}</p>
<div class="chips st">${schoolChips}</div>
${faq.html}`, ['수업은 이렇게 다릅니다', '와와의 수업 방식', '수업 운영 원칙', '수업 방식', '어떻게 수업하나요', '자주 묻는 질문', /학생|내신|재학생|공부 습관/])}
</article>
${ctaBand(b, 3)}
<article class="body">${sectionize(feeSection(b), [])}</article></div>`;
  write(`${r.slug}/${d.slug}/${b.branch_slug}/index.html`, shell({
    branch: b.name,
    title: `${BRAND} ${b.name} | ${b.dong} 초중고 학원`,
    // 설명문은 80자 안에서: 수업 시간은 빼고(문장으로 읽히지 않았다) 학교는 2곳 + '등 N개교' (2026-09-17 점검 code#8)
    desc: (() => {
      const subj = (b.subjects || []).join('·');
      const hasMidHigh = (b.schools_mid || []).length + (b.schools_high || []).length > 0;
      const tail = hasMidHigh ? '내신 관리' : '학생 수업';
      const sb1 = schoolBrief(b, 2), sb0 = schoolBrief(b, 1);
      return fitDesc(
        sb1 && `${rdName(b.region, b.district)} ${b.dong}의 ${BRAND} ${b.name}. ${subj} 수업, ${sb1} ${tail}.`,
        sb1 && `${b.district} ${b.dong}의 ${BRAND} ${b.name}. ${subj} 수업, ${sb1} ${tail}.`,
        sb0 && `${b.district} ${b.dong}의 ${BRAND} ${b.name}. ${subj} 수업, ${sb0} ${tail}.`,
        `${b.district} ${b.dong}의 ${BRAND} ${b.name}. ${subj} 수업과 학교별 ${hasMidHigh ? '내신 관리' : '교과 수업'}.`,
      );
    })(),
    canonical: `${DOMAIN}/${r.slug}/${d.slug}/${b.branch_slug}/`, body, depth: 3,
    footExtra: b.reg ? `${esc(b.office || BRAND + ' ' + b.name)} · 등록번호 ${esc(b.reg)}` : '',
    ld: {
      '@context': 'https://schema.org', '@type': 'LocalBusiness', name: `${BRAND} ${b.name}`,
      address: b.address, telephone: TEL, url: `${DOMAIN}/${r.slug}/${d.slug}/${b.branch_slug}/`,
      ...(b.lat ? { geo: { '@type': 'GeoCoordinates', latitude: b.lat, longitude: b.lng } } : {}),
    },
  }));
}

// ── 동+과목 키워드 페이지 ──
// 초등 학년만 개설된 과목 페이지용 문구 (지족점 국어 등 6쪽). 과목 공통 문구는 중·고 내신·기출을 전제로 해서 초등만 받는 과목에는 맞지 않는다.
const ELEM_SUBJ_LEDE = [
  (c) => `${c.branchName}의 ${c.subject} 수업은 초등 학년을 대상으로 합니다. ${c.schoolShort} 학생들의 교과 진도에 맞춰 수업하고, 매 수업 정해진 분량을 스스로 끝내는 습관을 같이 잡습니다.`,
  (c) => `${c.dong}의 ${c.branchName}은 초등 ${c.subject} 수업을 학교 교과 진도에 맞춰 진행합니다. 등록할 때 진단으로 빈 단원을 찾고, 거기서부터 자기 진도로 시작합니다.`,
];
const ELEM_SUBJ_METHOD = [
  () => `<p>수업은 학교 교과서 단원 순서를 따라갑니다. 그날 배운 내용은 문제로 확인하고, 틀린 문제는 다음 수업 시작 때 다시 풀어 봅니다.</p><p>단원평가가 있는 주에는 그 단원을 한 번 더 점검합니다. 이전 학년에서 빈 단원이 보이면 그 단원으로 돌아가 메우고 진도를 이어 갑니다.</p>`,
  () => `<p>초등 과정에서는 진도를 빨리 나가는 것보다 배운 단원을 제대로 끝내는 쪽에 시간을 씁니다. 교과서 흐름에 맞춰 개념을 확인하고, 학생이 직접 풀고 설명해 보게 한 뒤 다음 단원으로 넘어갑니다.</p><p>하루 분량과 숙제는 학교 생활에 맞춰 조절하고, 진도와 빈 단원은 상담 때 학부모님과 같이 확인합니다.</p>`,
];
function buildSubject(r, d, b, subj) {
  const slug = SUBJ_SLUG[subj];
  const key = `${b.branch_slug}/${slug}`;
  // 학년 블록·학교 표기는 지점 전체가 아니라 이 과목이 개설된 학교급 기준 (하계점 국어 중3~고3 페이지에 초등부 블록이 나오던 문제, 2026-09-17 점검 code#2)
  const levels = subjLevels(b, subj) || levelsOf(b);
  const elemOnly = levels.length === 1 && levels[0] === '초';
  const ctx = { dong: b.dong, district: d.name, branchName: b.name, schoolShort: schoolShort(b, levels), subject: subj };
  const lede = pick(elemOnly ? ELEM_SUBJ_LEDE : COPY.ledeSubject[subj], key)(ctx);
  const methodHtml = pick(elemOnly ? ELEM_SUBJ_METHOD : COPY.method[subj], key + 'm')(ctx);
  // 학년 블록 자료 조건: 과목을 말하지 않는 조건(자유학기=중1)은 이 과목 학년으로, 연산·6학년 수학은 지점 수학으로 본다 (2026-11-25 점검)
  const gradeBlocks = levels.map((lv) => pickFit(COPY.gradeBlock[lv], key + lv, pick, [b], [subj])()).join('');
  const grades = (b.grades_by_subject || {})[subj];
  const bv = branchVideo(b); // 지점 매칭 영상이 있을 때만 노출
  const faq = faqHtml([elemOnly ? COPY.faqPool.elem[0] : COPY.faqPool.subject[0], COPY.faqPool.subject[1], COPY.faqPool.common[3], COPY.faqPool.common[1]], { tel: TEL, branchName: b.name, schoolShort: ctx.schoolShort, subject: subj, elemMath: opensAt(b, '수학', LV_GRADES.초) });
  const otherSubjects = (b.subjects || []).filter((s) => s !== subj).map((s) => `<a href="../${SUBJ_SLUG[s]}/">${esc(b.dong)} ${esc(s)}학원</a>`).join('');
  const body = `<div class="wrap">
${crumb(4, [{ name: r.name, slug: r.slug }, { name: d.name, slug: d.slug }, { name: b.name, slug: b.branch_slug }, { name: `${b.dong} ${subj}학원` }])}
<div class="page-head"><span class="tag">${esc(d.name)} ${esc(b.dong)}</span>${specBadge(b)}<h1>${esc(b.dong)} ${esc(subj)}학원 · ${esc(b.name)}</h1><div class="sub">${esc(lede)}</div></div>
<article class="body">
<h2>${esc(subj)} 수업은 이렇게 진행합니다</h2>
${methodHtml}
${grades ? `<div class="note">${esc(b.name)} ${esc(subj)} 수업 대상: ${esc(gradeRange(grades))}</div>` : ''}
${wayBlock(true, key)}
${gradeBlocks}
${bv ? video(bv, `${BRAND} ${b.name} 영상`) : ''}
<h2>지점 정보</h2>
<div class="tbl-scroll" tabindex="0" role="region" aria-label="지점 정보 표"><table class="info-table">
<tr><th>지점</th><td><a href="../" style="color:var(--brick);font-weight:600">${BRAND} ${esc(b.name)}</a></td></tr>
<tr><th>주소</th><td>${esc(b.address)}</td></tr>
<tr><th>수업 시간</th><td>${esc(hoursTxt(b))}</td></tr>
</table></div>
${otherSubjects ? `<h2>${esc(b.dong)}의 다른 과목 수업</h2><div class="chips st">${otherSubjects}</div>` : ''}
${guideLinks(SUBJ_GUIDES[subj], 4, subj + ' 공부법 칼럼')}
${faq.html}
</article>
${ctaBand(b, 4)}
<article class="body">${feeSection(b)}</article></div>`;
  write(`${r.slug}/${d.slug}/${b.branch_slug}/${slug}/index.html`, shell({
    branch: b.name,
    title: `${b.dong} ${subj}학원 | ${BRAND} ${b.name}`,
    desc: elemOnly
      // 말투(2026-10-02): '~안내. ~합니다' 설명문 대신 검색어를 앞에, 사실을 명사로 끊어 쉼표로
      ? fitDesc(
        `${b.district} ${b.dong} 초등 ${subj}학원 ${BRAND} ${b.name}. 학교 교과 진도 맞춤 ${subj} 수업, 공부 습관 관리. 수강료 공개, 상담 신청.`,
        `${b.dong} 초등 ${subj}학원 ${BRAND} ${b.name}. 학교 교과 진도 맞춤 수업, 수강료 공개.`,
      )
      : fitDesc(
        `${b.district} ${b.dong} ${subj}학원 ${BRAND} ${b.name}. ${ctx.schoolShort} 내신 대비, 학년별 ${subj} 수업. 수강료 공개, 상담 신청.`,
        `${b.district} ${b.dong} ${subj}학원 ${BRAND} ${b.name}. ${schoolShort(b, levels, 2)} 내신 대비, 학년별 ${subj} 수업. 수강료 공개, 상담 신청.`,
        `${b.dong} ${subj}학원 ${BRAND} ${b.name}. ${schoolShort(b, levels, 1)} 내신 대비, 학년별 ${subj} 수업. 수강료 공개.`,
        `${b.dong} ${subj}학원 ${BRAND} ${b.name}. 학교별 내신 대비, 수강료 공개.`,
      ),
    canonical: `${DOMAIN}/${r.slug}/${d.slug}/${b.branch_slug}/${slug}/`, body, depth: 4,
    ld: faq.ld,
    footExtra: b.reg ? `${esc(b.office || BRAND + ' ' + b.name)} · 등록번호 ${esc(b.reg)}` : '',
  }));
}

// ── 학교 페이지 ──
const SCHOOL_NO_SUBJ = []; // 이 학교급에 개설된 과목이 있는 지점이 하나도 없는 학교 (빌드 로그로 확인)
function buildSchool(s) {
  const key = `${seedDir(s.region_slug, s.district_slug)}/${s.name}`; // 문구 씨앗(옮긴 시군구는 옛 slug — SEED_DIR)
  const b0 = s.branches[0];
  // 첫 문단은 이름을 대는 첫 지점(b0), 본문은 연결 지점들의 자료 조건에 맞는 변형으로 (2026-11-25 점검 — 연산·6학년 수학·영어 기초 문장)
  const lede = pickFit(COPY.schoolLede[s.level], key, pick, [b0])(s.name, b0.name, b0.dong);
  const bodyBlock = pickFit(COPY.schoolBody[s.level], key + 'b', pick, s.branches)(s.name);
  const bv = branchVideo(b0); // 해당 지점의 매칭 영상이 있을 때만 노출
  // 초등학교는 지필 정기고사·내신 성적이 없어 '내신 학원'·'시험 자료'로 안내하지 않는다 (2026-09-17 점검 copy#7)
  const isElem = s.level === '초';
  const faq = faqHtml(isElem
    ? [COPY.faqPool.elem[0], COPY.faqPool.subject[1], COPY.faqPool.common[0]]
    : [COPY.faqPool.school[0], COPY.faqPool.school[1], COPY.faqPool.common[0]], { tel: TEL, school: s.name, elemMath: s.branches.some((b) => opensAt(b, '수학', LV_GRADES.초)) });
  // 나이스 학교기본정보·학사일정은 2026-09-08 비노출(오류 데이터 많음). data/school-info.json·school-codes.json은 폴더에 남겨 두되 읽지도 렌더링하지도 않는다(미사용 require는 2026-09-30 제거).
  // 학사일정 위젯 (나이스 코드 확보된 학교만 — myschool 워커 API 경유, 24h 캐시)
  // 학교→지점 거리 (지오코딩 성공 + 8km 이내일 때만 — 좌표 오매칭 방지)
  const geo = schoolGeo(s);
  // 이 학교 학생이 들을 수 있는 과목 = 지점 개설 과목 중 이 학교급(초·중·고) 학년이 열린 과목 (2026-09-17 점검 code#2)
  const subsOf = (b) => (b.subjects || []).filter((sj) => offered(b, sj, s.level));
  const bRows = s.branches.map((b) => {
    let dist = '';
    if (geo && b.lat && b.lng) {
      const m = distM(geo.lat, geo.lng, b.lat, b.lng);
      if (m <= 8000) {
        const dTxt = m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)}m` : `${(m / 1000).toFixed(1)}km`;
        const walk = Math.max(1, Math.round(m / 67));
        dist = `<span style="color:var(--brick);font-weight:600;font-size:13.5px">${esc(s.name)}에서 약 ${dTxt}${m <= 2500 ? ` · 도보 ${walk}분` : ''}</span><br>`;
      }
    }
    return `<tr><th><a href="../../${b.branch_slug}/" style="color:var(--brick);font-weight:600">${esc(b.name)}</a></th><td>${dist}${esc(b.address)}<br><span style="color:var(--ink-soft);font-size:13.5px">${esc([subsOf(b).join(' · ') || '과목은 상담 시 확인', openTimeTxt(b)].filter(Boolean).join(' · '))}</span></td></tr>`;
  }).join('');
  const lvName = s.level === '초' ? '초등학교' : s.level === '중' ? '중학교' : '고등학교';
  const bS = subsOf(b0).length ? b0 : s.branches.find((br) => subsOf(br).length) || null;
  if (!bS) SCHOOL_NO_SUBJ.push(key);
  const body = `<div class="wrap">
${crumb(4, [{ name: s.region, slug: s.region_slug }, { name: s.district, slug: s.district_slug }, { name: s.name + (isElem ? ' 학원' : ' 내신 학원') }])}
<div class="page-head"><span class="tag">${esc(s.district)} · ${lvName}</span><h1>${esc(s.name)} ${isElem ? '학원' : '내신 학원'}, ${BRAND}</h1><div class="sub">${esc(lede)}</div></div>
<article class="body">
${bodyBlock}
${(() => { const ww = ['국어', '영어', '수학', '사회', '과학'].filter((x) => s.branches.some((br) => subsOf(br).includes(x))); return ww.length ? pick(COPY.wawaWay, key + 'way')(ww) : COPY.wawaWay[2](); })()}
<h2>${esc(s.name)} 학생이 다닐 수 있는 지점</h2>
<div class="tbl-scroll" tabindex="0" role="region" aria-label="다닐 수 있는 지점 표"><table class="info-table">${bRows}</table></div>
${(() => {
  const mpts = s.branches.filter((b) => b.lat && b.lng).map((b) => ({ n: b.name, la: b.lat, lo: b.lng, u: `../../${b.branch_slug}/` }));
  const scOk = geo && s.branches.some((b) => b.lat && b.lng && distM(geo.lat, geo.lng, b.lat, b.lng) <= 8000);
  return branchesMap(mpts, [], scOk ? { n: s.name, la: geo.lat, lo: geo.lng } : null);
})()}
${bS && subsOf(bS).length ? `<h2>${esc(s.name)} 재학생 수업 과목</h2><p>${esc(bS.name)}에서 ${esc(s.name)} 학생이 들을 수 있는 과목은 ${esc(subsOf(bS).join(', '))}입니다. ${s.level === '초' ? '초등부는 교과 진도를 따라가면서 공부 습관과 기본기를 함께 관리합니다.' : s.level === '중' ? '평소에는 학교 진도 기준으로 수업하고, 시험 기간에는 ' + esc(s.name) + ' 범위에 맞춘 내신 대비로 전환됩니다. 수행평가 일정도 수업 계획에 반영합니다.' : '수업은 학교 진도와 동기화되며, 내신 4주 전부터 ' + esc(s.name) + ' 기출 유형 중심의 실전 대비로 바뀝니다. 과목별 수업 방식은 아래에서 확인할 수 있습니다.'}</p><div class="chips st">${subsOf(bS).filter((su) => SUBJ_SLUG[su]).map((su) => `<a href="../../${bS.branch_slug}/${SUBJ_SLUG[su]}/">${esc(bS.dong)} ${esc(su)}학원</a>`).join('')}</div>` : `<h2>${esc(s.name)} 재학생 수업 과목</h2><p>${esc(s.name)} 학생이 들을 수 있는 과목과 학년은 지점마다 달라 상담에서 확인해 드립니다.</p>`}
${wayBlock(true, key)}
${bv ? video(bv, `${BRAND} ${b0.name} 영상`) : video(pick(VIDEOS.pools.brand, key + 'promo'), pick(VIDEO_CAPS, key + 'vcap'))}
${faq.html}
</article>
${ctaBand(b0, 4)}
<article class="body">
${s.level === '고' ? `<div class="note calc-note"><b>${esc(s.name)} 성적표로 등급 계산해 보기</b> 과목별 석차와 수강자 수를 넣으면 5등급(2025년 고1부터)·9등급 기준 석차등급을 계산합니다. <a href="../../../../grade-calculator/">내신 등급 계산기 →</a></div>` : ''}
${seasonLinks(s)}
${guideLinks(LEVEL_GUIDES[s.level], 4)}
${schoolFeeSection(s)}
</article></div>`;
  write(`${s.region_slug}/${s.district_slug}/school/${s.name}/index.html`, shell({
    title: isElem ? `${s.name} 근처 학원 | ${s.district} ${BRAND}` : `${s.name} 내신 학원 | ${s.district} ${BRAND}`,
    desc: (() => {
      const bn = s.branches.map((b) => b.name);
      const all = bn.join(', ');
      const one = bn[0] + (bn.length > 1 ? ` 외 ${bn.length - 1}곳` : '');
      return isElem
        ? fitDesc(
          `${s.name} 근처 학원 ${s.district} ${BRAND} ${all}. ${s.name} 교과 진도 맞춤 수업, 공부 습관 관리. 수강료 공개, 상담 신청.`,
          `${s.name} 근처 학원 ${s.district} ${BRAND} ${one}. 학교 교과 진도 맞춤 수업, 공부 습관 관리. 수강료 공개, 상담 신청.`,
          `${s.name} 근처 학원 ${BRAND} ${one}. 학교 교과 진도 맞춤 수업, 공부 습관 관리. 수강료 공개.`,
          `${s.name} 근처 학원 ${BRAND} ${bn[0]}. 교과 진도 맞춤 수업, 수강료 공개.`,
        )
        : fitDesc(
          `${s.name} 내신 학원 ${s.district} ${BRAND} ${all}. ${s.name} 진도·기출 기준 시험 대비. 수강료 공개, 상담 신청.`,
          `${s.name} 내신 학원 ${s.district} ${BRAND} ${one}. 학교 진도·기출 기준 시험 대비. 수강료 공개, 상담 신청.`,
          `${s.name} 내신 학원 ${BRAND} ${one}. 학교 진도·기출 기준 시험 대비. 수강료 공개.`,
          `${s.name} 내신 학원 ${BRAND} ${bn[0]}. 학교 진도·기출 기준 시험 대비.`,
        );
    })(),
    canonical: `${DOMAIN}/${s.region_slug}/${s.district_slug}/school/${encodeURIComponent(s.name)}/`, body, depth: 4,
    ld: faq.ld,
    // 교습비 표가 있는 페이지라 푸터에도 지점별 정식 명칭·등록번호를 한 줄씩 둔다 (지점·과목 페이지와 같은 형식)
    footExtra: s.branches.filter((b) => b.reg).map((b) => `${esc(b.office || BRAND + ' ' + b.name)} · 등록번호 ${esc(b.reg)}`).join('<br>'),
  }));
}

// ── 시즌 페이지: 학교별 기말고사 대비 · 겨울방학 다음 학년 준비 + 허브 2장 (2026-10-15) ──
// 주소: /{시도}/{시군구}/school/{학교}/final-exam/ (중·고만 — 초등은 지필 정기고사가 없다) · /…/school/{학교}/next-grade/ (초·중·고)
// 허브: /final-exam/ · /next-grade/. 카피와 지켜야 할 표현 규칙은 lib/season.js 머리말.
// 변형 고르기는 pick() 대신 COPY.pickBy() — pick()의 djb2 해시는 접미사만 다른 키끼리 4개 중 고르는 번호가 같이 움직여,
// 같은 지점 학교 두 곳이 모든 칸에서 같은 변형을 골라 본문이 84%까지 겹쳤다(2026-10-15 실측).
const SUBJ_ORDER = ['국어', '영어', '수학', '사회', '과학'];
const LV_NAME = { 초: '초등학교', 중: '중학교', 고: '고등학교' };
function schoolSubs(s) {
  return SUBJ_ORDER.filter((x) => s.branches.some((b) => (b.subjects || []).includes(x) && offered(b, x, s.level)));
}
function oneOrMore(s) { const bn = s.branches.map((b) => b.name); return bn[0] + (bn.length > 1 ? ` 외 ${bn.length - 1}곳` : ''); }
// 학교에서 지점까지의 거리 표기는 학교 페이지(buildSchool)와 같은 규칙. up = 시군구 폴더까지 올라가는 경로
function schoolBranchTable(s, up) {
  const geo = schoolGeo(s);
  const rows = s.branches.map((b) => {
    let dist = '';
    if (geo && b.lat && b.lng) {
      const m = distM(geo.lat, geo.lng, b.lat, b.lng);
      if (m <= 8000) dist = `<span style="color:var(--brick);font-weight:600;font-size:13.5px">${esc(s.name)}에서 약 ${m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)}m` : `${(m / 1000).toFixed(1)}km`}</span><br>`;
    }
    const subs = (b.subjects || []).filter((sj) => offered(b, sj, s.level));
    return `<tr><th><a href="${up}${b.branch_slug}/" style="color:var(--brick);font-weight:600">${esc(b.name)}</a></th><td>${dist}${esc(b.address)}<br><span style="color:var(--ink-soft);font-size:13.5px">${esc([subs.join(' · ') || '과목은 상담 시 확인', openTimeTxt(b)].filter(Boolean).join(' · '))}</span></td></tr>`;
  }).join('');
  return `<h2>${esc(s.name)} 학생이 다닐 수 있는 지점</h2><div class="tbl-scroll" tabindex="0" role="region" aria-label="다닐 수 있는 지점 표"><table class="info-table">${rows}</table></div>`;
}
function stepsHtml(steps) {
  return `<div class="steps wk st">${steps.map(([no, t, d]) => `<div class="step"><span class="no">${esc(no)}</span><div class="t">${esc(t)}</div><div class="d">${esc(d)}</div></div>`).join('')}</div>`;
}
// season.js FAQ 항목({q, a: ctx => [변형…]})을 faqHtml 형식으로
function seasonFaq(f, key) { return { q: f.q, a: (c) => COPY.pickBy(f.a(c), key + f.q) }; }
// 학교 페이지에 붙는 시즌 페이지 링크 (학교 페이지는 깊이 4라 './' 아래)
function seasonLinks(s) {
  const a = [];
  if (s.level !== '초') a.push(`<a href="./final-exam/">${esc(s.name)} 기말고사 대비</a>`);
  a.push(`<a href="./next-grade/">${esc(s.name)} 겨울방학 다음 학년 준비</a>`);
  return `<h2>${esc(s.name)} 시험·방학 준비</h2><div class="chips st">${a.join('')}</div>`;
}
function seasonCrumb(s, last) {
  return crumb(5, [{ name: s.region, slug: s.region_slug }, { name: s.district, slug: s.district_slug }, { name: s.name + (s.level === '초' ? ' 학원' : ' 내신 학원'), slug: `school/${s.name}` }, { name: last }]);
}
function seasonFoot(s) { return s.branches.filter((b) => b.reg).map((b) => `${esc(b.office || BRAND + ' ' + b.name)} · 등록번호 ${esc(b.reg)}`).join('<br>'); }

const FINAL_INTRO = [
  (s) => `<p>시험 날짜에서 거꾸로 4주를 셉니다. 학교마다 기말 날짜가 달라 ${esc(s)} 학사일정에 나온 날짜를 기준으로 잡습니다.</p>`,
  (s) => `<p>기말 대비는 시험 4주 전에 시작합니다. 아래 순서는 기본 틀이고, ${esc(s)} 시험 일정과 학생의 중간고사 결과에 따라 주마다 비중이 달라집니다.</p>`,
  (s) => `<p>${esc(s)} 기말 날짜가 정해지면 그날부터 4주를 거슬러 올라가 일정을 짭니다. 수행평가 마감이 몰리는 주는 미리 표시해 둡니다.</p>`,
];
const NEXT_INTRO = [
  (s) => `<p>겨울방학은 보통 6주 안팎입니다. 학교마다 방학 날짜가 달라 ${esc(s)} 학사일정에 맞춰 주 단위로 나눕니다.</p>`,
  (s) => `<p>방학 계획은 진단에서 시작합니다. 아래 순서는 기본 틀이고, ${esc(s)} 학생의 진단 결과에 따라 단원과 분량이 달라집니다.</p>`,
  (s) => `<p>${esc(s)} 방학식 다음 주부터 개학 전까지를 몇 단계로 나눠 씁니다. 방학이 짧으면 단계마다 기간을 줄이고 순서는 그대로 둡니다.</p>`,
];

function buildSchoolFinal(s) {
  const key = `${seedDir(s.region_slug, s.district_slug)}/${s.name}/final`;
  const b0 = s.branches[0];
  const lv = s.level;
  const subs = schoolSubs(s);
  const ctx = { school: s.name, branchName: b0.name };
  const faq = faqHtml([seasonFaq(SEASON.finalFaq.start, key), seasonFaq(SEASON.finalFaq.range, key), COPY.faqPool.school[1], COPY.faqPool.common[1]], ctx);
  const subjHtml = subs.length
    ? `<h2>${esc(s.name)} 과목별 기말 준비</h2>${subs.map((x) => `<h3>${x}</h3><p>${esc(COPY.pickBy(SEASON.finalSubj[x], key + x)(s.name))}</p>`).join('')}`
    : '';
  const body = `<div class="wrap">
${seasonCrumb(s, '기말고사 대비')}
<div class="page-head"><span class="tag">${esc(s.district)} · ${LV_NAME[lv]} · 기말고사</span><h1>${esc(s.name)} 기말고사 대비, ${BRAND}</h1><div class="sub">${esc(COPY.pickBy(SEASON.finalLede[lv], key)(s.name, b0.name, b0.dong))}</div></div>
<article class="body">
<h2>${esc(s.name)} 기말 4주 준비</h2>
${COPY.pickBy(FINAL_INTRO, key + 'i')(s.name)}
${stepsHtml(COPY.pickBy(SEASON.finalSteps[lv], key + 'st')(s.name))}
${subjHtml}
${COPY.pickBy(SEASON.finalHow, key + 'h')(esc(s.name))}
${schoolBranchTable(s, '../../../')}
${faq.html}
</article>
${ctaBand(b0, 5)}
<article class="body">
<h2>함께 보면 좋은 페이지</h2><div class="chips st"><a href="../">${esc(s.name)} ${lv === '초' ? '학원' : '내신 학원'}</a><a href="../next-grade/">${esc(s.name)} 겨울방학 다음 학년 준비</a><a href="../../../../../final-exam/">학교별 기말고사 대비</a></div>
${guideLinks(lv === '고' ? ['midterm-final', 'exam-4weeks', 'high1-first-exam'] : ['midterm-final', 'exam-4weeks', 'after-exam'], 5)}
${schoolFeeSection(s, '../../../')}
</article></div>`;
  write(`${s.region_slug}/${s.district_slug}/school/${s.name}/final-exam/index.html`, shell({
    title: `${s.name} 기말고사 대비 | ${s.district} ${BRAND}`,
    desc: fitDesc(
      `${s.name} 기말고사 대비 ${s.district} ${BRAND} ${oneOrMore(s)}. 4주 대비 일정, 수행평가 마감 관리, 과목별 준비. 수강료 공개.`,
      `${s.name} 기말고사 대비 ${BRAND} ${oneOrMore(s)}. 4주 대비 일정, 수행평가 마감 관리. 수강료 공개.`,
      `${s.name} 기말고사 대비 ${BRAND} ${b0.name}. 4주 대비 일정, 과목별 준비.`,
    ),
    canonical: `${DOMAIN}/${s.region_slug}/${s.district_slug}/school/${encodeURIComponent(s.name)}/final-exam/`, body, depth: 5,
    ld: faq.ld, footExtra: seasonFoot(s),
  }));
}

function buildSchoolNext(s) {
  const key = `${seedDir(s.region_slug, s.district_slug)}/${s.name}/next`;
  const b0 = s.branches[0];
  const lv = s.level;
  const subs = schoolSubs(s);
  const open = openTimeTxt(b0);
  const fq = [seasonFaq(SEASON.nextFaq.only, key), seasonFaq(SEASON.nextFaq.ahead, key)];
  if (open) fq.push(seasonFaq(SEASON.nextFaq.time, key));
  fq.push(COPY.faqPool.common[1]);
  const faq = faqHtml(fq, { school: s.name, branch: b0.name, branchName: b0.name, open });
  // 학년이 바뀌는 시점 안내: 그 학년을 여는 연결 지점이 없으면 그 주제는 싣지 않는다(고등 — 예비 고2·고3, 2026-11-25 점검). 문구는 전처럼 해시로 고른다
  const trans = SEASON.nextTransition[lv]
    .map((alts, i) => (needMet((SEASON.nextTransitionNeed[lv] || [])[i], s.branches) ? COPY.pickBy(alts, key + 't' + i) : null))
    .filter(Boolean);
  const subjHtml = subs.length
    ? `<h2>${esc(s.name)} 학생 과목별 방학 공부</h2>${subs.map((x) => `<h3>${x}</h3><p>${esc(COPY.pickBy(SEASON.nextSubj[x], key + x)(s.name, lv))}</p>`).join('')}`
    : '';
  const guides = { 초: ['pre-middle', 'elem-habit', 'study-planner'], 중: ['pre-high', 'free-semester', 'daily-routine'], 고: ['high1-first-exam', 'high23-balance', 'daily-routine'] }[lv];
  const body = `<div class="wrap">
${seasonCrumb(s, '겨울방학 다음 학년 준비')}
<div class="page-head"><span class="tag">${esc(s.district)} · ${LV_NAME[lv]} · 겨울방학</span><h1>${esc(s.name)} 겨울방학, 다음 학년 준비</h1><div class="sub">${esc(pickFit(SEASON.nextLede[lv], key, COPY.pickBy, [b0])(s.name, b0.name, b0.dong))}</div></div>
<article class="body">
<h2>${esc(s.name)} 겨울방학 공부 순서</h2>
${COPY.pickBy(NEXT_INTRO, key + 'i')(s.name)}
${stepsHtml(pickFit(SEASON.nextSteps[lv], key + 'st', COPY.pickBy, s.branches)())}
${trans.map((f) => f(esc(s.name))).join('\n')}
${subjHtml}
${COPY.pickBy(SEASON.nextHow, key + 'h')(esc(s.name))}
${schoolBranchTable(s, '../../../')}
${faq.html}
</article>
${ctaBand(b0, 5)}
<article class="body">
<h2>함께 보면 좋은 페이지</h2><div class="chips st"><a href="../">${esc(s.name)} ${lv === '초' ? '학원' : '내신 학원'}</a>${lv !== '초' ? `<a href="../final-exam/">${esc(s.name)} 기말고사 대비</a>` : ''}<a href="../../../../../next-grade/">겨울방학 다음 학년 준비</a></div>
${guideLinks(guides, 5)}
${schoolFeeSection(s, '../../../')}
</article></div>`;
  write(`${s.region_slug}/${s.district_slug}/school/${s.name}/next-grade/index.html`, shell({
    title: `${s.name} 겨울방학 학원, 다음 학년 준비 | ${s.district} ${BRAND}`,
    desc: fitDesc(
      `${s.name} 겨울방학 학원 ${s.district} ${BRAND} ${oneOrMore(s)}. 지난 학년 빈 단원 진단, 공부 습관, 새 학기 준비. 수강료 공개.`,
      `${s.name} 겨울방학 학원 ${BRAND} ${oneOrMore(s)}. 지난 학년 빈 단원 진단, 공부 습관, 새 학기 준비.`,
      `${s.name} 겨울방학 학원 ${BRAND} ${b0.name}. 빈 단원 진단, 새 학기 준비.`,
    ),
    canonical: `${DOMAIN}/${s.region_slug}/${s.district_slug}/school/${encodeURIComponent(s.name)}/next-grade/`, body, depth: 5,
    ld: faq.ld, footExtra: seasonFoot(s),
  }));
}

// 허브의 학교 목록 — 시도별로 접어 둔다. sub: 'final-exam' | 'next-grade'
function hubSchoolList(levels, sub) {
  const byRegion = {};
  for (const s of Object.values(schools)) {
    if (!levels.includes(s.level)) continue;
    (byRegion[s.region_slug] = byRegion[s.region_slug] || { name: s.region, list: [] }).list.push(s);
  }
  return Object.values(regions).filter((r) => byRegion[r.slug]).map((r) => {
    const g = byRegion[r.slug];
    g.list.sort((a, b) => (a.district + a.name).localeCompare(b.district + b.name, 'ko'));
    return `<details><summary>${esc(g.name)} ${g.list.length}개교</summary><div class="chips">${g.list.map((s) => `<a href="../${s.region_slug}/${s.district_slug}/school/${encodeURIComponent(s.name)}/${sub}/">${esc(s.name)}<span style="color:var(--ink-soft);font-size:12px;margin-left:4px">${esc(s.district)}</span></a>`).join('')}</div></details>`;
  }).join('');
}

function buildFinalHub() {
  const n = Object.values(schools).filter((s) => s.level !== '초').length;
  const faq = faqHtml([seasonFaq(SEASON.finalFaq.start, 'hub-final'), COPY.faqPool.school[1], COPY.faqPool.common[0]], { school: '다니는 학교' });
  const body = `<div class="wrap">
${crumb(1, [{ name: '기말고사 대비' }])}
<div class="page-head"><span class="tag">중학교 · 고등학교</span><h1>학교별 기말고사 대비</h1><div class="sub">기말고사는 중간고사보다 범위가 넓고, 과목 수가 늘고, 학기말 수행평가 마감과 겹칩니다. ${BRAND}은 학생이 다니는 학교의 시험 범위와 일정을 기준으로 4주 전부터 대비합니다.</div></div>
<article class="body">
<h2>중학교 기말</h2><p>중학교 기말에는 중간고사에 없던 과목이 더해지는 경우가 많고, 성적은 지필고사와 수행평가를 합쳐 나옵니다. 그래서 4주 전에 과목별 일정표를 먼저 만들고, 수행평가는 시험 3주 전까지 끝내도록 챙깁니다. 중간고사에서 틀린 문항을 원인별로 나눠 보면 기말에 어느 과목에 시간을 더 쓸지 정해집니다.</p>
<h2>고등학교 기말</h2><p>고등학교 기말은 학기 등급을 정하는 마지막 지필시험입니다. 평가계획의 반영 비율로 과목별 목표 점수를 계산하고, 범위가 넓은 과목은 한 바퀴를 먼저 돈 뒤 약한 단원으로 돌아옵니다. 등급을 가르는 고난도 문항과 서술형 부분 점수는 따로 연습합니다.</p>
<h2>4주 대비 순서</h2>
${stepsHtml(SEASON.finalSteps.중[0]('다니는 학교'))}
${SEASON.finalHow[0]('학교')}
<h2>우리 학교 기말 대비 찾기</h2><p>와와학습학원 지점에 재학생이 다니는 중·고등학교 ${n.toLocaleString()}곳의 기말 대비 페이지입니다. 시도를 눌러 학교를 찾으면 가까운 지점, 수업 과목, 수강료를 함께 볼 수 있습니다.</p>
<div class="faq">${hubSchoolList(['중', '고'], 'final-exam')}</div>
${faq.html}
${guideLinks(['midterm-final', 'exam-4weeks', 'after-exam', 'performance-assessment', 'high1-first-exam'], 1, '기말 준비에 도움이 되는 칼럼')}
</article>
${ctaBand(null, 1)}</div>`;
  write('final-exam/index.html', shell({
    title: `학교별 기말고사 대비 학원 | ${BRAND}`,
    desc: fitDesc(`학교별 기말고사 대비 ${BRAND}. 중·고등학교 ${n.toLocaleString()}곳, 4주 대비 일정, 수행평가 마감 관리, 과목별 준비. 가까운 지점 상담.`),
    canonical: `${DOMAIN}/final-exam/`, body, depth: 1, ld: faq.ld,
  }));
}

function buildNextHub() {
  const n = Object.values(schools).length;
  const faq = faqHtml([seasonFaq(SEASON.nextFaq.only, 'hub-next'), seasonFaq(SEASON.nextFaq.ahead, 'hub-next'), COPY.faqPool.common[0]], {});
  const body = `<div class="wrap">
${crumb(1, [{ name: '겨울방학 다음 학년 준비' }])}
<div class="page-head"><span class="tag">초등 · 중등 · 고등</span><h1>겨울방학, 다음 학년 준비</h1><div class="sub">학교 진도가 멈추는 겨울방학은 지난 학년에서 비어 있는 단원을 메우고, 매일 공부하는 시간을 다시 잡기 좋은 때입니다. ${BRAND}은 방학 첫 주 진단으로 학생마다 방학 교재와 단원을 정합니다.</div></div>
<article class="body">
<h2>초등학생</h2><p>연산, 어휘, 읽기를 점검하고 빈 단원은 학년을 거슬러 올라가 메웁니다. 분량보다 매일 정해진 시간에 앉아 그날 몫을 끝내는 습관이 먼저입니다. 6학년은 중학교 수학과 이어지는 분수·비율 단원을 따로 확인합니다.</p>
<h2>중학생</h2><p>1·2학기 시험지와 성적표로 점수를 잃은 단원을 찾고, 수학과 영어의 빈 곳부터 메웁니다. 중3은 고등 수학이 시작되는 인수분해, 이차방정식, 함수 단원을 먼저 진단합니다.</p>
<h2>고등학생</h2><p>지난 학년 내신과 모의고사 성적을 과목별로 놓고 다시 볼 단원을 정합니다. 새 학년 과목과 평가 일정을 확인해 학기 중 공부 시간을 어떻게 나눌지도 방학에 미리 정해 둡니다.</p>
<h2>방학 공부 순서</h2>
${stepsHtml(SEASON.nextSteps.중[0]())}
${SEASON.nextHow[0]('학교')}
<h2>우리 학교 겨울방학 준비 찾기</h2><p>와와학습학원 지점에 재학생이 다니는 초·중·고등학교 ${n.toLocaleString()}곳의 겨울방학 페이지입니다. 시도를 눌러 학교를 찾으면 가까운 지점, 수업 과목, 수강료를 함께 볼 수 있습니다.</p>
<div class="faq">${hubSchoolList(['초', '중', '고'], 'next-grade')}</div>
${faq.html}
${guideLinks(['pre-middle', 'pre-high', 'free-semester', 'high1-first-exam', 'daily-routine'], 1, '방학 계획에 도움이 되는 칼럼')}
</article>
${ctaBand(null, 1)}</div>`;
  write('next-grade/index.html', shell({
    title: `겨울방학 학원, 다음 학년 준비 | ${BRAND}`,
    desc: fitDesc(`겨울방학 학원 ${BRAND}. 지난 학년 빈 단원 진단, 공부 습관, 새 학기 준비. 초·중·고 ${n.toLocaleString()}개교, 가까운 지점 상담.`),
    canonical: `${DOMAIN}/next-grade/`, body, depth: 1, ld: faq.ld,
  }));
}

// ── 공부법 칼럼 ──
// '대학 준비와 생기부' 카테고리는 2026-09-17 점검(copy#3)으로 없앴다. 입시 전형·학종 설명 글 2편은 이동 안내 페이지로 내리고(GUIDE_MOVED),
// 세특·수행 글 2편은 수행평가 과제 중심으로 다시 써서 '내신 대비'로 옮겼다. 입시 상담 성격의 칼럼·카테고리를 되살리지 말 것.
const GUIDE_CATS = ['공부 습관', '내신 대비', '과목별 공부법', '학년별 가이드'];
const GUIDE_MOVED = { 'susi-jungsi': 'high23-balance', 'student-record': 'saenggibu-setek' };
// 없앤 칼럼 주소는 404로 두지 않고 noindex + canonical + meta refresh 안내 페이지로 옮길 글에 연결한다 (사이트맵에는 넣지 않는다)
function buildGuideMoved() {
  for (const [from, to] of Object.entries(GUIDE_MOVED)) {
    const url = `${DOMAIN}/guide/${to}/`;
    const p = path.join(ROOT, 'guide', from, 'index.html');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>페이지 이동 안내</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${url}">
<meta http-equiv="refresh" content="0; url=${url}">
<script>location.replace("${url}");</script>
</head>
<body>
<p>페이지 주소가 변경되었습니다. <a href="${url}">이동하기</a></p>
</body>
</html>
`, 'utf8');
  }
}
function buildGuideIndex() {
  const sections = GUIDE_CATS.map((cat) => {
    const items = GUIDES.filter((g) => g.cat === cat);
    return `<h2>${cat}</h2><div class="list-grid">${items.map((g) => `<a href="./${g.slug}/">${esc(g.title)}<span class="cnt">${esc(g.desc)}</span></a>`).join('')}</div>`;
  }).join('');
  const body = `<div class="wrap">
${crumb(1, [{ name: '공부법 칼럼' }])}
<div class="page-head"><h1>공부법 칼럼</h1><div class="sub">학원에서 학생들을 가르치며 정리한 공부 방법입니다. 학년과 과목에 맞는 글부터 읽어 보세요. 총 ${GUIDES.length}편.</div></div>
<article class="body"><div class="note calc-note"><b>내신 등급 계산기</b> 고등학교 성적표의 과목별 석차와 수강자 수로 석차등급(5등급·9등급)을 계산해 볼 수 있습니다. <a href="../grade-calculator/">계산기 열기 →</a></div>${sections}</article>
${ctaBand(null, 1)}</div>`;
  write('guide/index.html', shell({
    title: `공부법 칼럼 | ${BRAND}`,
    desc: `공부 습관, 내신 대비, 과목별 공부법, 학년별 가이드까지 ${BRAND}이 정리한 공부법 칼럼 ${GUIDES.length}편.`,
    canonical: `${DOMAIN}/guide/`, body, depth: 1,
  }));
}
function buildGuide(g) {
  const related = GUIDES.filter((x) => x.cat === g.cat && x.slug !== g.slug).slice(0, 4);
  const others = GUIDES.filter((x) => x.cat !== g.cat)[hash(g.slug) % Math.max(1, GUIDES.length - 8)];
  const body = `<div class="wrap">
${crumb(2, [{ name: '공부법 칼럼', slug: 'guide' }, { name: g.title }])}
<div class="page-head"><span class="tag">${esc(g.cat)}</span><h1>${esc(g.title)}</h1><div class="sub">${esc(g.desc)}</div></div>
<article class="body">
${g.body}
${g.video ? `<h2>관련 영상</h2>${video(g.video, g.video.title)}` : ''}
<h2>이 카테고리의 다른 글</h2>
<div class="chips st">${related.map((r) => `<a href="../${r.slug}/">${esc(r.title)}</a>`).join('')}${others ? `<a href="../${others.slug}/">${esc(others.title)}</a>` : ''}</div>
</article>
${ctaBand(null, 2)}</div>`;
  write(`guide/${g.slug}/index.html`, shell({
    title: `${g.title} | ${BRAND} 공부법 칼럼`,
    desc: g.desc,
    canonical: `${DOMAIN}/guide/${g.slug}/`, body, depth: 2,
    ld: { '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.desc, author: { '@type': 'Organization', name: BRAND }, publisher: { '@type': 'Organization', name: BRAND } },
  }));
}

// ── 수강후기 ──
function buildReview() {
  // 별점 자료가 없어 고정 ★★★★★ 표시는 뺐다 (2026-09-17 점검 copy#5)
  const cards = REVIEWS.map((r) => `<div class="rev"><div class="rtags"><span>${esc(r.gradeLabel)}</span><span>${esc(r.subject)}</span></div><p>${esc(r.text)}</p><div class="who">${esc(r.author)} · ${esc(r.meta)}</div></div>`).join('');
  const body = `<div class="wrap">
${crumb(1, [{ name: '수강후기' }])}
<div class="page-head"><h1>수강후기</h1><div class="sub">와와에 다닌 학생과 학부모님이 남긴 후기입니다. 개인정보 보호를 위해 이름은 일부만 표기합니다.</div></div>
<article class="body">
<div class="rev-grid">${cards}</div>
<div class="note">후기는 학생·학부모가 직접 작성한 내용으로, 학습 결과는 학생의 상황에 따라 다를 수 있습니다.</div>
</article>
${ctaBand(null, 1)}</div>`;
  write('review/index.html', shell({
    title: `수강후기 | ${BRAND}`,
    desc: `${BRAND}에 다닌 학생과 학부모의 수강후기 ${REVIEWS.length}건. 내신 준비, 자기주도학습, 과목 공부 경험담.`,
    canonical: `${DOMAIN}/review/`, body, depth: 1,
  }));
}

// ── 상담 신청 ──
// 2026-10-28 와와 네 사이트 상담 폼을 wcoachingcenter.com 지점 폼과 같은 구조로(칸 순서·문구·필수 별·details 두 개·버튼·전화 줄). 색·둥글기만 이 사이트 팔레트.
//   전송 키·순서는 그대로(+문의내용), 과목은 알약 대신 체크박스(value 를 ', ' 로 이어 종전 꼴). 라벨이 들어간 글자는 네 사이트 같게 — 바꿀 때 네 곳 함께.
//   체크박스 네모는 CSS 로 숨기고 라벨 전체가 버튼(t.js 가 name="과목" 체크박스를 읽어 초안에 싣으므로 input 마크업은 유지), 순서 국어·영어·수학·사회·과학. 라벨 글자 앞 공백 없음(숨긴 뒤 글자가 가운데 오게).
// 2026-11-25 지점이 정해지면 그 지점이 열지 않는 학년·과목을 끈다(wstudycoaching 상담 창과 같은 방식 — 인라인 스크립트 updateSubjects).
//   지점을 고르면 학년 칸 아래 안내 한 줄(#fBrNote)이 보인다. 칸 id·name·보내는 키·값은 그대로.
// 2026-11-27: 같은 시·군·구에서 상표 꼬리 '(W+)'·'(글로리드)'를 뗀 이름이 같은 지점은 한 묶음 — 폼이 켜는 학년·과목은 묶음의 합집합(보내는 지점 이름은 고른 그대로).
const brandStem = (n) => String(n).replace(/\((?:W\+|글로리드)\)$/, '');
function formOpen(b, peers) {
  const grp = peers.filter((x) => brandStem(x.name) === brandStem(b.name));
  const subs = grp.length > 1 ? [...new Set(grp.flatMap((x) => x.subjects || []))] : b.subjects;
  return { s: subs, g: Object.fromEntries((subs || []).map((sj) => [sj, GRADE_SEQ.reduce((m, x, i) => (grp.some((y) => opensAt(y, sj, [x])) ? m | (1 << i) : m), 0)])) };
}
// ask = 문의 남기기(/ask/, 2026-12-03 — 전화를 못 받았을 때 문자로 보내는 주소). 폼·스크립트는 /inquiry/ 와 한 글자도 같고,
//   다른 것은 폼 위(브레드크럼 대신 두 줄)와 머리(noindex,follow·설명문·고정 날짜), 이 쪽에만 넣는 <style>·클릭 가로채기·푸터 전화 링크 빼기뿐이다.
//   ask 가 없으면 /inquiry/ 는 예전과 같은 글자(crumb 도 예전처럼 /inquiry/ 쪽에서만 부른다).
function buildInquiry(ask = false) {
  const top = ask
    ? `<div class="page-head"><h1>전화를 받지 못해 죄송합니다</h1><div class="sub">여기에 남겨 주시면 확인하는 대로 연락드리겠습니다.</div></div>`
    : `${crumb(1, [{ name: '상담 신청' }])}
<div class="page-head"><h1>상담 신청</h1><div class="sub">상담은 예약제로 진행됩니다. 아래 내용을 남겨 주시면 해당 지점에서 시간을 잡아 연락드립니다. 전화가 편하시면 <a href="tel:${TEL}" style="color:var(--brick);font-weight:700">전화 상담</a>을 눌러 주세요.</div></div>`;
  const body = `<div class="wrap">
${top}
<div class="form-card">
<form id="f" method="post" onsubmit="return false">
<label for="fSido">상담받을 지점 <span class="hint">(선택 — 모르시면 비워 두셔도 됩니다)</span></label>
<div class="sel-row three">
<select id="fSido"><option value="">시/도</option>${Object.values(regions).map((r) => `<option value="${esc(r.name)}">${esc(r.name)}</option>`).join('')}</select>
<select id="fGu" disabled><option value="">시/군/구</option></select>
<select name="지점" id="fBranch" disabled><option value="">지점</option></select>
</div>
<div class="two"><div><label for="fName">학생 이름 <span class="req">*</span></label><div style="display:flex;gap:6px"><input name="이름" id="fName" required placeholder="이름" style="flex:1;min-width:0"><select name="성별" aria-label="성별" style="flex:0 0 52px;appearance:none;-webkit-appearance:none;text-align:center;text-align-last:center;padding:0"><option value="">성별</option><option value="남">남</option><option value="여">여</option></select></div></div>
<div><label for="fTel">학부모 연락처 <span class="req">*</span></label><div style="display:flex;gap:6px"><select name="연락처앞" aria-label="연락처 앞자리" style="flex:0 0 44px;appearance:none;-webkit-appearance:none;text-align:center;text-align-last:center;padding:0"><option value="010" selected>010</option><option value="011">011</option><option value="016">016</option><option value="017">017</option><option value="018">018</option><option value="019">019</option></select><input name="연락처" id="fTel" required placeholder="1234-5678" inputmode="tel" style="flex:1;min-width:0"></div></div></div>
<label for="fAddr">거주 주소 <span class="req">*</span></label>
<div class="sel-row" style="align-items:stretch">
<input name="거주주소" id="fAddr" required placeholder="눌러서 주소 검색" autocomplete="street-address" maxlength="80" style="flex:1;min-width:0;background:#fff">
<button type="button" id="addrBtn" class="addr-btn">🔍 주소 검색</button>
</div>
<p class="field-note">* 도로명 주소까지만 입력해주세요</p>
<label for="fLv">학년 <span class="req">*</span></label>
<div class="sel-row">
<select name="학년급" id="fLv" required><option value="">선택</option><option>초등</option><option>중등</option><option>고등</option><option>기타</option></select>
<select name="학년상세" id="fGrade" required disabled aria-label="학년 선택"><option value="">-</option></select>
</div>
<p class="field-note" id="fBrNote" hidden>고른 지점에서 열지 않는 학년·과목은 흐리게 보입니다. 지점을 비우면 모두 고를 수 있습니다.</p>
<label for="fSchool">학교 이름 <span class="hint">(선택)</span></label><input name="학교" id="fSchool" placeholder="예: 덕풍중" maxlength="30">
<label>희망 과목 <span class="req">*</span></label>
<div class="subject-checks" role="group" aria-label="희망 과목">${['국어', '영어', '수학', '사회', '과학'].map((s) => `<label><input type="checkbox" name="과목" value="${s}">${s}</label>`).join('')}</div>
<label for="fMemo">문의 내용 <span class="hint">(선택)</span></label>
<textarea name="문의내용" id="fMemo" rows="2" maxlength="500" placeholder="궁금한 점을 짧게 남겨 주세요"></textarea>
<div class="agree-box">
<label class="agree" for="fAgree"><input type="checkbox" id="fAgree" checked required onclick="if(!this.checked){alert('체크를 해제하시면 상담 신청이 어렵습니다.');this.checked=true;}"><span>개인정보 수집·이용에 동의합니다. <span class="hint">(필수)</span></span></label>
<details class="agree-more"><summary>수집 항목·이용 목적 보기</summary>
<div class="agree-body">
<b>수집 항목</b>: 학생 이름, 성별(선택), 학부모 연락처, 거주 주소, 학년, 희망 지점·과목, 학교 이름(선택), 문의 내용(선택). 신청 일시와 신청한 페이지 주소도 함께 저장됩니다.<br>
<b>이용 목적</b>: 상담 연락과 수업·지점 안내<br>
<b>보관</b>: 운영자가 관리하는 구글 시트와 상담 기록에 저장합니다. 서비스 서버가 국외에 있을 수 있습니다.<br>
동의하지 않으실 수 있습니다. 동의하지 않으시면 온라인 상담 신청은 할 수 없고, 전화 상담은 그대로 이용하실 수 있습니다.<br>
<a href="../privacy/" target="_blank" rel="noopener">개인정보처리방침 보기</a><br>
만 14세 미만 학생은 학부모가 작성해 주세요.
</div>
</details>
<details class="agree-more"><summary>받는 곳·제공 항목 보기</summary>
<div class="agree-body">
<b>받는 곳</b>: 상담을 맡을 와와 지점 — 고른 지점, 비워 두면 가까운 지점(지점마다 교육청에 따로 등록된 학원)<br>
<b>제공 목적</b>: 상담 연락과 수업·교습비 안내<br>
<b>제공 항목</b>: 학생 이름, 성별(적은 경우), 학부모 연락처, 거주 주소, 학년, 희망 과목, 학교 이름·문의 내용(적은 경우)
</div>
</details>
</div>
<button type="submit" class="submit-btn">📋 지금 상담 신청하기</button>
<div class="form-note">📞 빠른 상담은 <a href="tel:${TEL}">여기를 눌러 전화 주세요</a></div>
</form>
<div class="form-ok" id="ok"><div class="big">신청이 접수되었습니다</div><p>지점에서 상담 시간을 잡아 연락드리겠습니다.</p></div>
</div></div>
<div id="addrLayer" style="display:none;position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.45)">
<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,94vw);background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,.25)">
<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid #eee"><strong style="font-size:15px">도로명 주소 검색</strong><button type="button" id="addrClose" style="border:0;background:none;font-size:22px;line-height:1;cursor:pointer;color:#666">&times;</button></div>
<div id="addrBox" style="width:100%;height:440px"></div>
</div></div>
<script>
(function(){
  if(new URLSearchParams(location.search).get('embed')==='1'){document.documentElement.classList.add('embed');}
  var DATA=${JSON.stringify(Object.fromEntries(Object.values(regions).map((r) => [r.name, Object.fromEntries(Object.values(r.districts).map((d) => [d.name, d.branches.map((b) => ({ n: b.name, d: b.dong, ...formOpen(b, d.branches) }))]))])))};
  var sido=document.getElementById('fSido'),gu=document.getElementById('fGu'),sel=document.getElementById('fBranch');
  function fill(s,items,ph){s.innerHTML='<option value=\"\">'+ph+'</option>'+items.join('');s.disabled=false;}
  sido.addEventListener('change',function(){
    gu.innerHTML='<option value=\"\">시/군/구</option>';gu.disabled=true;
    sel.innerHTML='<option value=\"\">지점 선택</option>';sel.disabled=true;
    if(!sido.value)return;
    fill(gu,Object.keys(DATA[sido.value]).map(function(g){return '<option value=\"'+g+'\">'+g+'</option>'}),'시/군/구');
  });
  gu.addEventListener('change',function(){
    sel.innerHTML='<option value=\"\">지점 선택</option>';sel.disabled=true;
    if(!gu.value)return;
    fill(sel,DATA[sido.value][gu.value].map(function(b){return '<option value=\"'+b.n+'\">'+b.n+(b.d?' · '+b.d:'')+'</option>'}),'지점 선택');
  });
  var p=new URLSearchParams(location.search).get('지점');
  if(p){
    outer:for(var rn in DATA){for(var gn in DATA[rn]){for(var i=0;i<DATA[rn][gn].length;i++){
      if(DATA[rn][gn][i].n===p){
        sido.value=rn;sido.dispatchEvent(new Event('change'));
        gu.value=gn;gu.dispatchEvent(new Event('change'));
        sel.value=p;break outer;
      }}}}
  }
  // 희망 과목 버튼(체크박스 네모는 CSS 로 숨김) — 고르면 라벨 색을 바꾼다 (:has() 대신 change 때 label 에 .checked 토글, 루트 규칙)
  var subjBoxes=Array.prototype.slice.call(document.querySelectorAll('.subject-checks input[type=checkbox]'));
  function syncSubj(cb){var l=cb.closest('label');if(l){if(cb.checked)l.classList.add('checked');else l.classList.remove('checked');}}
  subjBoxes.forEach(function(cb){cb.addEventListener('change',function(){syncSubj(cb)});syncSubj(cb);});
  // 지점 선택 시 해당 지점 미개설 과목은 선택 불가 처리. 학년급(초등·중등·고등)까지 고르면 그 학년급에 열리지 않은 과목도 막는다 (2026-09-17 점검 code#2)
  // 2026-11-25: 지점이 정해지면 그 지점이 열지 않는 학년급·학년도 고를 수 없게 끄고, 과목은 고른 학년(안 골랐으면 학년급) 기준으로 끈다. 그때만 안내 한 줄(#fBrNote)을 보인다.
  //   DATA 의 g 는 과목별 학년 비트(초1=1 … 고3=2048). 지점을 비우면 모두 켠다. 이미 고른 값이 막히면 그 값만 비운다(기타는 그대로).
  var SEQ=['초1','초2','초3','초4','초5','초6','중1','중2','중3','고1','고2','고3'],LVC={'초등':'초','중등':'중','고등':'고'};
  function gBit(k){var i=SEQ.indexOf(k);return i<0?0:1<<i;}
  function lvMask(c){var m=0;for(var i=0;i<SEQ.length;i++)if(SEQ[i].charAt(0)===c)m|=1<<i;return m;}
  function updateSubjects(){
    var subs=null,gl=null;
    if(sel.value&&sido.value&&gu.value){
      (DATA[sido.value][gu.value]||[]).forEach(function(b){if(b.n===sel.value){subs=b.s||null;gl=b.g||null;}});
    }
    var all=4095;if(gl){all=0;for(var k in gl)all|=gl[k];}
    var note=document.getElementById('fBrNote');if(note)note.hidden=!gl;
    var lvSel=document.getElementById('fLv'),gdSel=document.getElementById('fGrade');
    if(lvSel){
      for(var i=0;i<lvSel.options.length;i++){var o=lvSel.options[i],c0=LVC[o.value];o.disabled=!!c0&&!(all&lvMask(c0));}
      // 고른 학년급을 지점이 열지 않으면 학년급만 비운다 — 학년 칸을 다시 채우는 처리(아래)가 이 함수를 다시 부른다
      if(lvSel.selectedIndex>0&&lvSel.options[lvSel.selectedIndex].disabled){lvSel.value='';lvSel.dispatchEvent(new Event('change'));return;}
    }
    var L=LVC[lvSel?lvSel.value:'']||'';
    if(gdSel&&L){
      for(var j=1;j<gdSel.options.length;j++){var og=gdSel.options[j];og.disabled=!(all&gBit(L+parseInt(og.value,10)));}
      if(gdSel.selectedIndex>0&&gdSel.options[gdSel.selectedIndex].disabled)gdSel.value='';
    }
    var want=L?(gdSel&&!gdSel.disabled&&gdSel.value?gBit(L+parseInt(gdSel.value,10)):lvMask(L)):4095;
    subjBoxes.forEach(function(cb){
      var v=cb.value,l=cb.closest('label');
      var ok=(!subs||subs.indexOf(v)>-1)&&(!gl||!gl[v]||!!(gl[v]&want));
      cb.disabled=!ok;
      if(l){if(ok)l.classList.remove('off');else l.classList.add('off');}
      if(!ok){cb.checked=false;syncSubj(cb);}
    });
  }
  sel.addEventListener('change',updateSubjects);
  gu.addEventListener('change',updateSubjects);
  sido.addEventListener('change',updateSubjects);
  // 학년급을 바꾸면 아래 학년 칸을 다시 채운 뒤 맞추고(그 처리 끝에서 부른다), 학년을 고르면 그 학년 기준으로 과목을 맞춘다
  if(document.getElementById('fGrade'))document.getElementById('fGrade').addEventListener('change',updateSubjects);
  updateSubjects();
  var addrLayer=document.getElementById('addrLayer');
  function closeAddr(){addrLayer.style.display='none';document.getElementById('addrBox').innerHTML='';}
  document.getElementById('addrClose').addEventListener('click',function(){closeAddr();addrManual();});
  addrLayer.addEventListener('click',function(e){if(e.target===addrLayer){closeAddr();addrManual();}});
  document.getElementById('addrBtn').addEventListener('click',function(){
    function openPost(){
      addrLayer.style.display='block';
      new daum.Postcode({
        oncomplete:function(d){document.getElementById('fAddr').value=d.roadAddress||d.address;closeAddr();},
        width:'100%',height:'100%'
      }).embed(document.getElementById('addrBox'));
    }
    if(window.daum&&window.daum.Postcode){openPost();return;}
    var s=document.createElement('script');s.src='https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';s.onload=openPost;s.onerror=function(){alert('주소 검색을 불러오지 못했습니다. 주소를 칸에 직접 입력해 주세요.');addrManual();};document.head.appendChild(s);
  });
  /* 주소 칸을 누르면 바로 주소 검색(2026-11-06) — 휴대폰 글자판이 먼저 뜨지 않게 inputmode none(스크립트가 붙인다 — 스크립트가 안 돌면 보통 칸).
     ×·바깥을 눌러 닫거나 검색을 못 불러오면 그때부터 손으로 적는다. 칸은 readonly 로 막지 않는다(루트 규칙 — readonly 면 required 검사가 빠지고 직접 입력도 못 한다). */
  var addrIn=document.getElementById('fAddr'),addrHand=false;
  function addrManual(){addrHand=true;if(!addrIn)return;addrIn.removeAttribute('inputmode');addrIn.placeholder='주소를 직접 입력해 주세요';addrIn.focus();}
  if(addrIn){addrIn.setAttribute('inputmode','none');addrIn.addEventListener('click',function(){if(addrHand||addrLayer.style.display==='block')return;addrIn.blur();document.getElementById('addrBtn').click();});}

  (function(){
    var lv=document.getElementById('fLv'),gd=document.getElementById('fGrade');
    if(!lv||!gd)return;
    var MAP={'초등':6,'중등':3,'고등':3};
    lv.addEventListener('change',function(){
      var n=MAP[lv.value]||0;
      gd.innerHTML='<option value="">'+(n?'학년 선택':'-')+'</option>';
      for(var i=1;i<=n;i++)gd.innerHTML+='<option>'+i+'학년</option>';
      gd.disabled=!n;
      updateSubjects();
    });
  })();
  document.getElementById('f').addEventListener('submit',function(e){
    e.preventDefault();
    var f=e.target,btn=f.querySelector('.submit-btn');
    var subj=Array.prototype.slice.call(document.querySelectorAll('.subject-checks input[type=checkbox]:checked')).map(function(x){return x.value}).join(', ');
    if(!f.이름.value.trim()){alert('학생 이름을 입력해 주세요.');f.이름.focus();return;}
    // 연락처 자릿수 (2026-09-17 점검 code#5): 010은 뒷자리 8자리(전체 11자리)만, 011·016~019는 뒷자리 7~8자리(전체 10~11자리)만 받는다.
    //   뒷자리 칸에 전체 번호를 적은 경우도 같은 기준으로 본다.
    var pd=String(f.연락처.value||'').replace(/\\D/g,''),pp=f.연락처앞?f.연락처앞.value:'010';
    var pOk=(pd.length===10||pd.length===11)&&/^01[016789]/.test(pd)?(pd.indexOf('010')===0?pd.length===11:true):(pd.length===8||(pd.length===7&&pp!=='010'));
    if(!pOk){alert(pp==='010'&&pd.length<10?'연락처를 다시 확인해 주세요. 010 번호는 뒷자리 8자리를 입력해 주세요.':'연락처를 다시 확인해 주세요. 앞자리를 고른 뒤 뒷자리 7~8자리를 입력해 주세요.');f.연락처.focus();return;}
    if(!f.거주주소.value.trim()){alert('주소를 입력해 주세요. 도로명 검색으로 찾거나 칸에 직접 적어 주셔도 됩니다.');f.거주주소.value='';f.거주주소.focus();return;}
    var lvEl=document.getElementById('fLv'),gdEl=document.getElementById('fGrade');
    if(!lvEl.value||(!gdEl.disabled&&!gdEl.value)){alert('학년을 선택해 주세요.');(lvEl.value?gdEl:lvEl).focus();return;}
    if(!subj){alert('희망 과목을 1개 이상 선택해 주세요.');return;}
    if(!document.getElementById('fAgree').checked){alert('개인정보 수집·이용에 동의해 주셔야 상담 신청이 접수됩니다.');document.getElementById('fAgree').focus();return;}
    var btnTxt=btn.textContent;btn.disabled=true;btn.textContent='⏳ 전송 중...';
    // iframe 팝업(embed=1)에서 보내면 유입페이지·유입경로가 iframe 값(/inquiry/?embed=1)이 되므로 같은 출처의 부모 창 값을 쓴다 (2026-09-30, 와와센터와 같은 방식)
    var P=window;try{if(window.parent!==window&&new URLSearchParams(location.search).get('embed')==='1'&&window.parent.location.host===location.host)P=window.parent;}catch(_e){P=window;}
    function normPhone(p,v){v=String(v||'').replace(/\\D/g,'');if(v.length===11)return v.slice(0,3)+'-'+v.slice(3,7)+'-'+v.slice(7);if(v.length===10)return v.slice(0,3)+'-'+v.slice(3,6)+'-'+v.slice(6);if(v.length===8)return p+'-'+v.slice(0,4)+'-'+v.slice(4);if(v.length===7)return p+'-'+v.slice(0,3)+'-'+v.slice(3);return p+'-'+v;}
    var data={지점:f.지점.value||'일반문의(와와학습학원)',이름:f.이름.value,성별:f.성별?f.성별.value:'',연락처:normPhone(f.연락처앞?f.연락처앞.value:'010',f.연락처.value),거주주소:f.거주주소.value,학년:(function(){var sc=f.학교?f.학교.value.trim():'',lv=f.학년급?f.학년급.value:'',gd=f.학년상세?f.학년상세.value:'';return sc?[sc,gd||lv].filter(Boolean).join(' '):[lv,gd].filter(Boolean).join(' ');})(),학교:f.학교?f.학교.value.trim():'',과목:subj,문의내용:f.문의내용?f.문의내용.value.trim():'',신청일:new Date().toLocaleString('ko-KR'),유입페이지:P.location.href,유입페이지제목:P.document.title,유입경로:P.document.referrer||'직접입력'};
    var q=Object.keys(data).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(data[k])}).join('&');
    /* GAS 는 CORS 헤더가 없어 응답은 못 읽지만, no-cors fetch 는 서버에 닿으면 resolve·못 닿으면 reject 라 전달 여부는 가려진다.
       이미지 요청은 둘을 구분하지 못해 전송 실패도 접수 완료로 보였다(2026-11-10 점검 wstudy-B-2, 카네기1·러닝트래블과 같은 방식). t.js 는 fetch 도 후킹하므로 문의 집계는 그대로. */
    var url='${GAS}?'+q,settled=false;
    function finish(ok){if(settled)return;settled=true;if(ok){f.style.display='none';document.getElementById('ok').classList.add('on');}else{btn.disabled=false;btn.textContent=btnTxt;alert('접수가 전달되지 않았습니다. 인터넷 연결을 확인하고 다시 보내 주세요. 급하시면 전화로 연락 주셔도 됩니다.');}}
    var timer=setTimeout(function(){finish(false);},10000);
    if(window.fetch){fetch(url,{mode:'no-cors',cache:'no-store'}).then(function(){clearTimeout(timer);finish(true);},function(){clearTimeout(timer);finish(false);});}
    else{(new Image()).src=url;setTimeout(function(){clearTimeout(timer);finish(true);},700);}
  });
})();
</script>`;
  if (ask) {
    // 검색 제외(noindex,follow — 사이트맵에서 뺀다, privacy 와 같은 urls.pop). 날짜는 만든 날로 고정(DATE_FREEZE 와 무관).
    // 전화를 못 받을 때 보내는 쪽이라 위 띠 '전화 상담'(.topbar a[href^=tel:])·폼 아래 '📞 … 전화 주세요'(.form-note)·'상담 문의|전화 상담' 떠 있는 버튼(.float-cta — 상담 문의만 남으므로 통째로)을 숨기고,
    // 푸터 글줄의 '전화 상담 · ' 링크는 이 쪽 글에서만 뺀다(가운뎃점이 남지 않게). '상담 신청' 링크는 팝업 대신 이 쪽 폼으로(capture 단계라 shell 의 팝업 가로채기보다 먼저 받는다).
    const toForm = `\n<script>
document.addEventListener('click',function(e){var a=e.target.closest('a[href*="inquiry"]'),pf=document.getElementById('f');if(!a||!pf)return;e.preventDefault();e.stopPropagation();var card=pf.closest('.form-card')||pf;window.scrollTo({top:Math.max(0,card.getBoundingClientRect().top+(window.pageYOffset||0)-80),behavior:'smooth'});if(pf.style.display!=='none'){var fi=pf.querySelector('input,select,textarea');if(fi){try{fi.focus({preventScroll:true});}catch(x){}}}},true);
</script>`;
    const html = shell({
      title: `문의 남기기 | ${BRAND}`,
      desc: '전화를 받지 못해 죄송합니다. 여기에 남겨 주시면 확인하는 대로 연락드리겠습니다.',
      canonical: `${DOMAIN}/ask/`, body: body + toForm, depth: 1, robots: 'noindex,follow', fixedDate: '2026-12-03',
    }).replace('</head>', '<style>.topbar a[href^="tel:"],.float-cta,.form-note{display:none!important}</style>\n</head>')
      .replace(`<a href="tel:${TEL}">전화 상담</a> · `, '');
    write('ask/index.html', html);
    urls.pop(); // noindex 페이지라 사이트맵에서 뺀다
    return;
  }
  write('inquiry/index.html', shell({
    title: `상담 신청 | ${BRAND}`,
    desc: `${BRAND} 상담 신청. 학생의 학교·학년·희망 과목을 남겨 주시면 지점에서 연락드립니다.`,
    canonical: `${DOMAIN}/inquiry/`, body, depth: 1,
  }));
}

// ── 개인정보처리방침 (2026-09-17 점검 code#0) ──
// 폼·t.js가 실제로 모으는 것만 적는다. 운영 법인명·보호책임자처럼 확인되지 않은 정보는 지어 넣지 말 것.
// 방침 본문은 '수집하는 정보' 하나만 둔다.
// 상담 폼 동의 안내도 같은 구성으로 맞춘다.
function buildPrivacy() {
  const body = `<div class="wrap">
${crumb(1, [{ name: '개인정보처리방침' }])}
<div class="page-head"><h1>개인정보처리방침</h1></div>
<article class="body privacy">
<h2>수집하는 정보</h2>
<p>학생 이름, 학부모 연락처, 주소, 학년, 희망 과목을 받습니다. 성별, 상담받을 지점, 학교 이름, 문의 내용은 원하실 때만 적습니다.</p>
</article>
${ctaBand(null, 1)}</div>`;
  write('privacy/index.html', shell({
    title: `개인정보처리방침 | ${BRAND}`,
    desc: `${BRAND} 상담 신청 시 수집하는 개인정보 항목.`,
    canonical: `${DOMAIN}/privacy/`, body, depth: 1, robots: 'noindex,follow', fixedDate: '2026-11-24',
  }));
  urls.pop(); // noindex 페이지라 사이트맵에서 뺀다
}

// ── 이동 안내 페이지 공통 (noindex + canonical + meta refresh, juyeob2ho와 같은 틀) ──
// links: 본문에 함께 보여 줄 [이름, 주소] 목록 (여러 학교로 나뉜 옛 주소 등)
function movedStub(rel, url, links = []) {
  const p = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const more = links.length ? `\n<ul>\n${links.map(([n, u]) => `<li><a href="${u}">${esc(n)}</a></li>`).join('\n')}\n</ul>` : '';
  fs.writeFileSync(p, `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>페이지 이동 안내</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${url}">
<meta http-equiv="refresh" content="0; url=${url}">
<script>location.replace("${url}");</script>
</head>
<body>
<p>페이지 주소가 변경되었습니다. <a href="${url}">이동하기</a></p>${more}
</body>
</html>
`, 'utf8');
}

// 공백으로 이어 적은 학교 항목이 학교 하나로 만들어졌던 옛 주소 18개 (2026-09-17 점검 code#1·copy#1).
// 기준본을 학교별로 나눈 뒤 옛 주소는 첫 학교 페이지로 옮기고, 나머지 학교 링크를 본문에 둔다. 사이트맵에는 넣지 않는다.
const SCHOOL_MOVED = {
  'daegu/bukgu': ['학남중 강북중'],
  'gyeongbuk/pohang': ['양덕초 양서초 장흥초', '양덕중 장흥중 대도중 환호여중', '장성고 포항고 포항여고 유성여고'],
  'gyeonggi/pyeongtaek': ['이화초 가내초 자란초', '비전중 한광중 한광여중 평택여중 소사벌중', '비전고 한광고 한광여고 평택여고'],
  'gyeonggi/bucheon': ['석천초  상인초', '석천중 상동중 상일중 부인중', '상동고 상일고 상원고 중흥고 중원고'],
  'chungbuk/cheongju': ['수곡중 산남중', '충북고 운호고 충북여고 산남고'],
  'gyeonggi/goyang': ['성라초 성사초', '화수중 성사중 원당중', '성사고 화수고'],
  'gyeonggi/namyangju': ['해밀초 화봉초', '풍양중 주곡중', '진접고 오남고'],
};
// 시군구 이름·주소가 바뀐 곳 (2026-11-11).
// 기준본 청라점·루원시티점을 서해구(seohae — 와와학원 학습가이드와 같은 slug)로 고쳤고, 옛 seogu 주소 중 사이트맵에 있던 36쪽은
// 같은 하위 경로의 새 주소로 옮기는 noindex 안내만 둔다(GitHub Pages 라 301 불가 — BRANCH_MOVED·SCHOOL_RENAMED 와 같은 movedStub, 사이트맵 밖).
// paths 는 공개됐던 주소만 적는다(공개된 적 없는 주소에 안내를 새로 만들지 않는다). 새 쪽에 같은 페이지가 없으면 한 단계씩 위로, 끝은 새 시군구 페이지.
// 광주·대전 서구(seogu)는 개편과 무관하다 — 키에 시도까지 적는다.
const DISTRICT_MOVED = {
  'incheon/seogu': {
    to: 'incheon/seohae',
    paths: [
      '', 'cheongla/', 'cheongla/korean/', 'cheongla/english/', 'cheongla/math/', 'cheongla/science/',
      'luwonsiti/', 'luwonsiti/korean/', 'luwonsiti/english/', 'luwonsiti/math/',
      ...['청라중', '해원중', '청라고', '해원고', '신현중', '신현여중', '가현중', '신현고'].flatMap((n) => [`school/${n}/`, `school/${n}/final-exam/`, `school/${n}/next-grade/`]),
      'school/가현초/', 'school/가현초/next-grade/',
    ],
  },
};
// 옮긴 시군구는 문구 변형을 고르는 씨앗만 옛 slug 로 둔다 — 옮긴 학교·시즌 페이지 본문이 옛 주소 본문과 같게(이름·주소·날짜만 바뀜)
const SEED_DIR = { 'incheon/seohae': 'incheon/seogu' };
function seedDir(rs, ds) { return SEED_DIR[`${rs}/${ds}`] || `${rs}/${ds}`; }
// 시군구 페이지 머리 아래 개편 안내 한 줄(옛 구 이름은 제목·설명문에 쓰지 않는다 — 가이드·레슨 GU_NOTE 와 같은 문장)
const DISTRICT_NOTE = { 'incheon/seohae': '2026년 7월 1일 행정구역 개편으로 인천 서구는 서해구로 이름이 바뀌었고, 검단 지역은 검단구로 나뉘었습니다.' };
// 기준본에 옛 이름·오타로 적혀 같은 학교 페이지가 두 벌 만들어졌던 주소 (2026-09-29, center ee2e47b0f와 같은 표기).
// 기준본은 새 이름으로 고쳤고, 옛 주소는 새 이름 학교 페이지로 옮기는 noindex 안내만 남긴다. 사이트맵에는 넣지 않는다.
const SCHOOL_RENAMED = {
  'gyeonggi/bucheon': { 증흥고: '중흥고' },
  'daegu/suseong': { 동중: '대구동중' },
  'gangwon/chuncheon': { 춘여고: '춘천여고' },
  // 2026-11-06 루원시티점 '신형중'은 신현중(나이스 E10|7361094) 오타 — 본사 원자료부터 오타, 나이스에 '신형'이 든 학교 없음
  // 2026-11-11 서해구 이전 뒤로는 옛 신형중 안내가 incheon/seohae 의 신현중으로 바로 간다(키는 옛 안내 자리라 seogu 그대로 — 아래 nowDir)
  'incheon/seogu': { 신형중: '신현중' },
  // 2026-11-27 코칭센터_데이터_261127: 야탑점 '여수초'는 같은 학교의 정식 이름 성남여수초(나이스 J10|7551261 성남여수초등학교)로
  'gyeonggi/seongnam': { 여수초: '성남여수초' },
  // 2026-11-27 별내점 목록에서 '퇴계원고'가 빠져 같은 학교의 '퇴계원고등학교'(퇴계원점 목록) 페이지만 남는다 — 두 벌이던 이름(2026-11-10 점검 wstudy-A-2)이 하나로
  'gyeonggi/namyangju': { 퇴계원고: '퇴계원고등학교' },
  // 2026-12-22 서수원점 목록에 오현초·호매실중 두 학교가 붙어 있던 이름(본사 시트부터) — 옛 주소는 호매실중으로 (점검 21번)
  'gyeonggi/suwon': { 오현초호매실중: '호매실중' },
};
// 학교 아래 시즌 페이지(/final-exam/·/next-grade/, 2026-10-16 생김)까지 공개된 뒤 이름을 고친 학교 — 옛 이름 시즌 주소도 같은 안내를 둔다.
// 값은 공개됐던 시즌 주소만 적는다(초등은 기말 페이지가 없다). 09-29 세 곳은 시즌 페이지가 생기기 전에 고쳐 옛 시즌 주소가 없다(공개된 적 없는 주소에 안내를 새로 만들지 않는다).
const SCHOOL_RENAMED_SEASON = {
  'incheon/seogu/신형중': ['final-exam', 'next-grade'],
  'gyeonggi/seongnam/여수초': ['next-grade'],
  'gyeonggi/namyangju/퇴계원고': ['final-exam', 'next-grade'],
  'gyeonggi/suwon/오현초호매실중': ['final-exam', 'next-grade'],
};
// 지점 목록에서 빠져 어느 지점에도 없게 된 학교 — 학교 페이지가 더 만들어지지 않는다. 공개됐던 학교·시즌 주소는 그 학교를 적었던 지점 페이지로 보내는 noindex 안내(사이트맵 밖).
// 2026-11-27 코칭센터_데이터_261127: 별내점 화접초·한삼중·청학고·한삼고, 야탑점 야탑초. 값은 공개됐던 시즌 주소.
// 다른 지점 목록에 그 학교가 다시 들어와 페이지가 만들어지면 덮어쓰지 않는다(빌드 로그 '건너뜀').
const SCHOOL_DROPPED = [
  { dir: 'gyeonggi/namyangju', to: 'gyeonggi/namyangju/byeolnae', schools: { 화접초: ['next-grade'], 한삼중: ['final-exam', 'next-grade'], 청학고: ['final-exam', 'next-grade'], 한삼고: ['final-exam', 'next-grade'] } },
  { dir: 'gyeonggi/seongnam', to: 'gyeonggi/seongnam/yatab', schools: { 야탑초: ['next-grade'] } },
];
// 과목 중단으로 지운 동+과목 페이지 20쪽 (git 8a7a20c·f10de7f). 404 대신 지점 페이지로 옮긴다 (2026-09-17 점검 code#15).
const SUBJECT_MOVED = [
  'chungbuk/cheongju/gaesin/science', 'gyeonggi/ansan/gojan/korean', 'gyeonggi/gimpo/janggi/korean', 'gyeonggi/gimpo/janggi/science',
  'gyeonggi/gwangmyeong/soha/korean', 'daegu/donggu/isiapolliseu/social', 'gyeongbuk/pohang/duho/korean', 'gyeongbuk/pohang/duho/science',
  'gyeongbuk/pohang/duho/social', 'gyeonggi/gimpo/unyang/korean', 'gyeonggi/gimpo/unyang/social', 'gyeonggi/namyangju/pyeongnae/korean',
  'gyeonggi/namyangju/pyeongnae/science', 'gyeonggi/pyeongtaek/ichung/korean', 'gyeonggi/pyeongtaek/ichung/science', 'jeju/jeju-si/nohyeong/korean',
  'jeju/jeju-si/nohyeong/science', 'jeju/jeju-si/nohyeong/social', 'seoul/dongdaemun/jegi/social', 'ulsan/bukgu/songjeong/social',
  // 2026-10-27 마포점 이름 복귀: 옛(염리동) 마포점에만 있던 과학 주소. 지금 마포점(토정로 252)은 과학 미개설이라 지점 페이지로 보낸다
  'seoul/mapo/mapo/science',
  // 2026-10-27 회사 시트 반영으로 과목이 빠진 곳 — 서신점 과학, 개신점 국어 (지점 페이지로)
  'jeonbuk/jeonju/seosin/science', 'chungbuk/cheongju/gaesin/korean',
  // 2026-11-27 코칭센터_데이터_261127 반영으로 과목이 빠진 곳 — 루원시티점 국어, 염창점 국어 (지점 페이지로)
  //   위 목록의 이충점 국어는 같은 날 다시 열려 페이지가 만들어지므로 그 안내는 건너뛴다(빌드 로그 '건너뜀' — 국어를 다시 닫으면 저절로 안내로 돌아간다)
  'incheon/seohae/luwonsiti/korean', 'seoul/gangseo/yeomchang/korean',
];
// 주엽 2호점이 주엽점으로 통합되며(2026-08-31) 사라진 지점 주소 4쪽. 손으로 두었던 스텁을 빌드가 같은 내용으로 만든다 (2026-09-30 점검 W5). 사이트맵에는 넣지 않는다.
// 과목 주소는 새 지점에 같은 과목 페이지가 있으면 그쪽으로, 없으면(주엽점은 과학 미개설) 지점 페이지로 보낸다.
// 2026-10-15 마포점→마포2호점(10-08 통합), 화성태안점→병점점 통합도 같은 방식.
// 2026-10-27 통합된 마포 지점 이름을 마포점(slug mapo)으로 되돌림 — 내용은 옛 마포2호점(토정로 252) 그대로, 교육지원청 명칭·등록번호도 그대로.
//   10-15 에 마포점→마포2호점으로 두었던 안내를 거꾸로 돌린다: 마포2호점 주소 5쪽(지점+과목 4)이 마포점으로 간다.
//   schools 의 숭문중은 옛(염리동) 마포점에만 있던 학교라 페이지가 없다 — 10-15 부터 안내 페이지였고 이제 마포점으로 보낸다. 옛 마포점 과학 주소는 SUBJECT_MOVED.
// schools: 흡수된 지점에만 적혀 있던 학교라 페이지가 더 만들어지지 않는 같은 시군구 학교 주소 — 남는 지점 페이지로 보낸다(학교 목록은 합치지 않는다).
const BRANCH_MOVED = {
  'gyeonggi/goyang/juyeob2ho': { to: 'gyeonggi/goyang/juyeob', subjects: ['english', 'math', 'science'] },
  'seoul/mapo/mapo2ho': { to: 'seoul/mapo/mapo', subjects: ['korean', 'english', 'math', 'social'], schools: ['숭문중'] },
  'gyeonggi/hwaseong/hwaseongtaean': { to: 'gyeonggi/hwaseong/byeong', subjects: ['korean', 'english', 'math'], schools: ['송화초', '안용중'] },
};
const MOVED_LOG = { school: 0, subject: 0, branch: 0, district: 0, skipped: [] };
function buildMovedPages() {
  const built = new Set(urls);
  for (const [old, { to, subjects, schools: oldSchools = [] }] of Object.entries(BRANCH_MOVED)) {
    if (built.has(`${old}/`)) { MOVED_LOG.skipped.push(old); continue; } // 지점이 기준본에 다시 들어와 페이지가 만들어졌으면 덮어쓰지 않는다
    const toUrl = built.has(`${to}/`) ? `${DOMAIN}/${to}/` : `${DOMAIN}/${to.split('/').slice(0, 2).join('/')}/`;
    movedStub(`${old}/index.html`, toUrl);
    for (const s of subjects) movedStub(`${old}/${s}/index.html`, built.has(`${to}/${s}/`) ? `${DOMAIN}/${to}/${s}/` : toUrl);
    MOVED_LOG.branch++;
    const dir = old.split('/').slice(0, 2).join('/');
    for (const n of oldSchools) {
      if (built.has(`${dir}/school/${n}/`)) { MOVED_LOG.skipped.push(`${dir}/school/${n}`); continue; } // 다른 지점 목록에 그 학교가 생겨 페이지가 만들어졌으면 덮어쓰지 않는다
      movedStub(`${dir}/school/${n}/index.html`, toUrl);
      MOVED_LOG.school++;
    }
  }
  for (const [old, { to, paths }] of Object.entries(DISTRICT_MOVED)) {
    for (const p of paths) {
      if (built.has(`${old}/${p}`)) { MOVED_LOG.skipped.push(`${old}/${p}`); continue; } // 기준본이 옛 구로 돌아가 페이지가 다시 생겼으면 덮어쓰지 않는다
      const seg = p.split('/').filter(Boolean);
      while (seg.length && !built.has(`${to}/${seg.join('/')}/`)) seg.pop(); // 새 쪽에 같은 페이지가 없으면 한 단계씩 위로
      const rel = seg.length ? `${to}/${seg.join('/')}/` : `${to}/`;
      movedStub(`${old}/${p}index.html`, `${DOMAIN}/${rel.split('/').map((x) => encodeURIComponent(x)).join('/')}`);
      MOVED_LOG.district++;
    }
  }
  for (const [dir, olds] of Object.entries(SCHOOL_MOVED)) {
    const [rs, ds] = dir.split('/');
    for (const old of olds) {
      if (built.has(`${dir}/school/${old}/`)) { MOVED_LOG.skipped.push(`${dir}/school/${old}`); continue; }
      const parts = normSchools([old]).filter((n) => schools[`${rs}/${ds}/${n}`]);
      const schoolUrl = (n) => `${DOMAIN}/${dir}/school/${encodeURIComponent(n)}/`;
      const target = parts.length ? schoolUrl(parts[0]) : `${DOMAIN}/${dir}/`;
      movedStub(`${dir}/school/${old}/index.html`, target, parts.map((n) => [`${n} 학원 안내`, schoolUrl(n)]));
      MOVED_LOG.school++;
    }
  }
  for (const [dir, map] of Object.entries(SCHOOL_RENAMED)) {
    const nowDir = (DISTRICT_MOVED[dir] || {}).to || dir; // 시군구가 옮겨졌으면 새 시군구의 새 이름 학교로 바로(안내를 두 번 거치지 않게)
    for (const [old, now] of Object.entries(map)) {
      // 옛 이름이 기준본에 다시 들어와 페이지가 만들어졌으면 덮어쓰지 않고 로그로 알린다
      if (built.has(`${dir}/school/${old}/`)) { MOVED_LOG.skipped.push(`${dir}/school/${old}`); continue; }
      const nowRel = `${nowDir}/school/${now}/`;
      const target = built.has(nowRel) ? `${DOMAIN}/${nowDir}/school/${encodeURIComponent(now)}/` : `${DOMAIN}/${nowDir}/`;
      movedStub(`${dir}/school/${old}/index.html`, target);
      MOVED_LOG.school++;
      for (const sub of SCHOOL_RENAMED_SEASON[`${dir}/${old}`] || []) {
        // 새 이름 학교에 같은 시즌 페이지가 있으면 그쪽, 없으면(초등은 기말 없음) 새 이름 학교 페이지로
        const subRel = `${nowRel}${sub}/`;
        movedStub(`${dir}/school/${old}/${sub}/index.html`, built.has(subRel) ? `${DOMAIN}/${nowDir}/school/${encodeURIComponent(now)}/${sub}/` : target);
        MOVED_LOG.school++;
      }
    }
  }
  for (const { dir, to, schools: dropped } of SCHOOL_DROPPED) {
    const toUrl = built.has(`${to}/`) ? `${DOMAIN}/${to}/` : `${DOMAIN}/${dir}/`; // 지점 페이지가 없어졌으면 시군구 페이지로
    for (const [n, subs] of Object.entries(dropped)) {
      if (built.has(`${dir}/school/${n}/`)) { MOVED_LOG.skipped.push(`${dir}/school/${n}`); continue; } // 다른 지점 목록에 다시 들어와 페이지가 만들어졌으면 덮어쓰지 않는다
      movedStub(`${dir}/school/${n}/index.html`, toUrl);
      MOVED_LOG.school++;
      for (const sub of subs) { movedStub(`${dir}/school/${n}/${sub}/index.html`, toUrl); MOVED_LOG.school++; }
    }
  }
  for (const rel of SUBJECT_MOVED) {
    if (built.has(`${rel}/`)) { MOVED_LOG.skipped.push(rel); continue; } // 과목이 다시 열려 페이지가 만들어졌으면 덮어쓰지 않는다
    const branchRel = rel.split('/').slice(0, 3).join('/') + '/';
    const target = built.has(branchRel) ? `${DOMAIN}/${branchRel}` : `${DOMAIN}/${rel.split('/').slice(0, 2).join('/')}/`;
    movedStub(`${rel}/index.html`, target);
    MOVED_LOG.subject++;
  }
}

// ── 404 (GitHub Pages가 없는 주소에 루트 404.html을 보여 준다, 2026-09-17 점검 code#15) ──
function build404() {
  const regionLinks = Object.values(regions).map((r) => `<a href="/${r.slug}/">${esc(r.name)}</a>`).join('');
  const body = `<div class="wrap">
<div class="page-head"><h1>페이지를 찾을 수 없습니다</h1><div class="sub">주소가 바뀌었거나 없어진 페이지입니다. 아래에서 지점이나 필요한 안내를 다시 찾아 주세요.</div></div>
<article class="body">
<div class="chips"><a href="/">홈으로</a><a href="/#regions">지역별 지점 찾기</a><a href="/inquiry/">상담 신청</a><a href="/guide/">공부법 칼럼</a><a href="/grade-calculator/">내신 등급 계산기</a></div>
<h2>지역에서 지점 찾기</h2>
<div class="chips">${regionLinks}</div>
</article>
${ctaBand(null, 0)}</div>`;
  const html = shell({
    title: `페이지를 찾을 수 없습니다 | ${BRAND}`,
    desc: `${BRAND} 사이트에서 요청한 페이지를 찾을 수 없습니다. 지역별 지점 찾기나 상담 신청으로 이동해 주세요.`,
    canonical: `${DOMAIN}/404.html`, body, depth: 0, robots: 'noindex', rootAbs: true,
  });
  // ctaBand(null, 0)의 상담 신청 링크는 상대경로('inquiry/')라 어느 깊이에서도 맞게 '/'로 바꾼다
  fs.writeFileSync(path.join(ROOT, '404.html'), html.replace(/href="inquiry\//g, 'href="/inquiry/'), 'utf8');
}

// ── 내신 등급 계산기 (유입용 도구 페이지, 2026-09-17) ──
// 산출 방식은 시도교육청 고등학교 학업성적관리 시행지침(2025학년도 부산 지침 확인): 등급별 누적 인원 = 수강자 수 × 누적 비율 반올림,
// 동점자가 등급 경계에 걸릴 때만 중간석차 백분율(중간석차 = 석차 + (동석차 인원 − 1) ÷ 2)로 등급을 준다. 계산은 브라우저에서만 하고 입력값을 보내거나 저장하지 않는다.
function buildGradeCalc() {
  const CUTS = { 5: [10, 34, 66, 90, 100], 9: [4, 11, 23, 40, 60, 77, 89, 96, 100] };
  const FAQ = [
    { q: '5등급과 9등급 중 어느 쪽으로 계산하나요?', a: '2025학년도에 고등학교에 입학한 학생부터 5등급 체제가 적용됩니다. 2024학년도 이전에 입학한 학생은 9등급 체제로 성적이 나옵니다.' },
    { q: '평균 등급은 어떻게 계산하나요?', a: '과목 등급에 학점(단위수)을 곱해 더한 뒤 학점 합으로 나눈 값입니다. 성적을 어디에 쓰느냐에 따라 반영 과목과 계산 방식이 달라서, 이 계산기의 평균은 참고용으로만 보세요.' },
    { q: '입력한 성적이 저장되나요?', a: '저장하지 않습니다. 계산은 이 화면 안에서만 이뤄지고, 입력한 숫자를 어디로도 보내지 않습니다.' },
  ];
  // 마지막 등급은 '100%' 대신 앞 등급 경계 초과로 적는다
  const cutRow = (sys) => CUTS[sys].map((p, i, a) => `<td>${i + 1}등급<br><b>${i === 0 ? `${p}% 이하` : i === a.length - 1 ? `${a[i - 1]}% 초과` : `${p}%`}</b></td>`).join('');
  const body = `<div class="wrap">
${crumb(1, [{ name: '내신 등급 계산기' }])}
<div class="page-head"><span class="tag">고등학교 내신</span><h1>내신 등급 계산기</h1><div class="sub">과목별 석차와 수강자 수를 넣으면 석차등급을 계산합니다. 2025년 고1부터 적용되는 5등급과 2024년 이전 입학생의 9등급 중에서 고를 수 있습니다.</div></div>
<div class="calc" id="calc" data-mode="rank">
<div class="calc-top">
<div class="calc-opt" role="radiogroup" aria-label="등급 체계"><span class="calc-lab">등급 체계</span><label><input type="radio" name="sys" value="5" checked> 5등급 <em>2025년 이후 입학</em></label><label><input type="radio" name="sys" value="9"> 9등급 <em>2024년 이전 입학</em></label></div>
<div class="calc-opt" role="radiogroup" aria-label="입력 방식"><span class="calc-lab">입력 방식</span><label><input type="radio" name="mode" value="rank" checked> 석차와 수강자 수</label><label><input type="radio" name="mode" value="pct"> 석차 백분율</label></div>
</div>
<div id="cRows"></div>
<div class="calc-btns"><button type="button" id="cAdd">과목 추가</button><button type="button" id="cReset" class="ghost">모두 지우기</button></div>
<div class="calc-sum" id="cSum" aria-live="polite"></div>
<noscript><p class="calc-empty">계산기는 브라우저에서 자바스크립트가 켜져 있어야 동작합니다.</p></noscript>
</div>
<p class="calc-foot">학교 학업성적관리규정과 실제 성적표가 기준입니다. 이 계산기는 결과를 확인해 보는 참고용이고, 결과를 보장하지 않습니다.</p>
<article class="body">
<h2>석차등급은 이렇게 정해집니다</h2>
<p>고등학교 성적표의 석차등급은 과목 석차를 수강자 수에 비춰 정합니다. 먼저 수강자 수에 등급별 누적 비율을 곱하고 반올림해 등급별 누적 인원을 구합니다. 석차가 그 인원 안에 들면 해당 등급입니다.</p>
<p>예를 들어 5등급 체제에서 수강자가 178명이면 1등급 누적 인원은 17.8을 반올림한 18명이고, 2등급 누적 인원은 60.52를 반올림한 61명입니다. 석차 18등까지 1등급, 19등부터 61등까지 2등급입니다.</p>
<div class="tbl-scroll" tabindex="0" role="region" aria-label="5등급 누적 비율 표"><table class="info-table calc-cuts"><tbody>
<tr><th>5등급<br><span>2025년 이후 입학</span></th>${cutRow(5)}</tr>
</tbody></table></div>
<div class="tbl-scroll" tabindex="0" role="region" aria-label="9등급 누적 비율 표"><table class="info-table calc-cuts"><tbody>
<tr><th>9등급<br><span>2024년 이전 입학</span></th>${cutRow(9)}</tr>
</tbody></table></div>
<p style="color:var(--ink-soft);font-size:14px">표의 숫자는 누적 비율입니다. 5등급 체제의 2등급은 10% 초과 34% 이하입니다.</p>
<h2>동점자가 등급 경계에 걸리면</h2>
<p>동점자는 모두 같은 석차를 받고, 성적표에는 동석차 인원이 함께 적힙니다. 동점자 무리가 등급 경계에 걸쳐 있으면 중간석차 백분율로 등급을 줍니다.</p>
<ul>
<li>중간석차 = 석차 + (동석차 인원 − 1) ÷ 2</li>
<li>중간석차 백분율 = 중간석차 ÷ 수강자 수 × 100</li>
</ul>
<p>이 백분율을 위 누적 비율과 비교합니다. 수강자 96명인 과목에서 1등 동점자가 19명이면 중간석차는 10, 백분율은 약 10.4%라서 5등급 체제에서는 19명 모두 2등급이 됩니다. 동점자가 한 등급 범위 안에 모여 있으면 중간석차를 쓰지 않습니다. 동점자를 줄이는 처리 방법은 학교마다 학업성적관리규정으로 정합니다.</p>
<h2>결과를 볼 때 확인할 것</h2>
<ul>
<li>이 계산기는 시도교육청 학업성적관리 시행지침의 산출 방식을 따랐습니다. 실제 등급은 학교 규정과 성적표가 기준입니다.</li>
<li>석차등급을 내지 않는 과목도 있습니다. 2025년 이후 입학생은 과학탐구실험, 체육·예술 과목, 교양 과목, 사회·과학 교과의 융합 선택 과목이 해당하고, 2024년 이전 입학생은 성취도(A·B·C)만 내는 선택 과목 등이 해당합니다.</li>
<li>수강자가 적은 과목(5등급 체제 5명 이하, 9등급 체제 13명 이하)은 석차등급 칸에 등급 대신 '·'을 적을 수 있습니다.</li>
<li>석차 백분율로 넣으면 누적 인원 반올림이 반영되지 않아, 등급 경계 근처에서는 석차로 계산한 결과와 한 등급 차이가 날 수 있습니다.</li>
</ul>
${guideLinks(['high1-first-exam', 'exam-4weeks', 'performance-assessment', 'high23-balance'], 1, '함께 읽을 내신 칼럼')}
<h2>자주 묻는 질문</h2>
<div class="faq">${FAQ.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>
</article>
${ctaBand(null, 1)}</div>
<script>
(function(){
  var CUTS=${JSON.stringify(CUTS)};
  var calc=document.getElementById('calc'),rows=document.getElementById('cRows'),sum=document.getElementById('cSum');
  if(!calc)return;
  var seq=0;
  function field(cls,label,name,attrs){return '<label class="f '+cls+'"><span>'+label+'</span><input name="'+name+'" '+attrs+'></label>';}
  function addRow(){
    seq++;
    var d=document.createElement('div');
    d.className='c-row';
    d.innerHTML='<div class="c-head"><b class="c-no"></b><button type="button" class="c-del" aria-label="이 과목 지우기">삭제</button></div>'+
      '<div class="c-grid">'+
      field('all','과목명(선택)','subj','type="text" maxlength="20" placeholder="예: 공통수학1"')+
      field('all','학점(단위)','cr','type="number" inputmode="decimal" min="0.5" step="0.5" placeholder="비우면 1"')+
      field('rank','석차','rank','type="number" inputmode="numeric" min="1" step="1" placeholder="예: 12"')+
      field('rank','동석차 인원','tie','type="number" inputmode="numeric" min="1" step="1" placeholder="없으면 1"')+
      field('rank','수강자 수','n','type="number" inputmode="numeric" min="1" step="1" placeholder="예: 178"')+
      field('pct','석차 백분율(%)','pct','type="number" inputmode="decimal" min="0" max="100" step="0.01" placeholder="예: 7.5"')+
      '</div><div class="c-out"></div>';
    rows.appendChild(d);
    renumber();calcAll();
  }
  function renumber(){var rs=rows.querySelectorAll('.c-row');for(var i=0;i<rs.length;i++)rs[i].querySelector('.c-no').textContent='과목 '+(i+1);}
  function num(el){var v=el.value.trim();if(v==='')return null;var x=Number(v);return isFinite(x)?x:NaN;}
  function isInt(x){return x!==null&&!isNaN(x)&&Math.floor(x)===x;}
  function sys(){var r=calc.querySelector('input[name=sys]:checked');return r?r.value:'5';}
  function mode(){var r=calc.querySelector('input[name=mode]:checked');return r?r.value:'rank';}
  function fmt(x){return Math.round(x*100)/100;}
  function one(row){
    var cuts=CUTS[sys()],m=mode(),g=function(n){return row.querySelector('input[name='+n+']');};
    var cr=num(g('cr'));
    if(cr!==null&&(isNaN(cr)||cr<=0))return {err:'학점은 0보다 큰 숫자로 넣어 주세요.'};
    var w=cr===null?1:cr;
    if(m==='pct'){
      var p=num(g('pct'));
      if(p===null)return {empty:'석차 백분율을 넣으면 등급이 나옵니다.'};
      if(isNaN(p)||p<=0||p>100)return {err:'석차 백분율은 0보다 크고 100 이하인 숫자로 넣어 주세요.'};
      for(var i=0;i<cuts.length;i++)if(p<=cuts[i]+1e-9)return {grade:i+1,w:w,why:'석차 백분율 '+fmt(p)+'% · '+(i+1)+'등급 '+(i===cuts.length-1?'(누적 비율 '+cuts[i-1]+'% 초과)':'누적 비율 '+cuts[i]+'% 이하')};
    }
    var r=num(g('rank')),t=num(g('tie')),n=num(g('n'));
    if(r===null||n===null)return {empty:'석차와 수강자 수를 넣으면 등급이 나옵니다.'};
    if(t===null)t=1;
    if(!isInt(r)||!isInt(n)||!isInt(t)||r<1||n<1||t<1)return {err:'석차, 동석차 인원, 수강자 수는 1 이상의 정수로 넣어 주세요.'};
    if(r+t-1>n)return {err:'석차와 동석차 인원을 합친 범위가 수강자 수보다 큽니다. 숫자를 다시 확인해 주세요.'};
    var cum=cuts.map(function(c){return Math.round(n*c/100);});
    cum[cum.length-1]=n;
    var last=r+t-1,g1=-1,g2=-1;
    for(var k=0;k<cum.length;k++){if(g1<0&&r<=cum[k])g1=k;if(g2<0&&last<=cum[k])g2=k;}
    var cumTxt='등급별 누적 인원: '+cum.map(function(c,i){return (i+1)+'등급 '+c+'명';}).join(' · ');
    var small=(sys()==='5'&&n<=5)||(sys()==='9'&&n<=13)?'수강자가 '+n+'명이라 학교에 따라 석차등급 대신 \\'·\\'으로 적을 수 있습니다.':'';
    if(g1===g2)return {grade:g1+1,w:w,why:'석차 '+r+'등'+(t>1?'(동석차 '+t+'명)':'')+' · '+(g1+1)+'등급 누적 인원 '+cum[g1]+'명 안',cum:cumTxt,small:small};
    var mid=r+(t-1)/2,pct=mid/n*100,gm=cuts.length;
    for(var j=0;j<cuts.length;j++)if(pct<=cuts[j]+1e-9){gm=j+1;break;}
    return {grade:gm,w:w,why:'동점자가 등급 경계에 걸려 중간석차 '+fmt(mid)+'등, 중간석차 백분율 '+fmt(pct)+'%로 계산',cum:cumTxt,small:small};
  }
  function calcAll(){
    calc.setAttribute('data-mode',mode());
    var rs=rows.querySelectorAll('.c-row'),tot=0,ws=0,cnt=0;
    for(var i=0;i<rs.length;i++){
      var o=one(rs[i]),out=rs[i].querySelector('.c-out');
      out.className='c-out'+(o.err?' err':o.empty?' wait':' ok');
      out.innerHTML='';
      if(o.err||o.empty){out.textContent=o.err||o.empty;continue;}
      var gEl=document.createElement('span');gEl.className='g';gEl.textContent=o.grade+'등급';out.appendChild(gEl);
      var wEl=document.createElement('span');wEl.className='why';wEl.textContent=o.why;out.appendChild(wEl);
      if(o.cum){var cEl=document.createElement('span');cEl.className='cum';cEl.textContent=o.cum;out.appendChild(cEl);}
      if(o.small){var sEl=document.createElement('span');sEl.className='cum';sEl.textContent=o.small;out.appendChild(sEl);}
      tot+=o.grade*o.w;ws+=o.w;cnt++;
    }
    sum.innerHTML='';
    if(!cnt){sum.textContent='과목을 하나 이상 계산하면 학점 가중 평균이 여기에 나옵니다.';sum.className='calc-sum wait';return;}
    sum.className='calc-sum';
    var a=document.createElement('b');a.textContent='평균 '+(Math.round(tot/ws*100)/100).toFixed(2)+'등급';sum.appendChild(a);
    var b=document.createElement('span');b.textContent='과목 '+cnt+'개, 학점 합 '+fmt(ws)+' 기준 학점 가중 평균 ('+sys()+'등급 체제, 참고용)';sum.appendChild(b);
  }
  rows.addEventListener('input',calcAll);
  rows.addEventListener('click',function(e){var del=e.target.closest('.c-del');if(!del)return;var row=del.closest('.c-row');if(rows.querySelectorAll('.c-row').length>1){row.parentNode.removeChild(row);}else{var ins=row.querySelectorAll('input');for(var i=0;i<ins.length;i++)ins[i].value='';}renumber();calcAll();});
  calc.addEventListener('change',function(e){if(e.target.name==='sys'||e.target.name==='mode')calcAll();});
  document.getElementById('cAdd').addEventListener('click',function(){if(rows.querySelectorAll('.c-row').length<20)addRow();});
  document.getElementById('cReset').addEventListener('click',function(){rows.innerHTML='';addRow();addRow();addRow();});
  addRow();addRow();addRow();
})();
</script>`;
  const faqLd = { '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
  write('grade-calculator/index.html', shell({
    title: `내신 등급 계산기 (5등급·9등급) | ${BRAND}`,
    desc: fitDesc(`과목별 석차와 수강자 수로 고등학교 내신 석차등급을 계산합니다. 2025년 고1부터 5등급, 이전 입학생은 9등급 기준입니다.`),
    canonical: `${DOMAIN}/grade-calculator/`, body, depth: 1,
    ld: { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebApplication', name: '내신 등급 계산기', applicationCategory: 'EducationalApplication', operatingSystem: 'Any', url: `${DOMAIN}/grade-calculator/`, isAccessibleForFree: true, inLanguage: 'ko-KR', publisher: { '@type': 'Organization', name: BRAND } }, faqLd] },
  }));
}

// ── 실행 ──
buildHome();
buildInquiry();
buildInquiry(true); // 문의 남기기 /ask/ (2026-12-03)
buildPrivacy();
buildGuideIndex();
for (const g of GUIDES) buildGuide(g);
buildGuideMoved();
buildReview();
buildGradeCalc();
for (const r of Object.values(regions)) {
  buildRegion(r);
  for (const d of Object.values(r.districts)) {
    buildDistrict(r, d);
    for (const b of d.branches) {
      buildBranch(r, d, b);
      for (const subj of b.subjects || []) if (SUBJ_SLUG[subj]) buildSubject(r, d, b, subj);
    }
  }
}
for (const s of Object.values(schools)) buildSchool(s);
for (const s of Object.values(schools)) { if (s.level !== '초') buildSchoolFinal(s); buildSchoolNext(s); }
buildFinalHub();
buildNextHub();
buildMovedPages();
build404();

// 검색 인덱스 (홈 지점/학교 검색용 — 첫 입력 시 lazy 로드)
const searchIndex = [];
for (const r of Object.values(regions)) for (const d of Object.values(r.districts)) for (const b of d.branches) {
  searchIndex.push({ t: '지점', n: b.name, s: `${b.region} ${b.district} ${b.dong}`, u: `/${r.slug}/${d.slug}/${b.branch_slug}/` });
}
for (const s of Object.values(schools)) {
  searchIndex.push({ t: '학교', n: s.name, s: `${s.region} ${s.district} · ${s.branches[0].name}`, u: `/${s.region_slug}/${s.district_slug}/school/${encodeURIComponent(s.name)}/` });
}
fs.writeFileSync(path.join(ROOT, 'assets', 'search-index.json'), JSON.stringify(searchIndex), 'utf8');
console.log('검색 인덱스:', searchIndex.length, '건');

// sitemap / robots / CNAME / favicon
// lastmod는 URL마다 그 페이지의 dateModified(pageDates, 월 단위)와 동일 — 빌드 날짜 일괄 기입 아님
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map((u) => `<url><loc>${DOMAIN}/${encodeURI(u)}</loc><lastmod>${pageDates(u).dateModified}</lastmod></url>`).join('\n') + '\n</urlset>', 'utf8');
// 이번 빌드에서 새로 생긴 페이지의 공개일을 기록한다 (다음 빌드부터는 사이트맵에 있어도 이 날짜를 발행일로 쓴다)
if (PAGE_BORN_NEW.length) {
  fs.writeFileSync(PAGE_DATES_FILE, JSON.stringify(PAGE_DATES, null, 1) + '\n', 'utf8');
  console.log('새 페이지 공개일 기록:', PAGE_BORN_NEW.length, '건 →', path.relative(ROOT, PAGE_DATES_FILE), PAGE_BORN_NEW.slice(0, 5).join(', '));
}
fs.writeFileSync(path.join(ROOT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${DOMAIN}/sitemap.xml\n`, 'utf8');
// IndexNow 키 검증 파일 (제출 크론은 sangsang-workers 중앙 크론이 매일 실행)
fs.writeFileSync(path.join(ROOT, '5e5ad86af25533efae3948773b676a6c.txt'), '5e5ad86af25533efae3948773b676a6c', 'utf8');
// RSS (공부법 칼럼 전체 — 네이버 서치어드바이저 RSS 제출용. 2026-09-17 입시 칼럼 2편 정리 뒤 31편)
{
  const rfc822 = (d) => new Date(d + 'T09:00:00+09:00').toUTCString();
  // pubDate는 칼럼 페이지의 datePublished와 같은 값(목록 순서가 바뀌어도 글마다 고정)
  const items = GUIDES.map((g) => {
    const pub = pageDates(`guide/${g.slug}/`).datePublished;
    return `<item><title>${esc(g.title)}</title><link>${DOMAIN}/guide/${g.slug}/</link><guid isPermaLink="true">${DOMAIN}/guide/${g.slug}/</guid><description>${esc(g.desc)}</description><category>${esc(g.cat)}</category><pubDate>${rfc822(pub)}</pubDate></item>`;
  }).join('\n');
  fs.writeFileSync(path.join(ROOT, 'rss.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n<title>${BRAND} 공부법 칼럼</title>\n<link>${DOMAIN}/guide/</link>\n<description>공부 습관, 내신 대비, 과목별 공부법, 학년별 가이드까지 ${BRAND}이 정리한 공부법 칼럼</description>\n<language>ko</language>\n<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${items}\n</channel></rss>`, 'utf8');
}
fs.writeFileSync(path.join(ROOT, 'CNAME'), 'wstudycenter.com\n', 'utf8');
fs.writeFileSync(path.join(ROOT, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#22314e"/><text x="32" y="44" font-size="34" font-weight="800" text-anchor="middle" fill="#f0b58f" font-family="sans-serif">W</text></svg>`, 'utf8');
// 실제 아이콘 파일 — 네이버·구글은 /favicon.ico 를 직접 받아 간다(svg 만 있으면 검색·광고에 지구본으로 나온다).
// 원본은 assets/icons/ (위 favicon.svg 를 래스터로 뽑은 것). svg 를 바꾸면 이 두 파일도 다시 뽑을 것.
for (const f of ['favicon.ico', 'apple-touch-icon.png']) fs.copyFileSync(path.join(ROOT, 'assets', 'icons', f), path.join(ROOT, f));
console.log('생성 완료:', urls.length, '페이지');
console.log('이동 안내 페이지: 학교', MOVED_LOG.school, '· 과목', MOVED_LOG.subject, '· 지점', MOVED_LOG.branch, '· 시군구', MOVED_LOG.district, MOVED_LOG.skipped.length ? '· 건너뜀 ' + MOVED_LOG.skipped.join(', ') : '');
if (DATA_WARN.length) console.warn('[데이터 경고]\n  ' + DATA_WARN.join('\n  '));
console.log('지점 소개 글(strengths) 실린 지점:', STRENGTH_SHOWN, '/ 기준본', Object.values(BRANCHES).filter((b) => b.strengths).length, `· 일부만 덜어 낸 문장(STRENGTH_EDIT) ${STRENGTH_EDIT_USED.size}`, STRENGTH_DROPPED.length ? `· 문장을 뺀 지점 ${STRENGTH_DROPPED.length}(주말 칸·금지어·입학 상담·개설 과목)\n  ${STRENGTH_DROPPED.join('\n  ')}` : '');
if (NEED_WARN.length) console.warn(`[자료 조건에 맞는 문구 변형이 없는 칸 ${NEED_WARN.length} — lib/copy.js·season.js 에 과목·학년을 말하지 않는 변형이나 needTrim 을 둘 것]\n  ` + NEED_WARN.slice(0, 20).join('\n  '));
{ const stale = [...STRENGTH_EDIT.keys()].filter((k) => !STRENGTH_EDIT_USED.has(k)); if (stale.length) console.warn(`[STRENGTH_EDIT 중 기준본에 없는 문장 ${stale.length} — 기준본 글이 바뀜, 지우거나 새 문장에 맞출 것]\n  ` + stale.join('\n  ')); }
if (SCHOOL_NO_SUBJ.length) console.warn('[학교급에 개설 과목 없는 학교 페이지]', SCHOOL_NO_SUBJ.length, SCHOOL_NO_SUBJ.slice(0, 10).join(', '));
// description 80자(네이버 권고) 전수 점검 — 넘으면 목록을 출력한다 (2026-09-17 점검 code#8)
{
  const over = [];
  for (const u of urls) {
    const html = fs.readFileSync(path.join(ROOT, u, 'index.html'), 'utf8');
    const m = html.match(/<meta name="description" content="([^"]*)">/);
    const d = m ? m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : '';
    if (d.length > 80 || /\s{2,}/.test(d)) over.push(`${u} (${d.length}) ${d}`);
  }
  console.log('description 80자 초과·겹친 공백:', over.length);
  if (over.length) console.warn('  ' + over.slice(0, 20).join('\n  '));
}
