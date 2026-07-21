import { fetch as expoFetch } from 'expo/fetch';
import { joinApiPath } from '../core/url';
import {
  AdapterResponse,
  EndpointConfig,
  ProbeDefinition,
} from '../domain/types';
import { readProviderStream } from './streamReader';

interface ProviderPayload {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

const REQUEST_TIMEOUT_MS = 60_000;

function now(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}

function buildPayload(
  config: EndpointConfig,
  probe: ProbeDefinition,
): ProviderPayload {
  if (config.protocol === 'anthropic') {
    return {
      url: joinApiPath(config.baseUrl, 'messages'),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: {
        model: config.model,
        max_tokens: probe.maxOutputTokens,
        temperature: 0,
        stream: true,
        messages: [{ role: 'user', content: probe.prompt }],
      },
    };
  }

  return {
    url: joinApiPath(config.baseUrl, 'chat/completions'),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: {
      model: config.model,
      temperature: 0,
      max_tokens: probe.maxOutputTokens,
      stream: true,
      stream_options: { include_usage: true },
      messages: [{ role: 'user', content: probe.prompt }],
    },
  };
}

function buildCachePayload(
  config: EndpointConfig,
  prefix: string,
  expectedReply: string,
): ProviderPayload {
  const userPrompt = `这是缓存专项测试。只回复 ${expectedReply}，不要解释。`;

  if (config.protocol === 'anthropic') {
    return {
      url: joinApiPath(config.baseUrl, 'messages'),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: {
        model: config.model,
        max_tokens: 24,
        temperature: 0,
        stream: true,
        cache_control: { type: 'ephemeral' },
        system: [{ type: 'text', text: prefix }],
        messages: [{ role: 'user', content: userPrompt }],
      },
    };
  }

  return {
    url: joinApiPath(config.baseUrl, 'chat/completions'),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: {
      model: config.model,
      temperature: 0,
      max_tokens: 24,
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        { role: 'system', content: prefix },
        { role: 'user', content: userPrompt },
      ],
    },
  };
}

function buildErrorMessage(status: number, body: string): string {
  const compactBody = body.replace(/\s+/g, ' ').trim().slice(0, 300);
  return compactBody
    ? `HTTP ${status}：${compactBody}`
    : `HTTP ${status}：服务器未返回错误详情`;
}

export async function runProbeRequest(
  config: EndpointConfig,
  probe: ProbeDefinition,
): Promise<AdapterResponse> {
  return executeStreamingRequest(config, buildPayload(config, probe));
}

export async function runCacheProbeRequest(
  config: EndpointConfig,
  prefix: string,
  expectedReply: string,
): Promise<AdapterResponse> {
  return executeStreamingRequest(
    config,
    buildCachePayload(config, prefix, expectedReply),
  );
}

async function executeStreamingRequest(
  config: EndpointConfig,
  payload: ProviderPayload,
): Promise<AdapterResponse> {
  const startedAt = now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await expoFetch(payload.url, {
      method: 'POST',
      headers: payload.headers,
      body: JSON.stringify(payload.body),
      signal: controller.signal,
    });
    const receivedHeadersAt = now();

    if (!response.ok) {
      throw new Error(buildErrorMessage(response.status, await response.text()));
    }
    if (!response.body) {
      throw new Error('服务器没有返回可读取的流式响应体');
    }

    return await readProviderStream(
      config.protocol,
      response.body,
      startedAt,
      receivedHeadersAt,
      now,
    );
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('请求超过 60 秒仍未完成，已自动终止');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
