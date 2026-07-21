export interface ModelPricing {
  requestedModel: string;
  modelId: string;
  modelName: string;
  provider: string;
  inputPerMillion: number;
  outputPerMillion: number;
  source: 'models.dev';
}

interface CatalogModel {
  id?: string;
  name?: string;
  cost?: { input?: number; output?: number };
}

interface CatalogProvider {
  name?: string;
  models?: Record<string, CatalogModel>;
}

const PRICING_URL = 'https://models.dev/api.json';

function normalizedCandidates(model: string): string[] {
  const raw = model.trim().toLowerCase();
  const withoutProvider = raw.includes('/') ? raw.split('/').at(-1) ?? raw : raw;
  const withoutRelaySuffix = withoutProvider.replace(/-(sol|terra|luna)$/i, '');
  return [...new Set([raw, withoutProvider, withoutRelaySuffix])];
}

export async function lookupModelPricing(
  model: string,
  fetcher: typeof fetch = fetch,
): Promise<ModelPricing | null> {
  const response = await fetcher(PRICING_URL);
  if (!response.ok) throw new Error(`价格目录请求失败：HTTP ${response.status}`);
  const catalog = (await response.json()) as Record<string, CatalogProvider>;
  const candidates = normalizedCandidates(model);

  for (const candidate of candidates) {
    for (const [providerId, provider] of Object.entries(catalog)) {
      for (const [key, entry] of Object.entries(provider.models ?? {})) {
        const ids = [key, entry.id].filter(Boolean).map((value) => value!.toLowerCase());
        if (!ids.includes(candidate)) continue;
        const input = entry.cost?.input;
        const output = entry.cost?.output;
        if (!Number.isFinite(input) || !Number.isFinite(output)) return null;
        return {
          requestedModel: model.trim(),
          modelId: entry.id ?? key,
          modelName: entry.name ?? entry.id ?? key,
          provider: provider.name ?? providerId,
          inputPerMillion: input!,
          outputPerMillion: output!,
          source: 'models.dev',
        };
      }
    }
  }
  return null;
}
