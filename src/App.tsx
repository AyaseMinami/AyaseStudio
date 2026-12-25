import "./App.css";

import { useCallback, useEffect, useRef, useState } from "react";
import { useUserAvatar } from "./avatar/useUserAvatar";

import { useAppearance } from "./appearance/useAppearance";
import { BackgroundFocusDialog } from "./ui/settings/BackgroundFocusDialog";
import { BackgroundImage } from "./ui/settings/BackgroundImage";
import { useChatSession } from "./chat/useChatSession";
import { getThinkingSettings } from "./chat/thinking";
import { resolveDeepSeekWebTools } from "./search/mode";
import { AppShell, type AppPage } from "./ui/AppShell";
import { ChatWorkspace } from "./ui/chat/ChatWorkspace";
import { DrawingWorkspace } from "./ui/drawing/DrawingWorkspace";
import { useDrawingWorkspace } from "./drawing/useDrawingWorkspace";
import { useConfirmation } from "./ui/useConfirmation";
import type { GeneralSettingsState } from "./general/preferences";
import type { RegisterExitGuard, InstallUpdate, ExitGuard } from "./general/lifecycle";
import { useApplicationUpdate } from "./update/useApplicationUpdate";
import { UpdateInstallBlocked } from "./update/controller";
import { UpdateNotice } from "./ui/UpdateNotice";
import { openDrawingOutputDirectory } from "./drawing/runtime";
import { getDrawingModels } from "./chat/settings";
import { ChatHeader } from "./ui/chat/ChatHeader";
import { ConversationNavigation } from "./ui/chat/ConversationNavigation";
import { useConversationNavigation } from "./ui/chat/useConversationNavigation";
import { useChatLayout } from "./ui/chat/useChatLayout";
import {
  SettingsWorkspace,
  type SettingsSection,
} from "./ui/settings/SettingsWorkspace";

export function isUpdateInstallBlocked(state: {
  chatBackupDisabled: boolean;
  backgroundBusy: boolean;
  avatarBusy: boolean;
  drawingReady: boolean;
  drawingClosing: boolean;
  drawingBusy: boolean;
  drawingSubmitting: boolean;
  drawingManagementBusy: boolean;
  drawingPresetsBusy: boolean;
  drawingReferencesBusy: boolean;
  drawingHasQueuedTask: boolean;
}): boolean {
  return (
    state.chatBackupDisabled
    || state.backgroundBusy
    || state.avatarBusy
    || !state.drawingReady
    || state.drawingClosing
    || state.drawingBusy
    || state.drawingSubmitting
    || state.drawingManagementBusy
    || state.drawingPresetsBusy
    || state.drawingReferencesBusy
    || state.drawingHasQueuedTask
  );
}

