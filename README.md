# 中转站体检

一款本地优先的移动端中转站 API 体检工具。当前 MVP 支持 OpenAI Compatible 和 Anthropic Messages 的流式快速检测。

## 当前能力

- 用户填写 API Base URL、API Key 和模型名称
- 动态精确回显探针
- 动态算术推理探针
- 严格 JSON 输出探针
- TTFB、TTFT、总耗时与生成耗时采集
- 流式 Token/s、分块间隔、抖动和结束标记检测
- OpenAI / Anthropic usage 字段解析
- OpenAI `[DONE]` 和 Anthropic `message_stop` 完整性检测
- 可选缓存专项：冷请求、相同前缀热请求、改变开头控制组
- 缓存读写 Token、命中率、TTFT 加速率与总耗时加速率
- 原生端 API Key 使用 SecureStore，普通端点信息不包含 Key
- SQLite 保存多个端点和脱敏历史报告，支持新建、另存、更新、删除和快速载入
- 新历史记录可点击查看完整报告详情，升级前的摘要记录继续保留
- 历史趋势比较能力、稳定、性能、风险、TTFT、Token/s 和成功率
- 动态降级告警覆盖单次骤降与最近三次连续恶化
- 快速模式执行 3 次基础请求，标准模式执行 9 次重复探针和 7 次并发请求
- 标准模式检测模型字段变化、同题正确率分裂、TTFT/Token/s 多分布
- 并发 1/2/4 路分析成功率、延迟、吞吐和扩展效率衰减
- 为已保存端点设置 15 分钟、1 小时或 6 小时跨时间自动监测
- 后台监测固定使用 3 请求快速模式，并记录上次尝试、成功、错误和逾期状态
- 支持前台“立即补测”，在后台调度不可用或被系统延迟时主动采样
- Web 预览只使用会话内存，刷新后自动清除配置和 Key
- 基础能力、稳定性、性能、Token 透明度、协议兼容和掺水风险评分
- 综合体检质量按各项得分和风险共同计算，细分为 A+ 至 D- 十二档
- 任一正向核心指标低于 20 分时进入 D 档，正好 20 分时最高为 C-
- 真实倍率计算自动匹配模型公开价格，通过约 1 万输入 Token 与余额差核算实际扣费倍率
- 原生端 API Key 只进入系统安全存储，不写入 SQLite、报告、日志或探针

## 运行

```bash
npm install
npm run web
```

Web 预览可能受到中转站 CORS 限制。Android/iOS 原生环境由设备直接请求中转站，不受浏览器 CORS 约束。

## Android 设备验证

后台监测需要可安装的 Android APK，不能只依赖 Expo Go。正式 APK 会直接进入本地体检界面，不需要 Expo 登录窗口。首次使用 EAS 云构建时才需要登录 Expo 账号：

```bash
npx eas-cli@latest login
npm run build:android:dev
```

安装 APK 后，在项目目录启动开发服务器：

```bash
npm run start:dev
```

连接 USB 设备时可用 `adb devices -l` 确认授权状态。内部预览 APK 可通过 `npm run build:android:preview` 生成；本地可重复生成独立正式 APK：

```bash
npm run build:android:release
```

Windows 本地已具备 JDK 17 与 Android SDK 时，也可以不登录 EAS，直接构建并安装调试 APK：

```bash
npm run build:android:local
npm run install:android:debug
npm run start:dev
```

本地构建脚本优先读取 `JAVA_HOME`、`ANDROID_HOME`，也会查找 `~/tools/microsoft-jdk-17*` 与 `~/tools/android-sdk`。首次原生构建需要下载 Gradle/CMake 依赖，耗时会明显长于后续增量构建。

缓存专项默认关闭。开启后会额外执行 3 次约 3 万字符长前缀请求，可能消耗较多输入 Token；接口不返回缓存字段时只会标记为“无法验证”，不会直接判定没有缓存。

历史记录保存在设备本地 SQLite。新记录包含用于详情查看的完整检测报告，因此会保存探针内容和模型响应；报告、SQLite 和日志均不保存 API Key 或鉴权请求头。动态降级属于统计风险提示，仍需要更多时间段样本复核。

真实倍率检测会实际消耗约 1 万输入 Token。模型价格通过 `models.dev` 汇总的厂商公开价格自动匹配；无法精确匹配公开型号时不会猜测价格，也不会启动倍率检测。检测期间不要同时调用同一中转站，否则余额差会包含其他请求。

后台监测由操作系统择机执行，不是精确定时器。Android 建议间隔最低 15 分钟，iOS 会根据电量、网络和使用习惯决定实际执行时机；用户强制结束应用或开启省电策略时也可能错过任务。界面因此展示实际执行时间和逾期状态，不承诺“下次准点执行”。

## 项目结构

```text
src/
├── adapters/     API 协议适配
├── components/   移动端界面组件
├── core/         探针、评分和报告
├── domain/       领域类型
├── monitoring/   后台计划、到期判断和调度
├── services/     检测编排
└── storage/      SecureStore、SQLite 与 Web 会话存储
```

长期决策、踩坑、验证记录和下一步保存在仓库根目录的 `中转站体检.md`。
