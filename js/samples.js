/* 처음 연 사람에게 보여 주는 예시 글 두 편(직접 쓴 것). 글을 하나라도 불러오면 사라진다 */
(function () {
  'use strict';

  const ALIGN_TEST = `글꼴이 제대로 잡혔는지 확인하는 글이에요.
아래 두 줄의 오른쪽 세로선이 위아래로 딱 맞으면
AA 용 글꼴(MS PGothic 과 같은 폭, 16px)로 보이고 있는 거예요.

|　　　　　|　← 전각 공백 5개
|           |　← 반각 공백 11개

|가나다라마|　← 한글 5자
|─────|　← 가로선 5개

어긋나 보이면 오른쪽 위 「설정」 에서 AA 글꼴을 「내장 글꼴」 로 바꿔 보세요.`;

  const WELCOME = `　　　　　　　　　　　 ）　 ）
　　　　　　　　　　 （　 （
　　　　　　　　　 ＿＿＿＿＿＿＿
　　　　　　　　　|　　　　　　　|ヽ
　　　　　　　　　|　　ＡＡ　　　|　 )
　　　　　　　　　|　　　　　　　|ノ
　　　　　　　　　 ＼＿＿＿＿＿／
　　　　　　　 ￣￣￣￣￣￣￣￣￣￣￣

　　TXT 보관본 폴더를 통째로 이 창에 끌어다 놓으면
　　화별로 나눠서, 한 줄도 꺾이지 않게 보여 줘요.

　　· 폭이 넓은 AA 는 「폭 맞춤」 이 화면에 맞게 줄여 줘요.
　　· ← → 키로 다음 화를 넘겨요.
　　· 끝까지 읽은 화는 목록에 ✓ 가 붙어요.`;

  function sample(n, title, text) {
    const meta = { id: 'sample-' + n, sample: true, addedAt: n, order: '\u0000예시' + n, source: '예시', title };
    meta.lines = AAText.lineCount(text);
    meta.soft = 0;
    meta.dbl = 0;
    return { meta, text };
  }

  window.AASamples = [sample(1, '예시 · 글꼴 정렬 확인', ALIGN_TEST), sample(2, '예시 · 처음 오셨나요', WELCOME)];
})();
