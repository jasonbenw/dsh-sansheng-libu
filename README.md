# 三省六部框架

面向项目经理的 DeepSeek Harness（DSH）多智能体项目治理与 PMP 看板：中书省拟制、门下省独立审议、尚书省统筹、六部执行，以本地项目台账、交付证据和审计记录连接启动、规划、审议、执行、验收与归档。

## 功能

- 项目章程、范围与不做事项、里程碑、责任人及验收标准管理。
- 工作包派单、任务状态流转、依赖与逾期提示、交付物回奏和项目经理验收。
- **临朝议事语音输入**：浏览器 Web Speech API 实时识别（主通道）+ MediaRecorder 录音频（兜底）；识别结果实时填入输入框，录音状态有明确视觉提示。
- **临朝议事附件上传**：📎 按钮或拖拽上传，附件随消息留档，支持下载与删除。
- **交付物附件**：任务卡「登记新交付物」支持多附件上传，交付物列表显示附件芯片与下载入口，支持删除已上传附件；附件类型覆盖 document/plan/report/code/test/meeting/file/image/audio。
- **对话历史**：临朝议事支持会话列表查看、历史加载、会话删除；同一项目内自动续接会话，模型可感知前文。
- **快速模式加速**：「快速模式关闭思考」开关（默认开启）关闭模型推理并优先使用低延迟 Flash 模型，响应从分钟级降到秒级；可单独关闭。
- **PMI 知识库**：17 个知识条目文件（十大知识领域 8、五大过程组 5、门禁 1、模板 2、公式 1），每个文件内含若干可检索小节，支持关键词检索、分类筛选、原文展开；另提供 `sansheng_pmi_search` 模型工具。
- 内置 `pmp-charter`、`pmp-wbs`、`pmp-schedule`、`pmp-cost`、`pmp-quality`、`pmp-risk`、`voice-input` 七个中文技能。
- 各省部可独立配置模型、角色提示词、预设与技能；门下省只提交准奏/封驳建议，不代替项目经理决策。
- 风险、变更、预算与实际成本、项目健康度及操作审计集中呈现。

### 本机模型（Bionic）

「本地模型」在本插件里专指**本机 Bionic**（LM Studio 兼容服务，`127.0.0.1:1235`，provider=`bionic`）：

- 完全在本机推理，项目内容不离开本机，也不消耗云端额度。
- 所有省部默认指向 `bionic / google/gemma-4-12b`（当前本机唯一安装的 LLM）；插件加载时会把「未配置」或仍指向旧云端通道（`deepseek-account`、`our-free-model`）的角色迁到本机。
- 「官员配置」页提供「⚡ 全部用本机模型（先探测）」：先实测哪些模型真能推理，再统一切换。
- 新增/删除本机模型后，只需同步两处：`src/domain.js` 的 `DEFAULT_LOCAL_MODEL` 与 `LOCAL_MODEL_FALLBACKS`，以及宿主 profile（`~/.dsh/profiles/desktop/cordis.patch.yml`）里 bionic 段的 `models` 列表。

#### 为什么需要「探测」

宿主 agent 路由会给每次请求附加系统提示、工具 schema 和 pi-ai 默认模板，实测在 Bionic 上产生约 **15K token 的 prefill**；本机 8K~16K 上下文的模型会被这个 prefill 直接拖死，表现为长时间无输出。

因此插件对本机通道做两件事：

1. **直连探测**（`src/local-direct-probe.js`）：绕开宿主路由，用最小请求直接问本机服务，几秒内就能判断模型是否可用。
2. **直连对话**（`src/local-direct-chat.js`）：快速模式在本机通道上直接请求，不带工具 schema。

本机模型的实测表现（`google/gemma-4-12b`，本机 Apple Silicon）：

| 场景 | 耗时 | 说明 |
|------|------|------|
| 直连探测（say hi, 16 tokens） | **约 5 秒** | 关闭工具能力后立即返回 |
| 中文答复（768 tokens） | **约 190 秒** | 推理模型先把 token 花在思考上，正文才轮到 |

关键约束与对应处理：

- gemma 是 **tool-use 训练模型**，不显式关闭工具能力时会自行编造 tool calls 并长时间空转 → 探测与对话都显式传 `tools: []` + `tool_choice: 'none'`。
- 推理模型在 Bicity 1.2.0 下**无法在 HTTP 层关闭推理**（接口不认 `reasoning_effort`，加载实例也没有 reasoning 开关）→ 只能给足输出预算，并用 `pickConclusion()` 从思考末尾提取结论作为兜底。
- 输出速度约 **0.25 秒/token**，且思考会吃掉大部分预算 → 本机对话输出上限设为 768、超时 240 秒。
- Bionic `parallel: 1`，请求会串行排队；客户端超时后服务端仍在跑 → 本机通道上的探测、对话、派单共用串行闸门（`src/local-gate.js`），且**仅在失败时才冷却**，避免拖慢下一次提问。
- 本机不可用或超时时，**自动回落到云端通道**，回复会标注「本机不可用，已回落云端」。

