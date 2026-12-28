/* 글 다루기(js/text.js) 시험 — node test/text.test.js */
const assert = require('assert');
const T = require('../js/text.js');

const HEAD = '='.repeat(30);
const two = `${HEAD}\n제1화\n원문: https://example.com/1\n${HEAD}\n\n가나다\n\n${HEAD}\n제2화\n원문: https://example.com/2\n${HEAD}\n라마바\n`;
const eps = T.splitEpisodes(two);
assert.strictEqual(eps.length, 2);
assert.deepStrictEqual([eps[0].title, eps[0].url, eps[0].text], ['제1화', 'https://example.com/1', '가나다']);
assert.strictEqual(eps[1].text, '라마바');
assert.strictEqual(T.splitEpisodes('머리말 없는 글'), null);
/* 주소를 모르는 보관본 */
const noUrl = T.splitEpisodes(`${HEAD}\n비열몬 1화\n원문: 모름\n${HEAD}\n\n가\n\n${HEAD}\n비열몬 13~15화\n원문: 모름\n${HEAD}\n나\n`);
assert.deepStrictEqual(
  noUrl.map(e => [e.title, e.url, e.text]),
  [
    ['비열몬 1화', '', '가'],
    ['비열몬 13~15화', '', '나']
  ]
);

assert.strictEqual(T.normalize('a\r\nb\rc\u200b\ufeff'), 'a\nb\nc');
assert.strictEqual(T.trimBlank('\n \n　\n글 \n\n'), '글 ');
assert.strictEqual(T.lineCount('a\nb\nc'), 3);

/* 반각 공백으로 끝난 줄은 다음 줄과 붙는다. 빈 줄 앞에서는 안 붙는다 */
assert.strictEqual(T.softCount('ab \ncd\nef \n\ngh'), 1);
assert.strictEqual(T.repair('ab \ncd\nef \n\ngh'), 'ab cd\nef \n\ngh');

/* 줄마다 낀 빈 줄 */
assert.strictEqual(T.dblRatio('a\n\nb\n\nc\n\nd'), 0.75);
assert.strictEqual(T.undouble('a\n\nb\n\n\n\nc'), 'a\nb\n\nc');
assert.strictEqual(T.fix('a \n\nb\n\nc', { dbl: true, soft: 1 }), 'a b\nc');

/* 빈 줄이 블록을 가르고, 빈 줄 수는 gap 으로 남는다 */
assert.deepStrictEqual(T.blocks('a\nb\n\n\nc'), [
  { text: 'a\nb', gap: 0 },
  { text: 'c', gap: 2 }
]);

/* 그림별 맞춤의 조각: 머리줄 · 그림(바닥줄까지) · 그 아래 대사. 그림 사이의 글은 그림에 남고, 빈 줄 하나로 떨어진 그림은 같은 묶음이다 */
const rule = '━'.repeat(30);
const page = [
  '2847 ： 이름 ： 2014/05/22(木) 00:17:36.48 ID:a',
  '／￣＼',
  '|　안녕하세요　|',
  '＼＿／',
  rule,
  '【야루오】　그럼 즐겁게 하자',
  '',
  '',
  '／￣＼',
  '',
  '＼＿／'
];
const cut = T.segments(page.join('\n'));
assert.deepStrictEqual(
  cut.map(s => [s.kind, s.lines.length, s.gap]),
  [
    ['head', 1, 0],
    ['art', 4, 0],
    ['talk', 1, 0],
    ['art', 1, 2],
    ['art', 1, 1]
  ]
);
assert.strictEqual(cut[3].grp, cut[4].grp);
assert.notStrictEqual(cut[1].grp, cut[3].grp);
/* 가로줄 사이의 짧은 메모도 글이고, 칸을 맞춘 표는 꺾지 않는다 */
const kinds = lines => T.segments(lines.join('\n')).map(s => s.kind);
assert.deepStrictEqual(kinds([rule, '자진：리아(방+1)@2～3', rule]), ['rule', 'talk', 'rule']);
assert.deepStrictEqual(kinds(['◆Ｔ카운트「２」']), ['talk']);
assert.deepStrictEqual(kinds(['이름　　　　　　기술　　　　　　특성']), ['art']);

/* 조각 잇기: 둘레 줄 폭에 맞아떨어지는 짧은 조각만 붙는다(글자 하나 = 16px 로 잰다) */
const measure = s => s.length * 16;
const wide = '＿'.repeat(30);
const art = [wide, wide, '＿'.repeat(20), '＿'.repeat(9), wide, wide, wide].join('\n');
const joined = T.widthJoin(art, measure);
assert.strictEqual(joined.joins, 1);
assert.strictEqual(joined.text.split('\n').length, 6);
/* 한글 대사 줄은 붙이지 않는다 */
const talk = [wide, wide, '가나다라마바사아자차카타파하가나다라마바', '가나다라마바사아자', wide, wide, wide].join('\n');
assert.strictEqual(T.widthJoin(talk, measure).joins, 0);

assert.strictEqual(T.hash('a'), T.hash('a'));
assert.notStrictEqual(T.hash('a'), T.hash('b'));

/* 「원문:」 없이 주소만 적힌 머리말(포케마스 보관본)도 화를 가른다 */
const bare = `${'='.repeat(72)}\n[포케마스] 그1\nhttps://example.com/1\n${'='.repeat(72)}\n\n본문 하나\n${'='.repeat(72)}\n[포케마스] 그2\nhttps://example.com/2\n${'='.repeat(72)}\n본문 둘\n`;
const bareEps = T.splitEpisodes(bare);
assert.strictEqual(bareEps.length, 2);
assert.strictEqual(bareEps[1].url, 'https://example.com/2');
assert.strictEqual(bareEps[0].text, '본문 하나');
console.log('text.test ok');
