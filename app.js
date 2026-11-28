(() => {
  'use strict';

  const API_URL = (window.APP_CONFIG && window.APP_CONFIG.API_URL) || '';
  const CODE_KEY = 'dbu.code';
  const $ = (s) => document.querySelector(s);
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  const state = {
    code: '',
    me: '',
    users: [],            // [{name, color, categories}]
    entries: [],
    comments: [],
    people: new Set(),    // 보이는 사람
    cat: '',
    q: '',
    day: '',              // 달력에서 선택한 날
    calMonth: firstOfMonth(new Date()),
    editing: null,        // 수정 중인 entry id
  };

  /* ---------- utils ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function firstOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function today() { return ymd(new Date()); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function userOf(name) { return state.users.find((u) => u.name === name) || { name, color: '#999', categories: [] }; }
  function prettyDate(s) {
    const d = parseYmd(s);
    const diff = Math.round((parseYmd(today()) - d) / 86400000);
    const rel = diff === 0 ? '오늘' : diff === 1 ? '어제' : '';
    return { main: `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`, rel, year: d.getFullYear() };
  }
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  async function api(action, payload = {}) {
    if (!API_URL) throw new Error('config.js 에 API_URL 을 설정하세요.');
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // CORS preflight 회피
      body: JSON.stringify({ action, code: state.code, ...payload }),
    });
    const data = await res.json();
    if (!data.ok) {
      if (data.error === 'unauthorized') { logout(); throw new Error('코드가 올바르지 않아요.'); }
      throw new Error(data.error || '요청 실패');
    }
    return data;
  }

  /* ---------- auth ---------- */
  async function login(code) {
    state.code = code;
    const who = await api('whoami');
    state.me = who.me;
    // 내가 먼저 오도록
    state.users = [...who.users].sort((a, b) => (a.name === who.me ? -1 : b.name === who.me ? 1 : 0));
    state.people = new Set(state.users.map((u) => u.name));
    try { localStorage.setItem(CODE_KEY, code); } catch (_) {}
    $('#login').hidden = true;
    $('#app').hidden = false;
    setupControls();
    await reload();
  }

  function logout() {
    try { localStorage.removeItem(CODE_KEY); } catch (_) {}
    state.code = '';
    $('#app').hidden = true;
    $('#login').hidden = false;
  }

  async function reload() {
    const data = await api('list');
    state.entries = data.entries;
    state.comments = data.comments;
    render();
  }

  /* ---------- controls ---------- */
  function setupControls() {
    const me = userOf(state.me);
    $('#f-category').innerHTML = me.categories.map((c) => `<option>${esc(c)}</option>`).join('');
    $('#f-date').value = today();
    $('#f-date').max = today();

    const allCats = [...new Set(state.users.flatMap((u) => u.categories))];
    $('#f-cat-filter').innerHTML = '<option value="">모든 카테고리</option>' +
      allCats.map((c) => `<option>${esc(c)}</option>`).join('');

    $('#cal-legend').innerHTML = state.users.map((u) =>
      `<span><i class="dot" style="background:${esc(u.color)}"></i>${esc(u.name)}</span>`).join('');
  }

  function resetForm() {
    state.editing = null;
    $('#entry-form').reset();
    $('#f-date').value = today();
    $('#form-title').textContent = '오늘 한 일';
    $('#f-submit').textContent = '기록하기';
    $('#f-cancel').hidden = true;
  }

  function startEdit(id) {
    const e = state.entries.find((x) => x.id === id);
    if (!e) return;
    state.editing = id;
    const sel = $('#f-category');
    if (![...sel.options].some((o) => o.value === e.category)) sel.add(new Option(e.category, e.category));
    sel.value = e.category;
    $('#f-date').value = e.date;
    $('#f-content').value = e.content;
    $('#form-title').textContent = '기록 수정';
    $('#f-submit').textContent = '저장';
    $('#f-cancel').hidden = false;
    $('#f-content').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- render ---------- */
  function render() {
    renderStreaks();
    renderPeople();
    renderCalendar();
    renderTimeline();
  }

  function streakOf(name) {
    const days = new Set(state.entries.filter((e) => e.author === name).map((e) => e.date));
    const d = new Date();
    if (!days.has(ymd(d))) d.setDate(d.getDate() - 1); // 오늘 아직 안 썼으면 어제부터
    let n = 0;
    while (days.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
    return { n, total: days.size };
  }

  function renderStreaks() {
    $('#streaks').innerHTML = state.users.map((u) => {
      const s = streakOf(u.name);
      return `<span><i class="dot" style="background:${esc(u.color)}"></i>${esc(u.name)} <b>${s.n}일</b> 연속 · 총 ${s.total}일</span>`;
    }).join('');
  }

  function renderPeople() {
    $('#f-people').innerHTML = state.users.map((u) =>
      `<button class="chip ${state.people.has(u.name) ? 'on' : ''}" data-person="${esc(u.name)}">${esc(u.name)}</button>`).join('');
  }

  function renderCalendar() {
    const m = state.calMonth;
    $('#cal-title').textContent = `${m.getFullYear()}년 ${m.getMonth() + 1}월`;
    const byDay = {};
    for (const e of state.entries) (byDay[e.date] ||= new Set()).add(e.author);

    let html = WEEK.map((w) => `<div class="dow">${w}</div>`).join('');
    const startPad = m.getDay();
    const daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    for (let i = 0; i < startPad; i++) html += '<div class="day out"></div>';
    for (let d = 1; d <= daysIn; d++) {
      const key = ymd(new Date(m.getFullYear(), m.getMonth(), d));
      const who = byDay[key] || new Set();
      const marks = state.users.filter((u) => who.has(u.name))
        .map((u) => `<i style="background:${esc(u.color)}"></i>`).join('');
      const cls = ['day', key === today() ? 'today' : '', key === state.day ? 'selected' : ''].join(' ');
      html += `<button class="${cls}" data-day="${key}"><span>${d}</span><span class="marks">${marks}</span></button>`;
    }
    $('#calendar').innerHTML = html;
  }

  function filtered() {
    const q = state.q.trim().toLowerCase();
    return state.entries.filter((e) =>
      state.people.has(e.author) &&
      (!state.cat || e.category === state.cat) &&
      (!state.day || e.date === state.day) &&
      (!q || e.content.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) ||
        state.comments.some((c) => c.entry_id === e.id && c.content.toLowerCase().includes(q))));
  }

  function renderTimeline() {
    const list = filtered().sort((a, b) =>
      b.date.localeCompare(a.date) || a.created_at.localeCompare(b.created_at));
    const groups = new Map();
    for (const e of list) { if (!groups.has(e.date)) groups.set(e.date, []); groups.get(e.date).push(e); }

    const visible = state.users.filter((u) => state.people.has(u.name));
    const thisYear = new Date().getFullYear();
    let html = '';
    if (state.day) {
      html += `<p class="muted">${esc(prettyDate(state.day).main)} 기록만 보는 중 · <button class="btn link" data-clear-day>전체 보기</button></p>`;
    }
    for (const [date, items] of groups) {
      const p = prettyDate(date);
      html += `<div class="day-group"><h3 class="day-label">${esc(p.main)}<small>${p.rel}${p.year !== thisYear ? ' ' + p.year : ''}</small></h3>`;
      html += `<div class="day-cols ${visible.length < 2 ? 'single' : ''}">`;
      for (const u of visible) {
        const mine = items.filter((e) => e.author === u.name);
        html += '<div class="col">';
        html += mine.length ? mine.map(entryHtml).join('')
          : `<div class="col-empty">${esc(u.name)}의 기록 없음</div>`;
        html += '</div>';
      }
      html += '</div></div>';
    }
    $('#timeline').innerHTML = html;
    $('#empty').hidden = groups.size > 0;
  }

  function entryHtml(e) {
    const u = userOf(e.author);
    const mine = e.author === state.me;
    const cs = state.comments.filter((c) => c.entry_id === e.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
    return `
      <article class="entry" style="--c:${esc(u.color)}" data-id="${esc(e.id)}">
        <div class="entry-head">
          <span class="who" style="color:${esc(u.color)}">${esc(e.author)}</span>
          ${e.category ? `<span class="tag">${esc(e.category)}</span>` : ''}
          <span class="actions">
            ${mine ? `<button class="btn link" data-edit="${esc(e.id)}">수정</button>
                      <button class="btn link" data-del="${esc(e.id)}">삭제</button>` : ''}
          </span>
        </div>
        <div class="entry-body">${esc(e.content)}</div>
        <div class="comments" ${cs.length ? '' : 'hidden'}>
          ${cs.map((c) => `
            <div class="comment">
              <span class="who" style="color:${esc(userOf(c.author).color)}">${esc(c.author)}</span>
              <span class="text">${esc(c.content)}</span>
              ${c.author === state.me ? `<button class="btn link" data-del-comment="${esc(c.id)}">×</button>` : ''}
            </div>`).join('')}
        </div>
        <form class="comment-form" data-comment="${esc(e.id)}">
          <input name="c" placeholder="${mine ? '메모 추가' : '응원 한마디'}" maxlength="500" autocomplete="off">
          <button class="btn" type="submit">남기기</button>
        </form>
      </article>`;
  }

  /* ---------- events ---------- */
  async function busy(btn, fn) {
    if (btn) btn.disabled = true;
    try { await fn(); } catch (err) { toast(err.message); } finally { if (btn) btn.disabled = false; }
  }

  $('#login-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const btn = ev.submitter;
    const err = $('#login-error');
    err.hidden = true;
    busy(btn, async () => {
      try { await login($('#code-input').value.trim()); }
      catch (e) { err.textContent = e.message; err.hidden = false; }
    });
  });

  $('#logout').addEventListener('click', logout);

  $('#entry-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const payload = { date: $('#f-date').value, category: $('#f-category').value, content: $('#f-content').value };
    busy($('#f-submit'), async () => {
      if (state.editing) {
        const { entry } = await api('update', { id: state.editing, ...payload });
        state.entries = state.entries.map((x) => (x.id === entry.id ? entry : x));
        toast('수정했어요');
      } else {
        const { entry } = await api('add', payload);
        state.entries.push(entry);
        toast('기록했어요');
      }
      resetForm();
      render();
    });
  });

  $('#f-cancel').addEventListener('click', resetForm);

  $('#cal-prev').addEventListener('click', () => {
    state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() - 1, 1); renderCalendar();
  });
  $('#cal-next').addEventListener('click', () => {
    state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + 1, 1); renderCalendar();
  });
  $('#calendar').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-day]');
    if (!b) return;
    state.day = state.day === b.dataset.day ? '' : b.dataset.day;
    renderCalendar(); renderTimeline();
  });

  $('#f-people').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-person]');
    if (!b) return;
    const n = b.dataset.person;
    if (state.people.has(n) && state.people.size > 1) state.people.delete(n); else state.people.add(n);
    renderPeople(); renderTimeline();
  });
  $('#f-cat-filter').addEventListener('change', (ev) => { state.cat = ev.target.value; renderTimeline(); });
  $('#f-search').addEventListener('input', (ev) => { state.q = ev.target.value; renderTimeline(); });

  $('#timeline').addEventListener('click', (ev) => {
    const t = ev.target;
    if (t.closest('[data-clear-day]')) { state.day = ''; renderCalendar(); renderTimeline(); return; }
    const edit = t.closest('[data-edit]');
    if (edit) { startEdit(edit.dataset.edit); return; }
    const del = t.closest('[data-del]');
    if (del) {
      if (!confirm('이 기록을 삭제할까요?')) return;
      busy(del, async () => {
        const id = del.dataset.del;
        await api('delete', { id });
        state.entries = state.entries.filter((x) => x.id !== id);
        state.comments = state.comments.filter((c) => c.entry_id !== id);
        if (state.editing === id) resetForm();
        render();
      });
      return;
    }
    const delC = t.closest('[data-del-comment]');
    if (delC) {
      busy(delC, async () => {
        const id = delC.dataset.delComment;
        await api('deleteComment', { id });
        state.comments = state.comments.filter((c) => c.id !== id);
        renderTimeline();
      });
    }
  });

  $('#timeline').addEventListener('submit', (ev) => {
    const f = ev.target.closest('[data-comment]');
    if (!f) return;
    ev.preventDefault();
    const content = f.c.value.trim();
    if (!content) return;
    busy(f.querySelector('button'), async () => {
      const { comment } = await api('comment', { entry_id: f.dataset.comment, content });
      state.comments.push(comment);
      renderTimeline();
    });
  });

  /* ---------- boot ---------- */
  (async () => {
    let saved = '';
    try { saved = localStorage.getItem(CODE_KEY) || ''; } catch (_) {}
    if (!saved) { $('#login').hidden = false; return; }
    try { await login(saved); }
    catch (e) { $('#login').hidden = false; $('#login-error').textContent = e.message; $('#login-error').hidden = false; }
  })();
})();
