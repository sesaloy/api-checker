import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ProbeResultCard } from './src/components/ProbeResultCard';
import { ScoreCard } from './src/components/ScoreCard';
import { CacheResultCard } from './src/components/CacheResultCard';
import { RealMultiplierCard } from './src/components/RealMultiplierCard';
import { HistoryPanel } from './src/components/HistoryPanel';
import { MonitoringPanel } from './src/components/MonitoringPanel';
import { SavedEndpointsPanel } from './src/components/SavedEndpointsPanel';
import { StandardAnalysisCard } from './src/components/StandardAnalysisCard';
import {
  DetailedReportSection,
  FinalConclusionSection,
  RiskAssessmentSection,
} from './src/components/FormalReportDetails';
import { runQuickCheckup } from './src/services/checkupService';
import { validateBaseUrl } from './src/core/url';
import {
  ApiProtocol,
  CheckupReport,
  DetectionMode,
} from './src/domain/types';
import { storageService } from './src/storage/storageService';
import {
  EndpointProfile,
  MonitoringPlan,
  ReportHistoryItem,
} from './src/storage/types';
import { runSingleMonitoringPlan } from './src/monitoring/monitoring';
import {
  MonitoringSchedulerState,
  syncMonitoringScheduler,
} from './src/monitoring/scheduler';
import { assessRisk } from './src/core/risk';

const defaultUrls: Record<ApiProtocol, string> = {
  openai: 'https://your-relay.example/v1',
  anthropic: 'https://your-relay.example/v1',
};

interface PopularModel {
  id: string;
  label: string;
  provider: string;
  protocol?: ApiProtocol;
}

