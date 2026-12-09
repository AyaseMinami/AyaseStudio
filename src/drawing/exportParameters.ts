import type { DrawingExportParameters, DrawingParameters } from "./types";

/** Match submitted option fields, not provider defaults or arbitrary stored keys. */
export function drawingExportParameters(parameters: DrawingParameters): DrawingExportParameters {
  const common = { prompt: parameters.prompt, model: parameters.modelId, protocol: parameters.protocol };
  if (parameters.protocol === "grok-images") return { ...common, model_version: parameters.modelVersion,
    ...(parameters.aspectRatio !== "auto" ? { aspect_ratio: parameters.aspectRatio } : {}),
    ...(parameters.resolution !== "auto" ? { resolution: parameters.resolution } : {}),
    ...(parameters.quality !== "auto" ? { quality: parameters.quality } : {}) };
  if (parameters.protocol === "seedream-images") return { ...common, model_version: parameters.modelVersion,
    ...(parameters.size !== "auto" ? { size: parameters.size } : {}),
    ...(parameters.outputFormat !== "auto" ? { output_format: parameters.outputFormat } : {}),
    ...(parameters.watermark !== "auto" ? { watermark: parameters.watermark === "on" } : {}) };
  return parameters.protocol === "gemini-image"
    ? { ...common, api_type: "gemini",
      ...(parameters.aspectRatio !== "auto" ? { aspect_ratio: parameters.aspectRatio } : {}),
      ...(parameters.gemini?.temperature !== undefined ? { temperature: parameters.gemini.temperature } : {}),
      ...(parameters.gemini?.thinkingLevel !== undefined ? { thinking_level: parameters.gemini.thinkingLevel } : {}),
      ...(parameters.gemini?.background !== undefined ? { background: parameters.gemini.background } : {}),
      ...(parameters.gemini?.safetyThreshold !== undefined ? { safety_threshold: parameters.gemini.safetyThreshold } : {}),
      ...(parameters.gemini?.outputMode !== undefined ? { response_modalities: parameters.gemini.outputMode === "image"
        ? ["IMAGE" as const] : ["TEXT" as const, "IMAGE" as const] } : {}),
      ...(parameters.resolution !== "auto" ? { resolution: parameters.resolution } : {}) }
    : { ...common, api_type: "gpt",
      ...(parameters.outputFormat !== undefined ? { output_format: parameters.outputFormat } : {}),
      ...(parameters.outputFormat === "svg" && parameters.svgModel?.trim() ? { svg_model: parameters.svgModel.trim() } : {}),
      ...(parameters.outputFormat === "gif" && parameters.frameCount !== undefined ? { frame_count: parameters.frameCount } : {}),
      ...(parameters.outputFormat === "gif" && parameters.frameDurationMs !== undefined ? { frame_duration_ms: parameters.frameDurationMs } : {}),
      ...(parameters.size !== "auto" ? { size: parameters.size } : {}),
      ...(parameters.quality !== "auto" ? { quality: parameters.quality } : {}) };
}
