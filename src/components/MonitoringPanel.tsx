import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { isMonitoringPlanDue } from '../monitoring/monitoring';
import { MonitoringSchedulerState } from '../monitoring/scheduler';
import { MonitoringPlan } from '../storage/types';

const intervals = [15, 60, 360] as const;

interface MonitoringPanelProps {
  endpointSelected: boolean;
  plan: MonitoringPlan | null;
  scheduler: MonitoringSchedulerState;
  busy: boolean;
  message: string;
  onEnabledChange: (enabled: boolean) => void;
  onIntervalChange: (intervalMinutes: number) => void;
  onRunNow: () => void;
}

export function MonitoringPanel({
  endpointSelected,
  plan,
  scheduler,
  busy,
  message,
  onEnabledChange,
  onIntervalChange,
  onRunNow,
}: MonitoringPanelProps) {
  const intervalMinutes = plan?.intervalMinutes ?? 60;
  const overdue = plan ? isMonitoringPlanDue(plan, new Date()) : false;

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>跨时间自动监测</Text>
          <Text style={styles.subtitle}>后台只运行 3 请求快速模式，不执行缓存专项。</Text>
        </View>
        <Switch
          disabled={!endpointSelected || busy}
          onValueChange={onEnabledChange}
          thumbColor={plan?.enabled ? '#07110d' : '#7f9087'}
          trackColor={{ false: '#2d3d35', true: '#74f0bd' }}
          value={plan?.enabled ?? false}
        />
      </View>

      {!endpointSelected ? (
        <Text style={styles.empty}>请先保存或载入一个端点，再设置自动监测。</Text>
      ) : (
        <>
          <Text style={styles.label}>建议检查间隔</Text>
          <View style={styles.intervalRow}>
            {intervals.map((interval) => (
              <Pressable
                key={interval}
                disabled={busy}
                onPress={() => onIntervalChange(interval)}
                style={({ pressed }) => [
                  styles.intervalButton,
                  intervalMinutes === interval && styles.intervalButtonActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.intervalText,
                    intervalMinutes === interval && styles.intervalTextActive,
                  ]}
                >
                  {formatInterval(interval)}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={[styles.statusCard, overdue && styles.statusCardOverdue]}>
            <Text style={[styles.statusTitle, overdue && styles.statusTitleOverdue]}>
              {overdue ? '计划已逾期，等待系统调度' : plan?.enabled ? '监测计划已启用' : '监测计划未启用'}
            </Text>
            <StatusLine label="上次尝试" value={formatTime(plan?.lastAttemptAt)} />
            <StatusLine label="上次成功" value={formatTime(plan?.lastSuccessAt)} />
            {plan?.lastError ? <Text style={styles.error}>最近错误：{plan.lastError}</Text> : null}
          </View>

          <Text style={styles.schedulerText}>{formatSchedulerState(scheduler)}</Text>
          <Text style={styles.notice}>Android 最短 15 分钟；iOS 与省电策略可能延迟执行，不保证准点。</Text>

          <Pressable
            disabled={busy}
            onPress={onRunNow}
            style={({ pressed }) => [styles.runButton, busy && styles.disabled, pressed && styles.pressed]}
          >
            <Text style={styles.runButtonText}>{busy ? '正在补测…' : '立即补测'}</Text>
          </Pressable>
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </>
      )}
    </View>
  );
}

function StatusLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statusRow}>
      <Text style={styles.statusLabel}>{label}</Text>
      <Text style={styles.statusValue}>{value}</Text>
    </View>
  );
}

function formatInterval(intervalMinutes: number): string {
  if (intervalMinutes < 60) return `${intervalMinutes} 分钟`;
  return `${intervalMinutes / 60} 小时`;
}

function formatTime(value?: string): string {
  if (!value) return '尚未执行';
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return '时间无效';
  return timestamp.toLocaleString('zh-CN', { hour12: false });
}

function formatSchedulerState(state: MonitoringSchedulerState): string {
  if (!state.available) return '当前平台不支持后台调度，可使用“立即补测”。';
  if (!state.registered) return '后台任务尚未注册。';
  return `后台任务已注册，系统建议间隔 ${state.minimumInterval ?? 15} 分钟。`;
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#0c1511',
    borderColor: '#1b2c24',
    borderRadius: 20,
    borderWidth: 1,
    marginHorizontal: 14,
    marginTop: 14,
    padding: 18,
  },
  header: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  headerCopy: { flex: 1 },
  title: { color: '#effbf5', fontSize: 17, fontWeight: '800' },
  subtitle: { color: '#71867b', fontSize: 10, lineHeight: 16, marginTop: 4 },
  empty: { color: '#899c92', fontSize: 12, lineHeight: 19, marginTop: 14 },
  label: { color: '#b8c9c0', fontSize: 12, fontWeight: '700', marginTop: 16 },
  intervalRow: { flexDirection: 'row', gap: 8, marginTop: 9 },
  intervalButton: {
    alignItems: 'center',
    backgroundColor: '#111f19',
    borderColor: '#2a4035',
    borderRadius: 11,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 10,
  },
  intervalButtonActive: { backgroundColor: '#74f0bd', borderColor: '#74f0bd' },
  intervalText: { color: '#a8bab1', fontSize: 11, fontWeight: '800' },
  intervalTextActive: { color: '#07110d' },
  statusCard: { backgroundColor: '#111f19', borderColor: '#2a4035', borderRadius: 13, borderWidth: 1, marginTop: 14, padding: 12 },
  statusCardOverdue: { backgroundColor: '#281f16', borderColor: '#654b2b' },
  statusTitle: { color: '#8de8bd', fontSize: 12, fontWeight: '900', marginBottom: 7 },
  statusTitleOverdue: { color: '#edc27b' },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
  statusLabel: { color: '#71867b', fontSize: 10 },
  statusValue: { color: '#c1d2c9', fontSize: 10, textAlign: 'right' },
  error: { color: '#ef9b90', fontSize: 10, lineHeight: 15, marginTop: 8 },
  schedulerText: { color: '#9eb1a7', fontSize: 11, lineHeight: 17, marginTop: 12 },
  notice: { color: '#6f8178', fontSize: 10, lineHeight: 16, marginTop: 4 },
  runButton: { alignItems: 'center', backgroundColor: '#1a3428', borderColor: '#35634e', borderRadius: 12, borderWidth: 1, marginTop: 13, minHeight: 44, justifyContent: 'center' },
  runButtonText: { color: '#8ff2c6', fontSize: 13, fontWeight: '800' },
  message: { color: '#8fb4a2', fontSize: 11, lineHeight: 17, marginTop: 9 },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.78 },
});
