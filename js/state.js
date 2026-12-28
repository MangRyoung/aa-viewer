/* 열람기가 같이 쓰는 값 — 설정 · 불러온 글 목록 · 지금 보는 글 · 화별로 남기는 기록(읽음 · 읽던 자리 · 줄 정리 켬/끔) */
(function () {
  'use strict';
  const { LS } = AAUtil;

  const DEFAULTS = {
    font: 'auto',
    hangul: 'auto',
    size: 16,
    lh: 2,
    fitMode: 'all',
    phoneFit: 'block',
    paper: 'theme',
    theme: 'auto',
    sort: 'orig',
    repair: 'off'
  };
  /* phoneFit 은 12-29 02:46 판에서 fitPhone 이었다. 그 판의 큰 대사가 싫어 「전체 폭」으로 바꾼 폰에도 고친 기본이 걸리게 이름을 바꿨다 */
  const FIT_MODES = ['all', 'block', 'off'];
  const SORTS = ['orig', 'title', 'added'];
  const POS_MAX = 1500;

  const settings = Object.assign({}, DEFAULTS, LS.get('settings', {}));
  const narrow = window.matchMedia('(max-width:760px)');
  for (const key of ['fitMode', 'phoneFit']) if (!FIT_MODES.includes(settings[key])) settings[key] = DEFAULTS[key];
  if (!SORTS.includes(settings.sort)) settings.sort = 'orig';

  const state = {
    settings,
    posts: [],
    current: null,
    query: '',
    /* 화별로 누른 줄 정리 · 조각 잇기(폴더 설정보다 앞선다) */
    repairOverride: LS.get('repairOverride', {}),
    joinOverride: LS.get('widthJoin', {}),
    read: LS.get('read', {}),
    pos: LS.get('pos', {})
  };

  function saveSettings() {
    LS.set('settings', settings);
  }

  /* 폭 맞춤은 폰과 넓은 화면이 따로 기억한다. 12-29: PC 에서 고른 「전체 폭」이 백업을 타고 폰에도 걸리면 글이 너무 작아진다 */
  const fitKey = () => (narrow.matches ? 'phoneFit' : 'fitMode');

  function setFit(mode) {
    settings[fitKey()] = mode;
    saveSettings();
  }

  function find(id) {
    return state.posts.find(p => p.id === id);
  }

  /* 기록이 바뀌면 알려 줄 곳(js/sync.js). (종류, 글 id, 값, 때) */
  let changed = () => {};

  function saveRecords() {
    LS.set('read', state.read);
    LS.set('pos', state.pos);
  }

  function setRead(id, on) {
    if (!!state.read[id] === on) return false;
    if (on) state.read[id] = 1;
    else delete state.read[id];
    LS.set('read', state.read);
    changed('read', id, on, Date.now());
    return true;
  }

  /* 마지막에 읽던 글과 그때 */
  function setLast(id, at) {
    LS.set('last', id);
    LS.set('lastAt', at);
  }

  /* 다른 글로 넘어갔을 때만 때를 새로 적는다(보던 글을 다시 연 것뿐이면 다른 기기에서 읽던 글을 밀어내지 않게) */
  function opened(id) {
    if (LS.get('last', null) === id) return;
    const at = Date.now();
    setLast(id, at);
    changed('pos', id, null, at);
  }

  /* 화마다 읽던 자리 {s: 0(처음)~1(끝), at: 때}. 12-28: 폰과 PC 는 화면 높이가 달라서 px 대신 비율로 적는다(옛 기록은 px 숫자 그대로 읽는다).
   * 저장된 자리로 되돌아간 것뿐이면 새로 적지 않는다. 너무 쌓이면 오래된 것부터 버린다 */
  function setPos(id, s) {
    const old = state.pos[id];
    const post = find(id);
    if (old && Math.abs(old.s - s) * ((post && post.lines) || 1) < 1) return;
    const at = Date.now();
    delete state.pos[id];
    state.pos[id] = { s, at };
    const keys = Object.keys(state.pos);
    if (keys.length > POS_MAX) delete state.pos[keys[0]];
    LS.set('pos', state.pos);
    setLast(id, at);
    changed('pos', id, s, at);
  }

  function saveOverrides() {
    LS.set('repairOverride', state.repairOverride);
    LS.set('widthJoin', state.joinOverride);
  }

  /* 지운 글 — 깃허브 보관함과 다시 맞출 때 되살아나지 않게 적어 둔다 */
  const gone = new Set(LS.get('gone', []));

  function setGone(ids, on) {
    ids.forEach(id => (on ? gone.add(id) : gone.delete(id)));
    LS.set('gone', [...gone]);
  }

  /* 지운 글의 기록은 같이 지운다(ids 를 안 주면 전부) */
  function forget(ids) {
    for (const key of ['repairOverride', 'joinOverride', 'read', 'pos']) {
      if (!ids) state[key] = {};
      else ids.forEach(id => delete state[key][id]);
    }
    saveOverrides();
    saveRecords();
    changed('gone');
  }

  window.AAState = {
    state,
    DEFAULTS,
    saveSettings,
    fit: () => settings[fitKey()],
    setFit,
    saveRecords,
    find,
    setRead,
    opened,
    setPos,
    saveOverrides,
    setGone,
    isGone: id => gone.has(id),
    forget,
    narrow,
    watch: fn => (changed = fn)
  };
})();