const popularModels: PopularModel[] = [
  { id: 'gpt-5.5', label: 'GPT-5.5', provider: 'OpenAI' },
  { id: 'gpt-5.4', label: 'GPT-5.4', provider: 'OpenAI' },
  { id: 'gpt-5.4-mini', label: 'GPT-5.4 Mini', provider: 'OpenAI' },
  { id: 'gpt-5.6', label: 'GPT-5.6', provider: 'OpenAI' },
  { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol', provider: 'OpenAI' },
  { id: 'gpt-5.6-terra', label: 'GPT-5.6 Terra', provider: 'OpenAI' },
  { id: 'gpt-5.6-luna', label: 'GPT-5.6 Luna', provider: 'OpenAI' },
  { id: 'gpt-4.1', label: 'GPT-4.1', provider: 'OpenAI' },
  { id: 'o4-mini', label: 'o4-mini', provider: 'OpenAI' },
  { id: 'claude-opus-4-5', label: 'Claude Opus 4.5', provider: 'Anthropic', protocol: 'anthropic' },
  { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', provider: 'Anthropic', protocol: 'anthropic' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', provider: 'Anthropic', protocol: 'anthropic' },
  { id: 'claude-opus-4-8', label: 'Claude Opus 4.8', provider: 'Anthropic', protocol: 'anthropic' },
  { id: 'claude-sonnet-4-8', label: 'Claude Sonnet 4.8', provider: 'Anthropic', protocol: 'anthropic' },
  { id: 'claude-haiku-4-8', label: 'Claude Haiku 4.8', provider: 'Anthropic', protocol: 'anthropic' },
  { id: 'gemini-3-pro', label: 'Gemini 3 Pro', provider: 'Google' },
  { id: 'gemini-3-flash', label: 'Gemini 3 Flash', provider: 'Google' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', provider: 'Google' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', provider: 'Google' },
  { id: 'grok-4.1', label: 'Grok 4.1', provider: 'xAI' },
  { id: 'mistral-large-latest', label: 'Mistral Large', provider: 'Mistral' },
];

export default function App() {
  const [protocol, setProtocol] = useState<ApiProtocol>('openai');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [modelPickerVisible, setModelPickerVisible] = useState(false);
  const [detectionMode, setDetectionMode] = useState<DetectionMode>('quick');
  const [includeCacheTest, setIncludeCacheTest] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState<CheckupReport | null>(null);
  const [savedEndpoints, setSavedEndpoints] = useState<EndpointProfile[]>([]);
  const [history, setHistory] = useState<ReportHistoryItem[]>([]);
  const [historyDetailReport, setHistoryDetailReport] =
    useState<CheckupReport | null>(null);
  const [selectedEndpointId, setSelectedEndpointId] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [storageMessage, setStorageMessage] = useState('');
  const [monitoringPlan, setMonitoringPlan] = useState<MonitoringPlan | null>(null);
  const [monitoringScheduler, setMonitoringScheduler] =
    useState<MonitoringSchedulerState>({ available: false, registered: false });
  const [monitoringBusy, setMonitoringBusy] = useState(false);
  const [monitoringMessage, setMonitoringMessage] = useState('');
  const [multiplierRunning, setMultiplierRunning] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      await storageService.initialize();
      const endpoints = await storageService.listEndpoints();
      const scheduler = await readMonitoringScheduler();
      if (!active) return;
      setSavedEndpoints(endpoints);
      setMonitoringScheduler(scheduler);
      setStorageReady(true);
    })()
      .catch((storageError) => {
        if (!active) return;
        setError(
          storageError instanceof Error
            ? `存储初始化失败：${storageError.message}`
            : '存储初始化失败',
        );
      });
    return () => {
      active = false;
    };
  }, []);

  const canRun = useMemo(
    () =>
      !running &&
      !monitoringBusy &&
      !multiplierRunning &&
      baseUrl.trim().length > 0 &&
      apiKey.trim().length > 0 &&
      model.trim().length > 0,
    [apiKey, baseUrl, model, monitoringBusy, multiplierRunning, running],
  );

  async function readMonitoringScheduler(): Promise<MonitoringSchedulerState> {
    try {
      return await syncMonitoringScheduler(storageService);
    } catch {
      return { available: false, registered: false };
    }
  }

  function chooseProtocol(nextProtocol: ApiProtocol) {
    setProtocol(nextProtocol);
    setReport(null);
    setError('');
  }

  function suggestedProfileName(): string {
    try {
      return `${model.trim() || '未命名模型'} · ${new URL(baseUrl.trim()).host}`;
    } catch {
      return model.trim() || '未命名端点';
    }
  }

  async function saveCurrentEndpoint(action: 'create' | 'update') {
    const urlError = validateBaseUrl(baseUrl);
    if (urlError || !apiKey.trim() || !model.trim()) {
      setError(urlError ?? (!apiKey.trim() ? '请输入访问密钥' : '请输入模型名称'));
      return;
    }

    try {
      const updating = action === 'update' && selectedEndpointId !== null;
      const saved = await storageService.saveEndpoint({
        id: updating ? selectedEndpointId ?? undefined : undefined,
        name: suggestedProfileName(),
        protocol,
        baseUrl,
        model,
        apiKey,
      });
      setSelectedEndpointId(saved.id);
      setSavedEndpoints(await storageService.listEndpoints());
      setHistory(await storageService.listReports(saved.id, 10));
      setMonitoringPlan(await storageService.getMonitoringPlan(saved.id));
      setMonitoringScheduler(await readMonitoringScheduler());
      setMonitoringMessage('');
      setStorageMessage(
        storageService.mode === 'native-secure'
          ? updating
            ? '当前端点已更新，访问密钥已写入系统安全存储。'
            : '新端点已保存，访问密钥已写入系统安全存储。'
          : '网页预览仅在当前会话保存，刷新后会清除。',
      );
      setError('');
    } catch (storageError) {
      setError(
        storageError instanceof Error ? storageError.message : '保存端点失败',
      );
    }
  }

  async function loadSavedEndpoint(id: string) {
    try {
      const loaded = await storageService.loadEndpoint(id);
      if (!loaded) {
        setError('保存的端点已不存在');
        return;
      }
      setSelectedEndpointId(id);
      setProtocol(loaded.profile.protocol);
      setBaseUrl(loaded.profile.baseUrl);
      setModel(loaded.profile.model);
      setApiKey(loaded.apiKey ?? '');
      setHistory(await storageService.listReports(id, 10));
      setMonitoringPlan(await storageService.getMonitoringPlan(id));
      setMonitoringScheduler(await readMonitoringScheduler());
      setMonitoringMessage('');
      setReport(null);
      setError(loaded.apiKey ? '' : '该端点未找到可用访问密钥，请重新输入并保存。');
      setStorageMessage('已载入保存的端点配置。');
    } catch (storageError) {
      setError(
        storageError instanceof Error ? storageError.message : '载入端点失败',
      );
    }
  }

  async function deleteSavedEndpoint(id: string) {
    if (!(await confirmDeleteEndpoint())) return;
    try {
      await storageService.deleteEndpoint(id);
      setSavedEndpoints(await storageService.listEndpoints());
      setMonitoringScheduler(await readMonitoringScheduler());
      if (selectedEndpointId === id) {
        setSelectedEndpointId(null);
        setHistory([]);
        setMonitoringPlan(null);
        setMonitoringMessage('');
      }
      setStorageMessage('端点及其历史报告已删除。');
    } catch (storageError) {
      setError(
        storageError instanceof Error ? storageError.message : '删除端点失败',
      );
    }
  }

  async function saveMonitoringSettings(
    enabled: boolean,
    intervalMinutes: number,
  ) {
    if (!selectedEndpointId) return;
    setMonitoringBusy(true);
    setMonitoringMessage('');
    try {
      const plan = await storageService.saveMonitoringPlan({
        endpointId: selectedEndpointId,
        enabled,
        intervalMinutes,
      });
      setMonitoringPlan(plan);
      setMonitoringScheduler(await readMonitoringScheduler());
      setMonitoringMessage(enabled ? '自动监测计划已更新。' : '自动监测已停用。');
    } catch (monitoringError) {
      setMonitoringMessage(
        monitoringError instanceof Error ? monitoringError.message : '监测计划保存失败',
      );
    } finally {
      setMonitoringBusy(false);
    }
  }

  async function runMonitoringNow() {
    if (!selectedEndpointId) return;
    const endpointId = selectedEndpointId;
    setMonitoringBusy(true);
    setMonitoringMessage('正在执行 3 请求快速补测…');
    try {
      if (!monitoringPlan) {
        await storageService.saveMonitoringPlan({
          endpointId: selectedEndpointId,
          enabled: false,
          intervalMinutes: 60,
        });
      }
      const success = await runSingleMonitoringPlan(
        storageService,
        endpointId,
        (config) => runQuickCheckup(config, undefined, { mode: 'quick' }),
      );
      const [nextPlan, nextHistory, nextScheduler] = await Promise.all([
        storageService.getMonitoringPlan(endpointId),
        storageService.listReports(endpointId, 10),
        readMonitoringScheduler(),
      ]);
      setMonitoringPlan(nextPlan);
      setHistory(nextHistory);
      setMonitoringScheduler(nextScheduler);
      setMonitoringMessage(
        success ? '补测完成，结果已写入本地历史。' : `补测失败：${nextPlan?.lastError ?? '未知错误'}`,
      );
    } catch (monitoringError) {
      setMonitoringMessage(
        monitoringError instanceof Error ? monitoringError.message : '立即补测失败',
      );
    } finally {
      setMonitoringBusy(false);
    }
  }

  async function startCheckup() {
    const urlError = validateBaseUrl(baseUrl);
    if (urlError) {
      setError(urlError);
      return;
    }
    if (!apiKey.trim()) {
      setError('请输入访问密钥');
      return;
    }
    if (!model.trim()) {
      setError('请输入模型名称');
      return;
    }

    setRunning(true);
    setError('');
    setReport(null);
    setProgress('正在准备动态探针…');

    try {
      const nextReport = await runQuickCheckup(
        {
          protocol,
          baseUrl: baseUrl.trim(),
          apiKey: apiKey.trim(),
          model: model.trim(),
        },
        (completed, total, title) => {
          setProgress(`检测 ${completed}/${total}：${title}`);
        },
        { includeCacheTest, mode: detectionMode },
      );
      setReport(nextReport);
      if (selectedEndpointId) {
        const selectedProfile = savedEndpoints.find(
          (endpoint) => endpoint.id === selectedEndpointId,
        );
        const formMatchesSelected =
          selectedProfile?.protocol === protocol &&
          selectedProfile.baseUrl.trim() === baseUrl.trim() &&
          selectedProfile.model.trim() === model.trim();
        if (!formMatchesSelected) {
          setStorageMessage(
            '检测完成，但当前输入与已载入端点不同。原端点没有被覆盖；请点“另存为新端点”后再次检测，报告才会进入新端点历史。',
          );
          setProgress('');
          return;
        }
        try {
          const updated = await storageService.saveEndpoint({
            id: selectedEndpointId,
            name: suggestedProfileName(),
            protocol,
            baseUrl,
            model,
            apiKey,
          });
          await storageService.saveReport(updated.id, nextReport);
          setSavedEndpoints(await storageService.listEndpoints());
          setHistory(await storageService.listReports(updated.id, 10));
          setStorageMessage('检测报告已写入该端点的本地历史。');
        } catch (storageError) {
          setStorageMessage(
            storageError instanceof Error
              ? `检测完成，但历史保存失败：${storageError.message}`
              : '检测完成，但历史保存失败。',
          );
        }
      }
      setProgress('');
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : '检测任务执行失败',
      );
      setProgress('');
    } finally {
      setRunning(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.hero}>
            <Text style={styles.eyebrow}>中转站 API 体检</Text>
            <Text style={styles.title}>中转站体检</Text>
            <Text style={styles.subtitle}>
              本地检测能力、速度、Token 透明度与潜在降级风险
            </Text>
          </View>

          <View style={styles.panel}>
            <Text style={styles.sectionTitle}>连接设置</Text>
            <Text style={styles.label}>接口协议</Text>
            <View style={styles.segmentedControl}>
              <ProtocolButton
                active={protocol === 'openai'}
                label="OpenAI 兼容"
                onPress={() => chooseProtocol('openai')}
              />
              <ProtocolButton
                active={protocol === 'anthropic'}
                label="Anthropic"
                onPress={() => chooseProtocol('anthropic')}
              />
            </View>

            <Text style={styles.label}>检测模式</Text>
            <View style={styles.segmentedControl}>
              <ProtocolButton
                active={detectionMode === 'quick'}
                label="快速 · 3 请求"
                onPress={() => setDetectionMode('quick')}
              />
              <ProtocolButton
                active={detectionMode === 'standard'}
                label="标准 · 16 请求"
                onPress={() => setDetectionMode('standard')}
              />
            </View>
            <Text style={styles.modeHint}>
              {detectionMode === 'standard'
                ? '标准模式重复同题 3 轮并测试 1/2/4 路并发，用于发现混合路由和并发降级。'
                : '快速模式只做基础能力与流式性能初筛。'}
            </Text>

            <Field
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              label="接口地址"
              onChangeText={setBaseUrl}
              placeholder={defaultUrls[protocol]}
              value={baseUrl}
            />
            <Field
              autoCapitalize="none"
              autoCorrect={false}
              label="访问密钥"
              onChangeText={setApiKey}
              placeholder={protocol === 'openai' ? 'sk-…' : '输入中转站访问密钥'}
              secureTextEntry
              value={apiKey}
            />
            <ModelField
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setModel}
              onOpenPicker={() => setModelPickerVisible(true)}
              placeholder={protocol === 'openai' ? '例如：gpt-5' : '例如：claude-sonnet'}
              value={model}
            />

            <View style={styles.storageActionRow}>
              <Pressable
                disabled={!storageReady}
                onPress={() => void saveCurrentEndpoint('create')}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  !storageReady && styles.primaryButtonDisabled,
                  pressed && storageReady && styles.primaryButtonPressed,
                ]}
              >
                <Text style={styles.secondaryButtonText}>
                  {selectedEndpointId ? '另存为新端点' : '保存新端点'}
                </Text>
              </Pressable>
              {selectedEndpointId ? (
                <Pressable
                  disabled={!storageReady}
                  onPress={() => void saveCurrentEndpoint('update')}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    styles.updateButton,
                    !storageReady && styles.primaryButtonDisabled,
                    pressed && storageReady && styles.primaryButtonPressed,
                  ]}
                >
                  <Text style={styles.secondaryButtonText}>更新当前端点</Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.storageModeText}>
              {storageService.mode === 'native-secure'
                ? `系统安全存储 · 已保存 ${savedEndpoints.length} 个端点`
                : `会话存储 · 已保存 ${savedEndpoints.length} 个端点`}
            </Text>
            {storageMessage ? (
              <Text style={styles.storageMessage}>{storageMessage}</Text>
            ) : null}

            <View style={styles.optionRow}>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>包含缓存专项</Text>
                <Text style={styles.optionText}>
                  额外执行 3 次约 3 万字符长前缀请求，会消耗较多输入 Token。
                </Text>
              </View>
              <Switch
                onValueChange={setIncludeCacheTest}
                thumbColor={includeCacheTest ? '#07110d' : '#7f9087'}
                trackColor={{ false: '#2d3d35', true: '#74f0bd' }}
                value={includeCacheTest}
              />
            </View>

            <View style={styles.privacyNotice}>
              <Text style={styles.privacyTitle}>隐私与密钥安全</Text>
              <Text style={styles.privacyText}>
                访问密钥不会上传到本应用的服务器；手机端只写入系统安全存储，请求由设备直接发送到填写的中转站。中转站本身仍会收到密钥和请求内容，请勿使用包含敏感业务数据的测试内容，不再使用的端点应及时删除。
              </Text>
            </View>

            {Platform.OS === 'web' ? (
              <Text style={styles.webWarning}>
                网页预览可能受中转站跨域限制，手机端不受浏览器跨域约束。
              </Text>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Pressable
              accessibilityRole="button"
              disabled={!canRun}
              onPress={startCheckup}
              style={({ pressed }) => [
                styles.primaryButton,
                !canRun && styles.primaryButtonDisabled,
                pressed && canRun && styles.primaryButtonPressed,
              ]}
            >
              {running ? (
                <ActivityIndicator color="#07110d" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {detectionMode === 'standard' ? '开始标准体检' : '开始快速体检'}
                </Text>
              )}
            </Pressable>
            {progress ? <Text style={styles.progressText}>{progress}</Text> : null}
          </View>

          {report ? (
            <ReportSection report={report} />
          ) : (
            <PendingSection mode={detectionMode} />
          )}

          <RealMultiplierCard
            busy={running || monitoringBusy}
            config={{ protocol, baseUrl, apiKey, model }}
            onRunningChange={setMultiplierRunning}
          />

          <SavedEndpointsPanel
            endpoints={savedEndpoints}
            mode={storageService.mode}
            onDelete={deleteSavedEndpoint}
            onLoad={loadSavedEndpoint}
            selectedId={selectedEndpointId}
          />

          <MonitoringPanel
            busy={monitoringBusy || multiplierRunning || running}
            endpointSelected={selectedEndpointId !== null}
            message={monitoringMessage}
            onEnabledChange={(enabled) =>
              void saveMonitoringSettings(
                enabled,
                monitoringPlan?.intervalMinutes ?? 60,
              )
            }
            onIntervalChange={(intervalMinutes) =>
              void saveMonitoringSettings(
                monitoringPlan?.enabled ?? false,
                intervalMinutes,
              )
            }
            onRunNow={() => void runMonitoringNow()}
            plan={monitoringPlan}
            scheduler={monitoringScheduler}
          />

          <HistoryPanel
            history={history}
            onOpen={(item) => {
              if (item.report) setHistoryDetailReport(item.report);
            }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
      <ModelPickerModal
        onClose={() => setModelPickerVisible(false)}
        onSelect={(nextModel) => {
          setModel(nextModel);
          setError('');
          setModelPickerVisible(false);
        }}
        protocol={protocol}
        visible={modelPickerVisible}
      />
      <HistoryReportModal
        onClose={() => setHistoryDetailReport(null)}
        report={historyDetailReport}
      />
    </SafeAreaView>
  );
}

function HistoryReportModal({
  onClose,
  report,
}: {
  onClose: () => void;
  report: CheckupReport | null;
}) {
  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      visible={report !== null}
    >
      <SafeAreaView style={styles.historyModalSafeArea}>
        <View style={styles.historyModalHeader}>
          <View>
            <Text style={styles.historyModalTitle}>历史报告详情</Text>
            <Text style={styles.historyModalSubtitle}>
              {report ? new Date(report.finishedAt).toLocaleString('zh-CN', { hour12: false }) : ''}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={styles.historyModalClose}
          >
            <Text style={styles.historyModalCloseText}>关闭</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.historyModalContent}>
          {report ? <ReportSection report={report} /> : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

interface FieldProps {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  keyboardType?: 'default' | 'url';
}

function Field({ label, ...inputProps }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#66756e"
        selectionColor="#74f0bd"
        style={styles.input}
        {...inputProps}
      />
    </View>
  );
}

interface ModelFieldProps extends Omit<FieldProps, 'label'> {
  onOpenPicker: () => void;
}

function ModelField({ onOpenPicker, ...inputProps }: ModelFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>模型名称</Text>
      <View style={styles.modelInputRow}>
        <TextInput
          placeholderTextColor="#66756e"
          selectionColor="#74f0bd"
          style={[styles.input, styles.modelInput]}
          {...inputProps}
        />
        <Pressable
          accessibilityRole="button"
          onPress={onOpenPicker}
          style={({ pressed }) => [
            styles.modelPickerButton,
            pressed && styles.primaryButtonPressed,
          ]}
        >
          <Text style={styles.modelPickerButtonText}>选择</Text>
        </Pressable>
      </View>
      <Text style={styles.modelHint}>可手动输入，或从热门模型中选择。</Text>
    </View>
  );
}

