/* AA 글 다루기 — 화 나누기 · 줄 정리 · 블록 나누기 · 조각 잇기. 화면(document)을 쓰지 않아서 node 에서도 시험한다(test/text.test.js) */
(function () {
  'use strict';

  /* 제목 · 주소에서 글의 id 를 만드는 해시(cyrb53) */
  function hash(str) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  /* 공백은 그대로 둔다. 줄 끝 글자만 맞추고, 안 보이는 글자(폭 없는 공백 · BOM)만 뺀다 */
  function normalize(t) {
    return t.replace(/\r\n?/g, '\n').replace(/[\u200b\ufeff]/g, '');
  }

  /* 앞뒤의 빈 줄만 걷는다(줄 안의 공백은 AA 의 일부라 건드리지 않는다) */
  function trimBlank(t) {
    return t.replace(/^(?:[ \t\u3000\u00a0]*\n)+/, '').replace(/(?:\n[ \t\u3000\u00a0]*)+$/, '');
  }

  /* 「====…/제목/원문: 주소/====…」 머리말이 TXT 하나를 화별로 가른다.
   * 12-25: 포케마스 보관본은 「원문:」 없이 주소만 적혀 있어 10화 묶음이 한 편으로 들어갔다 → 주소만 있어도 머리말로 본다.
   * 주소를 모르는 보관본(비열몬)은 「원문: 모름」 */
  const EPISODE_HEAD = /^={20,}[ \t]*\n(.+)\n(?:(?:원문:[ \t]*)?(https?:\/\/\S+)|원문:[ \t]*모름)[ \t]*\n={20,}[ \t]*$/gm;
  function splitEpisodes(text) {
    const heads = [...text.matchAll(EPISODE_HEAD)];
    if (!heads.length) return null;
    return heads.map((m, i) => {
      const end = i + 1 < heads.length ? heads[i + 1].index : text.length;
      return { title: m[1].trim(), url: m[2] || '', text: trimBlank(text.slice(m.index + m[0].length, end)) };
    });
  }

  /* 반각 공백으로 끝나고 다음 줄에 글이 이어지는 줄의 수.
   * 원래 HTML 의 소스 줄바꿈(브라우저는 공백 하나로 보여 준다) 자리에서 잘린 줄이다 */
  function softCount(t) {
    let n = 0;
    let i = -1;
    while ((i = t.indexOf(' \n', i + 1)) !== -1) {
      if (i + 2 >= t.length || t.charCodeAt(i + 2) === 10) continue;
      const end = t.indexOf('\n', i + 2);
      if (t.slice(i + 2, end < 0 ? t.length : end).trim()) n++;
    }
    return n;
  }

  /* 그렇게 잘린 줄을 다음 줄과 다시 붙인다 */
  function repair(t) {
    const lines = t.split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      let cur = lines[i];
      while (cur.endsWith(' ') && i + 1 < lines.length && lines[i + 1].trim()) {
        cur += lines[++i];
      }
      out.push(cur);
    }
    return out.join('\n');
  }

  function lineCount(t) {
    let n = 1;
    let i = -1;
    while ((i = t.indexOf('\n', i + 1)) !== -1) n++;
    return n;
  }

  /* 글 줄 가운데 「빈 줄 하나 + 다시 글」 이 뒤따르는 줄의 비율. 0.9 쯤이면 화 전체가 줄마다 빈 줄이 끼어 저장된 것이다 */
  function dblRatio(t) {
    const lines = t.split('\n');
    let filled = 0;
    let alternating = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === '') continue;
      filled++;
      if (lines[i + 1] === '' && i + 2 < lines.length && lines[i + 2] !== '') alternating++;
    }
    return filled ? Math.round((alternating / filled) * 100) / 100 : 0;
  }

  /* 줄마다 낀 빈 줄을 반으로 줄인다 */
  function undouble(t) {
    return t.replace(/\n{2,}/g, m => '\n'.repeat(Math.floor(m.length / 2)));
  }

  /* 줄 정리: dbl = 낀 빈 줄 없애기, soft = 잘린 줄 붙이기 */
  function fix(t, opts) {
    let x = t;
    if (opts.dbl) x = undouble(x);
    if (opts.soft) x = repair(x);
    return x;
  }

  /* 진짜 빈 줄이 블록을 가른다. 공백만 있는 줄(전각 공백 하나 등)은 그림 안에 남는다. gap = 블록 앞의 빈 줄 수 */
  function blocks(t) {
    const parts = t.split(/(\n{2,})/);
    const out = [];
    let gap = 0;
    for (let i = 0; i < parts.length; i++) {
      if (i % 2) {
        gap = parts[i].length - 1;
        continue;
      }
      if (parts[i] !== '' || !out.length) out.push({ text: parts[i], gap });
      gap = 0;
    }
    return out;
  }

  const LEAD_SPACE = /^[ \u3000\u00a0]*/;
  function hangulRatio(s) {
    const t = s.replace(/[ \u3000\u00a0]/g, '');
    if (t.length < 2) return 1;
    let h = 0;
    for (const c of t) {
      const k = c.charCodeAt(0);
      if (k >= 0xac00 && k <= 0xd7a3) h++;
    }
    return h / t.length;
  }
  /* 한글이 적은 줄만 그림 줄로 본다(대사 줄을 그림에 붙이지 않으려고) */
  function aaLike(s) {
    return hangulRatio(s) < 0.25;
  }
  function glue(a, b) {
    return a.endsWith(' ') || b.startsWith(' ') ? a + b : a + ' ' + b;
  }

  /* 한 블록 안에서 i 째 줄 둘레 줄들의 폭(위에서 80% 자리). 둘레 줄이 모자라면 0 */
  function neighbourWidth(widths, i) {
    const near = [];
    for (let j = Math.max(0, i - 10); j < Math.min(widths.length, i + 12); j++) {
      if (j !== i && j !== i + 1 && widths[j] > 24) near.push(widths[j]);
    }
    if (near.length < 4) return 0;
    near.sort((a, b) => a - b);
    return near[Math.min(near.length - 1, Math.floor(near.length * 0.8))];
  }

  /* 한 블록의 조각 잇기. 붙인 폭이 둘레 줄 폭에 맞아떨어질 때만 붙인다 */
  function joinBlock(block, measure, out) {
    if (block.length < 5) {
      out.push(...block);
      return 0;
    }
    const widths = block.map(measure);
    const em = measure('\u3000') / 16 || 1;
    const lead = s => {
      const m = s.match(LEAD_SPACE)[0];
      return m ? measure(m) : 0;
    };
    let joins = 0;
    for (let i = 0; i < block.length; i++) {
      let cur = block[i];
      let curW = widths[i];
      const ref = neighbourWidth(widths, i);
      while (ref >= 300 && i + 1 < block.length && cur.trim() && block[i + 1].trim() && aaLike(cur) && aaLike(block[i + 1])) {
        if (lead(block[i + 1]) > 72 * em || curW >= ref * 0.85) break;
        const glued = glue(cur, block[i + 1]);
        const gluedW = measure(glued);
        const fits = gluedW >= ref * 0.88 && gluedW <= ref * 1.08;
        const fitsWithNext = gluedW < ref * 0.88 && i + 2 < block.length && measure(glue(glued, block[i + 2])) <= ref * 1.08;
        if (!fits && !fitsWithNext) break;
        cur = glued;
        curW = gluedW;
        i++;
        joins++;
      }
      out.push(cur);
    }
    return joins;
  }

  /* 조각 잇기(실험): 줄 정리로도 남은, 왼쪽 끝에서 시작하는 짧은 조각을 윗줄에 붙인다(공백을 남기지 않고 잘린 줄).
   * measure(s) 는 지금 글꼴로 잰 16px 기준 폭. 읽는 사람이 켰을 때만 쓴다 */
  function widthJoin(text, measure) {
    const out = [];
    let joins = 0;
    let block = [];
    for (const line of text.split('\n')) {
      if (line !== '') {
        block.push(line);
        continue;
      }
      joins += joinBlock(block, measure, out);
      block = [];
      out.push('');
    }
    joins += joinBlock(block, measure, out);
    return { text: out.join('\n'), joins };
  }

  const AAText = { hash, normalize, trimBlank, splitEpisodes, softCount, repair, lineCount, blocks, dblRatio, undouble, fix, widthJoin };
  if (typeof module !== 'undefined') module.exports = AAText;
  if (typeof window !== 'undefined') window.AAText = AAText;
})();
