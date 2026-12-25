import type { SessionConfig, NumericSetting } from "../chat/sessionConfig";
import type { AssistantPreset, Conversation, WorkspaceSelection } from "../chat/workspace";
import type { StoredChatMessage, ChatSnapshot } from "../chat/repository";
import type { ConnectionSettingsState, ProviderGroup, ConnectionProfile, ConfiguredModel, ConfiguredModelGroup } from "../chat/settings";
import type { SearchSettings, SearchConfiguration, TavilySearchSettings, ZhipuSearchSettings, DeepSeekSearchSettings } from "../search/settings";
import type { DeepSeekWebToolsSelection } from "../search/mode";
import type { SearchRecord, SearchSource, SearchCitation, ProviderReplay, SearchContinuation } from "../chat/nativeSearch";
import type { ChatMessage } from "../chat/types";
import type { ThinkingSettings } from "../chat/thinking";
import type { GeminiThinkingSettings } from "../chat/geminiThinking";
import type { SentAttachment } from "../chat/attachments";
import type { UserAvatar, AvatarCrop } from "../avatar/repository";
import type { AvatarLibraryEntry } from "../avatar/library";
import type { ProviderAvatarEntry } from "../avatar/providerAvatars";
import type { ProviderAvatarSelection } from "../avatar/brandIds";
import type { AppearancePreferences, BackgroundLibraryEntry } from "../appearance/appearance";
import type { DrawingDiagnostic, DrawingDraft, DrawingTask, DrawingResult, DrawingParameters, DrawingReference, GeminiDrawingOptions } from "../drawing/types";
import type { DrawingPromptPreset } from "../drawing/presets";
import type { AyaseDatabase, CherryImportRecord } from "./database";
import type { FieldPolicy } from "./dataContract";
import type { ConversationConfig } from "../chat/conversationConfig";
import type { RoundVersions } from "../chat/roundVersions";
import type { BackgroundFocus } from "../appearance/backgroundFocus";
import type { Table } from "dexie";
import type { GenerationMetrics } from "../chat/generationMetrics";
import type { TokenUsage } from "../chat/types";
import type { GeneralPreferences } from "../general/preferences";

// Infer the real row parameter, not toArray's final generic callback overload (which returns unknown).
type TableRow<T> = T extends Table<infer Row, infer _Key, infer _Insert> ? Row : never;