### 优化本机模型（重要）

Bionic 默认按 `autoFitMinContextLength`（本机实测 120K）给模型分配极大上下文，导致引擎按 32K 预留内存，触发 `Prefill throttled ... usage 7.48GB` 并把 `parallel` 压到 1，请求反复驱逐重试、互相排队。

插件提供「⚡ 优化本机模型」按钮（`src/local-model-config.js`），会调用 Bionic 的 `/api/v1/models/load` 以 **8192 上下文**重新加载模型。实测效果：

| 指标 | 优化前 | 优化后 |
|------|--------|--------|
| 上下文 | 32768 | **8192** |
| 并行度 | 1 | **4** |
| 直连探测 | 70 秒以上（超时） | **约 2 秒** |
| 中文答复 | 160 秒以上 | **约 60 秒** |

> 结论：本机模型适合**离线、可接受分钟级延迟**的场景。若需要秒级响应，建议在 Bionic 里加载一个 3B~7B 的**纯文本、非推理**模型，或让快速模式走云端通道。

### 云端通道

- `our-free-model`：宿主已配置的免费通道，数据会离开本机。
- `deepseek-account`：使用 DeepSeek 账号额度与计费。
- 留空 provider/model 时跟随宿主默认路由。

### 快速模式

「快速模式关闭思考」默认开启，会为推理模型设置关闭档位（Bionic 用 `off`，云端用 `disabled`）。可在「官员配置」中关闭。

## 使用流程

1. 在 DSH 中启用本插件，从侧边栏进入“三省六部框架”。
2. 在角色设置中为各省部选择 provider、模型和技能，核对职责提示词及并发数。
3. 新建项目，填写商业目标、范围、不做事项、验收标准、起止日期、里程碑和项目责任人。
4. 查看 PMP 门禁结果；补齐缺失项后由中书省完善计划，门下省独立审议，项目经理决定准奏或封驳。
5. 准奏后按 WBS 登记工作包并派单。执行者提交结果说明和至少一项交付物，才能进入“待核”；项目经理验收后任务才能“已成”。
6. 持续登记真实进度、成本、质量证据、风险与变更；收尾时保留验收结论和经验教讓。

派单会新建 DSH 会话并消耗所选模型的费用或用量。技能提供管理方法，不会自动证明测试通过、成本发生或成果已验收。

