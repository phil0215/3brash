// 1.0.5.31 账户安全内核纯函数回归：手机号/邮箱规范化、身份识别、密码规则、错误脱敏
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const src = fs.readFileSync(path.resolve('assets/studio/js/cloud.js'), 'utf8');
const start = src.indexOf('const PASSWORD_MIN');
const end = src.indexOf('export function cloudAvailable');
assert.ok(start > 0 && end > start, 'pure section found');
const code = src.slice(start, end)
  .replace(/export /g, '')
  .replace(/const OTP_TTL_MS/, 'var OTP_TTL_MS')
  .replace(/const EMAIL_RE/, 'var EMAIL_RE');
const api = new Function(code + '\nreturn { passwordRules, passwordValid, normalizePhone, normalizeEmail, parseIdentifier, isValidPhone, isValidEmail, friendlyError };')();

let pass = 0;
function check(name, fn) {
  fn();
  pass++;
  console.log('PASS', name);
}

check('手机号规范化（+86/空格/短横线）', () => {
  assert.equal(api.normalizePhone('138 0013 8000'), '13800138000');
  assert.equal(api.normalizePhone('+86 138-0013-8000'), '13800138000');
  assert.equal(api.normalizePhone('8613800138000'), '13800138000');
  assert.equal(api.normalizePhone('12345'), '');
});

check('邮箱规范化（去空格与转小写）', () => {
  assert.equal(api.normalizeEmail('  Alice.Example@Gmail.COM '), 'alice.example@gmail.com');
  assert.equal(api.normalizeEmail('a@b'), '');
  assert.equal(api.normalizeEmail('a@b..com'), '');
  assert.equal(api.normalizeEmail('bad @x.com'), '');
});

check('手机/邮箱二选一识别', () => {
  assert.deepEqual(api.parseIdentifier('13800138000'), { kind: 'phone', value: '13800138000' });
  assert.deepEqual(api.parseIdentifier('USER@Example.com'), { kind: 'email', value: 'user@example.com' });
  assert.equal(api.parseIdentifier(''), null);
  assert.equal(api.parseIdentifier('user@'), null);
  assert.equal(api.parseIdentifier('12345678901@x.com') !== null, true);
});

check('密码强规则（大小写+数字必选，符号可选）', () => {
  assert.equal(api.passwordValid('Abcdef1'), true);
  assert.equal(api.passwordValid('Abcdef1!@#'), true);
  assert.equal(api.passwordValid('abcdef1'), false);
  assert.equal(api.passwordValid('ABCDEF1'), false);
  assert.equal(api.passwordValid('Abcdefg'), false);
  assert.equal(api.passwordValid('Ab1'), false);
  assert.equal(api.passwordValid('Abcdef' + '1'.repeat(50)), true);
  assert.equal(api.passwordValid('Abcdef' + '1'.repeat(60)), false);
});

check('认证错误脱敏（英文内部错误不暴露，中文原文保留）', () => {
  assert.equal(api.friendlyError(new Error('Invalid login credentials')), '账号或密码不正确，请重新输入');
  assert.equal(api.friendlyError(new Error('rate limit exceeded')), '操作过于频繁，请稍后再试');
  assert.equal(api.friendlyError(new Error('need-code')), '操作失败，请稍后重试');
  assert.equal(api.friendlyError(new Error('邮箱服务暂未开通')), '邮箱服务暂未开通');
  assert.equal(api.friendlyError(null), '操作失败，请稍后重试');
});

console.log('AUTH TESTS', pass + '/' + pass, 'PASSED');
