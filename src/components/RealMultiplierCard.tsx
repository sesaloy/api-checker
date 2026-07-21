import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { lookupModelPricing, ModelPricing } from '../core/modelPricing';
import { EndpointConfig } from '../domain/types';
import { runProbeRequest } from '../adapters/apiClient';
import {
  MULTIPLIER_TARGET_INPUT_TOKENS,
  MultiplierProbeResult,
  runRealMultiplierProbe,
} from '../services/multiplierService';

function numberValue(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function money(value: number): string {
  return value >= 0.01 ? value.toFixed(4) : value.toFixed(6);
}

async function confirmConsumption(pricing: ModelPricing): Promise<boolean> {
  const estimate = pricing.inputPerMillion * (MULTIPLIER_TARGET_INPUT_TOKENS / 1_000_000);
  const message = `将分批消耗约 1 万输入 Token。按 ${pricing.modelName} 的目录价格估算，官方输入成本约 $${money(estimate)}；中转站可能按更高倍率扣费。是否继续？`;
  if (Platform.OS === 'web') {
    return typeof globalThis.confirm === 'function' ? globalThis.confirm(message) : true;
  }
  return new Promise((resolve) => {
    Alert.alert('确认检测真实倍率', message, [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: '接受并检测', onPress: () => resolve(true) },
    ]);
  });
}