## API

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/sansheng-api/state` | 台账、阶段、状态、角色、PMI 速查卡 |
| GET | `/sansheng-api/models` | 宿主可用模型枚举 |
| GET | `/sansheng-api/skills` | 宿主技能枚举 |
| POST | `/sansheng-api/upload` | multipart 附件上传（kind / refId / file） |
| GET | `/sansheng-api/attachment/list` | 按 kind + refId 列举附件 |
| GET | `/sansheng-api/attachment/download` | 下载附件（path 参数） |
| POST | `/sansheng-api/voice/transcribe` | multipart 音频转写 |
| POST | `/sansheng-api/pmi/search` | PMI 知识检索（query / category / limit） |
| POST | `/sansheng-api/pmi/get` | 读取单条知识原文（id） |
| GET | `/sansheng-api/models/probe` | 实测本机模型可用性（?force=1 跳过缓存） |
| GET | `/sansheng-api/models/local-config` | 查看本机模型的上下文与并行度 |
| POST | `/sansheng-api/models/optimize` | 以目标上下文重新加载本机模型（释放内存压力、提升并行度） |
| POST | `/sansheng-api/models/probe-and-apply` | 实测本机模型并把所有省部切到可用模型 |
| POST | `/sansheng-api/chat/send` | 发送议事消息（可续接 chatId，带 files） |
| POST | `/sansheng-api/chat/history` | 读取单个会话完整消息 |
| POST | `/sansheng-api/chat/list` | 列出会话列表（可按项目过滤） |
| POST | `/sansheng-api/chat/delete` | 删除会话 |
| POST | `/sansheng-api/attachment/delete` | 删除附件文件 |
| POST | `/sansheng-api/task/deliverable/remove-file` | 移除交付物附件 |

附件实际文件存放在 `~/.dsh/sansheng-liubu-attachments/<kind>/<refId>/`，与台账分离。

## 兼容性

| DSH 版本 | 状态 |
|---|---|
| `0.2.2-rc.5` | ✅ 已实测安装并跑通完整流程 |
| `0.2.3-alpha.3` | ✅ 已按官方升级指南逐项核对并修复（见下） |

`engines.dsh` 声明为 `>=0.2.2-rc.5`。DSH 用 `semver.satisfies(version, range, { includePrerelease: true })` 判定，因此该范围覆盖 `0.2.2-rc.5` 及其后的全部版本，同时**不会**意外匹配更早的 `0.2.2-alpha.2`。

> 升级到 DSH 0.2.3 时需要改动的点已在本版本处理：
> DSH 0.2.3 起 WebServer 路由默认要求认证，插件的 `/sansheng-api`
> 已显式声明 `auth: 'anonymous'`（该接口只服务同机页面）。

## 本机实测记录（2026-11-21）

已在本机 Desktop profile 安装并实测：

- 宿主半边加载成功（插件管理显示 applied），`/sansheng-api` 路由可用。
- 模型下拉可枚举到 `our-free-model`（28 个免费模型）与 `deepseek-account`（2 个）。
- 六个 `pmp-*` 技能已注册到宿主技能表，模型调用时可加载。
- 完整流程实测：建项目 → PMP 门禁校验 → 补计划 → 准奏 → 登记工作包 → 未准奏不准派单 → 派单后真实创建 Agent 会话（`sansheng-task-xxxx-bingbu`）→ 交付物登记 → 回奏 → 项目经理验收。
- 强制约束实测有效：封驳必须写理由；无交付物与结果说明无法提交回奏；已完成任务不可直接回退；未知字段直接拒绝。
- 台账写入 `~/.dsh/sansheng-liubu.json`（JSON，含项目、任务、角色配置、审计）。

演示项目数据保留在 `~/.dsh/sansheng-liubu.json` 中（标题以「演示·」开头），可在界面内删除。

## 开发与验证

```bash
npm run check   # 语法检查
npm test        # 领域模型 / 附件 / 知识库 / 前端渲染测试
```

测试覆盖：PMP 门禁、任务状态机、本地模型默认与迁移、台账持久化、multipart 中文文件名、附件读写与路径穿越防护、知识库检索、前端 React 真实渲染（19 项界面断言）。

安装：在 DSH 的 **Plugins** 页面点击 **Add plugin**，填入本插件的 npm 包名 `dsh-sansheng-libu`；
或从源码目录安装 —— `plugin_manager` `install_bundle`，目标指向本插件目录。

## 模型配置

- **本地 provider**：可选择当前 DSH 宿主已配置且可用的本地模型提供方；模型标识、服务地址和可用性以宿主配置为准，本插件不自带模型运行时。
- **`our-free-model`**：可选择该 provider 下宿主已授权的模型，沿用其凭据、额度和计费规则；插件不代替用户登录或创建凭据。
- 留空 provider/model 时使用宿主默认路由。不同角色可采用不同模型；调用前确认模型能力、上下文窗口、费用与数据边界。

## 数据与隐私

项目、任务、角色配置和审计台账保存在本机：

```text
~/.dsh/sansheng-liubu.json            # 台账（schema 3）
~/.dsh/sansheng-liubu-attachments/    # 附件实际文件
```

数据由插件串行写入并保留版本号。停用插件后不再提供面板、接口与派单，原台账保留。该文件含项目资料和模型配置，应按本机敏感数据保护；模型推理内容会发送给所选 provider，不要提交无权共享的凭据或保密信息。

## PMP 门禁与审批边界

开工前门禁至少检查：章程与商业目标、范围与不做事项、可验证的验收标准、起止日期与里程碑、项目责任人。通过自动检查仅表示字段齐备，不等于商业可行性、质量或风险已经获批。

- **门下省**：检查完整性、可行性和风险，列阻断项，给出准奏建议或封驳理由，不替中书省补作业。
- **项目经理/有权审批人**：决定章程、计划、准奏、变更与最终验收；智能体不能代签。
- **执行角色**：依据已批准基准工作，提交可追溯的结果和证据，不自行扩范围或宣布验收通过。
- **变更控制**：目标、范围、进度、成本、质量或风险基准变化须登记原因和影响，经授权人批准后升版；保留旧基准与审计链，不回写历史掩盖偏差。

## 来源与许可

本实现参考以下项目的组织概念和工程思路，代码、技能与文档为原创融合实现：

- [cft0808/edict](https://github.com/cft0808/edict)：三省六部多智能体协作理念，MIT License。
- [marsken88/dsh-studio](https://github.com/marsken88/dsh-studio)：DSH 工作空间与看板集成思路，Apache License 2.0。

署名与再分发注意事项见 [NOTICE.md](NOTICE.md)。