function ModelPickerModal({
  onClose,
  onSelect,
  protocol,
  visible,
}: {
  onClose: () => void;
  onSelect: (model: string) => void;
  protocol: ApiProtocol;
  visible: boolean;
}) {
  const models =
    protocol === 'anthropic'
      ? popularModels.filter((item) => item.protocol === 'anthropic')
      : popularModels;

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <Pressable onPress={onClose} style={styles.modelModalBackdrop}>
        <Pressable style={styles.modelModalSheet}>
          <View style={styles.modelModalHeader}>
            <View>
              <Text style={styles.modelModalTitle}>选择热门模型</Text>
              <Text style={styles.modelModalSubtitle}>模型名称必须与中转站实际支持的名称一致</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.modelModalClose}>
              <Text style={styles.modelModalCloseText}>关闭</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.modelList}>
            {models.map((item) => (
              <Pressable
                accessibilityRole="button"
                key={item.id}
                onPress={() => onSelect(item.id)}
                style={({ pressed }) => [
                  styles.modelOption,
                  pressed && styles.primaryButtonPressed,
                ]}
              >
                <View>
                  <Text style={styles.modelOptionLabel}>{item.label}</Text>
                  <Text style={styles.modelOptionId}>{item.id}</Text>
                </View>
                <Text style={styles.modelOptionProvider}>{item.provider}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ProtocolButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.protocolButton, active && styles.protocolButtonActive]}
    >
      <Text
        style={[
          styles.protocolButtonText,
          active && styles.protocolButtonTextActive,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function PendingSection({ mode }: { mode: DetectionMode }) {
  return (
    <View style={styles.pendingPanel}>
      <Text style={styles.pendingTitle}>
        {mode === 'standard' ? '标准体检包含' : '快速体检包含'}
      </Text>
      <Text style={styles.pendingText}>
        {mode === 'standard'
          ? '三轮重复探针 · 1/2/4 路并发 · 混合路由分析'
          : '动态回显 · 算术推理 · JSON 遵循'}
      </Text>
      <Text style={styles.pendingHint}>
        {mode === 'standard'
          ? '标准模式共 16 次基础请求；若开启缓存专项则为 19 次，请先确认 Token 预算。'
          : '快速模式使用流式请求采集首字节时间、首 Token 时间、Token/秒和分块抖动。'}
      </Text>
    </View>
  );
}

function ReportSection({ report }: { report: CheckupReport }) {
  const { scores } = report;
  return (
    <View style={styles.reportSection}>
      <RiskAssessmentSection report={report} />

      <View style={styles.reportHeader}>
        <View>
          <Text style={styles.sectionTitle}>
            {report.mode === 'standard' ? '标准体检报告' : '快速体检报告'}
          </Text>
          <Text style={styles.reportModel}>{report.config.model}</Text>
        </View>
        <RiskBadge report={report} />
      </View>

      <Text style={styles.summary}>{report.summary}</Text>

      <View style={styles.scoreGrid}>
        <ScoreCard label="能力" score={scores.capability} />
        <ScoreCard label="稳定" score={scores.stability} />
        <ScoreCard label="性能" score={scores.performance} />
        <ScoreCard label="Token 透明度" score={scores.tokenTransparency} />
        <ScoreCard label="兼容" score={scores.protocolCompatibility} />
        <ScoreCard label="掺水风险" risk score={scores.dilutionRisk} />
      </View>

      <DetailedReportSection report={report} />

      <StandardAnalysisCard
        concurrency={report.concurrency}
        routing={report.routing}
      />

      {report.cache ? <CacheResultCard result={report.cache} /> : null}

      <Text style={styles.detailTitle}>探针明细</Text>
      {report.results.map((result, index) => (
        <ProbeResultCard
          key={`${result.probe.id}-${result.iteration ?? 1}-${index}`}
          result={result}
        />
      ))}

      <FinalConclusionSection report={report} />

      <Text style={styles.disclaimer}>
        快速检测样本有限，只能用于初筛，不能单独证明后端具体模型身份。
      </Text>
    </View>
  );
}

function RiskBadge({ report }: { report: CheckupReport }) {
  const riskAssessment = assessRisk(report.scores);
  const qualityScore = riskAssessment.qualityScore ?? 0;
  return (
    <View
      style={[
        styles.riskBadge,
        riskAssessment.tone === 'warning' && styles.riskBadgeWarning,
        riskAssessment.tone === 'danger' && styles.riskBadgeHigh,
      ]}
    >
      <Text style={styles.riskBadgeValue}>{qualityScore}</Text>
      <Text style={styles.riskBadgeLabel}>
        {riskAssessment.grade} 级 · {riskAssessment.label}
      </Text>
    </View>
  );
}

function confirmDeleteEndpoint(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(
      typeof globalThis.confirm === 'function'
        ? globalThis.confirm('确定删除这个端点及其全部历史报告吗？')
        : true,
    );
  }

  return new Promise((resolve) => {
    Alert.alert('删除端点', '该端点的访问密钥和历史报告也会一起删除。', [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: '删除', style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: '#07110d' },
  page: {
    paddingBottom: 56,
    backgroundColor: '#07110d',
  },
  hero: {
    paddingHorizontal: 22,
    paddingTop: 48,
    paddingBottom: 28,
  },
  eyebrow: {
    color: '#74f0bd',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2.2,
  },
  title: {
    color: '#f4fff9',
    fontSize: 36,
    fontWeight: '900',
    marginTop: 8,
  },
  subtitle: {
    color: '#9cb0a6',
    fontSize: 15,
    lineHeight: 23,
    marginTop: 8,
    maxWidth: 340,
  },
  panel: {
    backgroundColor: '#101b16',
    borderColor: '#22362d',
    borderRadius: 24,
    borderWidth: 1,
    marginHorizontal: 14,
    padding: 18,
  },
  sectionTitle: {
    color: '#effbf5',
    fontSize: 20,
    fontWeight: '800',
  },
  label: {
    color: '#b8c9c0',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  segmentedControl: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
    marginTop: 10,
  },
  modeHint: { color: '#7f9288', fontSize: 11, lineHeight: 17, marginBottom: 16, marginTop: -8 },
  protocolButton: {
    alignItems: 'center',
    backgroundColor: '#17251e',
    borderColor: '#2c4137',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 12,
  },
  protocolButtonActive: {
    backgroundColor: '#74f0bd',
    borderColor: '#74f0bd',
  },
  protocolButtonText: {
    color: '#adbbb4',
    fontSize: 14,
    fontWeight: '700',
  },
  protocolButtonTextActive: { color: '#07110d' },
  field: { marginBottom: 15 },
  input: {
    backgroundColor: '#0a1410',
    borderColor: '#2b4036',
    borderRadius: 13,
    borderWidth: 1,
    color: '#f2fff8',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
  },
  modelInputRow: { alignItems: 'stretch', flexDirection: 'row', gap: 8 },
  modelInput: { flex: 1 },
  modelPickerButton: {
    alignItems: 'center',
    backgroundColor: '#1a3428',
    borderColor: '#35634e',
    borderRadius: 13,
    borderWidth: 1,
    justifyContent: 'center',
    minWidth: 68,
    paddingHorizontal: 12,
  },
  modelPickerButtonText: { color: '#8ff2c6', fontSize: 13, fontWeight: '800' },
  modelHint: { color: '#71867b', fontSize: 10, marginTop: 6 },
  modelModalBackdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  modelModalSheet: {
    backgroundColor: '#101b16',
    borderColor: '#2a4538',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    maxHeight: '76%',
    padding: 18,
  },
  modelModalHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  modelModalTitle: { color: '#effbf5', fontSize: 18, fontWeight: '900' },
  modelModalSubtitle: { color: '#81958b', fontSize: 10, marginTop: 4 },
  modelModalClose: { paddingHorizontal: 8, paddingVertical: 8 },
  modelModalCloseText: { color: '#8ff2c6', fontSize: 12, fontWeight: '800' },
  modelList: { paddingTop: 14 },
  modelOption: {
    alignItems: 'center',
    backgroundColor: '#0a1410',
    borderColor: '#21382d',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    padding: 12,
  },
  modelOptionLabel: { color: '#eaf8f0', fontSize: 14, fontWeight: '800' },
  modelOptionId: { color: '#71867b', fontSize: 10, marginTop: 4 },
  modelOptionProvider: { color: '#8ff2c6', fontSize: 10, fontWeight: '800', marginLeft: 12 },
  privacyNotice: {
    backgroundColor: '#2a2414',
    borderColor: '#8a6f2e',
    borderRadius: 14,
    borderLeftWidth: 4,
    borderWidth: 1,
    marginTop: 2,
    padding: 13,
  },
  optionRow: {
    alignItems: 'center',
    backgroundColor: '#0d1712',
    borderColor: '#263a30',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    marginBottom: 14,
    padding: 13,
  },
  optionCopy: { flex: 1 },
  optionTitle: { color: '#dcebe4', fontSize: 13, fontWeight: '800' },
  optionText: { color: '#7f9288', fontSize: 11, lineHeight: 17, marginTop: 4 },
  storageActionRow: { alignItems: 'stretch', flexDirection: 'row', gap: 9, marginBottom: 4 },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#1a3428',
    borderColor: '#35634e',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  secondaryButtonText: { color: '#8ff2c6', fontSize: 13, fontWeight: '800' },
  updateButton: { backgroundColor: '#10261b' },
  storageModeText: { color: '#71867b', fontSize: 10, marginBottom: 8, marginTop: 4 },
  storageMessage: { color: '#8fb4a2', fontSize: 11, lineHeight: 17, marginBottom: 12 },
  privacyTitle: { color: '#f1cf77', fontSize: 13, fontWeight: '900' },
  privacyText: { color: '#d8c89c', fontSize: 12, lineHeight: 18, marginTop: 5 },
  webWarning: { color: '#e7c976', fontSize: 12, lineHeight: 18, marginTop: 12 },
  errorText: { color: '#ff8e8e', fontSize: 13, lineHeight: 19, marginTop: 12 },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#74f0bd',
    borderRadius: 14,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 52,
    paddingHorizontal: 20,
  },
  primaryButtonDisabled: { backgroundColor: '#34443c', opacity: 0.7 },
  primaryButtonPressed: { opacity: 0.78 },
  primaryButtonText: { color: '#07110d', fontSize: 16, fontWeight: '900' },
  progressText: { color: '#83f4c4', fontSize: 12, marginTop: 10, textAlign: 'center' },
  pendingPanel: {
    backgroundColor: '#0c1511',
    borderColor: '#1b2c24',
    borderRadius: 20,
    borderWidth: 1,
    marginHorizontal: 14,
    marginTop: 14,
    padding: 18,
  },
  pendingTitle: { color: '#e8f6ef', fontSize: 15, fontWeight: '800' },
  pendingText: { color: '#74f0bd', fontSize: 14, fontWeight: '700', marginTop: 10 },
  pendingHint: { color: '#83978d', fontSize: 12, lineHeight: 19, marginTop: 10 },
  reportSection: {
    backgroundColor: '#0c1511',
    borderColor: '#1b2c24',
    borderRadius: 20,
    borderWidth: 1,
    marginHorizontal: 14,
    marginTop: 14,
    padding: 18,
  },
  reportHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  reportModel: { color: '#8fa399', fontSize: 12, marginTop: 5, maxWidth: 220 },
  riskBadge: {
    alignItems: 'center',
    backgroundColor: '#183326',
    borderRadius: 14,
    minWidth: 70,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  riskBadgeHigh: { backgroundColor: '#45211f' },
  riskBadgeWarning: { backgroundColor: '#423719' },
  riskBadgeValue: { color: '#f3fff9', fontSize: 18, fontWeight: '900' },
  riskBadgeLabel: { color: '#a9beb3', fontSize: 10, marginTop: 2 },
  summary: { color: '#c3d3cb', fontSize: 13, lineHeight: 20, marginTop: 16 },
  scoreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  detailTitle: { color: '#effbf5', fontSize: 16, fontWeight: '800', marginBottom: 10, marginTop: 22 },
  disclaimer: { color: '#71847a', fontSize: 11, lineHeight: 17, marginTop: 14 },
  historyModalSafeArea: { backgroundColor: '#07110d', flex: 1 },
  historyModalHeader: {
    alignItems: 'center',
    borderBottomColor: '#20342a',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  historyModalTitle: { color: '#effbf5', fontSize: 18, fontWeight: '900' },
  historyModalSubtitle: { color: '#7f9288', fontSize: 10, marginTop: 4 },
  historyModalClose: { paddingHorizontal: 10, paddingVertical: 8 },
  historyModalCloseText: { color: '#8ff2c6', fontSize: 12, fontWeight: '800' },
  historyModalContent: { paddingBottom: 40 },
});
