# 持久数据契约

## Gemini 绘图诊断细分、结束原因白名单与返回文字保存 #150（2026-12-25）

`DrawingDiagnostic`（`src/drawing/types.ts`）扩展允许的 `category` 枚举（新增 `"safety-blocked"`、`"generation-interrupted"`、`"no-image"`，保留既有 8 类）及可选白名单字段 `reasonCode?: DrawingDiagnosticReasonCode`（覆盖 Gemini `promptFeedback.blockReason` 输入拦截枚举、`candidates[0].finishReason` 安全／异常中断／`NO_IMAGE` 枚举，以及 `TEXT_ONLY_RESPONSE`、`EMPTY_CANDIDATES`、`EMPTY_CONTENT`）。同时 `DrawingTask` 与 `DrawingResult` 新增可选非思考模型返回文字 `responseText?: string`（仅采集 HTTP 200 且 `finishReason` 为 `"STOP"` 或省略时的非空文本块，过滤 NUL、统一 LF 换行并按 `32,000` Unicode 码点封顶；空文本省略属性，不写入 PNG 参数导出，重新生成不复制旧返回文字，保存阶段遇到 `drawing-too-large`／`drawing-corrupt` 永久校验拒绝或启动恢复判定为 `unknown` 时清除，可恢复的 `save-failed` 重试保存与 `saving` 崩溃恢复自动继承到 `DrawingResult`）。缺失 `reasonCode` 或 `responseText` 的旧本机任务与成果继续纯读取兼容、零写回；`dataPolicies.drawingDiagnostic`、`dataPolicies.drawingTasks` 与 `dataPolicies.drawingResults` 注册穷尽字段策略（全部为 `"exclude"`，继续排除于可移植 `.ayase` 备份），三者均纳入 `scripts/check-data-policy-types.test.mjs` 编译期突变门禁。

排除于可移植备份的 `drawingHistory` 模块升至 **v5**；`drawingSettings` v6、`drawingPresets` v1、Dexie schema v9、备份文档 v5／加密信封 v1 与原生 `manifest`／`pending` v1 均保持不变。`DrawingController` 启动 `validateOwnership` 对 `task.diagnostic`（穷尽键、`category` 白名单、整数 `httpStatus`、`reasonCode` 白名单）及 `task.responseText`／`result.responseText`（非空字符串、无 NUL、≤ `32,000` 码点、禁止显式 `undefined` 自有属性）执行严格纯校验，非法结构在恢复与清理前零写入拒绝并保留原始记录。服务端返回的未知或非白名单 `blockReason`／`finishReason` 及非 `STOP`／损坏载荷中的附带文本均在解析层脱敏丢弃。旧客户端不识别新增诊断类别、`reasonCode` 或 `responseText`，不承诺向旧客户端降级读取新任务或成果历史。

## Gemini Nano Banana 3 8K 与透明背景 #148（2026-12-09）

`drawingResolutions` 新增 `"8K"`，`GeminiDrawingOptions` 新增可选 `background?: "transparent" | "opaque"`。缺失代表模型默认（省略 `imageConfig.background`），旧本机记录与旧备份纯读取不自动写回；`validGeminiDrawingOptions` 拒绝未知键、非法枚举与显式 `undefined` 自有属性。`dataPolicies.drawingGemini` 注册 `background: "backup"`，真实备份投影与 `readDrawingSettingsData` 共用策略。`src/drawing/controller.ts` 补齐启动 `validateOwnership` 与 `setDraft` 对 Gemini `aspectRatio` / `resolution` 枚举的纯校验；复用不含背景字段的旧 Gemini 历史时自动清除当前草稿的 `background` 覆盖。

绘图设置模块 `drawingSettings` 升至 **v6／最低读者 6**（`requiredCapabilities: []`），排除于可移植备份的 `drawingHistory` 登记为 **v4**；Dexie schema v9、备份文档 v5／加密信封 v1 与原生 `manifest`／`pending` v1 均保持不变。旧 `drawingSettings` v1–v5 缺失新值继续无写回读取；原始声明低于 v6 却携带 `resolution: "8K"` 或 `gemini.background` 的备份在 `src/backup/compatibility.ts` 重标版本与任何耐久写入前零写入拒绝。未来可读模块的普通未知可选参数过滤、仅路径报告与再导出警告保持既有行为；替换旧设置清除 `background` 覆盖，私有日志失败回滚保留原 `8K` 与 `background`。不承诺旧客户端降级读取：旧客户端会拒绝含新字段的历史或设置，并因旧 32 MP 像素上限无法读取、恢复或导出 8K 成果原件。PNG 显式参数导出新增仅限 `gemini-image` 的可选 `background` 字段（默认省略，其余三协议拒绝），普通 PNG 仍无元数据并保留 alpha，原格式导出保持原始字节不变。

## `#106` 正式版 `0.1.0` 备份预算扩容与私有日志严格校验（2026-11-27）

- **便携 `.ayase` 备份上限翻倍**：保持 `envelope v1` / `document v5`、所有模块版本、Dexie schema v9 及剩余预算（2,000 资源 / 100,000 消息 / 8 MiB 非资源字符串）不变；三道容量上限同步由 `48 / 80 / 128 MiB` 提升至 **原始资源 96 MiB / 文档载荷 160 MiB / 单备份文件 256 MiB**（同步于 `src/backup/snapshot.ts`、`src/backup/validation.ts`、`src/backup/codec.ts` 与 `src-tauri/src/ayase_backup.rs`）。旧版读者需同时满足旧三项容量上限（48 / 80 / 128 MiB）及兼容模块版本要求，超过任一旧上限的备份需 `0.1.0+` 读取。`BackupWorkspace` 在导出/恢复完成后仅保留轻量展示摘要，及时释放完整备份对象与 Base64 资产引用。
- **启动私有恢复日志严格校验（`B1`）**：`BackupRepository.recover()` 在开启任何写事务、改写偏好或删除文件前严格校验 `backupJournal` 结构（`id === "restore"`、`phase` 仅允许 `"staging" | "applying"`、必需表数组除历史日志可省略 `providerAvatars` 外均须为带非空字符串 `id` 的纯对象数组、`preferences` 为键值合法纯对象、`references` 满足 ≤2,000 项且每项为规范受管资源路径、可选 `drawing` 的 `presets` 与单例草稿 `draft.id === "current"` 合法）；结构损坏或不受支持时零写入、保留原数据与原日志并抛出 `BackupRecoveryError`。
- **删除消息清理孤立回放（`M7`）**：`delete-message` 在删除用户消息时同步清除直接关联孤立助手消息上的 `providerReplay` 与 `continuation`，与 `edit-message` 语义一致。不改变 Dexie schema、模块版本或备份字段策略。

## 全局字体比例选择 #126（2026-11-26）

