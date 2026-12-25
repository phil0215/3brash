// 三把刷 · 注册密码规则单元测试
// 规则：大小写字母 + 数字必选，符号可选，长度 6–64；仅用于注册，不施加到登录。
import assert from 'node:assert/strict';
import fs from 'node:fs';

const cloud = fs.readFileSync(new URL('../assets/studio/js/cloud.js', import.meta.url), 'utf8');
const m = cloud.match(/const PASSWORD_MIN = (\d+);[\s\S]*?export function passwordRules\(pwd\) \{([\s\S]*?)\n\}/);
assert.ok(m, 'passwordRules 未找到');
const MIN = Number(m[1]);
const body = m[2].replace(/export function passwordValid[\s\S]*$/, '');
const passwordRules = new Function('PASSWORD_MIN', 'PASSWORD_MAX', 'return function passwordRules(pwd) {' + body + '\n}')(MIN, 64);
const passwordValid = (pwd) => passwordRules(pwd).every((r) => !r.required || r.ok);

const cases = [
  ['', false, {}],
  ['abc123', false, { lower: true, digit: true }],
  ['ABC123', false, { upper: true, digit: true }],
  ['Abcdef', false, { upper: true, lower: true, len: true }],
  ['abcdef', false, { lower: true, len: true }],
  ['ABCDEF', false, { upper: true, len: true }],
  ['123456', false, { digit: true, len: true }],
  ['Abc123', true, { len: true, upper: true, lower: true, digit: true, symbol: false }],
  ['Abc123!', true, { len: true, upper: true, lower: true, digit: true, symbol: true }],
  ['A1b', false, { upper: true, lower: true, digit: true }],
  ['A' + 'a1' + 'x'.repeat(62), false, { upper: true, lower: true, digit: true, len: false }],
];
for (const [pwd, valid, expect] of cases) {
  assert.equal(passwordValid(pwd), valid, 'valid: ' + pwd);
  const got = Object.fromEntries(passwordRules(pwd).map((r) => [r.key, r.ok]));
  for (const [k, v] of Object.entries(expect)) assert.equal(got[k], v, pwd + ' / ' + k);
}
assert.equal(passwordRules('')[4].required, false, '符号必须可选');
assert.equal(passwordRules('').filter((r) => r.required).length, 4, '必选项应为 长度+大写+小写+数字');
console.log('注册密码规则回归：11 组用例 + 必选/可选结构全绿');
