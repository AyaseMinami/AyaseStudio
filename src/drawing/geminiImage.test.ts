import { describe, expect, it, vi } from "vitest";
import { createGeminiImageTransport, ImageGenerationError, parseGeminiImages, parseGeminiResponse } from "./geminiImage";
import { MAX_DRAWING_RESPONSE_TEXT_CODE_POINTS, MAX_IMAGE_BYTES, MAX_IMAGE_RESPONSE_BODY_BYTES } from "./imageResponse";
import type { DrawingParameters } from "./types";
import { geminiSafetyCategories, geminiSafetyThresholds } from "./geminiOptions";

const parameters: DrawingParameters = { prompt: "A synthetic square", aspectRatio: "16:9", resolution: "2K",
  providerId: "p", connectionId: "c", configuredModelId: "m", modelId: "gemini-image-test", modelName: "test",
  protocol: "gemini-image", baseUrl: "https://example.test" };
const image = { mimeType: "image/png", data: "AQID" };
const body = { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "done" }, { inlineData: image }] } }] };
describe("Gemini image protocol", () => {
  it.each(["minimal", "medium", "high"] as const)("maps explicit drawing thinking %s without requesting thoughts", async thinkingLevel => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    await createGeminiImageTransport(fetcher).generate({ ...parameters, modelId: "gemini-nano-banana-2.1", gemini: { thinkingLevel } }, "test", new AbortController().signal);
    expect(fetcher.mock.calls[0][0]).toBe("https://example.test/v1beta/models/gemini-nano-banana-2.1:generateContent");
    const request = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(request.generationConfig.thinkingConfig).toEqual({ thinkingLevel: thinkingLevel.toUpperCase() });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it.each(geminiSafetyThresholds)("maps explicit threshold %s uniformly with temperature and IMAGE output", async safetyThreshold => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    await createGeminiImageTransport(fetcher).generate({ ...parameters,
      gemini: { temperature: 0, safetyThreshold, outputMode: "image" },
    }, "test", new AbortController().signal);
    const request = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(request.safetySettings).toEqual(geminiSafetyCategories.map(category => ({ category, threshold: safetyThreshold })));
    expect(request.generationConfig).toEqual({ candidateCount: 1, responseModalities: ["IMAGE"], temperature: 0,
      imageConfig: { aspectRatio: "16:9", imageSize: "2K" } });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it.each([{}, { outputMode: "text-image" }])("omits default temperature and safety settings: %j", async gemini => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    await createGeminiImageTransport(fetcher).generate({ ...parameters, gemini } as DrawingParameters, "test", new AbortController().signal);
    const request = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(request).not.toHaveProperty("safetySettings");
    expect(request.generationConfig).not.toHaveProperty("temperature");
    expect(request.generationConfig).not.toHaveProperty("thinkingConfig");
    expect(request.generationConfig.responseModalities).toEqual(["TEXT", "IMAGE"]);
  });
  it.each([0, 1, 2])("forwards explicit valid temperature %s", async temperature => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    await createGeminiImageTransport(fetcher).generate({ ...parameters, gemini: { temperature } }, "test", new AbortController().signal);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).generationConfig.temperature).toBe(temperature);
  });
  it.each(["transparent", "opaque"] as const)("maps background-only %s without aspectRatio or imageSize", async background => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    await createGeminiImageTransport(fetcher).generate({ ...parameters, modelId: "gemini-nano-banana-3", aspectRatio: "auto", resolution: "auto", gemini: { background } }, "test", new AbortController().signal);
    const request = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(request.generationConfig.imageConfig).toEqual({ background: background.toUpperCase() });
    expect(request.generationConfig).not.toHaveProperty("maxOutputTokens");
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("maps 8K, TRANSPARENT background, and HIGH thinking on gemini-nano-banana-3 without maxOutputTokens", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [
      { inlineData: { mimeType: "image/png", data: "AQID" } },
      { inlineData: { mimeType: "image/jpeg", data: "BAUG" } },
    ] } }] })));
    const result = await createGeminiImageTransport(fetcher).generate({
      ...parameters, modelId: "gemini-nano-banana-3", aspectRatio: "1:8", resolution: "8K",
      gemini: { thinkingLevel: "high", background: "transparent" },
    }, "test", new AbortController().signal);
    expect(result).toEqual({ images: [{ mime: "image/png", data: "AQID" }, { mime: "image/jpeg", data: "BAUG" }] });
    expect(fetcher.mock.calls[0][0]).toBe("https://example.test/v1beta/models/gemini-nano-banana-3:generateContent");
    const request = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(request.generationConfig).toEqual({
      candidateCount: 1, responseModalities: ["TEXT", "IMAGE"],
      thinkingConfig: { thinkingLevel: "HIGH" },
      imageConfig: { aspectRatio: "1:8", imageSize: "8K", background: "TRANSPARENT" },
    });
    expect(request.generationConfig).not.toHaveProperty("maxOutputTokens");
  });
  it("surfaces redacted error with zero parameter removal or retry when an older model rejects 8K/background", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("Unsupported imageSize 8K for gemini-nano-banana-2.1 synthetic-secret", { status: 400 }));
    await expect(createGeminiImageTransport(fetcher).generate({
      ...parameters, modelId: "gemini-nano-banana-2.1", resolution: "8K", gemini: { background: "transparent" },
    }, "synthetic-secret", new AbortController().signal)).rejects.toMatchObject({ outcome: "failed", category: "rejected", httpStatus: 400 });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it.each([null, [], { temperature: -0.1 }, { temperature: 2.1 }, { temperature: Infinity }, { temperature: NaN },
    { temperature: "1" }, { temperature: undefined }, { safetyThreshold: "automatic" }, { outputMode: "TEXT" }, { unknown: true },
    { thinkingLevel: "low" }, { thinkingLevel: "HIGH" }, { thinkingLevel: null }, { thinkingLevel: undefined }, { thinkingLevel: 1 },
    { background: "auto" }, { background: "TRANSPARENT" }, { background: "OPAQUE" }, { background: null }, { background: undefined }, { background: 1 }])
    ("rejects invalid Gemini settings before dispatch: %j", async gemini => {
      const fetcher = vi.fn();
      await expect(createGeminiImageTransport(fetcher).generate({ ...parameters, gemini } as DrawingParameters,
        "test", new AbortController().signal)).rejects.toThrow("Gemini");
      expect(fetcher).not.toHaveBeenCalled();
    });
  it("submits long trimmed Gemini prompts without the OpenAI character cap", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    const prompt = "字😀".repeat(32_001);
    await createGeminiImageTransport(fetcher).generate({ ...parameters, prompt: ` \n${prompt}\n ` }, "test", new AbortController().signal);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).contents[0].parts[0].text).toBe(prompt);
    expect(fetcher).toHaveBeenCalledOnce();
    const emptyFetcher = vi.fn();
    await expect(createGeminiImageTransport(emptyFetcher).generate({ ...parameters, prompt: " \n " }, "test",
      new AbortController().signal)).rejects.toThrow("提示词不能为空");
    expect(emptyFetcher).not.toHaveBeenCalled();
  });
  it("normalizes CR/LF and matching image data URLs while retaining all non-thought images", () => {
    expect(parseGeminiImages({ candidates: [{ content: { parts: [
      { inlineData: { mimeType: "image/png", data: "data:image/png;base64,AQ\r\nID" } },
      { inline_data: { mime_type: "image/jpeg", data: "BA\nUG\r" } },
    ] } }] })).toEqual([{ mime: "image/png", data: "AQID" }, { mime: "image/jpeg", data: "BAUG" }]);
  });
  it.each(["data:image/jpeg;base64,AQID", "data:image/svg+xml;base64,AQID", "AB==", "AAF=", "AQ ID", "https://remote-image.test"])
    ("rejects invalid wrappers, MIME mismatch and noncanonical bytes: %s", data => {
      expect(() => parseGeminiImages({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data } }] } }] }))
        .toThrow(ImageGenerationError);
    });
  it("keeps Gemini output count and aggregate byte budgets after normalization", () => {
    const result = (data: string[]) => ({ candidates: [{ content: { parts: data.map(data => ({ inlineData: { mimeType: "image/png", data } })) } }] });
    expect(() => parseGeminiImages(result(Array.from({ length: 9 }, () => "AQ\r\nID")))).toThrow(ImageGenerationError);
    const maximum = "A".repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4);
    expect(parseGeminiImages(result([maximum, maximum]))).toHaveLength(2);
    expect(() => parseGeminiImages(result([maximum, maximum, "AA=="]))).toThrow(ImageGenerationError);
  });
  it("sends ordered original references without preprocessing or input-count caps", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    const references = Array.from({ length: 10 }, (_, index) => ({ mime: index % 2 ? "image/bmp" : "image/png", data: btoa(`original-${index}`) }));
    await createGeminiImageTransport(fetcher).generate(parameters, "test", new AbortController().signal, references);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).contents[0].parts).toEqual([
      { text: parameters.prompt }, ...references.map(image => ({ inlineData: { mimeType: image.mime, data: image.data } })),
    ]);
  });
  it.each(["1:1", "1:4", "4:1", "1:8", "8:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"])("maps the current documented ratio %s and literal 512 size", async aspectRatio => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    await createGeminiImageTransport(fetcher).generate({ ...parameters, aspectRatio, resolution: "512" }, "test", new AbortController().signal);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).generationConfig.imageConfig).toEqual({ aspectRatio, imageSize: "512" });
  });
  it("uses the shared non-stream endpoint and key header, freezes a single request, maps only image parameters", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    const signal = new AbortController().signal;
    const generated = await createGeminiImageTransport(fetcher).generate(parameters, "synthetic-key", signal);
    expect(generated).toEqual({ images: [{ mime: "image/png", data: "AQID" }], responseText: "done" });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://example.test/v1beta/models/gemini-image-test:generateContent");
    expect(url).not.toContain("synthetic-key");
    expect(init).toMatchObject({ method: "POST", redirect: "error", headers: { "x-goog-api-key": "synthetic-key" } });
    expect(JSON.parse(init.body)).toEqual({ contents: [{ role: "user", parts: [{ text: "A synthetic square" }] }],
      generationConfig: { candidateCount: 1, responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "16:9", imageSize: "2K" } } });
  });
  it("omits automatic parameters and keeps every output image while excluding thought images", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [
      { thought: true, inlineData: image }, { inlineData: image }, { inline_data: { mime_type: "image/jpeg", data: "BAUG" } },
    ] } }] })));
    const generated = await createGeminiImageTransport(fetcher).generate({ ...parameters, aspectRatio: "auto", resolution: "auto" }, "test", new AbortController().signal);
    expect(generated.images).toHaveLength(2);
    expect(generated.responseText).toBeUndefined();
    expect(JSON.parse(fetcher.mock.calls[0][1].body).generationConfig).not.toHaveProperty("imageConfig");
  });
  it("extracts non-thought Gemini text alongside images and on text-only STOP, normalizes line endings, bounds length, and excludes non-STOP or malformed payloads", () => {
    const mixed = parseGeminiResponse({ candidates: [{ finishReason: "STOP", content: { parts: [
      { thought: true, text: "hidden internal thought" },
      { text: "  **正面设定**\r\n主色：深蓝  " },
      { text: "\n辅色：香槟金" },
      { inlineData: image },
      { text: "背面披风可拆卸\u0000\r" },
    ] } }] });
    expect(mixed).toEqual({
      images: [{ mime: "image/png", data: "AQID" }],
      responseText: "**正面设定**\n主色：深蓝  \n辅色：香槟金\n\n背面披风可拆卸",
    });

    const whitespaceOnly = parseGeminiResponse({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: " \r\n\t " }, { inlineData: image }] } }] });
    expect(whitespaceOnly).toEqual({ images: [{ mime: "image/png", data: "AQID" }] });
    expect(whitespaceOnly).not.toHaveProperty("responseText");

    const oversized = "设🎨".repeat(MAX_DRAWING_RESPONSE_TEXT_CODE_POINTS);
    const truncated = parseGeminiResponse({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: oversized }, { inlineData: image }] } }] });
    expect(Array.from(truncated.responseText!).length).toBeLessThanOrEqual(MAX_DRAWING_RESPONSE_TEXT_CODE_POINTS);
    expect(truncated.responseText).toContain("…（返回文字过长，已截断）");

    try {
      parseGeminiResponse({ candidates: [{ finishReason: "STOP", content: { parts: [
        { thought: true, text: "hidden thought" },
        { text: "请补充角色的服装时代背景后再生成设定图。" },
      ] } }] });
      throw new Error("expected ImageGenerationError");
    } catch (error) {
      expect(error).toMatchObject({
        category: "no-image",
        reasonCode: "TEXT_ONLY_RESPONSE",
        responseText: "请补充角色的服装时代背景后再生成设定图。",
      });
    }

    for (const nonTextCapture of [
      { candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [{ text: "untrusted safety text" }] } }] },
      { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "note" }, { inlineData: { mimeType: "image/png", data: "bad!" } }] } }] },
    ]) {
      try {
        parseGeminiResponse(nonTextCapture);
        throw new Error("expected ImageGenerationError");
      } catch (error) {
        expect((error as ImageGenerationError).responseText).toBeUndefined();
      }
    }
  });
  it.each([
    [null, "无效响应", undefined, undefined],
    [{ error: { message: "synthetic-secret" } }, "错误", "rejected", undefined],
    [{ candidates: [] }, "候选", "no-image", "EMPTY_CANDIDATES"],
    [{ candidates: [{}, {}] }, "候选", undefined, undefined],
    [{ promptFeedback: { blockReason: "SAFETY" } }, "拦截", "safety-blocked", "PROMPT_BLOCKED_SAFETY"],
    [{ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } }, "拦截", "safety-blocked", "PROMPT_BLOCKED_PROHIBITED_CONTENT"],
    [{ promptFeedback: { blockReason: "IMAGE_SAFETY" } }, "拦截", "safety-blocked", "PROMPT_BLOCKED_IMAGE_SAFETY"],
    [{ candidates: [{ finishReason: "SAFETY" }] }, "拦截", "safety-blocked", "SAFETY"],
    [{ candidates: [{ finishReason: "IMAGE_SAFETY" }] }, "拦截", "safety-blocked", "IMAGE_SAFETY"],
    [{ candidates: [{ finishReason: "IMAGE_PROHIBITED_CONTENT" }] }, "拦截", "safety-blocked", "IMAGE_PROHIBITED_CONTENT"],
    [{ candidates: [{ finishReason: "IMAGE_RECITATION" }] }, "拦截", "safety-blocked", "IMAGE_RECITATION"],
    [{ candidates: [{ finishReason: "IMAGE_OTHER" }] }, "生图异常中断", "generation-interrupted", "IMAGE_OTHER"],
    [{ candidates: [{ finishReason: "MAX_TOKENS" }] }, "长度上限", "generation-interrupted", "MAX_TOKENS"],
    [{ candidates: [{ finishReason: "NO_IMAGE" }] }, "未产出图片", "no-image", "NO_IMAGE"],
    [{ candidates: [{ finishReason: "STOP", content: {} }] }, "未返回图片", "no-image", "EMPTY_CONTENT"],
    [{ candidates: [{ content: { parts: [{ thought: true, text: "internal" }] } }] }, "未返回图片", "no-image", "EMPTY_CONTENT"],
    [{ candidates: [{ content: { parts: [{ text: "cannot" }] } }] }, "未返回图片", "no-image", "TEXT_ONLY_RESPONSE"],
    [{ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/svg+xml", data: "AQID" } }] } }] }, "无效", undefined, undefined],
    [{ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "bad!" } }] } }] }, "无效", undefined, undefined],
  ])("rejects blocked/no image/malformed results without fallback", (value, message, category, reasonCode) => {
    try {
      parseGeminiImages(value);
      throw new Error("expected ImageGenerationError");
    } catch (error) {
      expect(error).toBeInstanceOf(ImageGenerationError);
      expect((error as Error).message).toContain(message as string);
      expect((error as ImageGenerationError).category).toBe(category);
      expect((error as ImageGenerationError).reasonCode).toBe(reasonCode);
    }
  });
  it.each(["sk-secret-relay-echo", "__proto__", "constructor", "toString"])("redacts unknown blockReason/finishReason %s without echoing raw values", raw => {
    for (const payload of [
      { promptFeedback: { blockReason: raw } },
      { candidates: [{ finishReason: raw }] },
    ]) {
      try {
        parseGeminiImages(payload);
        throw new Error("expected ImageGenerationError");
      } catch (error) {
        expect(error).toBeInstanceOf(ImageGenerationError);
        expect((error as Error).message).not.toContain("sk-secret");
        expect((error as ImageGenerationError).reasonCode).toBeUndefined();
      }
    }
  });
  it.each([400, 429, 500])("never retries HTTP %s or exposes server echoes", async status => {
    const fetcher = vi.fn().mockResolvedValue(new Response("synthetic-secret-key private prompt", { status }));
    try { await createGeminiImageTransport(fetcher).generate(parameters, "synthetic-secret-key", new AbortController().signal); throw new Error("expected failure"); }
    catch (error) { expect(error).toBeInstanceOf(ImageGenerationError); expect(String(error)).not.toMatch(/secret|private prompt/); expect((error as ImageGenerationError).outcome).toBe(status === 500 ? "unknown" : "failed");
      expect(error).toMatchObject({ category: status === 429 ? "rate-limited" : status === 500 ? "network-unknown" : "rejected", httpStatus: status }); }
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("rejects malformed JSON and excessive body headers without requesting again", async () => {
    for (const response of [new Response("{broken"), new Response("{}", { headers: { "content-length": String(MAX_IMAGE_RESPONSE_BODY_BYTES + 1) } })]) {
      const fetcher = vi.fn().mockResolvedValue(response);
      await expect(createGeminiImageTransport(fetcher).generate(parameters, "test", new AbortController().signal)).rejects.toBeInstanceOf(ImageGenerationError);
      expect(fetcher).toHaveBeenCalledOnce();
    }
  });
  it("refuses invalid URL/empty key before sending and treats network throws as unknown, with redaction", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("synthetic-secret in stack"));
    const transport = createGeminiImageTransport(fetcher);
    await expect(transport.generate({ ...parameters, baseUrl: "http://example.test" }, "test", new AbortController().signal)).rejects.toThrow();
    await expect(transport.generate(parameters, "", new AbortController().signal)).rejects.toThrow("API Key");
    expect(fetcher).not.toHaveBeenCalled();
    await expect(transport.generate(parameters, "synthetic-secret", new AbortController().signal)).rejects.toMatchObject({ outcome: "unknown" });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("cancels a stalled body once with no retries", async () => {
    const cancel = vi.fn(), controller = new AbortController();
    const fetcher = vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel })));
    const pending = createGeminiImageTransport(fetcher).generate(parameters, "test", controller.signal);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    controller.abort();
    await expect(pending).rejects.toMatchObject({ outcome: "unknown" });
    expect(cancel).toHaveBeenCalledOnce();
  });
});
