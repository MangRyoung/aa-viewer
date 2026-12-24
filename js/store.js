/* 서가 저장(IndexedDB) — 목록(meta)과 본문(text)을 따로 둬서 1,000편이 넘어도 목록이 가볍다. 글은 이 브라우저 안에만 남는다 */
(function () {
  'use strict';
  const DB_NAME = 'aa-viewer';
  const DB_VERSION = 1;
  const TEXT_CACHE_MAX = 8;

  let dbPromise = null;
  /* 저장이 막힌 브라우저(사생활 보호 창 등)에서는 창을 닫을 때까지만 메모리에 둔다 */
  let dbOK = true;
  const memText = new Map();
  const textCache = new Map();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('text')) d.createObjectStore('text', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('fonts')) d.createObjectStore('fonts', { keyPath: 'name' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('blocked'));
    });
    return dbPromise;
  }

  /* 한 거래 안에서 fn(tx) 을 돌리고, fn 이 돌려준 요청의 결과를 준다 */
  async function run(stores, mode, fn) {
    const d = await openDB();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(stores, mode);
      const out = fn(tx);
      tx.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  /* 저장된 목록 전부. 저장을 못 쓰는 브라우저면 null */
  async function loadAll() {
    try {
      return await run(['meta'], 'readonly', tx => tx.objectStore('meta').getAll());
    } catch (e) {
      dbOK = false;
      return null;
    }
  }

  /* [{meta, text}] 를 한 번에 넣는다. 저장 공간이 모자라면 false */
  async function putBatch(list) {
    if (!dbOK) {
      list.forEach(p => memText.set(p.meta.id, p.text));
      return true;
    }
    try {
      await run(['meta', 'text'], 'readwrite', tx => {
        const meta = tx.objectStore('meta');
        const text = tx.objectStore('text');
        for (const p of list) {
          meta.put(p.meta);
          text.put({ id: p.meta.id, text: p.text });
        }
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  /* 묶음에서 온 글은 눌러 담은 채로 둔다(폰의 저장 공간을 아낀다). [{meta, gz}] */
  async function putPacked(list) {
    if (!dbOK) {
      for (const p of list) memText.set(p.meta.id, await AAPack.gunzip(p.gz));
      return true;
    }
    try {
      await run(['meta', 'text'], 'readwrite', tx => {
        for (const p of list) {
          tx.objectStore('meta').put(p.meta);
          tx.objectStore('text').put({ id: p.meta.id, gz: p.gz });
        }
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  /* 목록만 넣는다(깃허브 보관함의 글 — 본문은 펼칠 때 받는다) */
  async function putMetas(metas) {
    if (!dbOK || !metas.length) return;
    try {
      await run(['meta'], 'readwrite', tx => metas.forEach(meta => tx.objectStore('meta').put(meta)));
    } catch (e) {
      /* 못 남기면 다음에 열 때 다시 받는다 */
    }
  }

  /* 본문만 넣는다. [{id, gz}] → 저장 공간이 모자라면 false */
  async function putBodies(list) {
    if (!dbOK) {
      for (const p of list) memText.set(p.id, await AAPack.gunzip(p.gz));
      return true;
    }
    try {
      await run(['text'], 'readwrite', tx => list.forEach(p => tx.objectStore('text').put(p)));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* 본문이 이 기기에 있는 글의 id */
  async function bodyIds() {
    if (!dbOK) return new Set(memText.keys());
    return new Set(await run(['text'], 'readonly', tx => tx.objectStore('text').getAllKeys()));
  }

  function readRecord(id) {
    return run(['text'], 'readonly', tx => tx.objectStore('text').get(id));
  }

  /* 눌러 담아 둔 본문 그대로. 풀린 채로 저장된 글이면 null */
  async function readPacked(id) {
    if (!dbOK) return null;
    const rec = await readRecord(id);
    return (rec && rec.gz) || null;
  }

  async function readText(id) {
    if (memText.has(id)) return memText.get(id);
    if (!dbOK) return '';
    try {
      const rec = await readRecord(id);
      if (rec && rec.gz) return await AAPack.gunzip(rec.gz);
      return rec ? rec.text : '';
    } catch (e) {
      return '';
    }
  }

  /* 본문 하나(이 기기에 없으면 깃허브 보관함에서 받는다). 방금 본 몇 편은 기억해 둔다(이전 · 다음으로 오갈 때) */
  async function getText(id) {
    if (textCache.has(id)) return textCache.get(id);
    let text = await readText(id);
    if (!text && (await AARemote.fetchFor(id))) text = await readText(id);
    if (!text) return '';
    textCache.set(id, text);
    if (textCache.size > TEXT_CACHE_MAX) textCache.delete(textCache.keys().next().value);
    return text;
  }

  async function delPost(id) {
    memText.delete(id);
    textCache.delete(id);
    if (!dbOK) return;
    try {
      await run(['meta', 'text'], 'readwrite', tx => {
        tx.objectStore('meta').delete(id);
        tx.objectStore('text').delete(id);
      });
    } catch (e) {
      /* 지우지 못한 글은 다음에 열 때 다시 보인다 */
    }
  }

  /* 여러 편을 한 번에 지운다(작품 통째로 지울 때 한 편씩 지우면 느리다) */
  async function delPosts(ids) {
    ids.forEach(id => {
      memText.delete(id);
      textCache.delete(id);
    });
    if (!dbOK) return;
    try {
      await run(['meta', 'text'], 'readwrite', tx => {
        ids.forEach(id => {
          tx.objectStore('meta').delete(id);
          tx.objectStore('text').delete(id);
        });
      });
    } catch (e) {
      /* 지우지 못한 글은 다음에 열 때 다시 보인다 */
    }
  }

  async function clearPosts() {
    memText.clear();
    textCache.clear();
    if (!dbOK) return;
    try {
      await run(['meta', 'text'], 'readwrite', tx => {
        tx.objectStore('meta').clear();
        tx.objectStore('text').clear();
      });
    } catch (e) {
      /* 위와 같다 */
    }
  }

  async function getFont() {
    try {
      return await run(['fonts'], 'readonly', tx => tx.objectStore('fonts').get('user'));
    } catch (e) {
      return null;
    }
  }

  async function putFont(rec) {
    try {
      await run(['fonts'], 'readwrite', tx => tx.objectStore('fonts').put(rec));
    } catch (e) {
      /* 못 남기면 이번 창에서만 쓴다 */
    }
  }

  /* 자리가 모자랄 때 브라우저가 서가를 저절로 비우지 않게 부탁한다(안 들어주는 브라우저도 있다) */
  async function keepForGood() {
    try {
      await navigator.storage.persist();
    } catch (e) {
      /* 못 부탁해도 읽는 데는 지장 없다 */
    }
  }

  /* 브라우저가 이 사이트에 쓰고 있는 저장 용량(MB). 모르면 null */
  async function usageMB() {
    try {
      const e = await navigator.storage.estimate();
      return Math.round(e.usage / 1048576);
    } catch (e) {
      return null;
    }
  }

  window.AAStore = {
    loadAll,
    putBatch,
    putPacked,
    readPacked,
    putMetas,
    putBodies,
    bodyIds,
    keepForGood,
    getText,
    readText,
    delPost,
    delPosts,
    clearPosts,
    getFont,
    putFont,
    usageMB,
    isPersistent: () => dbOK
  };
})();
