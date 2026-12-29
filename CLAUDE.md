# CLAUDE.md — AA 열람기 저장소 (MangRyoung/aa-viewer)

- 사용자에게는 한국어로 답한다. 화면 글도 한국어(영어는 코드 · 파일 이름만).
- 원본은 이 저장소다. 2026-12-25 망령 「이제 권한 있으니까 알아서 푸쉬해」 → 고친 것은 Claude 가 `main` 에 직접 push 한다. 끝나면 알짜 작업 노트에 남긴다.
- 2026-12-25 망령 「옛날에 만든 AA 열람기 싹 개선해서 새로 만들자. 아티팩트 말고 우리쪽 깃헙으로」 → 아티팩트 한 장짜리를 여기로 옮기며 파일을 나눴다.
- 2026-12-25 망령 「UI들 전체적으로 투박한데 기능 / 조작 / UI 모두 개선」 → 옛 화면을 옮긴 1차 판을 버리고 화면을 다시 짰다: 서가 첫 화면(카드) · 읽기 화면의 붙어 다니는 도구 줄 · 화 끝의 다음 글 카드 · 더 보기 메뉴 · 폰 아래 줄. 단추를 한 줄에 늘어놓던 옛 모양으로 되돌리지 않는다.

## 무엇을 하는 도구인가
- TXT 보관본(「====== / 제목 / 원문: 주소 / ======」 머리말로 화가 갈린 파일. 포케마스 보관본처럼 「원문:」 없이 주소만 있는 것, 비열몬처럼 「원문: 모름」 인 것도 같다)이나 저장한 게시물 HTML 을 불러와, AA 를 한 줄도 꺾지 않고 보여 준다.
- **글은 이 브라우저(IndexedDB)와, 암호로 잠근 채 망령 님의 저장소 `aa-library` 에만 둔다. 잠그지 않은 글은 어느 저장소 · 공유 DB 에도 올리지 않는다**(남의 작품이다). 시험 글은 `test/ui/h.js` 가 지어낸다.
- 2026-12-25 망령 「이 쪽 자체에 보관시킬 순 없어?」 「깃허브에 저장시키면 되잖아」 「웹툴 서버면 Supa 용량적인 문제가 있을거 아냐」 → 깃허브 보관함(`js/remote.js`): PC 에서 「보관 폴더에 쓰기」 → Push, 다른 기기는 암호로 연결. 12-25 망령 「열쇠까진 좀 과하다」 → 깃허브 토큰을 안 쓰려고 저장소는 공개, 파일은 모두 AES-GCM 으로 잠근다(`lock` · `unlock`). 목록의 글(`meta.pack`)은 펼칠 때 본문을 받는다(`AAStore.getText`). 지운 글은 `aav:gone` 에 적어 다시 안 꽂는다.
- 2026-12-28 망령 「로그인 해서 본 작품이나 이어읽기 기록 … 공유 연동 되게」 → `js/sync.js`. 공유 DB 에는 글의 열쇠(해시)와 기록만 간다. 제목 · 본문은 보내지 않는다. 읽던 자리(`aav:pos`)는 폰과 PC 가 같은 줄에서 열리게 px 가 아니라 비율 `{s, at}` 로 적는다(숫자만 있는 것은 옛 px 기록).
- 글꼴은 저장소에 들어 있다: `fonts/Saitamaar-Regular.woff2`(OFL · MS PGothic 과 글자 폭이 같다). 한글은 구글 글꼴의 나눔고딕코딩(한 자 = 16px, 굴림과 같다). 그래서 폰과 PC 의 배치가 같다. 옛 아티팩트의 「PC 에서 잰 글자 폭 표 + canvas 로 한 글자씩 그리기」 는 없앴다(12-25: 그 표 4,452자 가운데 4,442자가 내장 글꼴과 같은 폭).
- 깃허브 없이 옮길 때는 파일로: 「서가 통째로 묶기」(`.aapack` · 글까지)와 「백업」(배치 · 읽은 기록 · 설정만). 묶음에서 온 글은 `text` 저장소에 `gz` 로 눌러 담겨 있으니 본문은 늘 `AAStore.readText` 로 읽는다.

