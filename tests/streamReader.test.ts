import assert from 'node:assert/strict';
import test from 'node:test';
import { readProviderStream } from '../src/adapters/streamReader';

function createStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

function createClock(values: number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

test('读取 OpenAI 分块流并计算 TTFT 与 Token/s', async () => {
  const body = createStream([
    'data: {"model":"gpt-test","choices":[{"delta":{"content":"A"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"B"}}]}\n\n',
    'data: {"choices":[],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}\n\ndata: [DONE]\n\n',
  ]);
  const response = await readProviderStream(
    'openai',
    body,
    0,
    50,
    createClock([100, 200, 220, 230, 240]),
  );

  assert.equal(response.text, 'AB');
  assert.equal(response.metrics.ttfbMs, 50);
  assert.equal(response.metrics.ttftMs, 100);
  assert.equal(response.metrics.generationMs, 100);
  assert.equal(response.metrics.endToEndTokensPerSecond, 20);
  assert.equal(response.metrics.streamCompleted, true);
  assert.equal(response.metrics.streamEventCount, 4);
});

test('流结束但缺少 DONE 时保留结果并标记不完整', async () => {
  const body = createStream([
    'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n',
  ]);
  const response = await readProviderStream(
    'openai',
    body,
    0,
    30,
    createClock([80, 90, 100]),
  );
  assert.equal(response.text, 'partial');
  assert.equal(response.metrics.streamCompleted, false);
});

test('没有可识别文本时返回明确错误', async () => {
  const body = createStream(['data: [DONE]\n\n']);
  await assert.rejects(
    readProviderStream('openai', body, 0, 20, createClock([30, 40, 50])),
    /没有收到可识别的文本内容/,
  );
});