外观偏好 `AppearancePreferences` 新增 `fontScale: 90 | 100 | 110 | 120 | 125`（整数百分比，默认 `100`），写入 `:root` 时换算为 `--font-scale: <value / 100>`，由启动首帧 `applyInitialAppearance` 与运行时外观控制器统一注入。存储键 `ayase-studio.appearance.v1`、Dexie schema v9、备份文档 v5／加密信封 v1、凭据与背景资源所有权均保持不变。旧本机记录与旧备份缺失 `fontScale` 时，共享纯克隆读入口 `readAppearancePreferences` 与 `loadAppearancePreferences` 纯读取回填 `100`，零自动写回；非法值（如 `85`、`105`、`1.1`、`"100"`、`null`、`NaN`）、未知字段或损坏 JSON 在严格读取、保存与备份恢复前拒绝并保留原文，启动显示层回退 `100` 且不阻断 `#backup` 维护入口。`setFontScale` 写盘失败时保留上次已保存状态与原 `--font-scale`，并在「文字与字号」卡片就近报错；「恢复方案配色」（`setColorPreset`）与「恢复当前主题默认外观」（`resetCustomAppearance`）均保留当前 `fontScale`，仅通过「文字与字号」卡片的独立「恢复默认」回到 `100`。

`dataPolicies.appearance` 注册 `fontScale: "backup"`，`appearance` 模块升至 **v5／最低读者 5**（`requiredCapabilities: []`），`snapshot.ts` 真实外观投影自动包含 `fontScale` 并输出 `appearance 5/5` 模块声明。导入旧文档 v1–v3 或 `appearance` v1–v4 缺失 `fontScale` 时由 `validation.ts` 补齐默认 `100` 通过 canonical 校验，可重复稳定读取并按 v5 再导出；原始声明为旧文档 v1–v3 或 `appearance` 低于 v5 却携带 `fontScale`（含 `fontScale: 100`）的备份由 `compatibility.ts` 在版本重标与任何耐久写入前直接拒绝。恢复策略沿用既有外观边界：`replace` 应用备份中的 `fontScale`（旧包缺字段或 `null` 外观按默认 `100` 读取），`merge`／`copy` 保留本机 `fontScale` 并仅追加背景图库；失败回滚通过私有恢复日志逐字节恢复原始 `ayase-studio.appearance.v1`。旧客户端按最低读者 5 明确拒绝新版 v5 备份，不承诺降级读取。确定性覆盖见 `src/appearance/appearance.test.ts`、`src/appearance/appearanceData.test.ts`、`src/backup/compatibility.test.ts`、`src/backup/restore.test.ts`、`src/ui/settings/AppearanceSettings.test.tsx` 与 `src/ui/settings/SettingsWorkspace.test.tsx`。

## DeepSeek 服务端联网工具与双协议回放 #141（2026-11-26）

`SessionConfig` 的 `webSearchProvider` 扩展支持显式模式 `"deepseek-server"`，并新增可选 `deepseekWebTools?: { search: boolean; readUrl: boolean }`（两项均须为布尔且至少一项为 `true`，禁止未知字段）；旧本机与旧备份缺失该字段时纯读取默认 `{ search: true, readUrl: true }`，零写回。`ProviderReplay.protocol` 扩展支持 `"anthropic-native" | "openai-responses"`；其中 `"openai-responses"` 仅允许挂在 `assistant` 消息上、禁止 `responses` 字段，且 `content` 仅接受带非空 `signature` 的已完成 `read_link` `web_search_call` 项。

`dataPolicies.session` 新增 `deepseekWebTools: "backup"` 并注册穷尽 `dataPolicies.deepseekWebTools = { search: "backup", readUrl: "backup" }`；`snapshot.ts` 的真实会话投影与 `validation.ts`、`readSessionConfigData` 共用同一结构约束。`deepseekReplay.ts` 提供共享纯校验 `assertValidProviderReplay` / `readMessagesProviderReplay`，接入 `messageData.ts`、`repository.ts`（`load`/`save`/`initializeWorkspace`）、`sessionStore.ts`、`snapshot.ts` 与 `validation.ts`，确保非法回放结构在读取、保存及投影前拒绝并保留原文。

模块版本策略采用 **`search` v5／最低读者 5** + **`chat` v4／最低读者 4** + **`session` 保持 v1**；本地 `ayase-studio.search.v1` 保持 v4，Dexie schema v9、备份文档 v5 与加密信封 v1 均保持不变：
- `validateAdditionalSearchCompatibility` 在参数过滤与版本重标前检查助手 `defaultConfig`、对话 `settings`／`creationConfig` 与 `legacyConversationConfigs[].generationConfig`：凡出现 `webSearchProvider === "deepseek-server"` 或 `"deepseekWebTools" in config`（即使 `webSearch` 为 `false`），均要求原始声明 `modules.search.version >= 5`（旧 v1–v3 文档拒绝）；`dataContract.ts` 本身禁止过滤含 `tool` 的未知键，避免旧客户端静默丢弃。
- `validateGenerationMetricsCompatibility` 在版本重标前递归遍历可见消息与 `roundVersions.pairs`：凡出现 `providerReplay.protocol === "openai-responses"` 均要求原始声明 `modules.chat.version >= 4`（旧 v1–v3 文档与 `chat` v1–v3 拒绝）。另存副本或不含连接的恢复继续递归清除 `providerReplay`。
- 超 512 字符合法 HTTP(S) 来源 URL 分配确定性有界短 ID（≤ 512 UTF-16 码元）以满足 `validation.ts` `id()` 约束，且 `excerpt` 严格服从单条 ≤ 1500、单消息合计 ≤ 8000 码点；拒答终态置为 `incomplete` 并清空 `citations: []` 同时保留合法 `sources`/`queries`。确定性覆盖见 `src/chat/deepseekWebTools141.test.ts`、`src/backup/deepseekServer141.test.ts`、`src/chat/useChatSession.deepseek141.test.tsx` 与 `src/ui/chat/WebSearchControl.test.tsx`。

## DeepSeek 独立搜索配置与模块 v4 #140（2026-11-26）

`ayase-studio.search.v1` 键内配置由 v3 升为 v4，保留既有 Exa MCP／API、Tavily 与智谱 profile，新增独立 `deepseek` profile（`version: 1`、`baseUrl` 默认 `https://api.deepseek.com`、`apiKey` 默认空、`numResults` 默认 `5` 且限 `1–10` 整数、`enabled` 默认 `false`）。`searchDataMigration` 通过纯克隆逐级迁移 `v1→v2→v3→v4`，普通读取与重复读取零写回；旧本机 v1–v3 缺失 `deepseek` 时在内存补齐关闭与空 Key 默认值，不启用、不联网。未知版本（含 v5+）、v2/v3 混入未知字段、未知安全／凭据字段、非法开关或地址在读取、保存和备份导出／恢复前拒绝并保留原文。

`dataPolicies.search` 新增 `deepseek: "backup"` 并注册穷尽 `dataPolicies.deepseekProfile`（`apiKey` 标为 `credential`，其余为 `backup`），真实备份投影与校验共用这些策略。不含凭据的备份省略五组 `apiKey`；替换恢复不含凭据时仅保留本机对应服务的 Key，不跨服务借用；替换旧 v1–v3 搜索备份保留本机 `deepseek` 设置、开关与 Key。仅完整 v4 且包含凭据的明确替换可修复损坏的本机搜索配置，先前原文由恢复日志保护并在提交前失败时精确回滚；合并／另存副本不覆盖本机网络搜索设置。

