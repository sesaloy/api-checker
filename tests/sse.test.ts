import assert from 'node:assert/strict';
import test from 'node:test';
import { SseParser } from '../src/core/sse';

const encoder = new TextEncoder();

test('解析单个标准 SSE 事件', () => {
  const parser = new SseParser();
  assert.deepEqual(parser.push('data: {"ok":true}\n\n'), [
    { event: undefined, data: '{"ok":true}', id: undefined, retry: undefined },
  ]);
});
test('事件可以跨任意字节块边界', () => {
  const parser = new SseParser();
  assert.deepEqual(parser.push(encoder.encode('event: content_')), []);
  assert.deepEqual(parser.push(encoder.encode('delta\ndata: {"text":"你')), []);
  assert.deepEqual(parser.push(encoder.encode('好"}\n\n')), [
    {
      event: 'content_delta',
      data: '{"text":"你好"}',
      id: undefined,
      retry: undefined,
    },
  ]);
});

test('支持 CRLF、多行 data、注释和元数据', () => {
  const parser = new SseParser();
  const events = parser.push(
    ': heartbeat\r\nevent: message\r\nid: 42\r\nretry: 1200\r\ndata: first\r\ndata: second\r\n\r\n',
  );
  assert.deepEqual(events, [
    {
      event: 'message',
      data: 'first\nsecond',
      id: '42',
      retry: 1200,
    },
  ]);
});

test('一次输入可以返回多个事件', () => {
  const parser = new SseParser();
  assert.deepEqual(parser.push('data: one\n\ndata: two\n\n'), [
    { event: undefined, data: 'one', id: undefined, retry: undefined },
    { event: undefined, data: 'two', id: undefined, retry: undefined },
  ]);
});

test('finish 会派发没有空行结尾的最后事件', () => {
  const parser = new SseParser();
  parser.push('data: [DONE]');
  assert.deepEqual(parser.finish(), [
    { event: undefined, data: '[DONE]', id: undefined, retry: undefined },
  ]);
});
