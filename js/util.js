/* 파일마다 다시 만들지 않는 작은 도우미 — 요소 찾기 · HTML 글자 피하기 · 저장(localStorage) · 알림 줄 · 파일 내려받기. 모든 모듈보다 먼저 읽는다 */
(function () {
  'use strict';
  const PREFIX = 'aav:';

  function $(sel) {
    return document.querySelector(sel);
  }

  /* HTML 속성 · 본문에 넣을 글: & < > " 를 피한다 */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  /* 이 브라우저에 남기는 작은 값(설정 · 서가 배치 · 읽은 기록). 저장이 막힌 브라우저에서는 조용히 넘어간다 */
  const LS = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(PREFIX + key);
        return v == null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(value));
      } catch (e) {
        /* 저장 공간이 없으면 이번 값만 잃는다 */
      }
    }
  };

  /* 한글 · 숫자가 섞인 제목을 사람이 읽는 차례로(2화 < 10화) */
  const coll = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

  let toastTimer = 0;
  /* 화면 아래 알림 줄. actLabel 을 주면 단추가 붙고, sticky 면 다음 알림까지 남는다 */
  function toast(msg, actLabel, act, sticky) {
    const box = $('#toast');
    const btn = $('#toastAct');
    $('#toastMsg').textContent = msg;
    btn.hidden = !actLabel;
    if (actLabel) {
      btn.textContent = actLabel;
      btn.onclick = () => {
        box.hidden = true;
        act();
      };
    }
    box.hidden = false;
    clearTimeout(toastTimer);
    if (!sticky) {
      toastTimer = setTimeout(() => {
        box.hidden = true;
      }, 6000);
    }
  }

  /* 글(또는 Blob)을 파일로 내려받기. 큰 파일도 다 받을 만큼 기다렸다가 주소를 거둔다 */
  function download(text, fileName, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  /* 한 번 누르면 「정말요?」 로 바뀌고, 한 번 더 눌러야 실행되는 단추. 몇 초 지나면 원래대로 */
  function armed(btn, askLabel, run) {
    if (btn.classList.contains('armed')) {
      clearTimeout(btn._armTimer);
      btn.classList.remove('armed');
      btn.innerHTML = btn._label;
      run();
      return;
    }
    btn._label = btn.innerHTML;
    btn.classList.add('armed');
    btn.textContent = askLabel;
    btn._armTimer = setTimeout(() => {
      btn.classList.remove('armed');
      btn.innerHTML = btn._label;
    }, 3500);
  }

  window.AAUtil = { $, esc, LS, coll, toast, download, armed };
})();
