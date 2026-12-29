/* 서가 — 폴더 → 시리즈 → 화. 시리즈는 파일 이름에서 「_001-010화」 를 뗀 작품 하나(긴 작품은 장마다 하나 — chapters.js)이고, 폴더와 차례는 읽는 사람이 정한다(이 브라우저에 저장) */
(function () {
  'use strict';
  const { LS, coll } = AAUtil;
  const { state } = AAState;

  const LOOSE = '__loose';
  /* 새 시리즈를 어느 폴더에 꽂을지. 시리즈 이름 → 파일 경로 → 화 제목 몇 개 차례로 맞춰 보므로 이름이 다른 보관본(「1~4기」 · 「포케마스 DX」)도 제자리에 간다.
   * rank 는 폴더를 처음 채울 때의 차례, fix · join 은 그 폴더의 줄 정리 · 조각 잇기 처음 값(오레마스 보관본은 줄이 잘려 있고, 포케마스는 저장된 그대로가 맞다).
   * 12-25: 「N기」 는 포케마스 말고 비열몬 · 오타마스에도 나와, 그 이름이 적힌 것은 포케마스에서 뺀다 */
  const RULES = [
    {
      name: '오레마스',
      test: /이게\s*내\s*포켓몬\s*마스터님|오레마스/,
      rank: [/이게\s*내\s*포켓몬\s*마스터님/, /부록/],
      fix: 'auto',
      join: true
    },
    {
      name: '포케마스',
      test: /^(?!.*(?:비열몬|오타마스)).*(포케마스|포켓몬\s*마스터(?!님)|\d\s*기|막간|배틀\s*타워|(^|[^A-Za-z])(DX|EX)([^A-Za-z]|$)|술래잡기|킬링\s*마스터)/i,
      rank: [/1\s*[~～-]\s*\d+\s*기/, /1\s*기/, /2\s*기/, /3\s*기/, /4\s*기/, /\d+\s*기/, /막간|배틀\s*타워/, /DX/i, /EX/i, /술래잡기/, /킬링/],
      fix: 'off',
      join: false
    },
    { name: '비열몬', test: /비열몬/, rank: [], fix: 'off', join: false },
    { name: '오타마스', test: /오타마스/, rank: [/\d장$/], fix: 'off', join: false }
  ];
  /* known 을 적기 전(12-25)에 채운 서가가 이미 만들어 본 폴더 */
  const FIRST_RULES = ['오레마스', '포케마스'];
  const EPISODE_RANGE = /[_\s-]*\d+\s*[-~]\s*\d+\s*(화|편)?$/;

  let layout = loadLayout();
  let tree = null;
  let ordered = null;
  let shorts = new Map();
  const workCache = new Map();

  function loadLayout() {
    const saved = LS.get('layout', null);
    if (!saved || !Array.isArray(saved.folders)) return { folders: [], loose: [], names: {}, known: [] };
    return upgrade(saved);
  }

  /* 저장된 배치 · 묶음의 배치를 지금 모양으로: 빠진 칸을 채우고, 장을 나누기 전(12-25)의 것이면 장으로 펼친다 */
  function upgrade(saved) {
    const next = Object.assign({ folders: [], loose: [], names: {} }, saved);
    if (!next.known) next.known = next.seeded === false ? [] : FIRST_RULES.slice();
    delete next.seeded;
    const placed = new Set([...next.loose, ...next.folders.flatMap(f => f.series)]);
    next.folders.forEach(f => {
      f.series = AAChapters.expand(f.series, placed);
    });
    next.loose = AAChapters.expand(next.loose, placed);
    return next;
  }

  /* 목록 · 차례를 다시 셈하게 한다(글이나 배치가 바뀐 뒤) */
  function invalidate() {
    tree = null;
    ordered = null;
  }

  function save() {
    LS.set('layout', layout);
    invalidate();
  }

  function newId() {
    return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function shortSource(source) {
    return (source || '')
      .split('/')
      .pop()
      .replace(/\.[^.]+$/, '');
  }

  /* 파일 이름에서 화 범위를 뗀 작품 이름 */
  function workName(source) {
    let work = workCache.get(source);
    if (work !== undefined) return work;
    const name = shortSource(source) || '기타';
    work = name.replace(EPISODE_RANGE, '') || name;
    workCache.set(source, work);
    return work;
  }

  /* 글이 속한 시리즈의 열쇠: 작품 이름. 장이 나뉜 작품은 「작품 이름 N장」 */
  function seriesKey(post) {
    return AAChapters.split(workName(post.source || ''), post);
  }

  function defaultName(key) {
    return AAChapters.nameOf(key) || key.replace(/_/g, ' ');
  }

  function seriesName(key) {
    return layout.names[key] || defaultName(key);
  }

  function folderOf(key) {
    return layout.folders.find(f => f.series.includes(key)) || null;
  }

  function folderById(id) {
    return layout.folders.find(f => f.id === id) || null;
  }

  /* 시리즈가 맞는 규칙과 그 안의 차례. 「부록」 은 다른 말이 없으면 오레마스 쪽 */
  function ruleOf(key, source, titles) {
    const hay = [key, source, ...titles];
    for (const rule of RULES) {
      const appendix = rule.name === '오레마스' && /^부록/.test(key) && !RULES[1].test.test(source);
      if (!appendix && !hay.some(h => rule.test.test(h))) continue;
      let rank = rule.rank.findIndex(x => x.test(key));
      if (rank < 0) rank = rule.rank.findIndex(x => x.test(source));
      return { rule, rank: rank < 0 ? rule.rank.length : rank };
    }
    return null;
  }

  function addFolder(name, rule) {
    const folder = { id: newId(), name, series: [], fix: rule ? rule.fix : 'off', join: rule ? rule.join : false };
    layout.folders.push(folder);
    return folder;
  }

  /* 서가에 아직 없는 시리즈 → {열쇠: {source, titles}}. 예시 글은 규칙에 맞추지 않는다(null) */
  function unplacedSeries() {
    const placed = new Set(layout.loose);
    layout.folders.forEach(f => f.series.forEach(k => placed.add(k)));
    const found = new Map();
    for (const p of state.posts) {
      const key = seriesKey(p);
      if (placed.has(key)) continue;
      if (!found.has(key)) found.set(key, p.sample ? null : { source: p.source || '', titles: [] });
      const info = found.get(key);
      if (info && info.titles.length < 3) info.titles.push(p.title || '');
    }
    return found;
  }

  /* 규칙의 폴더. 없으면 한 번만 만들어 준다(known 에 적음) — 읽는 사람이 지우거나 이름을 바꾼 폴더를 되살리지 않으려고 */
  function ruleFolder(rule) {
    const folder = layout.folders.find(f => f.name === rule.name);
    if (folder || layout.known.includes(rule.name)) return folder;
    layout.known.push(rule.name);
    return addFolder(rule.name, rule);
  }

  /* 새 시리즈를 규칙대로 폴더에 꽂는다 */
  function ensureLayout() {
    const fresh = unplacedSeries();
    if (!fresh.size) return;
    const matches = [...fresh].map(([key, info]) => ({ key, match: info ? ruleOf(key, info.source, info.titles) : null }));
    /* 새 폴더는 규칙 표의 차례대로 생긴다 */
    RULES.filter(r => matches.some(m => m.match && m.match.rule === r)).forEach(ruleFolder);
    const ranked = new Map();
    for (const { key, match } of matches) {
      const folder = match && ruleFolder(match.rule);
      if (!folder) {
        layout.loose.push(key);
        continue;
      }
      if (!ranked.has(folder)) ranked.set(folder, []);
      ranked.get(folder).push({ key, rank: match.rank });
    }
    for (const [folder, list] of ranked) {
      list.sort((a, b) => a.rank - b.rank || coll.compare(a.key, b.key));
      folder.series.push(...list.map(x => x.key));
    }
    LS.set('layout', layout);
  }

  /* {folders: [{folder, series: [{key, eps}]}], loose: [{key, eps}]} — 화는 파일 안의 차례대로 */
  function buildTree() {
    if (tree) return tree;
    ensureLayout();
    const bySeries = new Map();
    for (const p of state.posts) {
      const key = seriesKey(p);
      if (!bySeries.has(key)) bySeries.set(key, []);
      bySeries.get(key).push(p);
    }
    for (const [key, eps] of bySeries) {
      eps.sort((a, b) => coll.compare(a.order || '', b.order || ''));
      bySeries.set(key, AAChapters.inOrder(workName(eps[0].source || ''), eps));
    }
    const pick = keys => keys.filter(k => bySeries.has(k)).map(k => ({ key: k, eps: bySeries.get(k) }));
    tree = {
      folders: layout.folders.map(folder => ({ folder, series: pick(folder.series) })),
      loose: pick(layout.loose)
    };
    return tree;
  }

  /* 글이 속한 시리즈 → {key, eps, folder}. folder 는 미분류면 null */
  function seriesOf(post) {
    const key = seriesKey(post);
    const t = buildTree();
    for (const { folder, series } of t.folders) {
      const hit = series.find(s => s.key === key);
      if (hit) return { key, eps: hit.eps, folder };
    }
    const loose = t.loose.find(s => s.key === key);
    return { key, eps: loose ? loose.eps : [post], folder: null };
  }

  /* 고른 정렬대로 늘어놓은 글 전부. 이전 · 다음은 검색으로 목록을 걸러도 이 차례를 따른다 */
  function order() {
    if (ordered) return ordered;
    const sort = state.settings.sort;
    if (sort === 'orig') {
      const t = buildTree();
      const groups = t.folders.flatMap(x => x.series).concat(t.loose);
      ordered = groups.flatMap(s => s.eps);
    } else if (sort === 'added') {
      ordered = state.posts.slice().sort((a, b) => a.addedAt - b.addedAt || coll.compare(a.order || '', b.order || ''));
    } else {
      ordered = state.posts.slice().sort((a, b) => coll.compare(a.title, b.title));
    }
    return ordered;
  }

  /* 한 시리즈의 글 대부분이 같은 말로 시작하면(「이게 내 포켓몬 마스터님 」) 목록에서는 그 말을 뗀다.
   * 12-25: 서가 전체에서 한 가지만 찾던 것을 시리즈마다 찾게 고침 — 작품이 둘 이상이면 하나도 안 떼어졌다 */
  /* 「그 1」 의 「그」 처럼 한 글자 낱말은 화 번호의 일부라 떼지 않는다 */
  const ONE_LETTER_END = /(^| )\S $/;
  function commonHead(titles) {
    if (titles.length < 3) return '';
    const counts = new Map();
    for (const t of titles) {
      const words = t.split(' ');
      for (let k = 1; k < Math.min(words.length, 8); k++) {
        const head = words.slice(0, k).join(' ') + ' ';
        counts.set(head, (counts.get(head) || 0) + 1);
      }
    }
    let best = '';
    for (const [head, n] of counts) {
      if (n >= titles.length * 0.7 && head.length > best.length && !ONE_LETTER_END.test(head)) best = head;
    }
    return best;
  }

  function computePrefix() {
    const bySeries = new Map();
    for (const p of state.posts) {
      if (p.sample) continue;
      const key = seriesKey(p);
      if (!bySeries.has(key)) bySeries.set(key, []);
      bySeries.get(key).push(p.title);
    }
    shorts = new Map();
    for (const titles of bySeries.values()) {
      const head = commonHead(titles);
      if (!head) continue;
      for (const t of titles) {
        if (t.startsWith(head) && t.length > head.length) shorts.set(t, t.slice(head.length));
      }
    }
  }

  function shortTitle(title) {
    return shorts.get(title) || title;
  }

  function detach(key) {
    layout.folders.forEach(f => {
      f.series = f.series.filter(k => k !== key);
    });
    layout.loose = layout.loose.filter(k => k !== key);
  }

  /* 시리즈를 폴더(또는 미분류)의 beforeKey 앞으로. beforeKey 가 없으면 맨 뒤 */
  function moveSeries(key, folderId, beforeKey) {
    detach(key);
    const folder = folderById(folderId);
    const list = folder ? folder.series : layout.loose;
    const at = beforeKey ? list.indexOf(beforeKey) : -1;
    if (at < 0) list.push(key);
    else list.splice(at, 0, key);
    save();
  }

  function moveFolder(id, beforeId) {
    const folder = folderById(id);
    if (!folder) return;
    layout.folders = layout.folders.filter(f => f !== folder);
    const at = beforeId ? layout.folders.findIndex(f => f.id === beforeId) : -1;
    if (at < 0) layout.folders.push(folder);
    else layout.folders.splice(at, 0, folder);
    save();
  }

  function createFolder() {
    const folder = addFolder('새 폴더', null);
    save();
    return folder;
  }

  /* 폴더를 지우면 안의 시리즈는 미분류로 간다 */
  function removeFolder(id) {
    const folder = folderById(id);
    if (!folder) return null;
    layout.loose = layout.loose.concat(folder.series);
    layout.folders = layout.folders.filter(f => f !== folder);
    save();
    return folder;
  }

  /* 지운 작품을 서가 배치에서 뺀다(붙여 둔 이름도) */
  function removeSeries(keys) {
    keys.forEach(key => {
      detach(key);
      delete layout.names[key];
    });
    save();
  }

  function renameSeries(key, name) {
    if (name && name !== defaultName(key)) layout.names[key] = name;
    else delete layout.names[key];
    save();
  }

  /* 서가를 비울 때: 폴더는 남기고 꽂힌 시리즈만 뺀다 */
  function emptyShelves() {
    layout.folders.forEach(f => {
      f.series = [];
    });
    layout.loose = [];
    save();
  }

  function replaceLayout(next) {
    layout = upgrade(next);
    save();
  }

  window.AAShelf = {
    LOOSE,
    getLayout: () => layout,
    save,
    invalidate,
    seriesKey,
    seriesName,
    shortSource,
    folderOf,
    folderById,
    buildTree,
    seriesOf,
    order,
    computePrefix,
    shortTitle,
    moveSeries,
    moveFolder,
    createFolder,
    removeFolder,
    renameSeries,
    removeSeries,
    emptyShelves,
    replaceLayout
  };
})();