## 파일
| 파일 | 하는 일 |
|---|---|
| `js/csp.js` | 숨겨 넣은 스크립트 막기 — 우리 사이트의 js 파일만 돈다(맨 먼저 읽는다) |
| `js/util.js` `AAUtil` | 요소 찾기 · HTML 글자 피하기 · localStorage · 알림 줄 · 내려받기 · 두 번 눌러야 되는 단추 |
| `js/icons.js` `AAIcon` | 선 아이콘 표 `PATHS`(`<i data-icon="이름">` 자리를 채운다) |
| `js/menu.js` `AAMenu` | 뜨는 메뉴와 가운데 창 열고 닫기(폰에서는 아래에서 올라온다) |
| `js/home.js` `AAHome` | 서가 첫 화면 — 이어 읽기 · 폴더별 작품 카드 · 빈 서가 안내 |
| `js/text.js` `AAText` | 화 나누기 · 줄 정리 · 블록 나누기 · 조각 잇기(화면을 안 써서 node 로 시험) |
| `js/chapters.js` `AAChapters` | 긴 작품을 이야기의 장으로 나누는 표 `WORKS`(장이 시작하는 화 · 장 제목 — 오레마스는 본문의 장, 오타마스는 작품 안 달력)와 판정 · 다르게 보여 줄 작품 이름 `RENAMED`. 12-25 망령 「내용적으로 나눠둬」 |
| `js/state.js` `AAState` | 설정 · 글 목록 · 화별 기록(읽음 · 읽던 자리 · 줄 정리 켬/끔) |
| `js/store.js` `AAStore` | IndexedDB(목록 `meta` · 본문 `text` · 내 폰트 `fonts`) |
| `js/import.js` `AAImport` | 파일 · 붙여넣기 → 제목 · 본문 · 출처 |
| `js/shelf.js` `AAShelf` | 폴더 → 시리즈 → 화, 새 시리즈를 꽂는 규칙 표 `RULES`(규칙마다 폴더를 한 번만 만들어 준다 — 배치의 `known`) |
| `js/view.js` `AAView` | 글꼴 표 `FONTS` · `HANGUL`, 본문 그리기와 폭 맞춤 |
| `js/pinch.js` `AAPinch` | 두 손가락 확대 — 본문만(`AAView.setZoom`). 브라우저 확대는 꺼 둔다 |
| `js/pack.js` `AAPack` | 서가 묶음 `.aapack` 만들고 읽기(글 · 배치 · 읽은 기록을 기기 사이에 옮긴다) |
| `js/remote.js` `AARemote` | 깃허브 보관함 — 저장소 폴더에 쓰기 · 연결 · 목록 맞추기 · 본문 받기 |
| `js/sync.js` `AASync` | 기기끼리 이어 읽기 — 웹툴 계정(`om_login`)으로 읽음 · 읽던 자리 · 마지막에 읽던 글을 맞춘다. DB 쪽 짝은 `supabase/aav_sync.sql`(표 `aav_rec` · 함수 `aav_sync`) |
| `js/search.js` `AASearch` | 본문 검색 |
| `js/list.js` `AAList` · `js/drag.js` `AADrag` | 왼쪽 목록 · 정리 모드 · 끌어 옮기기 |
| `js/organize.js` `AAOrganize` | 정리 모드의 옮기기 메뉴 · 작품 / 화 / 미분류 삭제 |
| `js/reader.js` `AAReader` | 글 열기 · 줄 정리 · 이전/다음 · 읽음 |
| `js/settings.js` `AASettings` · `js/library.js` `AALibrary` · `js/app.js` | 설정 창과 백업 · 서가에 넣고 빼기 · 시작과 단추 잇기 |
| `sw.js` | 한 번 연 뒤에는 인터넷 없이도 열림(열람기 파일은 새것 먼저, 글꼴은 받아 둔 것) |