`search` 模块升级为 v4／最低读者 4，统一拥有 `searchSettings` v4 及助手默认配置、对话配置／分支创建配置、历史旧配置与消息／轮次候选中的 `deepseek` provider 标识；chat v3、session v1、Dexie schema v9、备份文档 v5／信封 v1 与受管资源所有权均保持不变。文档 v4／v5 必须原始声明 `modules.search.version >= 4` 才接受 `deepseek` 配置、会话选择或搜索记录，检查先于兼容版本重标；旧 v1–v3 文档与 `modules.search` v2／v3 不能携带 `deepseek`。旧客户端通过最低读者 4 拒绝含新模块声明的备份，不保证降级读取。确定性覆盖见 `src/search/settings.test.ts`、`src/search/adapters.test.ts`、`src/search/runtime.test.ts`、`src/backup/search140.test.ts`、`src/chat/useChatSession.search.test.tsx` 及相关 UI 测试。

## 助手气泡显示模式与透明度解耦 #138（2026-11-25）

外观偏好新增 `assistantBubbleMode: "auto" | "always" | "off"`，默认 `"auto"`；现有字段 `assistantBubbleTransparency` 保持字段名兼容，默认值由 `12` 调整为 `25`（即有壁纸显示助手气泡时默认 `75%` 不透明），且不再耦合用户消息气泡透明度。原存储键 `ayase-studio.appearance.v1`、Dexie schema v9、备份文档 v5／信封 v1、凭据与背景资源所有权保持不变。旧本机记录与旧备份缺失 `assistantBubbleMode` 时由共享纯克隆读入口 `readAppearancePreferences` 纯读取回填 `"auto"`，缺失 `assistantBubbleTransparency` 回填 `25`，零自动写回；已有显式保存值（包括旧默认 `12`、`6` 及任意合法 `0–100` 整数）保持不变；「恢复当前主题默认外观」将显示模式恢复为 `"auto"` 并将助手气泡透明度恢复为 `25`，而重置统一透明度滑块仅恢复四个区域透明度默认值（不改变 `assistantBubbleMode`）。非法枚举值、未知字段与损坏 JSON 在保存与恢复写入前拒绝并保留原文。

`appearance` 模块升级为 v4／最低读者 4，`assistantBubbleMode` 在 `dataPolicies.appearance` 注册为 `backup` 并由真实外观备份投影导出。旧 v1–v3 备份及 appearance v1–v3 模块缺失新字段可重复稳定读取并按 v4 再导出；原始声明为旧文档 v1–v3 或 appearance 模块低于 v4 却携带 `assistantBubbleMode` 的备份在版本重标与任何耐久写入前拒绝。旧客户端通过最低读者 4 拒绝新包，不保证降级读取。恢复策略、私有恢复日志与回滚继续沿用既有完整外观偏好路径。

## OpenAI SVG／GIF 绘图输出（2026-11-09）

绘图设置模块升为 v5／最低读者 5，排除于可移植备份的 drawingHistory 升为 v3。OpenAI 草稿组及冻结参数新增可选 `outputFormat`、`svgModel`、`frameCount`、`frameDurationMs`。缺失格式按 PNG 执行，其余缺失字段省略请求，纯读取不补写。草稿保留切换格式前的选项，任务和请求只冻结当前格式相关字段。旧历史读取和复用保持兼容，非法值、未知字段在耐久写入前拒绝并保留原文。字段策略、真实设置投影和共享克隆读入口同步更新。

设置备份以 v5 声明最低读者。版本小于 5 却包含新字段的包拒绝恢复，未来可读模块沿既有参数过滤和再导出警告处理。替换旧设置清除新字段，回滚保留原始设置。Dexie schema v9、备份文档 v5、信封 v1、凭据及备份资源范围保持既有合同。

新成果 MIME 为 `image/svg+xml`／`image/gif`，逻辑引用扩展名 `.svg`／`.gif`。复用现有不可变资源、manifest／pending v1、输出定位和恢复所有权，不搬迁旧原件。旧客户端无法读取新成果，不承诺降级读取。原件、任务和成果继续排除于可移植备份。原格式导出保留字节，PNG 导出派生像素并取 GIF 首帧。显式 PNG 参数导出包含匹配格式的 `output_format`、`svg_model`、`frame_count`、`frame_duration_ms`，不包含密钥、地址或本机路径。不安全 SVG、损坏 GIF 在成果发布前拒绝。

## 历史消息附件编辑 #128（2026-10-13）

复用 `StoredChatMessage.attachments`／`SentAttachment` 和既有 roundVersions；无新增表、索引、偏好键、持久编辑状态、资源类别、凭据或权限。核对当前 Dexie schema v9、chat 模块 v3／最低读者 3、备份文档 v5／信封 v1，均不因 #128 升级，无新增必需能力或语义迁移。缺失附件仍为空；显式保存空列表省略 attachments，不批量改写旧记录。原引用及元数据不变，新增 File 只产生受管不可变副本，不存用户源路径或编辑草稿。

`messageData.ts` 提供编辑事务与备份共用的纯克隆结构校验，覆盖附件元数据／受管引用、候选、来源、搜索、供应商回放和既有本地续传结构；续传配置复用 readSessionConfigData，嵌套消息不接受未知字段／引用。完整编辑 transcript 拒绝重复身份及指向后文的回复；基础变化／非法原数据先于编辑替换拒绝并保留原记录。普通仓库 load/save 的既有指标读取职责保持，不能把本次编辑预检报告成任意本机写入的全面结构审核。

注册表和真实备份投影继续使用已有 messages／attachment／roundVersions 字段策略；为原已排除的 continuation／continuationMessage 补穷尽类型策略，仍整体排除 portable backup。File、操作身份、移除标记、lease 和结果仅在内存中，不进入注册表或导出。租约按身份共享，引用整理扫描所有对话／分支及非活动候选；只有 confirmed durable 或 confirmed rollback 才释放运行时保护。维护在提交与恢复核对完成前拒绝替换资源；正常退出不因已 settle 的恢复错误永久锁住。

