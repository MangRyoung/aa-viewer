/* 기기끼리 이어 읽기 — 읽음 · 읽던 자리 · 마지막에 읽던 글을 웹툴 계정으로 맞춘다.
 * 12-28 망령 「로그인 해서 본 작품이나 이어읽기 기록 … 공유 연동」: 글은 여전히 공유 DB 에 안 올리고, 글의 열쇠와 기록만 오간다.
 * 바뀐 것만 모아 보내고, 다른 기기가 바꾼 것만 받는다(supabase/aav_sync.sql). 같은 화를 두 기기에서 바꿨으면 늦게 바꾼 쪽이 이긴다 */
(function () {
  'use strict';
  const { LS, toast } = AAUtil;
  const { state } = AAState;

  const API = 'https://jsnvqcvwspxzfnhdethl.supabase.co/rest/v1/rpc/';
  /* 공개해도 되는 키(웹툴 js/config.js 와 같다). 권한은 DB 함수가 로그인 표를 보고 정한다 */
  const KEY = 'sb_publishable_HDcgWnb1QS1P6GOiBPqdAA_yBJNhU7R';
  const BATCH = 400;
  const PUSH_WAIT = 12000;
  const PULL_GAP = 20000;
  /* 로그인하기 전의 기록은 언제 것인지 모른다 → 가장 오래된 것으로 쳐서 다른 기기의 새 기록을 덮지 않게 한다 */
  const LONG_AGO = 1;

  /* {token, uid, own} — own 은 여기서 로그인한 것(로그아웃하면 표를 버린다), 아니면 웹툴의 로그인을 빌린 것 */
  let acct = LS.get('acct', null);
  /* 아직 안 보낸 기록: 글 id → {r, ra, p, pa} */
  let out = LS.get('syncOut', {});
  let since = LS.get('syncV', 0);
  let running = null;
  let timer = 0;
  let lastRun = 0;
  let status = '';
  let onStatus = () => {};

  function setStatus(text) {
    status = text;
    onStatus();
  }

  async function call(fn, args, keepalive) {
    const res = await fetch(API + fn, {
      method: 'POST',
      headers: { apikey: KEY, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      keepalive: !!keepalive
    });
    if (!res.ok) throw new Error('서버가 답하지 않아요(' + res.status + ')');
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  function note(id, patch) {
    out[id] = Object.assign(out[id] || {}, patch);
  }

  function pushSoon() {
    LS.set('syncOut', out);
    if (!timer) timer = setTimeout(run, PUSH_WAIT);
  }

  /* 화면에서 바뀐 기록(AAState 가 알려 준다) */
  function onRecord(kind, id, value, at) {
    if (!acct) return;
    if (kind === 'gone') {
      Object.keys(out).forEach(key => !AAState.find(key) && delete out[key]);
      LS.set('syncOut', out);
      /* 지운 글을 다시 넣으면 기록도 다시 받게, 처음부터 받는다 */
      since = 0;
      LS.set('syncV', since);
      return;
    }
    const p = AAState.find(id);
    if (!p || p.sample) return;
    if (kind === 'read') note(id, { r: value, ra: at });
    else note(id, value === null ? { pa: at } : { p: value, pa: at });
    pushSoon();
  }

  /* 이 기기에 이미 있던 기록을 모두 보낼 것에 넣는다(처음 로그인했을 때 · 묶음이나 백업에서 기록이 왔을 때) */
  function noteAll() {
    if (!acct) return;
    Object.keys(state.read).forEach(id => note(id, { r: true, ra: LONG_AGO }));
    Object.entries(state.pos).forEach(([id, spot]) => {
      if (typeof spot === 'object') note(id, { p: spot.s, pa: spot.at });
    });
    const last = AAState.find(LS.get('last', null));
    if (last && !last.sample && !(out[last.id] || {}).pa) note(last.id, { pa: LS.get('lastAt', LONG_AGO) });
    pushSoon();
  }

  /* 받은 기록 하나를 이 기기에 적는다. 그사이 여기서 또 바꾼 것은 건드리지 않는다 → 바뀌었으면 true */
  function takeOne([id, r, ra, p, pa]) {
    const mine = out[id] || {};
    const spot = state.pos[id];
    let changed = false;
    if (ra && !mine.ra && !!state.read[id] !== !!r) {
      if (r) state.read[id] = 1;
      else delete state.read[id];
      changed = true;
    }
    if (p !== null && !mine.pa && !(spot && spot.at >= pa)) {
      state.pos[id] = { s: p, at: pa };
      changed = true;
    }
    return changed;
  }

  /* 다른 기기에서 더 늦게 읽던 글이 있으면 「이어 읽기」 를 그 글로 바꾼다 → 그 글 */
  function takeLast(recs) {
    let best = null;
    for (const [id, , , , pa] of recs) if (pa > (best ? best.pa : LS.get('lastAt', 0)) && AAState.find(id)) best = { id, pa };
    if (!best) return null;
    LS.set('last', best.id);
    LS.set('lastAt', best.pa);
    return AAState.find(best.id);
  }

  function showTaken(changed, last) {
    if (!changed && !last) return;
    AAList.render();
    AAList.markActive();
    if (AAHome.isShown()) AAHome.render();
    else AAReader.refreshRead();
    if (!last || AAHome.isShown()) return;
    toast(`다른 기기에서 읽던 글이 있어요 · ${last.title}`, '이어 읽기', () => AAReader.open(last.id, true));
  }

  function take(res) {
    const changed = res.recs.map(takeOne).some(Boolean);
    if (changed) AAState.saveRecords();
    const last = takeLast(res.recs);
    since = res.v;
    LS.set('syncV', since);
    return { changed, last };
  }

  /* 보낼 것을 한 묶음씩 보내고, 새 기록을 받는다 */
  async function exchange(keepalive) {
    let changed = false;
    let last = null;
    let ids;
    do {
      ids = Object.keys(out).slice(0, BATCH);
      const sent = ids.map(id => [id, JSON.stringify(out[id])]);
      const res = await call('aav_sync', { p_token: acct.token, p_since: since, p_recs: ids.map(id => Object.assign({ id }, out[id])) }, keepalive);
      if (!acct) return;
      if (!res) {
        leave();
        setStatus('로그인이 끝났어요. 다시 로그인해 주세요.');
        return;
      }
      sent.forEach(([id, was]) => JSON.stringify(out[id]) === was && delete out[id]);
      LS.set('syncOut', out);
      const got = take(res);
      changed = changed || got.changed;
      last = got.last || last;
    } while (ids.length === BATCH);
    showTaken(changed, last);
    setStatus('방금 맞췄어요');
  }

  /* 한 번에 하나만 돈다. 인터넷이 없으면 보낼 것을 그대로 두고 다음에 다시 한다 */
  function run(keepalive) {
    clearTimeout(timer);
    timer = 0;
    if (!acct) return Promise.resolve();
    if (running) return running;
    lastRun = Date.now();
    running = exchange(keepalive === true)
      .catch(() => setStatus('지금은 맞추지 못했어요. 다음에 저절로 다시 해요.'))
      .finally(() => {
        running = null;
        if (acct && Object.keys(out).length && !timer) timer = setTimeout(run, PUSH_WAIT);
      });
    return running;
  }

  /* 창을 가릴 때 남은 것을 보내고, 돌아오면 다른 기기의 새 기록을 받는다 */
  function onVisibility() {
    if (!acct) return;
    if (document.visibilityState === 'hidden') {
      if (Object.keys(out).length) run(true);
    } else if (Date.now() - lastRun > PULL_GAP) run();
  }

  function enter(next) {
    acct = next;
    out = {};
    since = 0;
    LS.set('acct', acct);
    LS.set('syncV', since);
    noteAll();
    return run();
  }

  function leave() {
    acct = null;
    out = {};
    since = 0;
    LS.set('acct', null);
    LS.set('syncOut', out);
    LS.set('syncV', since);
  }

  /* 같은 주소(mangryoung.github.io)를 쓰는 웹툴에 이 브라우저가 로그인해 두었으면 그 계정 */
  function webtoolAcct() {
    try {
      const a = JSON.parse(localStorage.getItem('om_acct') || 'null');
      return a && a.token && a.uid ? a : null;
    } catch (e) {
      return null;
    }
  }

  /* 비밀번호는 저장하지 않는다. 받은 로그인 표만 이 브라우저에 둔다 → 됐으면 true */
  async function login(uid, pw) {
    const device = 'AA 열람기 · ' + (AAState.narrow.matches ? '모바일' : 'PC');
    const token = await call('om_login', { p_id: uid, p_pw: pw, p_device: device });
    if (!token) return false;
    await enter({ token, uid: uid.trim().toLowerCase(), own: true });
    return true;
  }

  function borrow() {
    const a = webtoolAcct();
    return a ? enter({ token: a.token, uid: a.uid, own: false }) : Promise.resolve();
  }

  /* 남은 것을 보내고 끊는다. 이 기기의 기록은 그대로 남는다 */
  async function logout() {
    await run();
    const old = acct;
    leave();
    setStatus('');
    if (old && old.own) await call('om_logout', { p_token: old.token }).catch(() => {});
  }

  function start() {
    AAState.watch(onRecord);
    document.addEventListener('visibilitychange', onVisibility);
    if (LS.get('syncAll', false)) {
      LS.set('syncAll', false);
      noteAll();
    }
    run();
  }

  window.AASync = {
    start,
    run,
    noteAll,
    login,
    borrow,
    logout,
    webtoolAcct,
    who: () => (acct ? acct.uid : ''),
    status: () => status,
    watchStatus: fn => (onStatus = fn)
  };
})();