## 코드 지침 (다른 도구 저장소와 같은 약속)
1. **한 줄에 한 문장.** 들여쓰기 2칸 · 작은따옴표 · 줄 너비 150(`.prettierrc.json`). `npx prettier@3.8.1 --check .` 가 통과해야 한다(판 번호 고정 — 다른 저장소와 같이 올린다).
2. **함수는 한 가지 일만.** 화면 두 장(100줄쯤)을 넘기면 이름 붙은 작은 함수로 나눈다.
3. **같은 일을 하는 코드는 한 벌만.** 작은 도우미는 `js/util.js` 에. 글을 읽어 판정하는 것은 표 하나 + 판정 함수 하나로(`shelf.js` 의 `RULES`, `app.js` 의 `GLOBAL_KEYS` · `READ_KEYS` · `MORE` · `OPENERS`, `list.js` 의 `ACTIONS`).
4. **죽은 코드를 남기지 않는다.** `npx eslint@9 js sw.js` 의 「never used」 · 「not defined」 가 새로 생기면 안 된다. 새 파일을 만들면 `eslint.config.js` 의 `OURS` 에 이름을 더하고, `sw.js` 의 `SHELL`(미리 받아 둘 파일)과 `index.html` 에도 넣는다.
5. **결정 주석은 함수(또는 표) 위에** 한두 줄. 지우지 않는다.
6. **기능 고치기와 정리를 한 커밋에 섞지 않는다.**
7. **태그 속 처리기(`onclick=` · `onerror=` …)와 줄 안 `<script>` 를 쓰지 않는다**(12-29 망령 「제작물들 보안조치를 전체적으로 검토하자고」). `js/csp.js` 가 막아서 돌지 않는다 — `data-…` 를 달고 js 에서 addEventListener 로 듣는다. 바깥 주소의 js 를 새로 부르면 `js/csp.js` 의 `FROM` 에 더한다. CSP 를 `index.html` 에 `<meta>` 로 바로 적지 않는다(js 를 미리 못 받아 첫 화면이 몇 배 느려진다).

## push 전 점검 (차례대로)
1. 바뀐 js 마다 `node --check`
2. `npx prettier@3.8.1 --check .` · `npx eslint@9 js sw.js`
3. `node test/text.test.js` → `text.test ok` · `node test/chapters.test.js` → `chapters.test ok`
4. `node test/ui/read.js` · `node test/ui/read.js m`(모바일) · `node test/ui/pack.js`(서가 묶음) · `node test/ui/remote.js`(깃허브 보관함) · `node test/ui/sync.js`(기기끼리 이어 읽기) · `node test/ui/phone.js`(폰 너비 · 두 손가락 확대) — 모두 `errors []`. 그림은 `test/ui/shots/` 에 떨어진다(저장소에는 안 넣는다).
5. `sh tools/bump.sh` 로 판 번호를 올린다(`index.html` 의 `?v=` · meta · `version.json`).
6. push → 라이브(mangryoung.github.io/aa-viewer)에서 데스크톱 · 모바일 둘 다 확인(콘솔 오류 없음 · 고친 화면을 실제로 열어 봄).

## 조심할 것
- 저장소에 png · jpg 같은 그림 파일을 넣지 않는다. 12-25: push 권한이 없어 망령 님 PC 폴더로 넘길 때, 파일 다리가 그림에 꼬리표를 덧붙여 git 이 「바뀜」 으로 본다. svg 파일도 마찬가지다. 그래서 앱 아이콘은 파일 없이 `index.html` · `manifest.webmanifest` 안에 data 주소로 적혀 있다(둘을 같이 고친다).
- AA 본문(`.aa`)의 css 는 자간 · 커닝 · 합자 · 문장부호 좁히기를 모두 끈 것이다. 한 줄이라도 빼면 칸이 밀린다.
- 저장 값의 열쇠(`aav:settings` · `layout` · `read` · `pos` …)와 IndexedDB 이름(`aa-viewer`)을 바꾸면 읽는 사람의 서가가 사라진다. 모양을 바꿀 때는 옛 값을 읽어 옮기는 코드를 같이 넣는다.
- 2026-12-29 망령 「기본적으로 안맞아서 확대해둔거」 → 폰의 기본은 「그림별」(`phoneFit`, PC 의 `fitMode` 와 따로 저장). 같은 날 망령 「딱 이정도 사이즈가 좋아」 → 그림도 글도 같은 배율(`PHONE_SCALE` 0.555)로 두고, 그래도 넘치는 그림만 더 줄이고 넘치는 대사 · 설명글(`AAText.segments` 의 `talk`)은 화면에서 꺾는다. 글만 크게 하지 않는다. AA 줄은 여전히 꺾지 않는다. 화에서 가장 넓은 줄은 대개 설명글 한 줄이라, 화 전체를 거기에 맞추면 그림까지 작아진다.
- 줄 정리 · 조각 잇기는 「보여 줄 때만」 고친다. 저장된 본문은 파일 그대로다.
- 2026-12-29 망령 「디코 인증으로 바꿔서 관리하지?」 → 설정 창의 디스코드 로그인은 웹툴의 `js/dcauth.js`(`OM_DC`) 한 벌을 불러 쓴다. 고칠 것은 웹툴에서.
