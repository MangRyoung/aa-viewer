/* 안 쓰는 이름 · 덮어쓰는 선언 · 선언 없이 쓰는 이름 찾기 — npx eslint@9 js sw.js (코드 지침은 CLAUDE.md).
 * 파일끼리 주고받는 AA… 이름과 브라우저 이름은 여기 적는다. 새 파일을 만들면 그 이름도 더한다 */
const names = s => Object.fromEntries(s.split(' ').map(n => [n, 'readonly']));
const OURS = names('AAUtil AAIcon AAMenu AAOrganize AAPack AARemote AASync AAHome AAText AAChapters AAState AAStore AAImport AASamples AAShelf AAView AAPinch AASearch AAList AADrag AAReader AASettings AALibrary OM_DC');
const WEB = names(
  'Blob Buffer CSS crypto File btoa CompressionStream DecompressionStream Response TextEncoder __dirname require process DOMParser FontFace Intl ResizeObserver TextDecoder URL caches cancelAnimationFrame clearTimeout console document fetch getComputedStyle indexedDB localStorage location module navigator requestAnimationFrame self setTimeout window'
);
module.exports = [
  { ignores: ['test/ui/shots/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: Object.assign({}, OURS, WEB) },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', vars: 'local' }],
      'no-redeclare': 'warn',
      'no-dupe-keys': 'warn',
      'no-func-assign': 'warn',
      'no-unreachable': 'warn'
    }
  }
];
