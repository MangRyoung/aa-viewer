/* 본문 검색 — 서가의 글을 차례로 읽어 그 말이 든 화와 걸린 줄을 찾는다 */
(function () {
  'use strict';
  const HITS_MAX = 300;
  const SNIPPET = 40;

  /* 걸린 자리 둘레를 한 줄로(공백은 하나로 줄여서) */
  function snippet(text, at, length) {
    const from = Math.max(0, at - 12);
    return text
      .slice(from, at + length + SNIPPET)
      .replace(/[\s\u3000]+/g, ' ')
      .trim();
  }

  /* posts 차례대로 본문에 q 가 든 글 → [{post, line}]. 화면이 멈추지 않게 틈틈이 쉰다 */
  async function find(q, posts) {
    const needle = q.toLowerCase();
    const hits = [];
    for (let i = 0; i < posts.length && hits.length < HITS_MAX; i++) {
      const text = await AAStore.readText(posts[i].id);
      const at = text.toLowerCase().indexOf(needle);
      if (at >= 0) hits.push({ post: posts[i], line: snippet(text, at, needle.length) });
      if (i % 25 === 24) await new Promise(resolve => setTimeout(resolve, 0));
    }
    return hits;
  }

  window.AASearch = { find };
})();
