/**
 * Distance Between Us — Google Apps Script backend
 *
 * 설치 방법은 README.md 참고.
 *  1) 스프레드시트 > 확장 프로그램 > Apps Script 에 이 파일 내용을 붙여넣기
 *  2) 아래 SETUP_USERS 에 두 사람의 이름 / 비밀코드 / 색 / 카테고리 입력
 *  3) 상단 함수 선택에서 `setup` 실행 (권한 승인)
 *  4) SETUP_USERS 의 code 값을 지우고 저장 (코드는 스크립트 속성에 저장됨)
 *  5) 배포 > 새 배포 > 웹 앱 (실행: 나 / 액세스: 모든 사용자)
 */

const SPREADSHEET_ID = '1btmtRbpFRpXzkCWwVU0aDcPFbw274eKYrCt8Ppevt2o';

// setup() 을 한 번 실행한 뒤에는 code 값을 '' 로 지워도 됩니다.
const SETUP_USERS = [
  {
    code: '',            // 예: 'my-secret-1234'  (나만 아는 코드, 8자 이상 권장)
    name: '나',
    color: '#3b6fd8',
    categories: ['공부', '대학원 준비', '업무에서 배운 것', '기타'],
  },
  {
    code: '',            // 예: 'her-secret-5678'
    name: '너',
    color: '#d8486a',
    categories: ['지원서', '자소서', '면접', '코테·필기', '공부', '기타'],
  },
];

const ENTRY_HEADERS = ['id', 'date', 'author', 'category', 'content', 'created_at', 'updated_at'];
const COMMENT_HEADERS = ['id', 'entry_id', 'author', 'content', 'created_at'];
const MAX_CONTENT = 5000;

/* ---------------- setup ---------------- */

function setup() {
  const valid = SETUP_USERS.filter(u => u.code && u.name);
  if (valid.length === 0) {
    // 이미 설정된 경우 시트만 점검
    if (!PropertiesService.getScriptProperties().getProperty('USERS')) {
      throw new Error('SETUP_USERS 에 code 와 name 을 입력하세요.');
    }
  } else {
    const codes = valid.map(u => u.code);
    if (new Set(codes).size !== codes.length) throw new Error('두 사람의 code 가 같으면 안 됩니다.');
    PropertiesService.getScriptProperties().setProperty('USERS', JSON.stringify(valid));
  }
  sheet_('entries', ENTRY_HEADERS);
  sheet_('comments', COMMENT_HEADERS);
  Logger.log('설정 완료: ' + users_().map(u => u.name).join(', '));
}

/* ---------------- web app entry ---------------- */