真实导出／merge、copy、replace／重映射／再次导出／私有失败回滚及旧无附件记录的确定性证据见 [#128 实施记录](ISSUE-128-IMPLEMENTATION.md)。运行时跨 DB／文件系统没有整体原子耐久事务；进程崩溃后不自动恢复未提交 File 草稿或旧 before 快照，启动仍依持久引用与既有附件围栏。原生文件窗口、关闭重启及安装版接受单独记录。

## Gemini 绘图思考强度 #127（2026-10-07）

`GeminiDrawingOptions.thinkingLevel` 为可选枚举 minimal／medium／high。缺失代表模型默认，纯读取不补写档位；旧草稿、任务与成果保持缺失。新值经现有共享克隆读入口严格校验；未知字段／非法值保留原文并在任务恢复、持久写入或请求前拒绝。字段策略注册为 backup，真实绘图设置投影包含它；任务／成果快照仍排除可移植备份。无新表、索引、偏好键、凭据、资源或必需能力，Dexie schema、备份文档 v5／信封 v1 保持。

绘图设置模块升为 v4／最低读者 4。旧模块 v1–v3 无此字段继续读取，无语义迁移步骤；原始模块声明小于 v4 却携带 thinkingLevel 时在重标版本／过滤和任何恢复写入前拒绝。最低读者超过 v4 的包拒绝；未来可读模块仍按已有规则过滤未知可选参数并保留再导出警告。旧客户端不支持降级读取新设置，不能静默丢弃档位。恢复／再导出保留显式值，替换旧设置清除新本机档位，私有日志失败回滚保留原本值。PNG 显式参数导出使用 Gemini 专属 thinking_level，普通 PNG 无元数据；不导出模型推测的默认值。

## 启动检查更新偏好（#76，2026-10-04）

本机常规偏好结构升为 v2，新增 `checkUpdatesOnStartup: boolean`，默认 true。保留 `ayase-studio.general.v1` 存储键，以同一纯克隆读入口执行 v1→v2：保留后台驻留／退出确认的显式选择，补上启动检查默认值；读取与重复迁移不写回，用户保存偏好时才持久化 v2。v2 缺失字段同样补 true，显式 false 跨重启保持。v1 携带新字段、未知版本／字段、非法类型及损坏 JSON 拒绝，保留原文并禁用编辑及自动更新检查；保存前重新严格读取，不能以显示默认覆盖原文。最低常规偏好读者为 v2，旧客户端拒绝 v2，不保证降级。

general 模块升 v2；新字段及其它常规字段均为 exclude，设备级网络偏好不进入可移植备份或恢复／回滚。无新存储键、表、资源、凭据、必需能力或备份格式；既有原生 general 文件保留各自 v1。启动定时器、已检查标记及通知仅在内存中：工作区快照读取就绪后延迟 10 秒检查一次，无选中对话同样可检查；手动检查优先，关闭开关／应用卸载／真正退出取消待执行检查，失败不自动重试；驻留模式隐藏及托盘恢复不创建新检查，也不重置已开始的计时。

## 模型自定义分组 #119（2026-10-04）

连接新增可选 `modelGroups: { id, name }[]`，模型新增可选 `groupId`；两者与嵌套分组均通过穷尽 FieldPolicy 注册为 backup，真实快照投影使用这些策略。分组身份只在所属连接内唯一，名称去首尾空白后非空、忽略大小写不能重复；模型引用必须指向本连接已有组，不能跨连接。没有手动引用的模型继续由既有自动规则展示，不将推导结果写入数据。空组可持久保存。删除组保留模型并清除其 `groupId`；模型编辑或重新获取目录不覆盖手动归属。

connections 模块升为 v6／最低读者 6，没有新增能力、凭据、资源、表或索引；本机连接记录 v3、原存储键、Dexie schema、备份文档 v5／信封 v1 保持。旧本机 v2→v3 使用既有纯克隆迁移；旧本机 v3 及旧备份缺失字段保持缺失，零写入、不自动创建或归属分组，没有新的语义转换步骤。原始 v4／v5 备份携带任一新字段必须声明 connections 至少 v6；旧 v1–v3 文档不能携带这些字段。校验在模块重标前执行，结构、引用及未知字段不能按可选参数过滤。旧客户端会拒绝新字段／最低读者，不保证降级使用。

本机与备份使用同一个严格克隆读入口校验未知字段、非法数组、重复身份／名称和无效引用，拒绝后保留原文。整批移动先校验所有目标再一次保存，持久化失败不发布新 React 状态。恢复合并保留冲突连接的完整本机分组，副本为连接／模型分配新 ID，但保留其连接内组 ID 与对应引用；替换导入来源，私有日志回滚保留完整旧值。组不绑定受管资源，不改变密钥包含条件；未勾选连接备份时分组一同排除。证据见 `src/chat/modelGroups.test.ts`、`src/backup/modelGroups.test.ts` 及会话／界面定向测试。

## 批量删除合同 #118（2026-10-04）

本次仅增加现有对象的整批删除／助手对话迁移命令，没有新增持久字段、表、偏好、资源类别或备份格式；数据注册、字段策略、模块版本、最低读者及缺失字段规则保持。管理选择和确认范围仅在内存中，不进入备份，无需结构迁移或降级转换。

聊天删除在同一事务内校验所有目标后修改助手／对话／消息／旧配置与导航；默认助手受保护，跨助手的对话混选、无效目标、重复 ID 和确认后增加的子项整批拒绝。迁移仅改变归属及必要排序，不改变对话配置或消息。连接配置在严格读取旧值和完整新投影后整批保存，保存失败保留原值，禁止逐项写入形成部分成功。删除助手／对话后的附件整理继续扫描所有现存消息引用，保留共享附件；供应商删除不删除头像库、聊天记录或绘图成果。覆盖与失败回滚证据见 `batchDeletion.test.ts`、`useConversationWorkspace.test.tsx` 和 `useChatSession.providers100.test.tsx`；执行数据契约门禁及独立审查后再记录验收结果。

## 本机可配置绘图输出（2026-10-03）

常规设置的输出路径仅由原生目录选择器返回或恢复默认，默认开发仓库 `output/`、安装版可执行文件同级 `output/`。应用数据目录新增 `drawing-output.json` v1（`version`、可空 `directory`）及 `drawing-locations/<task UUID>.json` v1（`version`、`task`、绝对 `directory`），最低读者均为本次 v1 实现，无额外能力或凭据；缺失偏好／null 使用默认，无任务定位记录时继续读取既有 app-data 绘图布局。两类原生文件及字段在 `nativePersistentFiles` 注册为排除，Rust 严格只读解析器共用于加载、配置写入前校验及任务绑定；未知字段／版本／非法路径保留原文并拒绝写入，不静默重置。没有新增 Dexie 表、持久 TypeScript 行字段或可移植备份模块，因此现有 FieldPolicy 和 schema／模块版本保持。

新任务在入队前固定整批输出目录，重新生成同样新建绑定；派发前重新验证原目录，不因后续设置改变而重定向。绑定文件不含图片内容，只用于本机跨重启寻址，删除历史后仍保留定位以避免意外回退到新目录；失败入队可能留下无图片的定位记录，不据此发出请求。修改偏好使用临时文件原子替换，任务定位不可覆盖。目录不可写或不可用时不回退 C 盘；原件根目录与 `meta` 必须可创建、写入和删除探测文件。生成后保存失败继续沿用内存／磁盘恢复，不重新请求供应商；重试仍使用任务原目录。

现有成果不搬迁，不自动复制或改写数据库引用；参考图输入与少量路径定位仍在 app-data，大体积新成果放在所选目录，元数据在其 `meta` 子目录。旧排队任务若尚无文件且没有目录绑定，在首次派发时绑定当时配置的目录；已有文件的任务始终使用原位置。备份恢复不读取／覆盖路径偏好与定位，也不包含输出图片。旧客户端不认识外部目录定位，不支持降级读取新成果。普通导出不能覆盖任何已登记输出目录内的资源。目录链接／重解析点拒绝，用户外部进程并发改写文件系统的竞态不在保证范围内。

## 绘图输出目录布局 v2（2026-10-03）

新成果原件直接保存到 `<app_data_dir>/drawing/<task UUID>_<image UUID>.<ext>`，JSON 日志放在 `drawing/meta/<task UUID>/`；新参考图导入凭据位于 `drawing/meta/reference-imports/<scope>/`。参考图输入仍在 `drawing/references/`，不与用户成果混排。任务／成果／草稿中现有 `drawing/<task UUID>/<image UUID>.<ext>` 保持为稳定逻辑引用，由原生层统一解析物理路径；不能在前端把它当作真实路径拼接。

本次没有新增字段、表、偏好、schema 或备份类别；drawingHistory v2、recovery v1、manifest／pending／导入凭据 JSON v1 保持，穷尽字段策略不变。布局 v2 最低原生读者为本次实现；旧客户端不支持新物理布局，不能将无数据库迁移理解为可降级使用。不存在新旧目录时默认 v2；已有旧任务目录继续原位读取、恢复、重试与删除，不自动搬动文件、不改写原记录。新旧任务目录同时存在时拒绝猜测；导入凭据清单读取新旧目录，重复身份拒绝清理。未知版本／字段、损坏日志、链接和目录碰撞沿用先验证后写入的保护。

文件所有权、引用保护及备份排除保持：绘图成果、任务、原件和恢复日志不进入可移植备份，草稿／预设规则不变。无需语义迁移或回滚步骤；旧文件没有自动转换，新文件不可通过旧客户端回滚布局。不得扫描或重命名真实用户目录来模拟验收；使用临时目录覆盖新旧保存、跨重启恢复、重试幂等、预览／导出、冲突零删除和引用回收。

## 背景遮罩范围与默认值（2026-10-03）

`backgroundMask` 与背景库条目 `mask` 接受 0–90，0 表示无遮罩；新配置、缺失字段、新导入背景与显式恢复默认均使用 50。已有显式值（包括旧默认 65）保持，纯读取不写回；本机及备份共用严格读入口，负值、超过 90 或非法类型仍拒绝并保留原文。字段、资源所有权、凭据处理与备份投影不变，不做语义迁移；appearance 模块 v3／最低读者 3、文档 v5、存储键和 Dexie schema 不变。旧版严格读者会拒绝含低于 35 遮罩值的记录／备份，不保证向旧版降级兼容，不把新值钳制回 35。

## 常规窗口与退出偏好（#114，2026-10-03）

以下为初始 v1 合同；当前 v2 与新增启动检查字段、迁移及最低读者规则见上方 #76 条目。

新增本机偏好键 `ayase-studio.general.v1`，注册在 general 模块 v1／最低读者 1，结构 `{ version: 1, backgroundResident: boolean, confirmBeforeExit: boolean }`。两个开关默认 true；没有记录和 v1 缺失字段都经同一纯克隆读入口补默认，零写入；显式 false 重启后保持。共享 `migrateData` 声明 oldest/current=1，无历史语义迁移。未知版本、未知字段、非法类型和损坏 JSON 拒绝，展示安全默认与错误并禁用普通编辑，保存前再次严格读取原始值，不能覆盖不兼容原文。显式退出仍可普通确认，不提供记住选择，保留原文。

general 记录的所有字段注册为 exclude，本机驻留与确认属于设备行为，明确不加入可移植备份；现有恢复与私有回滚不读取或覆盖该键。模块无凭据、资源或必需能力，不改 Dexie schema、备份文档 v5／信封 v1 或既有七个基础备份模块版本。头像仍走 avatars 原有备份与资源归属，本次只是移动入口。`不再提醒`只在普通确认及独立绘图保护均同意后写入 false；取消不改变偏好，设置可重新开启确认。重启／存储错误／原始数据保护与排除策略有确定性覆盖，原生接受独立记录。

## 顶栏与功能栏背景透明度（2026-10-03）

外观偏好增加 `chromeTransparency` 整数（0–100），同时控制顶栏与最左功能栏背景。人物壁纸对比后，当前默认外框 40%、侧栏 50%、消息气泡 12%（背景不透明度分别 60%、50%、88%），取代上一轮 75／20／6。只改变底色，不改变文字／控件透明度；统一透明度覆盖外框、侧栏、输入区及消息气泡四个区域，分别调整与重置使用同一外观控制器。旧本机／备份记录缺失字段时由共享严格读入口纯读取补对应默认值，不继承旧统一滑块，也不自动写回；已保存的显式数值（包括旧 85／0／6 和 75／20／6）保持。恢复对应区域默认使用 40／50／12。非法类型、范围、未知结构拒绝并保留原数据。默认值调整不新增迁移或模块版本。输入区域玻璃、背景遮罩与资源所有权保持原契约。

appearance 模块 v3／最低模块读者 3，新字段注册为 backup 并由真实外观投影导出。原存储键、备份文档 v5／信封 v1、Dexie schema、资源和凭据政策均不变。旧模块 v1／v2 按共享默认读取，可跨版本再导出；携带新字段却声明旧模块或旧文档的输入在恢复写入前拒绝，旧客户端通过最低读者拒绝新包。恢复策略、私有日志与回滚使用已有完整外观偏好路径。

## 可选玻璃材质（#98，2026-10-03）

外观偏好新增 `sidebarGlassEnabled`、`composerGlassEnabled` 两个布尔字段，按用户后续确认分别默认 false／true（侧栏关闭、输入框开启），属于 appearance 备份字段，不新增存储键、凭据或资源引用。开启仅覆盖对应区域的显示底色，不改写透明度数值；关闭恢复保存的透明度。原 `ayase-studio.appearance.v1` 键保持；旧本机记录缺失字段经共享严格读入口纯读取补对应默认值，不自动写回；已保存的显式布尔选择保持，非法类型或未知字段拒绝并保留原文。恢复默认使用侧栏关闭、输入框开启。

appearance 模块升级为 v2，最低模块读者 2；备份文档 v5、信封 v1、Dexie schema 不变。旧 appearance v1 和更早合法备份缺失字段时使用同一默认值（侧栏 false、输入框 true），重复读取保持稳定；携带新字段却声明旧模块的备份应拒绝。新导出携带两个字段与 v2 声明，旧客户端应拒绝而非丢弃；恢复／再导出遵循既有外观模块路径，资源归属和回滚边界不变。此次默认显示调整不改变字段格式或模块版本。本条更新下方旧说明中的 appearance v1 状态。

## 历史回复模型快照（2026-10-02）

`StoredChatMessage.generationModel` 是可选的 assistant 回复模型快照：在回复创建时冻结请求使用的原始 API model ID，必须为非空白字符串，校验不裁切或改写原文。旧消息、导入消息及显式 undefined 保持缺失语义，不从当前模型配置、连接、统计或正文推断。消息与 `roundVersions` 共用 `generationMetricsData.ts` 的递归纯克隆入口；非法类型、空白或非 assistant 归属在本机读取、初始化、保存及备份恢复写入前拒绝，保留原始数据。没有语义迁移步骤，重复读取保持原值。

chat 模块升为 v3／最低读者 3；原始 v4／v5 备份必须声明 chat 模块至少 v3 才能包含模型快照，递归检查先于版本重标，旧 v1–v3 文档不能携带此字段。旧 chat v1／v2 缺失快照仍可读取；统计仍需至少 chat v2。字段通过穷尽消息策略进入实际备份投影，导出、恢复与再导出保留消息和轮次候选的原始 ID。它不是连接引用，恢复无需重映射。Dexie v9、备份文档 v5／信封 v1 保持，不新增表、索引、偏好、凭据或受管资源；私有回滚保留原记录。以下 chat v2 说明记录快照加入前的历史合同。

## #100 供应商默认配置与图片（2026-10-02）

connections 模块 v5／最低读者 5，Dexie v9 增加 `providerAvatars`；本机连接 v3、文档 v5／信封 v1 保持。可选品牌、头像、重置来源、初始化标记严格校验，缺失为旧自定义／未初始化；纯读取不初始化厂商。图片行／值／裁切共享严格克隆入口，未知结构不投影或覆盖。仅连接备份引用的图片导出；原始模块声明在重标前拒绝旧版本混入新字段。来源冲突、重映射、回滚和旧日志范围见 [#100 合同](ISSUE-100-IMPLEMENTATION.md)。下文 Dexie v8／connections v4 的历史说明由此接续。

## #82 搜索配置与模块 v3（2026-10-02）

`ayase-studio.search.v1` 键内配置升为 v3，保持旧 Exa MCP／API 并增加 Tavily／智谱独立 profile；新 profile 的 `enabled` 默认 false、Key 默认空，深度／引擎为严格枚举。纯克隆迁移 v1→v2→v3，普通读取零写入，未知结构保留原始值并拒绝。四组凭据投影遵循各自 FieldPolicy，不含凭据时省略，恢复仅保留本机对应 Key；旧单／双配置不覆盖缺失的新服务配置。

搜索模块 v3／最低读者 3 拥有新增配置与会话／历史 provider 标识。新增标识必须匹配 v4／v5 文档的原始 search 模块声明，检查先于兼容重标版本；旧 v1–v3 文档不能包含新增服务。chat v2、session v1、Dexie v8、文档 v5／信封 v1 保持。完整凭据替换及失败日志回滚、原始门禁与正向对照都有确定性覆盖。见 [#82 详细合同](ISSUE-82-IMPLEMENTATION.md)。下文 #105 历史记录中的搜索 v2 由本次升级接续。

## #107 回复生成统计（2026-10-02）

`StoredChatMessage.generationMetrics` 为可选的逐请求数组，嵌套指标版本 1／最低读者 1，缺失表示旧消息无统计；不补零，不按正文估算。共享 `generationMetricsData.ts` 通过纯克隆迁移入口校验本机及备份读取，没有语义转换步骤。未知版本、字段、协议和非法数值拒绝并保留原记录；初始化、保存及恢复均先校验后写入。流式遗留记录递归恢复为 aborted／部分用量，保留最后已保存耗时。

消息及轮次历史真实备份投影使用穷尽消息／指标／用量字段策略；chat 模块升为 v2／最低读者 2，Dexie v8、备份文档 v5／信封 v1 保持。旧模块 v1 的无指标消息仍兼容；携带指标的备份必须原始声明支持它，不能在 restamp 后掩盖旧格式。指标不保存凭据、地址、正文或资源引用，不增加表／偏好键／受管资源，回滚保留原始消息字段。版本、缺失默认、零写入拒绝、轮次恢复及导出再读取的证据见 [#107](ISSUE-107-IMPLEMENTATION.md)。

## #81 自动首字头像（2026-10-02）

自动头像复用既有空 `icon`、缺失 `defaultAvatar`、缺失 `avatar` 表示，不新增枚举／模式／颜色字段。显式切回自动在助手编辑命令中一次清除三种旧选择；名字与 ID 已在穷尽 `assistants` 字段策略及实际投影中，首字和底色仅派生，不序列化。旧图片、Emoji、显式 system／blue／green／violet 均不批量改写；图片故障只回退显示，不改变原记录。`readAssistantAvatarSelection` 为本机初始化／命令与备份读取／投影共用的纯克隆校验入口，缺失旧 icon 读取为空，存在但非法的 icon 或未知／非法内置选择先于初始化或编辑写入拒绝。没有格式转换，不需要迁移步骤；重复读取、旧 v1–v5 备份和备份恢复再导出测试验证空选择及历史选择保持。

Dexie v8、workspace／avatars 模块 v1（最低读者 1）、备份文档 v5／信封 v1 保持。旧客户端可读取完全相同的表示，但空选择仍按旧客户端自己的默认显示。`ayase-studio.assistant-default-avatar` 保持历史兼容注册、原文、备份、恢复及回滚，新建不再读取它；不因移除设置入口删除偏好或头像库。资源归属及库引用校验不变。导航状态仅 App 运行时持有，不注册为持久偏好。

本文件是 #105 建立的持续开发规则。新增或修改持久数据时，开发者必须在同一功能内完成注册、字段策略、版本／迁移、备份及确定性验证，不依赖用户另行提醒。产品范围仍以已批准 Issue 和当前用户指令为准；注册数据不等于批准将它加入备份。

## 实现入口与版本

| 入口 | 职责 |
| --- | --- |
| [`dataRegistry.ts`](../src/storage/dataRegistry.ts) | 模块版本、必需能力、表／偏好归属、包含／投影／排除状态及资源责任说明 |
| [`dataPolicies.ts`](../src/storage/dataPolicies.ts) | 实际持久 TypeScript 记录及嵌套记录的穷尽 `FieldPolicy<T>` |
| [`dataContract.ts`](../src/storage/dataContract.ts) | 克隆后逐级迁移、读取版本检查、允许字段生成及限定参数过滤 |
| [`snapshot.ts`](../src/backup/snapshot.ts) | 从策略生成实际备份允许清单，处理凭据和受管资源 |
| [`compatibility.ts`](../src/backup/compatibility.ts) | v4/v5 模块兼容检查、可选会话／绘图设置参数过滤和仅路径报告 |
| [`settingsData.ts`](../src/drawing/settingsData.ts) | 绘图本机草稿、可移植设置和显式预设的共享纯克隆读入口 |
| [`check-data-contracts.mjs`](../scripts/check-data-contracts.mjs) | 不运行应用、不读用户数据的 TypeScript AST 覆盖检查 |

应用版本、Dexie schema、模块数据版本、备份文档版本、加密信封版本各自独立。当前新导出是文档 v5／信封 v1；连接模块 v6（最低读者 6，本机记录仍 v3）、绘图设置模块 v6（最低读者 6）、搜索模块 v5（最低读者 5）、chat 模块 v4（最低读者 4）、外观模块 v5（最低读者 5），其余当前备份模块 v1；排除于可移植备份的模块为 `general` v2、`drawingHistory` v5、`recovery` v1。`minimumReaderVersion` 表示最低模块读者，`requiredCapabilities` 表示读者必须明确支持的能力。基础七模块为 `chat`、`session`、`workspace`、`avatars`、`appearance`、`connections`、`search`；`drawing.settings`／`drawing.presets` 分别存在时必须声明 `drawingSettings`／`drawingPresets`，不能以缺失代表空数据。新导出包含两类；旧 v4 固定原七模块，禁止绘图扩展。

## 注册所有持久入口

当前 14 张 Dexie 表全部注册：

| 备份策略 | 表 |
| --- | --- |
| `included` | `assistants`、`conversations`、`chats`、`workspace`、`avatarLibrary`、`userAvatar`、`providerAvatars`、`cherryImports`、`legacyConversationConfigs` |
| `projected` | `drawingDrafts`、`drawingPromptPresets` |
| `excluded` | `drawingTasks`、`drawingResults`、`backupJournal` |

当前 9 个偏好键全部注册：外观、聊天宽度、新助手默认头像（#81 后仅历史兼容保留）、连接 v3、搜索 v1 五个 `included` 配置键；常规偏好 `ayase-studio.general.v1` 一个 `excluded` 设备级配置键；连接 v2 和供应商 v1 两个 `legacy-source`；`ayase-studio.data-compatibility.v1` 为私有兼容报告。连接和搜索通过专用受校验区域导出，不将其原始存储文本混入普通偏好。

新增表／偏好必须声明模块、版本、备份处理和资源所有者；刻意排除也要注册。删除入口同步移除过期注册，并保留已批准的历史读取／迁移合同。`backupJournal` 属于恢复内部状态，不可作为可移植应用内容导出。

## 字段策略必须约束实际导出

`FieldPolicy<T>` 覆盖实际类型的全部声明字段，包括联合类型各分支的字段。新增字段须选择 `backup`、`credential`、`resource`、`exclude` 或 `legacy`；遗漏字段使 TypeScript 检查失败。`backupFields` 被真实快照投影调用，凭据仅在批准的凭据区域和条件下加入。不能维护一个与实际导出无关的清单来通过检查。

嵌套持久对象有自己的类型和策略；新增嵌套字段同步更新对应策略、投影和读取校验。凭据不得进入普通消息／偏好；资源字段仍必须经过受管路径、字节预算、MIME、摘要、所有权和引用重映射校验。协议映射、模型／助手／对话 ID、版本和能力是结构，不是可丢弃参数。动态 JSON、供应商回放和用户自定义参数仍遵循各自既有边界；类型策略不提供自动语义验证。

绘图设置／预设使用 `projected` 策略，`src/backup/types.ts` 中 `projectedBackupTables` 是独立于原始可移植 `backupTables` 的静态清单；真实设置及嵌套 OpenAI 投影、预设读取均使用字段策略。设置仅包含比例、分辨率、模型 ID、OpenAI 尺寸／画质及可选输出格式 `outputFormat`／`svgModel`／`frameCount`／`frameDurationMs`、可选 Gemini temperature／safetyThreshold／outputMode／thinkingLevel／background、Grok／Seedream 明确版本参数组、数量、并发、提示音和可选复用协议；预设仅包含 id、name、content、createdAt、updatedAt。同名不同 ID 独立保存，正文空白不规范化。自动草稿提示词、参考图、任务／结果历史和图片排除；原始当前草稿／预设仅参与私有日志与回滚，不加入可移植 rows。#93 维护协调取代旧广泛绘图禁用规则，本地代码门禁、定向回归及独立 Sol/high 审查已完成；不得按旧 #83 整图库提案扩大实现。

## 迁移、默认值与失败

#103 的 Grok／Seedream 可选组缺失时保留缺失，不自动写回；提交时分别使用 legacy／4.5 合同和自动参数。设置模块 v1/v2 不可携带新组或新复用协议；连接模块低于 v4 不可携带新协议。旧值保持原含义，无需语义迁移；本机及备份均走现有私有克隆读入口。新组严格校验所有嵌套字段，Seedream 尺寸继续保留可编辑中间文本，生成时按明确版本验证；不支持组合保留供修正，不静默删掉。替换旧设置清除缺失新组，合并／副本保留本机设置，私有日志回滚保护完整草稿。任务／成果新增版本字段仍排除于可移植备份，历史模块 v2 不增加图片备份；旧历史原样保留。未知协议／结构在文件恢复、修复写入和清理前拒绝。见 [#103](ISSUE-103-IMPLEMENTATION.md)。

#110 将新参考图选择移至 `DrawingState.references` 会话内存，不增加持久字段、表、偏好、schema 或备份模块版本；绘图设置仍 v2、历史 v1、备份文档 v5／信封 v1。Blob、机器源路径、预览 URL 和准备进度均不序列化。旧 `DrawingDraft.references` 继续由原纯克隆读入口严格读取，并保留原始持久绑定；提示词／参数修改不会清掉它们。用户显式移除、清空或替换参考图时，才释放不再选择的旧绑定；新添加或历史复用的选择不写入此字段。无旧字段仍为空，不做启动静默迁移，不改写未知／损坏记录。自动草稿与参考图依旧排除于可移植备份，私有恢复日志保留旧绑定以支持回滚；需要重载的数据维护在有仅会话选择时拒绝进入，要求先显式清空。任务／成果与其输入所有权保持原合同，见 [#110](ISSUE-110-IMPLEMENTATION.md)。

`migrateData` 对输入做私有克隆，只接受已声明的起始版本，按连续迁移函数前进；每步必须恰好增加一个版本。缺少步骤、无效结构或不支持版本都失败。函数本身不写数据库、偏好或源文件，调用方在整次转换和校验成功后才提交。

本机读取与备份读取复用同一迁移规则：搜索单配置 v1 → 双配置 v2 只将旧值保留为 MCP，并补齐 API 默认值，#82 再由 v2 → v3 补齐空 Key、关闭的 Tavily／智谱配置，#140 再由 v3 → v4 补齐空 Key、关闭的 DeepSeek 配置；连接 v2 → v3 保持既有配置含义；会话配置目前 v1，没有凭空制造的升级步骤。正常读取不自动写回，不改变协议／目标、不请求网络、不自动启用功能。

绘图设置当前模块 v3、最低读者 3，预设仍 v1；无版本本机记录保持共享纯克隆读入口，新增可选 Gemini 组缺失时温度／安全省略、输出 TEXT+IMAGE，不自动写回。新字段是附加设置，不转换原字段含义；v1 备份声明携带新组拒绝。缺失字段默认 auto 比例／分辨率、未选模型、OpenAI auto／auto、数量 1、并发 1、提示音开启；存在但非法的字段严格拒绝。本机草稿连同被排除的 prompt／references 结构在控制器任务恢复前校验，失败保留原数据。OpenAI 自定义尺寸沿用可编辑字符串合同，包括中间无效输入，不新增每字段长度限制；transport 在生成时验证能力和尺寸，备份总预算照常执行。

新增字段要明确缺省语义及何时应用，不能将未知结构当成缺失字段。可编辑的无效数值文本仍可保留供用户修正；结构错误不能因恢复默认而抹去原值。工作区初始化在事务内预检助手默认、对话配置、分支创建配置和历史配置，失败先于默认助手创建或行修复，事务保持原数据。界面显示的错误／临时默认值不授权持久覆盖。

普通启动先等待原生附件／背景／绘图文件围栏并恢复未完成备份日志，再严格读取当前连接配置，然后才挂载业务控制器；失败保留原配置并阻止编辑。用户可通过 `#backup` 进入独占维护入口：只有经校验、包含完整连接及凭据的备份和明确的替换确认，才可受控替换不兼容的本机配置，原始存储值由日志快照保护，失败回滚。合并／副本或缺少必要类别不能绕过读取失败。正常 App 进入前同步封锁聊天／绘图并排空写入，活动请求／自动命名需完成或由用户先取消，仅内存图片拒绝重载。冷维护保留历史状态，后续绘图普通初始化才恢复自身日志；不以读取错误推测空数据，也不以持久 running 标记推测活动请求。

历史 Dexie schema v3 升级在版本事务内预检本次要搬迁的 `chats.generationConfig` 和对话 `lastUsedModelId`，然后才移动／移除旧字段。预检失败使版本事务回滚，旧 schema 和全部行保持；这不声称覆盖任意未来旧 schema 中所有其他字段。会话语义与版本规则仍由同一个严格读入口承担。

## 兼容未来的限定参数

### 外观与搜索的严格持久边界（#105 收尾，2026-10-02）

外观显示仍可通过 `loadAppearancePreferences` 回退到可用主题；显示回退不授权写回。`readAppearancePreferences` 是本机保存、备份投影及备份校验共享的严格入口：接受已知旧字段缺失、旧 `backgroundCrop` 到中心坐标及旧背景到资源库的纯读取转换，保留资源引用，不自动写回。未知顶层／嵌套字段、损坏 JSON、非法类型／枚举／数值、重复背景身份及不安全引用必须拒绝；普通外观修改不得覆盖原文或据此清理私有文件。原始配置不可读时，合并／副本恢复拒绝，显式替换可由私有日志保护原文后修复；失败回滚恢复原始字符串。未知字段不进入普通导出，也不能被静默丢弃后当作正常备份。

搜索 v1 及 v2 的两个 profile 使用实际 `searchProfile` 字段策略严格检查所有键，安全／结构字段也不得过滤。保留已知地址／Key 规范化及 v1→v2 MCP 迁移；失败读取不自动采用空配置。既有“使用默认设置编辑”只是显式修复草稿，用户随后保存才替换两项配置；普通读取与迁移零写入。

本轮是读取／写入保护修正，不添加字段、表、偏好键或语义迁移；appearance 模块仍 v1，search 模块仍 v2，Dexie v8、备份文档 v5／信封 v1 均保持。未来外观结构不能通过伪造可读声明过滤；仅下文明确的会话／绘图参数区允许过滤。

文档 v5 要求 `compatibility.minimumReaderVersion: 5`，当前顶层必需能力为空，模块集合必须恰好匹配基础模块和实际存在的绘图类别。旧 v4 仍要求最低读者 4 及固定七模块。模块声明包含 `version`、`minimumReaderVersion`、`requiredCapabilities`；最低读者超过当前读者或未知必需能力时要求升级。只有版本较新的 `session` 或 `drawingSettings` 模块声明可由当前读者读取时，才允许在已声明参数区过滤未知可选项，然后按当前语义校验。

允许区限于助手 `defaultConfig`、对话 `settings.config`／`creationConfig.config` 和历史 `generationConfig` 内的会话参数、数值设置及已知协议的思考参数，以及 `drawing.settings` 与嵌套 `openai`／`gemini`／`grok`／`seedream` 参数。未知安全／输出模式／响应结构字段拒绝，不作为普通可选项过滤。未知协议、模型 ID、凭据、安全字段、资源引用、草稿身份／prompt／references、预设正文结构、任意顶层／行字段及不支持的结构变化仍严格拒绝。可选字段名称受格式与安全词限制；未知值不进入请求、日志或兼容报告。

先检查原始文档预算，再克隆、转换、完整校验，最后形成恢复计划。过滤报告只含路径和计数，预览／结果说明再次保存或导出可能丢失参数，并要求保留原始备份文件。私有偏好 `ayase-studio.data-compatibility.v1` 保留路径，纳入恢复日志的快照／回滚；再次导出将路径加入兼容元数据并持续警告。它不保存被过滤值，也不改写源文件。恢复不下载 URL、不访问来源路径、不发送供应商请求。

v1–v4 文档继续按各自原始合同读取：v1–v3 不获得宽松参数过滤，v4 保留 #105 的限定会话兼容合同，不接受绘图区／模块／绘图过滤路径。v5 不能让已发布旧客户端自动读懂新格式，任意未来结构或语义也不会自动迁移。格式与加密细节见 [AYASE-BACKUP.md](AYASE-BACKUP.md)。

## 自动检查的能力边界

`npm.cmd run check:data-contracts` 是 `npm.cmd run check` 的一部分。AST 检查读取当前静态 Dexie `stores` 声明、追踪 `getItem`／`setItem`／`removeItem` 的可解析键（含导入常量和辅助函数参数），比较表／偏好注册，并分别比较 `included` 表与 `backupTables`、`projected` 表与 `projectedBackupTables`，防止投影表作为原始 rows 导出。新增未注册入口、过期注册和表备份策略漂移应失败。测试源码被排除，不读取应用数据或凭据。

任意动态拼接或运行时计算的存储键不保证被静态发现；持久键应使用可静态解析的声明，无法避免的动态入口须由人工登记、审查和专项测试覆盖。字段覆盖仅保护关联到实际 TypeScript 类型的已声明字段；不能代替嵌套策略、真实投影、语义校验、资源检查或独立审查。

## 开发与验收要求

每次数据变化同步类型／策略／注册、读取和导出投影、版本及迁移／默认政策、相关文档和确定性测试。测试按变化覆盖旧／当前版本、跨多个版本与重复读取、默认值、非法／未来结构零写入、允许参数过滤与拒绝边界、报告的预览／重启／再次导出及事务／日志回滚。使用合成数据和独立数据库，不读取真实用户数据、凭据或请求供应商。

运行数据契约检查及相关测试，然后按 [DEVELOPMENT.md](DEVELOPMENT.md#required-verification-before-handoff) 完成适当门禁。数据格式、迁移、模块协议、安全或发布门禁变化必须经未参与实施的独立审查者在独立上下文中只读审查（Codex 继续使用 `comprehensive_reviewer`／高推理档位，Antigravity 使用等效独立只读审查或交由另一方交叉复核；若双方均修改过同一批重大变更，须由未参与实施的独立审查者复核最终 diff）；主代理核对证据和修复。通过局部测试不代表原生文件窗口、真实恢复、断电或跨版本发布验收。

#93 本地接入设置／预设、恢复和维护协调；合并／副本保留本机设置，替换只改包含的绘图类别且保留 prompt／references，旧包／缺失类别不清空绘图。原始草稿／预设和普通表在同一日志及 Dexie 提交中保护；旧日志没有绘图快照时跳过该类别。任务、成果、图片、原生未决保存日志始终保留。#105 绘图接入及确定性跨版本样例已补齐；#93 本地代码门禁、定向回归与独立 Sol/high 审查完成。隔离浏览器恢复、浅深／自定义主题宽窄窗口视觉验收及 Tauri 编译／启动已有证据，实际原生窗口／文件窗口接受项和 #94 压力／桌面关闭重启仍待独立验收。当前状态见 [#105 记录](ISSUE-105-IMPLEMENTATION.md) 和 [#93 记录](ISSUE-93-IMPLEMENTATION.md)，不得以实现或门禁通过代替 Issue 完成／关闭。

2026-10-02 #105 收尾另补真实进程关闭后、新进程恢复 staging／applying 日志的隔离合成证据，验证快照精确回滚、原生日志附件清理及重复恢复；完成浏览器实际数据库三种策略、版本及加密预览验收。用户已确认本轮系统文件对话框／合成备份人工验收通过，#105 本地收尾完成。这不扩大上述 #94 完整应用生命周期／压力边界，详见 [本轮记录](ISSUE-105-IMPLEMENTATION.md#实际运行结果与人工交接)。
