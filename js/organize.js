/* 정리 모드의 옮기기 · 삭제 — 작품을 폴더로 옮기는 메뉴, 작품 · 화 · 미분류 지우기.
 * 12-25 망령 「미분류 지우거나 분류 옮길랬더니 전혀 제대로 안되는데」: 끌어 옮기기만 있고 지우는 길이 없었다 → 줄마다 단추를 둔다 */
(function () {
  'use strict';
  const { $, esc, toast, armed } = AAUtil;
  const { state } = AAState;
  const LOOSE = AAShelf.LOOSE;
  const NEW_FOLDER = '__new';

  function postsOf(keys) {
    const wanted = new Set(keys);
    return state.posts.filter(p => wanted.has(AAShelf.seriesKey(p)));
  }

  /* 글 여러 편을 서가와 저장소에서 지운다. 읽던 글이 그 안에 있으면 서가 첫 화면으로 */
  async function removePosts(posts) {
    const ids = new Set(posts.map(p => p.id));
    const wasOpen = ids.has(state.current);
    state.posts = state.posts.filter(p => !ids.has(p.id));
    await AAStore.delPosts([...ids]);
    AAState.forget([...ids]);
    AAState.setGone([...ids], true);
    AAList.refresh();
    if (wasOpen) AAReader.close();
  }

  function moveOption(id, name, icon) {
    return `<button data-to="${esc(id)}">${AAIcon.svg(icon)}<span><b>${esc(name)}</b></span></button>`;
  }

  /* 작품 줄의 「옮기기」: 갈 수 있는 폴더를 메뉴로 보여 준다 */
  function openMove(btn) {
    const key = btn.dataset.k;
    const here = AAShelf.folderOf(key);
    const menu = $('#moveMenu');
    const folders = AAShelf.getLayout().folders.filter(f => f !== here);
    let html = `<p class="menu-title">「${esc(AAShelf.seriesName(key))}」 옮길 곳</p>`;
    html += folders.map(f => moveOption(f.id, f.name, 'folder')).join('');
    if (here) html += moveOption(LOOSE, '미분류', 'file');
    html += '<hr>' + moveOption(NEW_FOLDER, '새 폴더를 만들어 옮기기', 'plus');
    menu.innerHTML = html;
    menu.dataset.k = key;
    AAMenu.toggleMenu(menu, btn);
  }

  function onMoveClick(e) {
    const btn = e.target.closest('button[data-to]');
    if (!btn) return;
    const key = $('#moveMenu').dataset.k;
    const fresh = btn.dataset.to === NEW_FOLDER;
    const folderId = fresh ? AAShelf.createFolder().id : btn.dataset.to;
    AAShelf.moveSeries(key, folderId, null);
    AAMenu.closeMenu();
    AAList.openFolder(folderId);
    AAList.refresh();
    const folder = AAShelf.folderById(folderId);
    toast(`「${AAShelf.seriesName(key)}」 → ${folder ? folder.name : '미분류'}`);
    if (fresh) AAList.renameFolderRow(folderId);
  }

  function deleteSeries(btn) {
    const key = btn.dataset.k;
    const posts = postsOf([key]);
    armed(btn, `${posts.length.toLocaleString()}편 삭제?`, async () => {
      const name = AAShelf.seriesName(key);
      AAShelf.removeSeries([key]);
      await removePosts(posts);
      toast(`「${name}」 ${posts.length.toLocaleString()}편을 지웠어요`);
    });
  }

  function deleteEpisode(btn) {
    const p = AAState.find(btn.dataset.p);
    if (!p) return;
    armed(btn, '삭제?', async () => {
      await removePosts([p]);
      toast(`「${AAShelf.shortTitle(p.title)}」 지웠어요`);
    });
  }

  /* 미분류에 든 글을 모두 지운다(안내문 · 목차 파일처럼 딸려 들어온 것 치우기) */
  function deleteLoose(btn) {
    const keys = AAShelf.buildTree().loose.map(s => s.key);
    const posts = postsOf(keys);
    armed(btn, `${posts.length.toLocaleString()}편 삭제?`, async () => {
      AAShelf.removeSeries(keys);
      await removePosts(posts);
      toast(`미분류 ${posts.length.toLocaleString()}편을 지웠어요`);
    });
  }

  window.AAOrganize = { openMove, onMoveClick, deleteSeries, deleteEpisode, deleteLoose };
})();
