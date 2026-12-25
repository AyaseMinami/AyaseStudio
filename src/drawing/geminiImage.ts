import type { FetchLike } from "../chat/types";
import { resolveImageGenerationEndpoint } from "../chat/urlResolution";
import type { DrawingDiagnostic, DrawingGenerationOutput, DrawingImageInput, DrawingParameters, ImageGenerationTransport } from "./types";

import { ImageGenerationError, MAX_TASK_IMAGE_BYTES, normalizeDrawingResponseText, normalizeImageResponseData, readBoundedImageResponse } from "./imageResponse";
import { geminiSafetyCategories, validGeminiDrawingOptions } from "./geminiOptions";
export { ImageGenerationError } from "./imageResponse";

export const drawingAspectRatios = ["auto", "1:1", "1:4", "4:1", "1:8", "8:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;
export const drawingResolutions = ["auto", "512", "1K", "2K", "4K", "8K"] as const;
function record(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }

const promptBlockDiagnostics: Record<string, { reasonCode: NonNullable<DrawingDiagnostic["reasonCode"]>; message: string }> = {
  SAFETY: { reasonCode: "PROMPT_BLOCKED_SAFETY", message: "本次生成被服务的安全规则拦截（输入拦截：SAFETY）。" },
  PROHIBITED_CONTENT: { reasonCode: "PROMPT_BLOCKED_PROHIBITED_CONTENT", message: "本次生成被服务的合规规则拦截（输入拦截：PROHIBITED_CONTENT）。" },
  BLOCKLIST: { reasonCode: "PROMPT_BLOCKED_BLOCKLIST", message: "本次生成被服务的禁用词规则拦截（输入拦截：BLOCKLIST）。" },
  IMAGE_SAFETY: { reasonCode: "PROMPT_BLOCKED_IMAGE_SAFETY", message: "本次生成被服务的图像安全规则拦截（输入拦截：IMAGE_SAFETY）。" },
  MODEL_ARMOR: { reasonCode: "PROMPT_BLOCKED_MODEL_ARMOR", message: "本次生成被服务的安全规则拦截（输入拦截：MODEL_ARMOR）。" },
  JAILBREAK: { reasonCode: "PROMPT_BLOCKED_JAILBREAK", message: "本次生成被服务的安全规则拦截（输入拦截：JAILBREAK）。" },
  OTHER: { reasonCode: "PROMPT_BLOCKED_OTHER", message: "本次生成被服务的安全规则拦截（输入拦截：OTHER）。" },
};

const finishReasonDiagnostics: Record<string, { category: DrawingDiagnostic["category"]; reasonCode: NonNullable<DrawingDiagnostic["reasonCode"]>; message: string }> = {
  SAFETY: { category: "safety-blocked", reasonCode: "SAFETY", message: "本次生成被服务的安全规则拦截（SAFETY）。" },
  IMAGE_SAFETY: { category: "safety-blocked", reasonCode: "IMAGE_SAFETY", message: "本次生成被服务的图像安全规则拦截（IMAGE_SAFETY）。" },
  PROHIBITED_CONTENT: { category: "safety-blocked", reasonCode: "PROHIBITED_CONTENT", message: "本次生成被服务的合规规则拦截（PROHIBITED_CONTENT）。" },
  IMAGE_PROHIBITED_CONTENT: { category: "safety-blocked", reasonCode: "IMAGE_PROHIBITED_CONTENT", message: "本次生成被服务的图像合规规则拦截（IMAGE_PROHIBITED_CONTENT）。" },
  BLOCKLIST: { category: "safety-blocked", reasonCode: "BLOCKLIST", message: "本次生成被服务的禁用词规则拦截（BLOCKLIST）。" },
  SPII: { category: "safety-blocked", reasonCode: "SPII", message: "本次生成因敏感个人信息规则被服务拦截（SPII）。" },
  RECITATION: { category: "safety-blocked", reasonCode: "RECITATION", message: "本次生成因版权或复诵规则被服务拦截（RECITATION）。" },
  IMAGE_RECITATION: { category: "safety-blocked", reasonCode: "IMAGE_RECITATION", message: "本次生成因图像版权或复诵规则被服务拦截（IMAGE_RECITATION）。" },
  LANGUAGE: { category: "safety-blocked", reasonCode: "LANGUAGE", message: "本次生成因语言策略限制被服务拦截（LANGUAGE）。" },
  NO_IMAGE: { category: "no-image", reasonCode: "NO_IMAGE", message: "绘图服务未产出图片（NO_IMAGE）；若开启了“仅图片”，可尝试改用“文字＋图片”或调整提示词。" },
  IMAGE_OTHER: { category: "generation-interrupted", reasonCode: "IMAGE_OTHER", message: "绘图服务生图异常中断（IMAGE_OTHER），并非安全拦截，可尝试重新生成。" },
  MAX_TOKENS: { category: "generation-interrupted", reasonCode: "MAX_TOKENS", message: "绘图输出达到服务端长度上限（MAX_TOKENS），未完整返回图片。" },
  OTHER: { category: "generation-interrupted", reasonCode: "OTHER", message: "绘图生成在服务端异常中断（OTHER），未完整返回图片。" },
  FINISH_REASON_UNSPECIFIED: { category: "generation-interrupted", reasonCode: "FINISH_REASON_UNSPECIFIED", message: "绘图生成未正常完成（FINISH_REASON_UNSPECIFIED），未完整返回图片。" },
};

export function validateDrawingParameters(parameters: DrawingParameters): asserts parameters is Extract<DrawingParameters, { protocol: "gemini-image" }> {
  if (parameters.protocol !== "gemini-image") throw new ImageGenerationError("绘图协议与参数不匹配。");
  resolveImageGenerationEndpoint(parameters.baseUrl, parameters.modelId);
  if (!parameters.prompt.trim()) throw new ImageGenerationError("提示词不能为空。");
  if (parameters.gemini !== undefined && !validGeminiDrawingOptions(parameters.gemini)) {
    throw new ImageGenerationError("Gemini 绘图参数无效，请重新设置。");
  }
  if (!(drawingAspectRatios as readonly string[]).includes(parameters.aspectRatio) || !(drawingResolutions as readonly string[]).includes(parameters.resolution)) {
    throw new ImageGenerationError("绘图参数无效，请重新选择宽高比和分辨率。");
  }
}

export function parseGeminiResponse(value: unknown): DrawingGenerationOutput {
  if (!record(value)) throw new ImageGenerationError("绘图服务返回了无效响应。");
  if (record(value.promptFeedback) && value.promptFeedback.blockReason && value.promptFeedback.blockReason !== "BLOCK_REASON_UNSPECIFIED") {
    const matched = typeof value.promptFeedback.blockReason === "string"
      && Object.prototype.hasOwnProperty.call(promptBlockDiagnostics, value.promptFeedback.blockReason)
      ? promptBlockDiagnostics[value.promptFeedback.blockReason] : undefined;
    throw new ImageGenerationError(matched?.message ?? "本次生成被服务的安全规则拦截。", "failed", "safety-blocked", undefined, matched?.reasonCode);
  }
  if (value.error) throw new ImageGenerationError("绘图服务返回了错误。", "failed", "rejected");
  if (!Array.isArray(value.candidates) || value.candidates.length !== 1 || !record(value.candidates[0])) {
    if (Array.isArray(value.candidates) && value.candidates.length === 0) {
      throw new ImageGenerationError("绘图服务未返回有效的单个候选结果。", "failed", "no-image", undefined, "EMPTY_CANDIDATES");
    }
    throw new ImageGenerationError("绘图服务未返回有效的单个候选结果。");
  }
  const candidate = value.candidates[0];
  if (candidate.finishReason && candidate.finishReason !== "STOP") {
    const matched = typeof candidate.finishReason === "string"
      && Object.prototype.hasOwnProperty.call(finishReasonDiagnostics, candidate.finishReason)
      ? finishReasonDiagnostics[candidate.finishReason] : undefined;
    throw new ImageGenerationError(
      matched?.message ?? "绘图结果未完整生成（服务端返回非正常结束状态）。",
      "failed", matched?.category ?? "generation-interrupted", undefined, matched?.reasonCode,
    );
  }
  if (!record(candidate.content) || !Array.isArray(candidate.content.parts)) {
    throw new ImageGenerationError("绘图服务未返回图片。", "failed", "no-image", undefined, "EMPTY_CONTENT");
  }
  const images: DrawingImageInput[] = [];
  const textBlocks: string[] = [];
  let pendingText = "";
  let totalBytes = 0;
  for (const part of candidate.content.parts) {
    if (!record(part) || part.thought === true) continue;
    if (typeof part.text === "string") pendingText += part.text;
    const inline = part.inlineData ?? part.inline_data;
    if (inline === undefined) continue;
    if (pendingText.trim()) textBlocks.push(pendingText);
    pendingText = "";
    if (!record(inline)) throw new ImageGenerationError("绘图服务返回了无效图片字段。");
    const mime = inline.mimeType ?? inline.mime_type;
    if (typeof mime !== "string" || !["image/png", "image/jpeg", "image/webp"].includes(mime)) throw new ImageGenerationError("绘图服务返回了无效图片格式。");
    const { data, bytes } = normalizeImageResponseData(inline.data, mime);
    totalBytes += bytes;
    if (totalBytes > MAX_TASK_IMAGE_BYTES || images.length >= 8) throw new ImageGenerationError("绘图结果超出本地保存限制。");
    images.push({ mime: mime as string, data });
  }
  if (pendingText.trim()) textBlocks.push(pendingText);
  const responseText = normalizeDrawingResponseText(textBlocks);
  if (!images.length) {
    throw new ImageGenerationError("绘图服务未返回图片；可能只返回了文本或拒绝说明。", "failed", "no-image", undefined,
      responseText ? "TEXT_ONLY_RESPONSE" : "EMPTY_CONTENT", responseText);
  }
  return { images, ...(responseText !== undefined ? { responseText } : {}) };
}

export function parseGeminiImages(value: unknown): DrawingImageInput[] {
  return parseGeminiResponse(value).images;
}

export function createGeminiImageTransport(fetcher: FetchLike): ImageGenerationTransport<DrawingGenerationOutput> {
  return { async generate(parameters, apiKey, signal, references = []) {
    validateDrawingParameters(parameters);
    if (!apiKey.trim()) throw new ImageGenerationError("请先在设置中填写绘图连接的 API Key。");
    if (signal.aborted) throw new ImageGenerationError("请求尚未发出，已取消。");
    const endpoint = resolveImageGenerationEndpoint(parameters.baseUrl, parameters.modelId);
    const imageConfig = {
      ...(parameters.aspectRatio !== "auto" ? { aspectRatio: parameters.aspectRatio } : {}),
      ...(parameters.resolution !== "auto" ? { imageSize: parameters.resolution } : {}),
      ...(parameters.gemini?.background !== undefined ? { background: parameters.gemini.background.toUpperCase() } : {}),
    };
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(() => controller.abort(), 400_000);
    try {
      const response = await fetcher(endpoint, {
        method: "POST", redirect: "error", credentials: "omit", signal: controller.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey.trim() },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: parameters.prompt.trim() },
          ...references.map(image => ({ inlineData: { mimeType: image.mime, data: image.data } }))] }],
          ...(parameters.gemini?.safetyThreshold !== undefined ? { safetySettings: geminiSafetyCategories.map(category => ({
            category, threshold: parameters.gemini!.safetyThreshold,
          })) } : {}),
          generationConfig: { candidateCount: 1, responseModalities: parameters.gemini?.outputMode === "image" ? ["IMAGE"] : ["TEXT", "IMAGE"],
            ...(parameters.gemini?.thinkingLevel !== undefined ? { thinkingConfig: { thinkingLevel: parameters.gemini.thinkingLevel.toUpperCase() } } : {}),
            ...(parameters.gemini?.temperature !== undefined ? { temperature: parameters.gemini.temperature } : {}),
            ...(Object.keys(imageConfig).length ? { imageConfig } : {}) } }),
      });
      if ((response.status >= 300 && response.status < 400) || response.redirected || (response.url && response.url !== endpoint)) {
        await response.body?.cancel().catch(() => undefined);
        throw new ImageGenerationError(`绘图服务重定向已拒绝（HTTP ${response.status}），服务端结果未知。`, "unknown");
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        // Provider text is intentionally not retained; it may echo credentials or private prompts.
        throw new ImageGenerationError(`绘图请求失败（HTTP ${response.status}）。`, response.status >= 500 ? "unknown" : "failed",
          response.status === 429 ? "rate-limited" : response.status >= 500 ? "network-unknown" : "rejected", response.status);
      }
      const text = await readBoundedImageResponse(response, controller.signal);
      let value: unknown;
      try { value = JSON.parse(text); } catch { throw new ImageGenerationError("绘图服务返回的 JSON 无法解析。"); }
      return parseGeminiResponse(value);
    } catch (error) {
      if (error instanceof ImageGenerationError) throw error;
      throw new ImageGenerationError("网络中断、请求超时或请求已停止，服务端结果未知。请勿自动重发。", "unknown");
    } finally { clearTimeout(timeout); signal.removeEventListener("abort", abort); }
  } };
}
