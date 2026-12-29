/* 장 나누기(js/chapters.js) 시험 — node test/chapters.test.js [보관본의 00_전체목차.txt] : 목차를 주면 장마다 몇 화가 드는지도 보여 준다 */
const assert = require('assert');
const fs = require('fs');
const C = require('../js/chapters.js');

const WORK = '이게 내 포켓몬 마스터님';
const of = (title, source) => C.split(WORK, { title, source: source || 'a/이게 내 포켓몬 마스터님_0001-0010화.txt' });

assert.strictEqual(of(`${WORK} 그 1(상)`), `${WORK} 1장`);
assert.strictEqual(of(`${WORK} 그 19 Battle VS시로에, 제1장 에필로그`), `${WORK} 1장`);
assert.strictEqual(of(`${WORK} 그 20 제2장 오프닝`), `${WORK} 2장`);
assert.strictEqual(of(`${WORK} 그 118 3장 에필로그`), `${WORK} 3장`);
assert.strictEqual(of(`${WORK} 213 제4장 제2회 의식조사`), `${WORK} 4장`);
assert.strictEqual(of(`${WORK} 344, 345화`), `${WORK} 4장`);
assert.strictEqual(of(`${WORK} 559화`), `${WORK} 5장`);
assert.strictEqual(of(`${WORK} 874화`), `${WORK} 6장`);
assert.strictEqual(of(`${WORK} 1014,1015화`), `${WORK} 8장`);
/* 제목에 화 번호가 없으면 파일 이름으로, 그것도 없으면 통짜 그대로 */
assert.strictEqual(of('번호 없는 글', 'a/이게 내 포켓몬 마스터님_0881-0890화.txt'), `${WORK} 7장`);
assert.strictEqual(of('번호 없는 글', 'a/이게 내 포켓몬 마스터님.txt'), WORK);
assert.strictEqual(C.split('다른 작품', { title: '다른 작품 30화', source: '' }), '다른 작품');
assert.ok(C.nameOf(`${WORK} 5장`).startsWith('5장 '));
assert.strictEqual(C.nameOf('비열몬'), '비열몬 1기');
/* 오타마스: 묶인 화는 첫 화로 정한다 */
const ota = title => C.nameOf(C.split('오타마스', { title, source: 'a/오타마스_0161-0170화.txt' }));
assert.strictEqual(ota('오타마스 165화'), '1학년 1학기');
assert.strictEqual(ota('오타마스 166~167화'), '1학년 여름방학');
assert.strictEqual(ota('오타마스 1154~1156화 【쿠로와 함께】'), '최강 학부 결정전');

/* 옛 배치의 통짜 작품 자리에 장들이 들어가고, 이미 다른 곳에 옮긴 장은 다시 넣지 않는다 */
const wide = C.expand(['가', WORK, '나'], new Set());
assert.deepStrictEqual([wide.length, wide[2], wide.at(-1)], [11, `${WORK} 1장`, '나']);
assert.strictEqual(C.expand([WORK], new Set([`${WORK} 3장`])).includes(`${WORK} 3장`), false);

if (process.argv[2]) {
  const lines = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/);
  const count = {};
  lines.forEach((title, i) => {
    const file = /^파일: (01_본편\/.*)$/.exec(lines[i + 1] || '');
    if (!file) return;
    const name = C.nameOf(C.split(WORK, { title, source: file[1] })) || '못 나눔';
    count[name] = (count[name] || 0) + 1;
  });
  console.log(count);
}
/* 나중에 받은 빠진 화는 제자리에, 수가 없는 에필로그는 마지막 화 뒤에. 범위가 안 겹치면 파일 차례 그대로 */
const eps = (source, ...titles) => titles.map(title => ({ source, title }));
const names = list => C.inOrder('비열몬 2기', list).map(p => p.title.replace('비열몬 2기 ', ''));
const main = eps('비열몬 2기_033-040화.txt', '비열몬 2기 35화', '비열몬 2기 37화', '비열몬 2기 39~40화');
const end = eps('비열몬 2기_101-105화.txt', '비열몬 2기 101화 (1)', '비열몬 2기 101화 (2)', '비열몬 2기 105화');
const late = [...eps('비열몬 2기_036-036화.txt', '비열몬 2기 36화'), ...end, ...eps('비열몬 2기_105-105화.txt', '비열몬 2기 에필로그')];
assert.deepStrictEqual(names([...main, ...late]), ['35화', '36화', '37화', '39~40화', '101화 (1)', '101화 (2)', '105화', '에필로그']);
const plain = [...eps('가_001-002편.txt', '외전 2', '외전 1'), ...eps('가_003-004편.txt', '1화', '2화')];
assert.strictEqual(C.inOrder('가', plain), plain);
console.log('chapters.test ok');
