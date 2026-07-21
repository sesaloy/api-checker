import assert from 'node:assert/strict';
import test from 'node:test';
import { createQuickProbes, gradeResponse } from '../src/core/probes';
import { joinApiPath, validateBaseUrl } from '../src/core/url';

test('相同种子生成相同探针', () => {
  assert.deepEqual(createQuickProbes(12345), createQuickProbes(12345));
});
test('不同种子会改变动态探针', () => {
  assert.notDeepEqual(createQuickProbes(1), createQuickProbes(2));
});

test('精确评分允许去除 Markdown 代码块', () => {
  assert.equal(
    gradeResponse('```text\nCHECKUP_OK\n```', {
      kind: 'exact',
      expected: 'CHECKUP_OK',
    }),
    true,
  );
});

test('数字评分拒绝包含多个数字的解释', () => {
  assert.equal(
    gradeResponse('过程有 2 步，答案是 42', { kind: 'number', expected: 42 }),
    false,
  );
});

test('JSON 评分要求字段和值完全匹配', () => {
  assert.equal(
    gradeResponse('{"code":"J1000","value":28}', {
      kind: 'json',
      expected: { code: 'J1000', value: 28 },
    }),
    true,
  );
  assert.equal(
    gradeResponse('{"code":"J1000","value":28,"extra":true}', {
      kind: 'json',
      expected: { code: 'J1000', value: 28 },
    }),
    false,
  );
});

test('API 路径拼接不会产生重复斜杠', () => {
  assert.equal(
    joinApiPath('https://relay.example/v1/', '/chat/completions'),
    'https://relay.example/v1/chat/completions',
  );
});

test('Base URL 必须包含 HTTP 协议', () => {
  assert.equal(validateBaseUrl('relay.example/v1'), 'API 地址格式不正确');
  assert.equal(validateBaseUrl('https://relay.example/v1'), null);
});