// Exhaustive policies: a new declared field cannot compile until its disposition is chosen.
// Nested persisted records have their own policies; resources still use their existing validators.
export const dataPolicies = {
  general: { version: "exclude", backgroundResident: "exclude", confirmBeforeExit: "exclude", checkUpdatesOnStartup: "exclude" } satisfies FieldPolicy<GeneralPreferences>,
  session: {
    version: "backup", systemInstruction: "backup", temperature: "backup", topP: "backup", topK: "backup",
    contextBudget: "backup", maxOutput: "backup", stream: "backup", dualSamplingConfirmed: "backup", customJson: "backup",
    webSearch: "backup", webSearchProvider: "backup", deepseekWebTools: "backup", geminiThinking: "backup", thinking: "backup", invalidStoredConfig: "backup",
  } satisfies FieldPolicy<SessionConfig>,
  deepseekWebTools: { search: "backup", readUrl: "backup" } satisfies FieldPolicy<DeepSeekWebToolsSelection>,
  numeric: { mode: "backup", value: "backup" } satisfies FieldPolicy<NumericSetting>,
  thinking: { choice: "backup", budget: "backup", includeSummary: "backup", effort: "backup" } satisfies FieldPolicy<ThinkingSettings>,
  geminiThinking: { choice: "backup", budget: "backup", includeSummary: "backup" } satisfies FieldPolicy<GeminiThinkingSettings>,
  assistants: { id: "backup", name: "backup", icon: "backup", avatar: "resource", defaultAvatar: "backup", sortOrder: "backup", defaultModelId: "backup", defaultConfig: "backup" } satisfies FieldPolicy<AssistantPreset>,
  conversations: { id: "backup", assistantId: "backup", title: "backup", titleNaming: "backup", createdAt: "backup", updatedAt: "backup", sortOrder: "backup", settings: "backup", creationConfig: "backup", overrides: "legacy" } satisfies FieldPolicy<Conversation>,
  chats: { id: "backup", updatedAt: "backup", messages: "backup", generationConfig: "legacy" } satisfies FieldPolicy<ChatSnapshot>,
  messages: { id: "backup", role: "backup", content: "backup", status: "backup", replyToId: "backup", editedAt: "backup", thinkingSummary: "backup", generationModel: "backup", generationMetrics: "backup", attachments: "resource", search: "backup", source: "backup", providerReplay: "backup", roundVersions: "backup", continuation: "exclude" } satisfies FieldPolicy<StoredChatMessage>,
  generationMetrics: { version: "backup", protocol: "backup", streaming: "backup", status: "backup", elapsedMs: "backup", firstTextMs: "backup", firstThinkingMs: "backup", usage: "backup", usageComplete: "backup" } satisfies FieldPolicy<GenerationMetrics>,
  tokenUsage: { inputTokens: "backup", outputTokens: "backup", totalTokens: "backup", uncachedInputTokens: "backup", cacheReadTokens: "backup", cacheWriteTokens: "backup", reasoningTokens: "backup" } satisfies FieldPolicy<TokenUsage>,
  workspace: { id: "backup", activeAssistantId: "backup", lastSelected: "backup" } satisfies FieldPolicy<WorkspaceSelection>,
  avatarLibrary: { id: "backup", name: "backup", version: "backup", avatar: "resource" } satisfies FieldPolicy<AvatarLibraryEntry>,
  avatar: { original: "resource", thumbnail: "resource", crop: "backup", source: "backup" } satisfies FieldPolicy<UserAvatar>,
  crop: { x: "backup", y: "backup", zoom: "backup" } satisfies FieldPolicy<AvatarCrop>,
  userAvatar: { id: "backup", value: "resource" } as const satisfies FieldPolicy<TableRow<AyaseDatabase["userAvatar"]>>,
  cherryImports: { id: "backup", assistantId: "backup", conversationIds: "backup" } satisfies FieldPolicy<CherryImportRecord>,
  legacyConversationConfigs: { id: "backup", generationConfig: "backup", lastUsedModelId: "backup" } as const satisfies FieldPolicy<TableRow<AyaseDatabase["legacyConversationConfigs"]>>,
  conversationConfig: { modelId: "backup", config: "backup" } satisfies FieldPolicy<ConversationConfig>,
  creationConfig: { modelId: "backup", config: "backup" } satisfies FieldPolicy<NonNullable<Conversation["creationConfig"]>>,
  avatarSource: { resourceId: "backup", version: "backup" } satisfies FieldPolicy<NonNullable<UserAvatar["source"]>>,
  providerAvatar: { kind: "backup", id: "resource" } satisfies FieldPolicy<ProviderAvatarSelection>,
  providerAvatars: { id: "backup", value: "resource" } satisfies FieldPolicy<ProviderAvatarEntry>,
  messageSource: { source: "backup", id: "backup", createdAt: "backup", unavailableAttachments: "backup" } satisfies FieldPolicy<NonNullable<StoredChatMessage["source"]>>,
  roundVersions: { selected: "backup", pairs: "backup" } satisfies FieldPolicy<RoundVersions>,
  backgroundFocus: { x: "backup", y: "backup", zoom: "backup" } satisfies FieldPolicy<BackgroundFocus>,
  connections: { version: "backup", providers: "backup", activeModelId: "backup", builtinsInitialized: "backup" } satisfies FieldPolicy<ConnectionSettingsState>,
  provider: { id: "backup", name: "backup", connections: "backup", presetId: "backup", avatar: "resource" } satisfies FieldPolicy<ProviderGroup>,
  connection: { id: "backup", name: "backup", protocol: "backup", baseUrl: "backup", apiKey: "credential", models: "backup", modelGroups: "backup", presetProtocol: "backup" } satisfies FieldPolicy<ConnectionProfile>,
  model: { id: "backup", modelId: "backup", displayName: "backup", groupId: "backup" } satisfies FieldPolicy<ConfiguredModel>,
  modelGroup: { id: "backup", name: "backup" } satisfies FieldPolicy<ConfiguredModelGroup>,
  search: { version: "backup", exaMcp: "backup", exaApi: "backup", tavily: "backup", zhipu: "backup", deepseek: "backup" } satisfies FieldPolicy<SearchConfiguration>,
  searchProfile: { version: "backup", baseUrl: "backup", apiKey: "credential", numResults: "backup" } satisfies FieldPolicy<SearchSettings>,
  tavilyProfile: { version: "backup", baseUrl: "backup", apiKey: "credential", numResults: "backup", enabled: "backup", searchDepth: "backup" } satisfies FieldPolicy<TavilySearchSettings>,
  zhipuProfile: { version: "backup", baseUrl: "backup", apiKey: "credential", numResults: "backup", enabled: "backup", searchEngine: "backup" } satisfies FieldPolicy<ZhipuSearchSettings>,
  deepseekProfile: { version: "backup", baseUrl: "backup", apiKey: "credential", numResults: "backup", enabled: "backup" } satisfies FieldPolicy<DeepSeekSearchSettings>,
  searchRecord: { provider: "backup", warning: "backup", enabled: "backup", status: "backup", sources: "backup", citations: "backup", queries: "backup", suggestionHtml: "backup", error: "backup" } satisfies FieldPolicy<SearchRecord>,
  searchSource: { id: "backup", url: "backup", title: "backup", excerpt: "backup" } satisfies FieldPolicy<SearchSource>,
  citation: { start: "backup", end: "backup", sourceIds: "backup" } satisfies FieldPolicy<SearchCitation>,
  replay: { protocol: "backup", scope: "backup", content: "backup", responses: "backup" } satisfies FieldPolicy<ProviderReplay>,
  // Existing local continuation stays excluded from portable backups; edit reads check its full structure.
  continuation: { config: "exclude", model: "exclude", baseUrl: "exclude", scope: "exclude", messages: "exclude" } satisfies FieldPolicy<SearchContinuation>,
  continuationMessage: { role: "exclude", content: "exclude", search: "exclude", providerReplay: "exclude", attachments: "exclude" } satisfies FieldPolicy<ChatMessage>,
  attachment: { reference: "resource", name: "backup", size: "backup", mimeType: "backup" } satisfies FieldPolicy<SentAttachment>,
  appearance: {
    colorPreset: "backup", themeMode: "backup", fontScale: "backup", accentColor: "backup", userBubbleColor: "backup", unifiedThemeColor: "backup",
    canvasColor: "backup", assistantBubbleColor: "backup", unifiedTransparency: "backup", chromeTransparency: "backup", sidebarTransparency: "backup",
    composerTransparency: "backup", assistantBubbleMode: "backup", assistantBubbleTransparency: "backup", backgroundReference: "resource", backgroundFocus: "backup",
    sidebarGlassEnabled: "backup", composerGlassEnabled: "backup",
    backgroundFit: "backup", backgroundMask: "backup", backgroundBlur: "backup", backgroundLibrary: "resource", backgroundEnabled: "backup", backgroundName: "backup",
  } satisfies FieldPolicy<AppearancePreferences>,
  background: { id: "backup", name: "backup", reference: "resource", focus: "backup", fit: "backup", mask: "backup", blur: "backup" } satisfies FieldPolicy<BackgroundLibraryEntry>,
  // #110 retains old durable references for compatibility; new Blob/managed selections are session-only.
  drawingDraft: { id: "exclude", prompt: "exclude", aspectRatio: "backup", resolution: "backup", modelId: "backup", openai: "backup", gemini: "backup", grok: "backup", seedream: "backup", count: "backup", concurrency: "backup", completionSound: "backup", reusedProtocol: "backup", references: "exclude" } satisfies FieldPolicy<DrawingDraft>,
  drawingGrok: { modelVersion: "backup", aspectRatio: "backup", resolution: "backup", quality: "backup" } satisfies FieldPolicy<NonNullable<DrawingDraft["grok"]>>,
  drawingSeedream: { modelVersion: "backup", size: "backup", outputFormat: "backup", watermark: "backup" } satisfies FieldPolicy<NonNullable<DrawingDraft["seedream"]>>,
  drawingOpenai: { size: "backup", quality: "backup", outputFormat: "backup", svgModel: "backup", frameCount: "backup", frameDurationMs: "backup" } satisfies FieldPolicy<NonNullable<DrawingDraft["openai"]>>,
  drawingGemini: { temperature: "backup", safetyThreshold: "backup", outputMode: "backup", thinkingLevel: "backup", background: "backup" } satisfies FieldPolicy<GeminiDrawingOptions>,
  drawingPresets: { id: "backup", name: "backup", content: "backup", createdAt: "backup", updatedAt: "backup" } satisfies FieldPolicy<DrawingPromptPreset>,
  drawingTasks: { id: "exclude", createdAt: "exclude", updatedAt: "exclude", status: "exclude", parameters: "exclude", responseText: "exclude", error: "exclude", batchId: "exclude", queueOrder: "exclude", startedAt: "exclude", finishedAt: "exclude", sourceTaskId: "exclude", diagnostic: "exclude", recovery: "exclude" } satisfies FieldPolicy<DrawingTask>,
  drawingDiagnostic: { category: "exclude", httpStatus: "exclude", reasonCode: "exclude" } satisfies FieldPolicy<DrawingDiagnostic>,
  drawingResults: { id: "exclude", taskId: "exclude", createdAt: "exclude", parameters: "exclude", responseText: "exclude", reference: "exclude", mime: "exclude", size: "exclude", width: "exclude", height: "exclude" } satisfies FieldPolicy<DrawingResult>,
  drawingParameters: { prompt: "exclude", providerId: "exclude", connectionId: "exclude", configuredModelId: "exclude", modelId: "exclude", modelName: "exclude", baseUrl: "exclude", references: "exclude", protocol: "exclude", aspectRatio: "exclude", resolution: "exclude", gemini: "exclude", size: "exclude", quality: "exclude", modelVersion: "exclude", outputFormat: "exclude", svgModel: "exclude", frameCount: "exclude", frameDurationMs: "exclude", watermark: "exclude" } satisfies FieldPolicy<DrawingParameters>,
  drawingReference: { id: "exclude", reference: "exclude", mime: "exclude", size: "exclude", width: "exclude", height: "exclude", name: "exclude", digest: "exclude" } satisfies FieldPolicy<DrawingReference>,
} as const;