export function RealMultiplierCard({
  busy,
  config,
  onRunningChange,
}: {
  busy: boolean;
  config: EndpointConfig;
  onRunningChange: (running: boolean) => void;
}) {
  const [balanceBefore, setBalanceBefore] = useState('');
  const [balanceAfter, setBalanceAfter] = useState('');
  const [quotaPerCny, setQuotaPerCny] = useState('');
  const [pricing, setPricing] = useState<ModelPricing | null>(null);
  const [pricingState, setPricingState] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [probeResult, setProbeResult] = useState<MultiplierProbeResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setPricing(null);
    setProbeResult(null);
    setBalanceAfter('');
    if (!config.model.trim()) {
      setPricingState('idle');
      return () => { active = false; };
    }
    setPricingState('loading');
    void lookupModelPricing(config.model)
      .then((nextPricing) => {
        if (!active) return;
        setPricing(nextPricing);
        setPricingState(nextPricing ? 'ready' : 'missing');
      })
      .catch(() => {
        if (active) setPricingState('error');
      });
    return () => { active = false; };
  }, [config.model]);

  const calculation = useMemo(() => {
    const before = numberValue(balanceBefore);
    const after = numberValue(balanceAfter);
    const exchange = numberValue(quotaPerCny);
    if (!pricing || !probeResult || before === undefined || after === undefined || exchange === undefined) return null;
    const debit = before - after;
    const expected =
      (probeResult.inputTokens * pricing.inputPerMillion +
        probeResult.outputTokens * pricing.outputPerMillion) /
      1_000_000;
    if (debit <= 0 || expected <= 0 || exchange <= 0) return null;
    const multiplier = debit / expected;
    return { debit, expected, multiplier, effectiveQuota: exchange / multiplier };
  }, [balanceAfter, balanceBefore, pricing, probeResult, quotaPerCny]);

  const ready =
    pricing !== null &&
    numberValue(balanceBefore) !== undefined &&
    (numberValue(quotaPerCny) ?? 0) > 0 &&
    config.baseUrl.trim() !== '' &&
    config.apiKey.trim() !== '' &&
    config.model.trim() !== '';

  async function start() {
    if (!pricing || !ready || !(await confirmConsumption(pricing))) return;
    setRunning(true);
    onRunningChange(true);
    setError('');
    setProbeResult(null);
    setBalanceAfter('');
    setProgress('准备发送约 1 万输入 Token…');
    try {
      const result = await runRealMultiplierProbe(
        config,
        (tokens, target, requests) => {
          setProgress(`已完成 ${Math.min(100, Math.round(tokens / target * 100))}% · ${requests} 次请求 · ${tokens} 输入 Token`);
        },
        runProbeRequest,
      );
      setProbeResult(result);
      setProgress(`校准完成：${result.inputTokens} 输入 Token。请填写检测后的当前余额。`);
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : '真实倍率检测失败');
      setProgress('');
    } finally {
      setRunning(false);
      onRunningChange(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>真实倍率计算</Text>
      <Text style={styles.subtitle}>通过约 1 万真实输入 Token 和站内余额变化核算实际扣费倍率。</Text>

      <View style={styles.priceBox}>
        <Text style={styles.priceLabel}>自动匹配价格</Text>
        {pricingState === 'loading' ? <Text style={styles.priceText}>正在查询模型价格…</Text> : null}
        {pricing ? (
          <Text style={styles.priceText}>
            {pricing.modelName} · 输入 ${pricing.inputPerMillion}/百万 Token · 输出 ${pricing.outputPerMillion}/百万 Token
          </Text>
        ) : null}
        {pricingState === 'missing' ? <Text style={styles.warning}>该模型不是价格目录中的公开型号，无法自动计算真实倍率。</Text> : null}
        {pricingState === 'error' ? <Text style={styles.warning}>联网价格目录暂时不可用，请稍后重试。</Text> : null}
        <Text style={styles.source}>价格自动取自 models.dev 汇总的厂商公开价格，不要求手工填写。</Text>
      </View>

      <View style={styles.grid}>
        <MultiplierField label="检测前当前余额" onChangeText={setBalanceBefore} placeholder="站内美元额度" value={balanceBefore} />
        <MultiplierField label="1 元可兑换额度" onChangeText={setQuotaPerCny} placeholder="例如 5 或 10" value={quotaPerCny} />
        {probeResult ? (
          <MultiplierField label="检测后当前余额" onChangeText={setBalanceAfter} placeholder="再次查看站内余额" value={balanceAfter} />
        ) : null}
      </View>

      <Pressable
        disabled={!ready || busy || running}
        onPress={() => void start()}
        style={({ pressed }) => [styles.button, (!ready || busy || running) && styles.buttonDisabled, pressed && styles.buttonPressed]}
      >
        {running ? <ActivityIndicator color="#07110d" /> : <Text style={styles.buttonText}>检测真实倍率</Text>}
      </Pressable>
      {progress ? <Text style={styles.progress}>{progress}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {calculation ? (
        <View style={[styles.result, calculation.multiplier > 2 && styles.resultDanger]}>
          <Text style={styles.resultLabel}>真实扣费倍率</Text>
          <Text style={styles.resultValue}>{calculation.multiplier.toFixed(2)}x</Text>
          <Text style={styles.resultMeta}>实扣 ${money(calculation.debit)} · 官方理论费用 ${money(calculation.expected)}</Text>
          <Text style={styles.effective}>每 1 元实际约等于 ${calculation.effectiveQuota.toFixed(2)} 官方原价额度</Text>
        </View>
      ) : null}
      <Text style={styles.caveat}>检测期间不要同时调用该中转站，否则余额差会包含其他请求。余额小数位越少，测量误差越大。</Text>
    </View>
  );
}

function MultiplierField({ label, onChangeText, placeholder, value }: { label: string; onChangeText: (value: string) => void; placeholder: string; value: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput keyboardType="decimal-pad" onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#65786e" style={styles.input} value={value} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#0c1511', borderColor: '#1b2c24', borderRadius: 8, borderWidth: 1, marginHorizontal: 14, marginTop: 14, padding: 18 },
  title: { color: '#effbf5', fontSize: 17, fontWeight: '900' },
  subtitle: { color: '#82968c', fontSize: 11, lineHeight: 17, marginTop: 5 },
  priceBox: { backgroundColor: '#101d17', borderColor: '#294438', borderRadius: 8, borderWidth: 1, marginTop: 13, padding: 11 },
  priceLabel: { color: '#8ff2c6', fontSize: 10, fontWeight: '900' },
  priceText: { color: '#d6e6de', fontSize: 11, lineHeight: 17, marginTop: 5 },
  source: { color: '#75887e', fontSize: 9, lineHeight: 14, marginTop: 5 },
  warning: { color: '#e7c976', fontSize: 10, lineHeight: 16, marginTop: 5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 13 },
  field: { flexBasis: '47%', flexGrow: 1, minWidth: 135 },
  fieldLabel: { color: '#aebfb6', fontSize: 10, marginBottom: 5 },
  input: { backgroundColor: '#09130f', borderColor: '#2a4035', borderRadius: 8, borderWidth: 1, color: '#effbf5', fontSize: 12, minHeight: 42, paddingHorizontal: 10, paddingVertical: 9 },
  button: { alignItems: 'center', backgroundColor: '#74f0bd', borderRadius: 8, justifyContent: 'center', marginTop: 13, minHeight: 46 },
  buttonDisabled: { backgroundColor: '#34443c', opacity: 0.7 },
  buttonPressed: { opacity: 0.78 },
  buttonText: { color: '#07110d', fontSize: 13, fontWeight: '900' },
  progress: { color: '#83f4c4', fontSize: 10, lineHeight: 16, marginTop: 9 },
  error: { color: '#ed978e', fontSize: 10, lineHeight: 16, marginTop: 9 },
  result: { backgroundColor: '#10261b', borderColor: '#2d6249', borderRadius: 8, borderWidth: 1, marginTop: 13, padding: 12 },
  resultDanger: { backgroundColor: '#281b19', borderColor: '#66382f' },
  resultLabel: { color: '#9db0a6', fontSize: 10, fontWeight: '800' },
  resultValue: { color: '#f0fff7', fontSize: 25, fontWeight: '900', marginTop: 3 },
  resultMeta: { color: '#a9bdb3', fontSize: 10, lineHeight: 16, marginTop: 5 },
  effective: { color: '#e6f6ee', fontSize: 11, fontWeight: '800', lineHeight: 17, marginTop: 6 },
  caveat: { color: '#8d8068', fontSize: 10, lineHeight: 16, marginTop: 11 },
});
