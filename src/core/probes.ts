import { ProbeDefinition, ProbeGrader } from '../domain/types';

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
function randomInteger(random: () => number, min: number, max: number): number {
  return Math.floor(random() * (max - min + 1)) + min;
}

export function createQuickProbes(seed: number): ProbeDefinition[] {
  const random = createRandom(seed);
  const marker = `RC_${randomInteger(random, 100000, 999999)}`;
  const left = randomInteger(random, 12, 49);
  const right = randomInteger(random, 6, 24);
  const offset = randomInteger(random, 10, 90);
  const deduction = randomInteger(random, 3, 19);
  const arithmeticAnswer = left * right + offset - deduction;
  const jsonCode = `J${randomInteger(random, 1000, 9999)}`;
  const jsonValue = randomInteger(random, 20, 80);

  return [
    {
      id: `connectivity-${marker}`,
      title: '精确回显',
      category: 'connectivity',
      prompt: `只回复下面的字符串，不要解释、不要使用 Markdown：${marker}`,
      grader: { kind: 'exact', expected: marker },
      maxOutputTokens: 32,
    },
    {
      id: `arithmetic-${seed}`,
      title: '动态算术',
      category: 'reasoning',
      prompt: `计算 (${left} × ${right}) + ${offset} - ${deduction}。只回复最终整数，不要展示过程。`,
      grader: { kind: 'number', expected: arithmeticAnswer },
      maxOutputTokens: 32,
    },
    {
      id: `json-${jsonCode}`,
      title: '结构化输出',
      category: 'instruction_following',
      prompt: `只输出一个合法 JSON 对象，不要代码块和解释。对象必须精确包含 code 和 value 两个字段，其中 code 为 "${jsonCode}"，value 为数字 ${jsonValue}。`,
      grader: {
        kind: 'json',
        expected: { code: jsonCode, value: jsonValue },
      },
      maxOutputTokens: 64,
    },
  ];
}

function stripMarkdownFence(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/^```(?:json|text)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function normalizeExact(value: string): string {
  return stripMarkdownFence(value).replace(/^['"]|['"]$/g, '').trim();
}

export function gradeResponse(text: string, grader: ProbeGrader): boolean {
  const normalized = stripMarkdownFence(text);

  if (grader.kind === 'exact') {
    return normalizeExact(normalized) === grader.expected;
  }

  if (grader.kind === 'number') {
    const matches = normalized.match(/-?\d+(?:\.\d+)?/g);
    if (!matches || matches.length !== 1) {
      return false;
    }
    return Number(matches[0]) === grader.expected;
  }

  try {
    const parsed = JSON.parse(normalized) as Record<string, unknown>;
    const parsedKeys = Object.keys(parsed).sort();
    const expectedKeys = Object.keys(grader.expected).sort();
    if (JSON.stringify(parsedKeys) !== JSON.stringify(expectedKeys)) {
      return false;
    }
    return expectedKeys.every((key) => parsed[key] === grader.expected[key]);
  } catch {
    return false;
  }
}
