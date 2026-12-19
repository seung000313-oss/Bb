const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const path = require('node:path');
const read = (p) => readFileSync(path.join(__dirname, '..', p), 'utf8');
const html = read('index.html');
const flag = html.match(/<script>\s*(\/\* This flag is platform-only;[\s\S]*?)<\/script>/)[1];
test('detects Android only, including user-agent client hints', () => {
  for (const [userAgent, platform, expected] of [
    ['Mozilla/5.0 (Linux; Android 14) Chrome/132 Mobile', undefined, true],
    ['Mozilla/5.0 Chrome/132', 'Android', true],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', 'iOS', false],
    ['Mozilla/5.0 (Windows NT 10.0)', 'Windows', false],
    ['Mozilla/5.0 (X11; Linux x86_64)', 'Linux', false],
  ]) {
    const dataset = {};
    vm.runInNewContext(flag, { document: { documentElement: { dataset } },
      navigator: { userAgent, userAgentData: platform ? { platform } : undefined } });
    assert.equal(Object.hasOwn(dataset, 'snAndroid'), expected);
  }
});
test('only installed Android defines insets for the game and career overlay', () => {
  const style = html.match(/<style>\s*(\/\* Android system navigation[\s\S]*?)<\/style>/)[1];
  assert.match(style, /@media \(display-mode: standalone\)\s*\{\s*html\[data-sn-android\] \{ --sn-android-nav-bottom: max\(48px, env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(style, /html\[data-sn-android\] #app \{ padding-bottom: var\(--sn-android-nav-bottom\);/);
  for (const path of ['career/ui/app.js', 'tools/build_career_real.py']) {
    assert.match(read(path), /bottom:var\(--sn-android-nav-bottom, 0px\)/);
  }
});