function doGet() {
  return json_({ ok: true, app: 'Distance Between Us' });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const me = auth_(req.code);
    if (!me) return json_({ ok: false, error: 'unauthorized' });

    switch (req.action) {
      case 'whoami': return json_({ ok: true, me: me.name, users: publicUsers_() });
      case 'list':   return json_({ ok: true, ...list_(req) });
      case 'add':    return json_({ ok: true, entry: withLock_(() => addEntry_(me, req)) });
      case 'update': return json_({ ok: true, entry: withLock_(() => updateEntry_(me, req)) });
      case 'delete': return json_({ ok: true, id: withLock_(() => deleteEntry_(me, req)) });
      case 'comment': return json_({ ok: true, comment: withLock_(() => addComment_(me, req)) });
      case 'deleteComment': return json_({ ok: true, id: withLock_(() => deleteComment_(me, req)) });
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ---------------- actions ---------------- */

function list_(req) {
  const from = isDate_(req.from) ? req.from : '0000-00-00';
  const to = isDate_(req.to) ? req.to : '9999-99-99';
  const entries = rows_('entries', ENTRY_HEADERS).filter(r => r.date >= from && r.date <= to);
  const ids = new Set(entries.map(r => r.id));
  const comments = rows_('comments', COMMENT_HEADERS).filter(c => ids.has(c.entry_id));
  return { entries, comments };
}

function addEntry_(me, req) {
  const date = req.date, category = String(req.category || '').trim(), content = clean_(req.content);
  if (!isDate_(date)) throw new Error('날짜 형식이 잘못됐습니다.');
  if (!content) throw new Error('내용을 입력하세요.');
  const now = new Date().toISOString();
  const entry = { id: Utilities.getUuid(), date, author: me.name, category, content, created_at: now, updated_at: now };
  sheet_('entries', ENTRY_HEADERS).appendRow(ENTRY_HEADERS.map(h => esc_(entry[h])));
  return entry;
}

function updateEntry_(me, req) {
  const sh = sheet_('entries', ENTRY_HEADERS);
  const idx = findRow_(sh, req.id);
  if (idx < 0) throw new Error('기록을 찾을 수 없습니다.');
  const row = toObj_(ENTRY_HEADERS, sh.getRange(idx, 1, 1, ENTRY_HEADERS.length).getValues()[0]);
  if (row.author !== me.name) throw new Error('본인 기록만 수정할 수 있습니다.');
  if (req.date !== undefined) { if (!isDate_(req.date)) throw new Error('날짜 형식이 잘못됐습니다.'); row.date = req.date; }
  if (req.category !== undefined) row.category = String(req.category).trim();
  if (req.content !== undefined) { row.content = clean_(req.content); if (!row.content) throw new Error('내용을 입력하세요.'); }
  row.updated_at = new Date().toISOString();
  sh.getRange(idx, 1, 1, ENTRY_HEADERS.length).setValues([ENTRY_HEADERS.map(h => esc_(row[h]))]);
  return row;
}

function deleteEntry_(me, req) {
  const sh = sheet_('entries', ENTRY_HEADERS);
  const idx = findRow_(sh, req.id);
  if (idx < 0) throw new Error('기록을 찾을 수 없습니다.');
  const author = sh.getRange(idx, 3).getValue();
  if (author !== me.name) throw new Error('본인 기록만 삭제할 수 있습니다.');
  sh.deleteRow(idx);
  // 딸린 댓글 삭제
  const cs = sheet_('comments', COMMENT_HEADERS);
  const vals = cs.getDataRange().getValues();
  for (let i = vals.length - 1; i >= 1; i--) if (vals[i][1] === req.id) cs.deleteRow(i + 1);
  return req.id;
}

function addComment_(me, req) {
  const content = clean_(req.content);
  if (!content) throw new Error('댓글 내용을 입력하세요.');
  if (findRow_(sheet_('entries', ENTRY_HEADERS), req.entry_id) < 0) throw new Error('기록을 찾을 수 없습니다.');
  const c = { id: Utilities.getUuid(), entry_id: req.entry_id, author: me.name, content, created_at: new Date().toISOString() };
  sheet_('comments', COMMENT_HEADERS).appendRow(COMMENT_HEADERS.map(h => esc_(c[h])));
  return c;
}

function deleteComment_(me, req) {
  const sh = sheet_('comments', COMMENT_HEADERS);
  const idx = findRow_(sh, req.id);
  if (idx < 0) throw new Error('댓글을 찾을 수 없습니다.');
  if (sh.getRange(idx, 3).getValue() !== me.name) throw new Error('본인 댓글만 삭제할 수 있습니다.');
  sh.deleteRow(idx);
  return req.id;
}

/* ---------------- helpers ---------------- */

function users_() {
  const raw = PropertiesService.getScriptProperties().getProperty('USERS');
  return raw ? JSON.parse(raw) : [];
}

function publicUsers_() {
  return users_().map(u => ({ name: u.name, color: u.color, categories: u.categories }));
}

function auth_(code) {
  if (!code || typeof code !== 'string') return null;
  return users_().find(u => u.code === code) || null;
}

function sheet_(name, headers) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    // 모든 셀을 일반 텍스트로: 날짜 자동변환 / '=' 수식 해석 방지
    sh.getRange(1, 1, sh.getMaxRows(), headers.length).setNumberFormat('@');
  }
  return sh;
}

function rows_(name, headers) {
  const vals = sheet_(name, headers).getDataRange().getValues();
  return vals.slice(1).filter(r => r[0]).map(r => toObj_(headers, r));
}

function toObj_(headers, r) {
  const o = {};
  headers.forEach((h, i) => {
    let v = r[i];
    if (v instanceof Date) v = h === 'date'
      ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd')
      : v.toISOString();
    o[h] = v === null || v === undefined ? '' : String(v);
  });
  return o;
}

function findRow_(sh, id) {
  if (!id) return -1;
  const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (let i = 1; i < ids.length; i++) if (ids[i][0] === id) return i + 1;
  return -1;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function isDate_(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

// '=', '+', '-', '@' 로 시작하는 값이 수식으로 해석되지 않도록
function esc_(v) { v = String(v); return /^[=+\-@]/.test(v) ? "'" + v : v; }

function clean_(s) { return String(s || '').trim().slice(0, MAX_CONTENT); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
