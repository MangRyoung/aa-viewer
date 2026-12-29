/* 장 나누기 — 한 작품으로 이어진 긴 보관본을 이야기의 장마다 다른 작품으로 가른다(화면을 안 써서 node 로 시험) */
(function () {
  'use strict';

  /* 12-25 망령 「뭉탱이 말고 좀 나눠둬 내용적으로」 「1장 2장 3장 4장이 내용에 분류 돼 있을거야」:
   * 장이 시작하는 화(from)와 장 제목은 본문의 장 제목 칸 · 「완」 자리에서 옮겼다. 장을 더할 때는 여기에 한 줄 */
  const WORKS = {
    '이게 내 포켓몬 마스터님': [
      { from: 1, name: '1장 내디뎌라! 여행은 먹색 하늘!' },
      { from: 20, name: '2장 길러라! 꽃은 피고, 잎은 썩고!' },
      { from: 58, name: '3장 싸워라! 가을비는 시온에 사라지고!' },
      { from: 119, name: '4장 빛나라! 야마부키의 새벽, 먹는 타마무시는!' },
      { from: 504, name: '5장 불타라! 석죽 소리는 홍련에 진다' },
      { from: 560, name: '6장 날뛰어라! 나선은 토키와에 돈다!' },
      { from: 878, name: '7장 풀어라! 왕도는 시로가네에 결정되니!' },
      { from: 996, name: '8장 이겨라! 무한한 것은 무지개의 천륜!' }
    ],
    /* 12-25 망령 「오타마스 … 잘 볼 수 있도록」: 작품에 장 제목이 없어, 작품 안의 달력(학년 · 방학 · 시즌이 바뀌는 화)으로 나눴다 */
    오타마스: [
      { from: 1, name: '1학년 1학기' },
      { from: 166, name: '1학년 여름방학' },
      { from: 250, name: '1학년 가을 · 신락배' },
      { from: 435, name: '1학년 수석 선발전' },
      { from: 459, name: '2학년 봄 오프 시즌' },
      { from: 502, name: '2학년 1st 시즌' },
      { from: 789, name: '2학년 여름방학' },
      { from: 881, name: '2학년 가을 · 신락배' },
      { from: 1096, name: '2학년 겨울 2nd 시즌' },
      { from: 1154, name: '최강 학부 결정전' }
    ]
  };
  /* 파일 이름과 다르게 보여 줄 작품: 비열몬 1기는 2~4기보다 먼저 「비열몬」 으로 들어왔다 */
  const RENAMED = { 비열몬: '비열몬 1기' };
  const TITLE_NUMBER = /^\s*(?:그|제)?\s*(\d+)/;
  const SOURCE_RANGE = /(\d+)\s*[-~]\s*(\d+)\s*(?:화|편)?(?:\.[^.]+)?$/;

  const keyOf = (work, at) => `${work} ${at + 1}장`;
  const NAMES = new Map([
    ...Object.entries(RENAMED),
    ...Object.entries(WORKS).flatMap(([work, list]) => list.map((c, at) => [keyOf(work, at), c.name]))
  ]);

  /* 제목에서 작품 이름을 뗀 뒤의 첫 수. 없으면 0 */
  function titleNumber(work, title) {
    const m = TITLE_NUMBER.exec((title || '').replace(work, ''));
    return m ? Number(m[1]) : 0;
  }

  /* 파일 이름의 화 범위 [처음, 끝]. 없으면 null */
  function rangeOf(source) {
    const m = SOURCE_RANGE.exec(source || '');
    return m ? [Number(m[1]), Number(m[2])] : null;
  }

  /* 몇 화인지: 제목의 수, 없으면 파일 이름의 화 범위 첫 수 */
  function numberOf(work, title, source) {
    return titleNumber(work, title) || (rangeOf(source) || [0])[0];
  }

  /* 나중에 받은 빠진 화를 제자리에. eps 는 파일 차례대로 늘어선 한 작품의 글.
   * 12-30 비열몬 2기: 「033-040화」 파일에 빠졌던 36화가 「036-036화」 파일로 와서 40화 뒤에 붙었다 → 파일의 화 범위가 겹칠 때만 화 수로 다시 줄 세운다.
   * 수가 없는 글(에필로그)은 같은 파일의 앞 화를 따라간다 */
  function inOrder(work, eps) {
    const ranges = new Map(eps.map(p => [p.source, rangeOf(p.source)]));
    const spans = [...ranges.values()].filter(Boolean).sort((a, b) => a[0] - b[0]);
    if (!spans.some((span, i) => i && span[0] <= spans[i - 1][1])) return eps;
    const last = new Map();
    const numbered = eps.map(p => {
      const [from, to] = ranges.get(p.source) || [Infinity, Infinity];
      const n = titleNumber(work, p.title);
      const at = n >= from && n <= to ? n : last.get(p.source) || from;
      last.set(p.source, at);
      return { p, at };
    });
    return numbered.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at)).map(x => x.p);
  }

  /* 작품 열쇠 → 그 화가 든 장의 열쇠. 장 표가 없는 작품은 그대로 */
  function split(work, post) {
    const list = Object.hasOwn(WORKS, work) ? WORKS[work] : null;
    if (!list) return work;
    const n = numberOf(work, post.title, post.source);
    const at = list.findLastIndex(c => c.from <= n);
    return at < 0 ? work : keyOf(work, at);
  }

  /* 장을 나누기 전에 저장한 배치: 통짜 작품이 꽂혀 있던 자리에 장들을 차례대로 넣는다. placed 는 서가 어디든 이미 꽂힌 열쇠(읽는 사람이 옮긴 장은 그대로 둔다) */
  function expand(keys, placed) {
    return keys.flatMap(key => {
      if (!Object.hasOwn(WORKS, key)) return [key];
      return [key, ...WORKS[key].map((c, at) => keyOf(key, at)).filter(k => !placed.has(k))];
    });
  }

  const AAChapters = { split, expand, inOrder, nameOf: key => NAMES.get(key) };
  if (typeof module !== 'undefined') module.exports = AAChapters;
  if (typeof window !== 'undefined') window.AAChapters = AAChapters;
})();
