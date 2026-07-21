export function validateBaseUrl(value: string): string | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return '请输入接口地址';
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'API 地址必须以 http:// 或 https:// 开头';
    }
  } catch {
    return 'API 地址格式不正确';
  }

  return null;
}

export function joinApiPath(baseUrl: string, path: string): string {
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  const normalizedPath = path.replace(/^\/+/, '');
  return `${normalizedBase}/${normalizedPath}`;
}