function App({ general, registerExitGuard, installUpdate, settingsRequest = 0 }: {
  general?: GeneralSettingsState; registerExitGuard?: RegisterExitGuard; installUpdate?: InstallUpdate; settingsRequest?: number;
}) {
  const [activePage, setActivePage] = useState<AppPage>(window.location.hash === "#data" ? "settings" : "chat");
  const [activeSettingsSection, setActiveSettingsSection] =
    useState<SettingsSection>(window.location.hash === "#data" ? "data" : "general");
  const appearance = useAppearance();
  const avatar = useUserAvatar();
  const chatLayout = useChatLayout();
  const navigation = useConversationNavigation();
  const drawingCloseConfirmation = useConfirmation();
  const chatExit = useRef<Pick<ExitGuard, "prepare" | "cancel"> | null>(null);
  const registerCombinedGuard = useCallback<RegisterExitGuard>(guard => registerExitGuard!({
    prepare: async reason => {
      if (chatExit.current && !await chatExit.current.prepare(reason)) return false;
      try {
        const accepted = await guard.prepare(reason);
        if (!accepted) chatExit.current?.cancel();
        return accepted;
      } catch (error) { chatExit.current?.cancel(); throw error; }
    },
    cancel: () => { chatExit.current?.cancel(); guard.cancel(); },
  }), [registerExitGuard]);
  const drawing = useDrawingWorkspace(activePage === "drawing", drawingCloseConfirmation.confirm, registerExitGuard ? registerCombinedGuard : undefined);
  const [backupError, setBackupError] = useState<string>();
  const chat = useChatSession({
    externalBusy: drawing.busy || drawing.submitting || drawing.tasks.some(task => task.status === "queued") || drawing.closing,
    externalMaintenanceBusy: () => drawing.controller.getSnapshot().busy,
    onConfigurationRequired: () => {
      setActiveSettingsSection("connections");
      setActivePage("settings");
    },
  });
  chatExit.current = { prepare: chat.prepareForClose, cancel: chat.cancelClose };
  const [updateStartupReady, setUpdateStartupReady] = useState(false);
  useEffect(() => {
    if (chat.workspace.snapshot && !chat.workspace.busy && !chat.workspace.loadError) setUpdateStartupReady(true);
  }, [chat.workspace.snapshot, chat.workspace.busy, chat.workspace.loadError]);
  const update = useApplicationUpdate(async install => {
    if (!installUpdate) throw new UpdateInstallBlocked("当前环境无法准备安装，请使用官方下载入口。");
    if (isUpdateInstallBlocked({
      chatBackupDisabled: chat.backupDisabled,
      backgroundBusy: appearance.backgroundBusy,
      avatarBusy: avatar.busy,
      drawingReady: drawing.ready,
      drawingClosing: drawing.closing,
      drawingBusy: drawing.busy,
      drawingSubmitting: drawing.submitting,
      drawingManagementBusy: drawing.managementBusy,
      drawingPresetsBusy: drawing.presetsBusy,
      drawingReferencesBusy: drawing.referencesBusy,
      drawingHasQueuedTask: drawing.tasks.some(task => task.status === "queued"),
    }))
      throw new UpdateInstallBlocked("当前仍有聊天、绘图或维护任务，请等待任务结束后再次安装。");
    if (!await chat.prepareBackup()) throw new UpdateInstallBlocked("暂时无法保存当前状态，请等待当前操作完成后再次安装。");
    try { return await installUpdate(install); }
    finally { chat.cancelBackupPreparation(); }
  }, { enabled: !!general && !general.error && general.preferences.checkUpdatesOnStartup,
    ready: updateStartupReady && !chat.workspace.loadError });
  useEffect(() => { drawing.controller.updateSettings(chat.connectionSettings); }, [drawing.controller, chat.connectionSettings]);
  const handledSettingsRequest = useRef(0);
  useEffect(() => {
    if (settingsRequest <= handledSettingsRequest.current || chat.backupPreparing || drawing.closing) return;
    handledSettingsRequest.current = settingsRequest;
    setActiveSettingsSection("general");
    setActivePage("settings");
  }, [settingsRequest, chat.backupPreparing, drawing.closing]);
  const modelLabel = chat.activeProvider && chat.activeConnection && chat.activeModel
    ? `${chat.activeProvider.name} · ${chat.activeConnection.name} · ${chat.activeModel.displayName || chat.activeModel.modelId}`
    : `${chat.workspace.effective.modelId ? "模型已失效" : "未选择模型"} · 点击选择模型`;

  return (
    <AppShell activePage={activePage} onPageChange={setActivePage} interactionDisabled={chat.backupPreparing || drawing.closing}
      background={<div className="appearance-background-art"><BackgroundImage url={appearance.backgroundUrl} focus={appearance.backgroundFocus} fit={appearance.backgroundFit} blur={appearance.backgroundBlur} /></div>}>
      {drawingCloseConfirmation.dialog}
      {update.state.startupNotice && update.state.update && <UpdateNotice version={update.state.update.version}
        onDismiss={update.dismissNotice} onOpen={() => { update.dismissNotice(); setActiveSettingsSection("about"); setActivePage("settings"); }} />}
      {appearance.backgroundDraft && <BackgroundFocusDialog
        url={appearance.backgroundDraft.url} focus={appearance.backgroundDraft.focus} fit={appearance.backgroundFit} blur={appearance.backgroundBlur}
        error={appearance.backgroundError}
        onConfirm={(focus) => void appearance.confirmBackgroundFocus(focus)}
        onCancel={() => void appearance.cancelBackgroundFocus()} />}
      {activePage === "chat" ? (
        <ConversationNavigation workspace={chat.workspace} settings={chat.connectionSettings} generatingIds={chat.generatingConversationIds} navigation={navigation}
          toolbar={<ChatHeader conversationId={chat.workspace.conversation?.id} title={chat.workspace.conversation?.title ?? "新对话"}
            layout={chatLayout.layout} onToggleLayout={chatLayout.toggleLayout} isHydrated={chat.isHydrated}
            isGenerating={chat.isGenerating}
            isWorkspaceBusy={chat.workspace.isTemporarilyBusy}
            onClear={chat.clearConversation} />}>
        <ChatWorkspace hideHeader
          onDraftActivate={navigation.activateDraft}
          userAvatarUrl={avatar.url}
          assistant={chat.workspace.assistant}
          layout={chatLayout.layout}
          onToggleLayout={chatLayout.toggleLayout}
          key={chat.workspace.conversation?.id ?? "loading"}
          title={chat.workspace.conversation?.title ?? "新对话"}
          draft={chat.draft}
          draftSelection={chat.workspace.view.draftSelection}
          onDraftSelectionChange={chat.workspace.setDraftSelection}
          onBrowseHistory={chat.workspace.browseHistory}
          draftAttachments={chat.draftAttachments}
          attachmentBusy={chat.attachmentBusy}
          sendStatus={chat.sendStatus}
          contextPlan={chat.contextPlan}
          error={chat.error}
          isHydrated={chat.isHydrated}
          isWorkspaceBusy={chat.workspace.isTemporarilyBusy}
          isGenerating={chat.isGenerating}
          messages={chat.messages}
          messageActions={{ edit: chat.editMessage, editAndSend: chat.editAndSendMessage, delete: chat.deleteMessage, retry: chat.retryMessage, branch: chat.branchMessage, continue: chat.continueMessage, selectVersion: chat.selectRoundVersion }}
          messageActionsDisabled={!chat.isHydrated || chat.isGenerating}
          messageActionError={chat.workspace.operationError}
          modelId={chat.activeModel?.modelId}
          thinking={getThinkingSettings(chat.sessionConfig, chat.activeConnection?.protocol ?? "gemini-native")}
          onThinkingChange={(value) => void chat.setThinking(value)}
          searchMode={chat.searchMode}
          onSearchModeChange={(mode) => void chat.setSearchMode(mode)}
          deepseekWebTools={resolveDeepSeekWebTools(chat.sessionConfig)}
          onDeepSeekWebToolsChange={(tools) => void chat.setDeepSeekWebTools(tools)}
          protocol={chat.activeConnection?.protocol}
          protocolLabel={modelLabel}
          modelLabel={chat.activeModel?.displayName || chat.activeModel?.modelId || (chat.workspace.effective.modelId ? "模型已失效" : "选择模型")}
          modelPicker={{ settings: chat.connectionSettings, selectedModelId: chat.workspace.effective.modelId,
            disabled: !chat.isHydrated, error: chat.workspace.operationError ?? chat.workspace.loadError,
            onSelect: chat.setConversationModel }}
          onClear={chat.clearConversation}
          onDraftChange={chat.setDraft}
          onFiles={(files) => void chat.addFiles(files)}
          onRemoveAttachment={chat.removeDraftAttachment}
          onReadAttachment={chat.readAttachment}
          onSend={() => void chat.sendMessage()}
          onStop={chat.stopGeneration}
        />
        </ConversationNavigation>
      ) : activePage === "drawing" ? (
        <DrawingWorkspace draft={drawing.draft} references={drawing.references} preparation={drawing.preparation} onDraftChange={drawing.controller.setDraft}
          models={getDrawingModels(chat.connectionSettings)} tasks={drawing.tasks} results={drawing.results}
          selectedResultId={drawing.selectedResultId} previewUrl={drawing.previewUrl} previewError={drawing.previewError}
          ready={drawing.ready && !chat.maintenanceBusy} busy={drawing.busy} error={drawing.error}
          submitting={drawing.submitting} paused={drawing.paused} onPause={drawing.controller.pause} onResume={drawing.controller.resume}
          onGenerate={() => { if (!chat.maintenanceBusy) void drawing.controller.generate(chat.connectionSettings); }}
          onCancel={drawing.controller.cancel} onCancelPreparation={drawing.controller.cancelPreparation} onSelectResult={drawing.controller.selectResult}
          managementBusy={drawing.managementBusy} onCancelBatch={drawing.controller.cancelBatch}
          onRegenerate={id => void drawing.controller.regenerate(id)} onDeleteTasks={ids => void drawing.controller.deleteTasks(ids)}
          onExport={id => void drawing.controller.export(id)} onRetrySave={id => void drawing.controller.retrySave(id)}
          onOpenOutputDirectory={openDrawingOutputDirectory}
          onReuse={id => void drawing.controller.reuse(id)}
          onReuseTask={id => void drawing.controller.reuseTask(id)}
          onCopyTaskPrompt={id => void drawing.controller.copyTaskPrompt(id)}
          onCopyTaskText={id => void drawing.controller.copyTaskText(id)}
          presets={drawing.presets} presetsBusy={drawing.presetsBusy}
          onApplyPreset={drawing.controller.applyPreset} onCreatePreset={drawing.controller.createPreset}
          onUpdatePreset={drawing.controller.updatePreset} onDeletePreset={drawing.controller.deletePreset}
          onClearReferences={() => void drawing.controller.clearReferences()}
          readThumbnail={drawing.controller.readThumbnail} onPreviewActive={drawing.setPreviewActive}
          onDeleteResults={ids => void drawing.controller.deleteResults(ids)}
          onExportResults={(ids, withParameters, original) => void drawing.controller.exportResults(ids, withParameters, original)}
          onCopyPrompt={id => void drawing.controller.copyPrompt(id)}
          onCopyResultText={id => void drawing.controller.copyResultText(id)} notice={drawing.notice} closing={drawing.closing}
          referencesBusy={drawing.referencesBusy} onAddReferences={files => void drawing.controller.addReferences(files)}
          onRemoveReference={id => void drawing.controller.removeReference(id)}
          onMoveReference={(id, direction) => void drawing.controller.moveReference(id, direction)}
          onUseAsReference={id => void drawing.controller.useAsReference(id)} readReference={drawing.controller.readReference}
          onOutputSettings={() => { setActiveSettingsSection("general"); setActivePage("settings"); }}
          onConfigure={() => { setActiveSettingsSection("connections"); setActivePage("settings"); }} />
      ) : (
        <SettingsWorkspace
          general={general}
          dataImport={chat.dataImport}
          backupDisabled={chat.backupDisabled || appearance.backgroundBusy || avatar.busy || !drawing.ready || drawing.closing}
          backupError={backupError ?? chat.backupPreparationError}
          onBackup={() => {
            setBackupError(undefined);
            const drawingPrepared = drawing.controller.prepareMaintenance();
            const chatPrepared = chat.prepareBackup();
            void Promise.allSettled([drawingPrepared, chatPrepared]).then(([drawResult, chatResult]) => {
              if (drawResult.status === "fulfilled" && chatResult.status === "fulfilled" && chatResult.value) {
                window.location.hash = "backup"; window.location.reload();
              } else {
                drawing.controller.cancelMaintenance(); chat.cancelBackupPreparation();
                if (drawResult.status === "rejected") setBackupError(drawResult.reason instanceof Error ? drawResult.reason.message : "绘图维护准备失败，请重试。");
              }
            });
          }}
          avatar={avatar}
          activeSection={activeSettingsSection}
          appearance={{
            themeMode: appearance.themeMode,
            resolvedTheme: appearance.resolvedTheme,
            fontScale: appearance.fontScale,
            fontScaleError: appearance.fontScaleError,
            accentColor: appearance.accentColor,
            unifiedThemeColor: appearance.unifiedThemeColor,
            effectiveUserBubbleColor: appearance.effectiveUserBubbleColor,
            onUnifiedThemeColorChange: appearance.setUnifiedThemeColor,
            onUserBubbleColorChange: appearance.setUserBubbleColor,
            canvasColor: appearance.canvasColor,
            assistantBubbleColor: appearance.assistantBubbleColor,
            unifiedTransparency: appearance.unifiedTransparency,
            chromeTransparency: appearance.chromeTransparency,
            sidebarTransparency: appearance.sidebarTransparency,
            composerTransparency: appearance.composerTransparency,
            sidebarGlassEnabled: appearance.sidebarGlassEnabled,
            composerGlassEnabled: appearance.composerGlassEnabled,
            assistantBubbleMode: appearance.assistantBubbleMode,
            assistantBubbleTransparency: appearance.assistantBubbleTransparency,
            effectiveAccentColor: appearance.effectiveAccentColor,
            effectiveCanvasColor: appearance.effectiveCanvasColor,
            backgroundReference: appearance.backgroundReference,
            backgroundLibrary: appearance.backgroundLibrary,
            backgroundEnabled: appearance.backgroundEnabled,
            backgroundName: appearance.backgroundName,
            backgroundUrl: appearance.backgroundUrl,
            backgroundFocus: appearance.backgroundFocus,
            backgroundFit: appearance.backgroundFit,
            backgroundMask: appearance.backgroundMask,
            backgroundBlur: appearance.backgroundBlur,
            backgroundBusy: appearance.backgroundBusy,
            backgroundError: appearance.backgroundError,
            readabilityWarnings: appearance.readabilityWarnings,
            onThemeModeChange: appearance.setThemeMode,
            onFontScaleChange: appearance.setFontScale,
            colorPreset: appearance.colorPreset,
            onColorPresetChange: appearance.setColorPreset,
            onAccentColorChange: appearance.setAccentColor,
            onCanvasColorChange: appearance.setCanvasColor,
            onAssistantBubbleColorChange: appearance.setAssistantBubbleColor,
            onUnifiedTransparencyChange: appearance.setUnifiedTransparency,
            onChromeTransparencyChange: appearance.setChromeTransparency,
            onSidebarTransparencyChange: appearance.setSidebarTransparency,
            onComposerTransparencyChange: appearance.setComposerTransparency,
            onSidebarGlassEnabledChange: appearance.setSidebarGlassEnabled,
            onComposerGlassEnabledChange: appearance.setComposerGlassEnabled,
            onAssistantBubbleModeChange: appearance.setAssistantBubbleMode,
            onAssistantBubbleTransparencyChange: appearance.setAssistantBubbleTransparency,
            onEditBackgroundFocus: appearance.editBackgroundFocus,
            onBackgroundFitChange: appearance.setBackgroundFit,
            onBackgroundMaskChange: appearance.setBackgroundMask,
            onBackgroundBlurChange: appearance.setBackgroundBlur,
            onPrepareLibraryBackground: appearance.prepareLibraryBackground,
            onSaveLibraryBackground: appearance.saveLibraryBackground,
            onDiscardLibraryBackground: appearance.discardLibraryBackground,
            onResolveLibraryBackground: appearance.resolveLibraryBackground,
            onApplyLibraryBackground: appearance.applyLibraryBackground,
            onRemoveLibraryBackgrounds: appearance.removeLibraryBackgrounds,
            onRestoreBackground: appearance.restoreBackground,
            onRemoveBackground: appearance.removeBackground,
            onResetCustomAppearance: appearance.resetCustomAppearance,
          }}
          connection={{
            canSelectModel: !!chat.workspace.assistant && !chat.workspace.busy,
            connectionSettings: chat.connectionSettings,
            isStreaming: chat.isAnyGenerating || drawing.busy || drawing.submitting || drawing.tasks.some(task => task.status === "queued"),
            streamPreview: chat.workspace.assistant?.defaultConfig.stream ?? true,
            modelCatalogs: chat.modelCatalogs,
            modelTests: chat.modelTests,
            onAddConnection: chat.addConnection,
            onAddModel: chat.addModel,
            onAddProvider: chat.addProvider,
            onProviderAvatarChange: chat.changeProviderAvatar,
            onResetConnection: chat.resetPresetConnection,
            onCancelModelCatalogRefresh: chat.cancelModelCatalogRefresh,
            onCancelModelTest: chat.cancelModelTest,
            onConnectionChange: chat.updateConnection,
            onConnectionMove: chat.moveConnection,
            onDeleteConnection: chat.deleteConnection,
            onDeleteModel: chat.deleteModel,
            onDeleteProvider: chat.deleteProvider,
            onDeleteProviders: chat.deleteProviders,
            onDeleteConnections: chat.deleteConnections,
            onModelChange: chat.updateModel,
            onModelGroupCommand: chat.changeModelGroups,
            onProviderRename: chat.renameProvider,
            onProviderMove: chat.moveProvider,
            onRefreshModelCatalog: chat.refreshModelCatalog,
            onRunModelTest: chat.runModelTest,
            onSelectModel: chat.setActiveModel,
          }}
          update={update}
          onSectionChange={setActiveSettingsSection}
        />
      )}
    </AppShell>
  );
}

export default App;
