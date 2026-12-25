# Protocol Compatibility Contract

## Gemini drawing HTTP-200 failure classification, reason codes & response text (#150, 2026-12-25)

`parseGeminiResponse` / `parseGeminiImages` (`src/drawing/geminiImage.ts`) separates HTTP-200 non-image outcomes that previously all collapsed into `diagnostic.category = "invalid-response"` in the task list, and captures normal non-thought text returned by Gemini:

- **Non-thought response text (`DrawingGenerationOutput.responseText`, `ImageGenerationError.responseText`)**: when `candidates[0].finishReason` is `"STOP"` (or omitted), non-thought `content.parts[].text` blocks (`part.thought !== true`) are joined across inline image boundaries with `"\n\n"`, stripped of NULs, normalized to LF line endings, trimmed, and bounded to **`32,000` Unicode code points** (`MAX_DRAWING_RESPONSE_TEXT_CODE_POINTS`, appending a truncation marker when exceeded; empty/whitespace-only text is omitted). Text is persisted on successful tasks/results and on `TEXT_ONLY_RESPONSE` failures (`finishReason: "STOP"` without image parts), never on HTTP 4xx/5xx errors, non-`STOP` finish reasons, or malformed inline image payloads, and is excluded from PNG metadata exports.
- **Safety / policy / copyright blocks (`category: "safety-blocked"`)**: non-unspecified `promptFeedback.blockReason` maps to `PROMPT_BLOCKED_*` reason codes (`SAFETY`, `PROHIBITED_CONTENT`, `BLOCKLIST`, `IMAGE_SAFETY`, `MODEL_ARMOR`, `JAILBREAK`, `OTHER`); `candidates[0].finishReason` values `SAFETY`, `IMAGE_SAFETY`, `PROHIBITED_CONTENT`, `IMAGE_PROHIBITED_CONTENT`, `BLOCKLIST`, `SPII`, `RECITATION`, `IMAGE_RECITATION`, and `LANGUAGE` map to their matching allowlisted `reasonCode`.
- **Service generation interruption (`category: "generation-interrupted"`)**: non-moderation abnormal `finishReason` values `IMAGE_OTHER`, `MAX_TOKENS`, `OTHER`, and `FINISH_REASON_UNSPECIFIED` map to their matching allowlisted `reasonCode` so backend image-pipeline interruptions (`IMAGE_OTHER`) are explicitly distinguished from safety moderation.
- **No image returned (`category: "no-image"`)**: `finishReason: "NO_IMAGE"` maps to `NO_IMAGE`; `candidates: []` maps to `EMPTY_CANDIDATES`; `finishReason: "STOP"` (or omitted) without returned image parts maps to `TEXT_ONLY_RESPONSE` (preserving bounded `responseText`) when non-thought text is present and `EMPTY_CONTENT` otherwise. HTTP-200 JSON `{ error: ... }` payloads map to `category: "rejected"`, while malformed JSON/Base64/MIME, multi-candidate violations, and native byte/dimension validation rejections remain `category: "invalid-response"`.
- **Strict redaction**: lookups use own-property allowlists only; unrecognized or relay-injected `blockReason`/`finishReason` strings are never persisted in `DrawingDiagnostic` or echoed in `ImageGenerationError.message`, and no automatic retries or fallbacks occur.

## Gemini Nano Banana 3, 8K, and transparent background (#148, 2026-12-09)

`gemini-image` retains a single GenerateContent (`POST /v1beta/models/<model>:generateContent`) protocol without adding a Gemini model-version dropdown or inferring capabilities from model IDs. Official references checked on 2026-12-09: [Gemini Nano Banana 3](https://ai.google.dev/gemini-api/docs/models/gemini-nano-banana-3), [Gemini API Release Notes (2026-12-08)](https://aistudio.google.com/docs/changelog#12-08-2026), [Nano Banana Image Generation Guide (generateContent)](https://aistudio.google.com/docs/image-generation?generate-content=true), and [GenerateContent API Reference](https://ai.google.dev/api/generate-content).

- **Resolution & background mapping (`src/drawing/geminiImage.ts`, `src/drawing/geminiOptions.ts`)**: `drawingResolutions` adds `"8K"` (`["auto", "512", "1K", "2K", "4K", "8K"]`); `GeminiDrawingOptions` adds optional `background?: "transparent" | "opaque"`. Explicit `"transparent"` / `"opaque"` maps to `generationConfig.imageConfig.background = "TRANSPARENT"` / `"OPAQUE"`. Leaving `aspectRatio: "auto"`, `resolution: "auto"`, and omitting `background` (absent property; explicit `background: undefined` is rejected) omits the entire `imageConfig` object so Nano Banana 2 / 2.1 / 2 Lite / Pro / 2.5 remain fully compatible by default. Requests never send `maxOutputTokens`. Unsupported explicit combinations on older models surface redacted HTTP errors with zero automatic parameter removal, fallback, or retry.
- **Timeout & unified four-protocol response/storage limits (user confirmed 2026-12-09)**: client timeout stays at **400 seconds** (exceeding the official ≥ 300 s guidance for 4K/8K + `HIGH` thinking). All four drawing protocols share unified B-tier bounds exported from `src/drawing/imageResponse.ts` (**`96 MiB`** per image, **`192 MiB`** per task total up to 8 images, and **`260 MiB`** HTTP JSON response body on the TypeScript transport boundary), while `src-tauri/src/drawing.rs` independently enforces the matching **`96 MiB`** per-image / **`192 MiB`** per-task local storage limits. Native static raster decoding (PNG/JPEG/WebP) enforces **`70_000_000`** pixels, **`32_768`** max edge (covering all 14 official 8K ratios up to `8192×8192` and `2816×22528`), and **`512 MiB`** `max_alloc`; SVG and GIF remain isolated at **`32_000_000`** pixels (`src-tauri/src/drawing_formats.rs`). These limits supersede the earlier #84/#85 `32 / 64 / 90 MiB` and `32,000,000`-pixel raster figures noted in historical sections below.
- **Permanent validation rejection & PNG export (`src/drawing/controller.ts`, `src/drawing/exportParameters.ts`, `src-tauri/src/drawing.rs`)**: when native saving rejects returned images with `drawing-too-large` or `drawing-corrupt`, the task transitions directly to `failed` (`diagnostic.category = "invalid-response"`) and immediately releases `unsaved` Base64 memory instead of entering `save-failed`. Explicit PNG parameter export adds Gemini-only `background` (`transparent` / `opaque`, omitted by default, rejected for the other three protocols); ordinary PNG export remains metadata-free preserving pixels and alpha, and original export preserves raw bytes. Out-of-scope for #148: `imageConfig.task` (`UPSCALE` / `SVG_LAYERING`), hard-mask `Part.imageMetadata`, drawing web search, video inputs, and Google Interactions API. Live `gemini-nano-banana-3` compatibility remains a separate authorized verification boundary.

## Pre-release transport hardening (#106, 2026-11-27)

- **Chat & model-catalog HTTP redirect refusal (`B2`)**: Desktop `src/chat/runtime.ts` passes `maxRedirections: 0` to `@tauri-apps/plugin-http`, and `src/chat/transport.ts` (all four protocols, streaming and non-streaming) plus `src/chat/modelCatalog.ts` pass `redirect: "error"` and reject any `3xx` / redirected response with a sanitized error instructing the user to configure the final Base URL—never forwarding `Authorization` / `x-api-key` / `x-goog-api-key` or leaking redirect targets/bodies.
- **External search follow-up replay budgeting (`B3`)**: `prepareSearchContext` accepts and forwards `replayScope` to `planContextBudget` so same-connection Anthropic Native / OpenAI Responses history retains and budgets eligible `providerReplay` while cross-connection and external-search turns still drop replay.
- **WHATWG SSE line endings (`M4`)**: `src/chat/sse.ts` handles `\r\n`, `\n`, standalone `\r`, and cross-chunk `\r` + `\n` pairs cleanly.

## DeepSeek native vision compatibility (#142, 2026-11-26)

DeepSeek `deepseek-flash` accepts inline Base64 images across all three DeepSeek-compatible protocols (`openai-chat` `image_url` data URL, `openai-responses` `input_image` data URL with `store: false`, and `anthropic-native` `image.source` Base64; official reference: [图像理解](https://api-docs.deepseek.com/zh-cn/guides/vision/)). Ayase sends original PNG, JPEG, and WebP bytes inline directly to the resolved protocol endpoint without Files API (`POST /files`) uploads, remote image-URL fetching, transcoding, or resizing. Chat attachments remain PNG/JPEG/WebP (`.gif` is intentionally deferred outside `#142` to avoid expanding persisted attachment MIME/extension and portable backup contracts).

- **Official DeepSeek limits & model boundary**: DeepSeek documents `<= 32 MiB` per inline image, `<= 48 MiB` total request body, and `JPEG/PNG/GIF/WebP` detected from actual bytes; `deepseek-v4-pro` does not support vision input.
- **Protocol-neutral client behavior**: Ayase does not hardcode model-ID blocking for `deepseek-flash` or `deepseek-v4-pro`, nor does it branch limits by Base URL. `openai-chat` and `openai-responses` impose no local image-size cap and let DeepSeek enforce its 32 MiB / 48 MiB and model-capability limits upstream; `anthropic-native` retains Anthropic's protocol-wide `<= 10 MB` per-image Base64 (and `<= 128 MB` total UTF-8 JSON) local preflight guard. Upstream rejections are surfaced as errors with zero automatic retries, fallbacks, or model switches.
- **Verification**: Deterministic tests in `src/chat/requestMapping.test.ts` and `src/chat/transport.test.ts` cover all three protocols for PNG/JPEG/WebP inline payloads, multi-turn image history, model-ID pass-through, and upstream rejection semantics; live official/relay compatibility depends on actual provider/relay verification.

## DeepSeek server-side web tools (#141, 2026-11-26)

Explicit mode `deepseek-server` (UI label `DeepSeek 服务端联网`, paired with `DeepSeek Search API` for `#140` external REST search) enables DeepSeek server-side web tools `deepseek_web_search` and `deepseek_read_url` (`deepseekWebTools?: { search: boolean; readUrl: boolean }`, default both enabled on pure read, at least one required). It is restricted to `anthropic-native` and `openai-responses`: `openai-chat` and `gemini-native` disable new selection and reject sends across regular send, retry, and edit-and-send preflight with zero network calls and no fallback to `web_search_options`. Standard `native` search behavior across all four protocols remains unchanged, and Base URL / model ID never implicitly rewrite standard requests.

- **Request mapping (`src/chat/nativeSearch.ts`, `src/chat/requestMapping.ts`)**: `anthropic-native` sends `{ tools: [{ type: "deepseek_web_search", name: "deepseek_web_search" }, { type: "deepseek_read_url", name: "deepseek_read_url" }] }` (filtered by `search` / `readUrl`); `openai-responses` sends `{ tools: [{ type: "deepseek_web_search" }, { type: "deepseek_read_url" }] }` without `name`, `tool_choice`, or `include`, keeping `store: false`. Neither sends `safety_check`, `title`, or standard `web_search*` tools. Sampling parameters (`temperature` / `topP` / `topK`) surface an advisory UI hint without blocking existing custom numeric values.
- **Decoding & bounded sources (`src/chat/searchDecoding.ts`, `src/chat/transport.ts`)**: Anthropic decodes atomic `server_tool_use` (`queries[]`/`query`, `open_page`, `find_in_page`, image search, `read_link`), `web_search_tool_result` (`snippet` truncated into `excerpt`), single-object `web_fetch_tool_result` (`web_fetch_result` / three error codes), whitespace-trimmed `web_search_result_location` anchors, `ping` / `: keep-alive`, unnamed JSON error frames (emitting `usage-update` first when present), and plain-text `event: error` frames while retaining `protocol` errors for malformed non-error frames. Responses decodes `web_search_call` (`search`/`deep_search`/`image_search`/`deep_image_search`/`read_link`, parallel out-of-order completion, `page`, `status: "failed"`), multi-part `reasoning_text`, and per-`(output_index, content_index)` staged `url_citation` with Unicode code-point → UTF-16 conversion strictly isolated to DeepSeek mode/extensions (standard OpenAI Responses retains UTF-16 offsets). Partial multi-step tool errors do not drown out successful search/fetch results. Sources deduplicate by validated `http:`/`https:` URL (≤ 32,768 chars), allocate deterministic bounded short IDs (`<= 512` code units) for long URLs, merge progressively without regressing real titles or excerpts, and cap excerpts at 1,500 code points/source and 8,000 code points/message.
- **Multi-turn replay & edits (`src/chat/deepseekReplay.ts`, `src/chat/contextBudget.ts`, `src/chat/messageEdits.ts`)**: Anthropic prunes replay to paired signed `read_link` (`server_tool_use` + `web_fetch_tool_result`) plus citation-stripped answer text (joining across omitted thinking/search blocks with `\n\n`); Responses retains signed completed `read_link` `web_search_call` items and expands them into `input[]` before the assistant message. Both `planContextBudget` and `buildProtocolBody` share eligibility (`scope` + `protocol`) and expansion. Save-only user message edits invalidate the directly linked visible assistant reply's `providerReplay` in the same transaction while preserving inactive `roundVersions.pairs`.
- **Refusal safety & resume guard (`src/chat/transport.ts`, `src/chat/useChatSession.ts`)**: During `deepseek-server` streaming, IndexedDB stores only a safe placeholder (`content: ""`, no `thinkingSummary`/`providerReplay`/`citations`) until a terminal event arrives. Anthropic `stop_reason: "refusal"` (including refusal locked before EOF/error/abort) and Responses `incomplete_details.reason: "content_filter"` (evaluated before thinking/text emission without misclassifying standard OpenAI `refusal` blocks) atomically replace content with a refusal notice, clear `thinkingSummary`, `providerReplay`, `citations`, and `continuation`, retain `sources`/`queries`, mark `incomplete` (or `failed`/`aborted` on refusal-then-error/stop), and allow explicit user regeneration. DeepSeek server turns never create `continuation` and `continueMessage` rejects DeepSeek paused records. Deterministic tests cover offline contracts; live official/relay compatibility requires separate authorized verification.

## DeepSeek REST search (#140, 2026-11-26)

DeepSeek Search (`src/search/deepseek.ts`) integrates the official standalone Search API (`POST /v1/tools/search`, default base `https://api.deepseek.com`, Bearer API Key; official references: [Web Search & Fetch](https://api-docs.deepseek.com/zh-cn/guides/search/), [Search API Reference](https://api-docs.deepseek.com/zh-cn/api/search/)) as an external pre-generation search provider usable by any chat model. The DeepSeek search card defaults to disabled with an empty independent Key; enabling and saving exposes `DeepSeek` in assistant defaults and the chat toolbar menu. Disabling retains the saved session choice as unavailable and blocks sends before writing messages.

Queries are validated before durable chat writes on both regular sends and edited sends: trimmed input must contain 1–128 Unicode code points and cannot be all whitespace, failing with an explicit prompt instead of silently truncating; search operators (`site:`, `-site:`, quoted phrases) are forwarded verbatim. Path resolution appends `/v1/tools/search` (or `/tools/search` / `/search` when the configured base already ends in `/v1` or `/v1/tools`) and rejects query/fragment/credential URLs. Requests send `{ query, count, need_content: false }` with `count` in `1–10`. Responses map `results[]` preferring `summary` (LLM-oriented summary) and falling back to `snippet` when `summary` is blank or absent, while rejecting empty results, missing content, or declared `error`/`detail` payloads.

Transport reuses the shared JSON search boundary (`src/search/jsonSearch.ts`): 30-second total deadline, 2 MiB response ceiling, redirect rejection (`redirect: "error"`, `maxRedirections: 0` in Tauri), strict UTF-8/JSON decoding, prompt local cancellation, and fixed redacted errors covering HTTP 400/401/402 (insufficient balance)/403/429/5xx without leaking response bodies or credentials. No automatic retry, fallback provider, Fetch API calls, image search, or client tool loop is added. Results reuse shared source deduplication, clipping, final context/body budgeting, citations, and native search suppression across all four chat protocols. Deterministic tests cover offline contracts and failure modes; live official/relay compatibility requires separate authorized testing.

## Gemini Office attachments, official inline size limits, and send status feedback (#132, 2026-11-22)

`gemini-native` (`:generateContent` / `:streamGenerateContent`) sends `.docx` / `.xlsx` / `.pptx` inline as `parts[].inlineData` using standard Office MIME types across regular sends, retained history rounds, and `#128` edited sends. `openai-responses` retains `input_file` Office mapping; `openai-chat` and `anthropic-native` explicitly reject binary Office attachments without local extraction, conversion, fallback, or retry. Official references checked on 2026-11-22: [Gemini Document Understanding](https://aistudio.google.com/docs/document-processing?generate-content=true#office-documents), [Gemini File Input Methods](https://aistudio.google.com/docs/file-input-methods?generate-content=true#method-comparison), [OpenAI File Inputs](https://developers.openai.com/api/docs/guides/file-inputs), [Anthropic API Overview](https://platform.claude.com/docs/en/api/overview#request-size-limits), and [Anthropic Vision](https://platform.claude.com/docs/en/build-with-claude/vision#image-limits-and-costs).

Local preflight size bounds follow the updated official contracts (per user decision on 2026-11-22: do not artificially throttle users below official limits; pair large sends with clear pre-painted status feedback instead):
- **Gemini native**: single PDF/Office document `<= 50 MB` (`50_000_000` raw file bytes); total inline request `<= 100 MB` (`100_000_000` UTF-8 JSON bytes across pure image, pure document, and mixed media requests, including Base64 inflation, text, system instructions, and retained history).
- **Anthropic native**: total request `<= 128 MB` (`128_000_000` UTF-8 JSON bytes); single inline image Base64 data `<= 10 MB` (`10_000_000`). Lower platform/relay limits (e.g., Bedrock 20 MB, Vertex 30 MB, Foundry 32 MB) are surfaced as upstream errors without automatic retry or fallback.
- **OpenAI Chat / Responses**: unchanged (`< 50 MB` per PDF/Office file, `<= 50 MB` combined).

Regular sends validate the initial protocol body before saving new private attachment copies, writing the transcript, or sending network requests. Edited sends stage and verify newly added attachment copies first, then validate the final ordered protocol body before durable transcript replacement or network requests; on failure, uncommitted staged copies are discarded and the original transcript remains unchanged. External search (`exa-mcp`, `exa-api`, `tavily`, `zhipu`, `deepseek`) validates the initial body before committing the user message and re-validates the final body after search-context injection before calling the model; if retrieval injection pushes the final UTF-8 JSON over limit, generation fails before transport while preserving the committed user message and completed search sources.

Send status feedback (`ConversationView.sendStatus`, runtime-only per conversation): when sending with attachments, the UI paints `正在准备附件，请稍候…` before reading/encoding/mapping begins, then paints `正在等待模型响应…` before invoking transport (and clears once output arrives or the turn settles). Explicit failures display the concrete error; ambiguous network disconnects, HTTP 408/504 timeouts, or missing terminal events display `未收到完整响应，发送结果未确认；请决定是否重试` alongside the detail, without automatic retry.

End-to-end desktop loopback verification through `useChatSession` (real file reads, Rust `persist_attachment` / `verify_sent_attachments` / `read_sent_attachment` / `cleanup_sent_attachments`, Dexie persistence, and `@tauri-apps/plugin-http` IPC against `127.0.0.1` in Windows dev debug build, 3 consecutive turns each including historical attachment re-reads):
- **Gemini 98.7 MB** (`37 MB .docx + 37 MB .pdf`, server received `98,666,919`–`98,667,175` B, `docx=1, pdf=1`): all 3 turns succeeded in 25.1–27.6 s/turn, with 7.75–8.29 s main-thread stall and 10.5 GB WS / 12.1 GB Private OS peak memory.
- **Anthropic 126.7 MB** (`47.5 MB .pdf + 47.5 MB .pdf`, server received `126,667,007`–`126,667,231` B, `pdf=2`): all 3 turns succeeded in 32.2–35.2 s/turn, with 9.53–11.45 s main-thread stall and 10.8 GB WS / 13.5 GB Private OS peak memory.
- **Mid-size reference runs** (`19.6 MB` / `31.6 MB`): Gemini 19.6 MB took 5.3–5.7 s (1.5–1.6 s stall, 2.6 GB WS / 3.3 GB Private); Anthropic 31.6 MB took 7.6–8.4 s (2.3–2.4 s stall, 3.8 GB WS / 3.8 GB Private).

Because `@tauri-apps/plugin-http` expands request bytes into a JSON number array over IPC, near-limit payloads still carry multi-second main-thread pauses and high peak memory (and OOM crashes remain possible on low-memory hosts until a separate binary desktop transport refactor lands). Synthetic loopback and unit tests do not establish live official provider or relay compatibility.

## OpenAI Images SVG and GIF output (2026-11-09)

The user requested SVG and GIF support. The [official Images API](https://developers.openai.com/api/reference/resources/images/methods/generate) and [image guide](https://developers.openai.com/api/docs/guides/image-generation) specify `output_format: svg|gif` on `/images/generations`, `n: 1` and Base64 bytes. The edits endpoint cannot produce SVG/GIF. Ayase rejects references before enqueue and dispatch for these formats, retaining the input selection.

SVG sends `svg: { model }` only for an explicitly configured author model. Blank omits the object for the service default. Some accounts require this model when SVG model selection is enabled. GIF sends optional top-level `frame_count` (integer 2–16) and `frame_duration_ms` (integer 20–655350). Omitted values use service defaults of 9 frames and 200 ms. The API rounds delay to 10 ms. Size and quality retain their existing explicit/automatic mapping. Model IDs and relay aliases remain user-selected. Service availability and GIF size restrictions use the existing failure path without parameter removal or retry.

PNG is the missing-field default. The OpenAI parser additionally accepts `image/svg+xml` and `image/gif` with bounded, MIME-matching Base64 normalization. Native validation precedes durable publication. SVG retains vectors and GIF retains animation, with static derived thumbnails. Original-format export copies verified bytes. PNG export rasterizes SVG or the first GIF frame. Stream, SVG reasoning and markup editing remain outside this slice.

The native SVG contract accepts a bounded static subset. Filters, patterns, stylesheet resource URLs and inherited paint/marker resources are rejected, alongside active or external content. This can reject SVG returned by a service even when it is valid XML. It is never silently rewritten, stripped or retried. The [architecture](ARCHITECTURE.md) documents the expansion and cumulative raster-allocation budgets.

## Edited historical user attachments (#128)

Only user messages gain attachment addition/removal. Save-only requires no connection, key or provider call. Edited sending validates the frozen protocol/config, final ordered current-user and retained history attachments, context budget and final mapped body before replacing the durable transcript. Removed attachments and inactive candidates are excluded from requests; the existing adapter rules still reject unsupported Office/image inputs without conversion, fallback or retry. Generation takes ownership while edit admission is held; confirmed durable references, native verification and a fresh SessionStore precede any model or external search request. Provider failure/Stop after this point keeps the submitted message and candidate, with no rollback or automatic replay. Assistant history projection and attachment sending capabilities are unchanged. See [#128 implementation](ISSUE-128-IMPLEMENTATION.md).

## Gemini drawing thinking (#127, 2026-10-07)

Drawing exposes model default / minimal / medium / high independently of chat thinking. Explicit values map to `generationConfig.thinkingConfig.thinkingLevel` using REST enums MINIMAL / MEDIUM / HIGH; default omits thinkingConfig. No includeThoughts, thought/signature persistence, model substitution, parameter removal or retry. Nano Banana 2.1 supports all three levels and defaults to medium; 3.1 Flash Image / Flash Lite Image support minimal and high and default to minimal. The client does not infer capability from model IDs; unsupported explicit values remain service errors. [Official thinking guidance](https://aistudio.google.com/docs/image-generation?generate-content=true), [REST ThinkingConfig](https://ai.google.dev/api/generate-content#ThinkingConfig).

Existing GenerateContent/imageConfig and ordered inlineData inputs remain. Nano Banana 2.1 supports 1K/2K/4K and the existing 14 aspect ratios; 512 is not supported. This is documentation-backed mapping, without a live provider probe. Explicit PNG parameters include Gemini-only thinking_level; ordinary exports remain metadata-free.

## Application update transport (#76)

The default-on device preference permits one startup check after workspace initialization plus a 10-second delay. An empty selection is valid readiness. Manual check cancels the pending startup timer; disabling the switch suppresses a late background offer, and failure stays quiet without retries. No automatic download/install or provider request is added. Tray restoration and settings navigation do not create another startup check.

The native signature verifier also requires the authenticated minisign `file:` comment to match the original versioned installer filename. The public download filename uses a dot in the product name; it does not alter the signed original name. About provides the user-maintained Baidu mirror with `pwd=ayas` and a separate extraction-code copy control; this is an explicit external link, not an updater source or automatic fallback.

Update traffic is separate from provider transport and never uses provider credentials. Explicit checks fetch `https://raw.githubusercontent.com/AyaseMinami/AyaseStudio/updates/beta.json` or `stable.json` through the native Tauri updater. Stable builds only accept stable versions; Beta builds accept later Beta or stable versions. Static manifests use `windows-x86_64` with exact versioned GitHub Release installer URLs and embedded updater signatures. HTTPS and normal TLS verification remain enabled; signed packages are verified before they can enter the install state. Requests have a 20-second check timeout and 300-second download timeout, with a 512 MiB download ceiling. Explicit cancellation settles the native future; failures do not automatically retry or switch to the optional manual download mirror. Browser/UI mocks do not test GitHub connectivity, redirect/download behavior, or Windows installer restart. See [release and upgrade acceptance](RELEASING.md).

## Official supplier presets (#100)

Defaults cover documented contracts expressible by existing adapters, including #103 images. OpenRouter's Bearer Native API is excluded from x-api-key presets. Directory absence is distinct from generation support. Shared URL resolution preserves explicit catalog version prefixes and the exact HTTPS DeepSeek origin's Chat/Responses root; explicit paths and relays retain existing rules. Preset identities and avatars never choose actual protocols or authentication. See [matrix and limitations](ISSUE-100-IMPLEMENTATION.md).

## Tavily and Zhipu REST search (#82)

Tavily POST `/search` and Zhipu POST `/api/paas/v4/web_search` use separate Bearer Keys. Tavily sends explicitly selected basic/advanced depth with automatic parameters, answers and raw HTML disabled. Zhipu sends the selected four-engine enum, `search_intent:false` and medium content; queries over 70 Unicode characters fail before chat writes, and Sogou requests 10 results upstream before local configured capping. No provider retry/fallback or model tool loop. Both reuse bounded sources/citations and suppress native search in four chat protocols. Shared JSON reception bounds the whole request to 30 seconds/2 MiB and rejects redirects, invalid UTF-8/JSON and provider errors without leaking response bodies or credentials. See [official contracts and evidence](ISSUE-82-IMPLEMENTATION.md).

## Grok and Seedream images (#103)

Grok JSON generation/edit requests use `/v1/images/generations` and `/v1/images/edits`; custom relay prefixes are preserved. Single references map to `image`, multiple references to ordered `images` objects containing original data URIs. Seedream generation/reference edits both use `/api/v3/images/generations`, with `image` as a string or ordered array. Root URLs receive the protocol prefix; explicit prefixes are retained. Both use Bearer authentication, HTTPS and `response_format: b64_json`; automatic options are omitted. Explicit unknown/foreign fields reject before dispatch without switching protocol or model.

User-selected version contracts govern Grok ratios/resolution/quality and Seedream size/output format. Grok requests `n:1`; Seedream explicitly disables optional sequential groups for supporting versions and omits that unsupported field on Pro/Flash. Original references are packaged without conversion. Actual PNG/JPEG/WebP signatures must agree with top/item/data-URI MIME before native full decoding. Existing response/count/aggregate budgets, timeout, redirect rejection and no-download/no-retry rules apply. Result-as-reference editing carries pixels rather than preserved provider conversation state. [Official sources, exact profiles and boundaries](ISSUE-103-IMPLEMENTATION.md).

## Chat generation statistics (#107, updated by #143)

Adapters normalize provider usage into cumulative `TokenUsage` snapshots and emit `usage-update`, including metadata arriving after text. OpenAI Chat requests streaming usage explicitly; Responses uses terminal response usage, Gemini includes thinking in output where the response permits that derivation, and Anthropic counts ordinary input plus cache read/write as total input. Missing fields remain unknown, explicit zero remains zero. Terminal output must be confirmed before average speed is available; cancellation/failure retains partial observations without automatic retries. On 2026-11-26, #143 extended `anthropic-native` normalization to map `output_tokens_details.thinking_tokens` → `reasoningTokens` (preserving explicit zero, ignoring `safety_tokens`, and dropping out-of-range `thinking_tokens > output_tokens` or `thinking_tokens` paired with an absent or invalid same-frame `output_tokens`) and paired Anthropic `outputTokens` / `reasoningTokens` replacement across streaming `message_delta` snapshots, `message_stop` terminal confirmation (including overflow cleanup), and `GenerationMeasurement` so stale earlier thinking counts or overflowed thinking details never leak into metrics. See [field mappings, sources and acceptance boundaries](ISSUE-107-IMPLEMENTATION.md) and [#143 design](ISSUE-143-DESIGN.md).

## Drawing PNG parameter export (#89)

Export leaves adapter requests unchanged. Explicit PNG `parameters` JSON contains prompt, actual model ID, protocol, GNBP-compatible `api_type` (gemini/gpt) and explicitly submitted protocol option fields; automatic values are omitted. Frontend mapping and native typed allowlist reject credentials, addresses, connection identifiers, paths, reference bytes and unknown fields. Ordinary PNG re-encoding remains metadata-free. No provider defaults, reference originals or deterministic reproduction are asserted; legacy import stays in #92. See [allowlist and pinned GNBP verification](ISSUE-89-IMPLEMENTATION.md).

## Drawing lifecycle and diagnostics (#88)

The durable `dispatching` marker covers the possible-send boundary. Abort ends local waiting, including transports that settle late; it does not prove remote cancellation. Only explicit regeneration can create a new provider request, retaining source identity and deduplicating active replacements. Local recovery inventories and indexed missing-image repair never call providers. HTTP failures retain only category and numeric status, never raw response bodies, credentials or machine paths. Request parameter mapping is unchanged. See [lifecycle contract](ISSUE-88-IMPLEMENTATION.md).

## Drawing queue dispatch (#87)

Queue entries freeze protocol, target IDs, actual model, validated Base URL, parameters and ordered private reference descriptors. #110 prepares the final ordered session snapshot and saves all required originals before atomic batch registration; an unreadable/changed managed input or a failed import prevents that entire batch from sending. Files are captured as byte-backed Blobs at selection; raw binary IPC replaces Base64 on the new import path, without re-encoding the image. Dispatch resolves the same target again, blocks changed/missing targets, reads and verifies original digests inside its slot, and freezes the current Key only in memory. A durable possible-send marker precedes transport invocation. No automatic retry/fallback requests are introduced; local-save retry never invokes transport. Adapter formats remain unchanged. See [queue contract](ISSUE-87-IMPLEMENTATION.md) and [#110](ISSUE-110-IMPLEMENTATION.md).

## Drawing protocol boundary (#83)

### Implemented drawing protocol completion (#101, 2026-10-01)

[Implementation and verification](ISSUE-101-IMPLEMENTATION.md) records the current contract. Optional Gemini temperature is omitted by default and accepts finite 0–2 overrides; [Gemini 3](https://ai.google.dev/gemini-api/docs/gemini-3#temperature) recommends model default 1.0. Optional safety thresholds apply uniformly to the four supported categories and remain omitted by default; output defaults TEXT+IMAGE with explicit IMAGE available. Requests freeze the matching protocol's group; old missing fields retain defaults. Reuse of old Gemini history clears newer overrides. No model probe, automatic parameter removal or retry.

Gemini retains nonempty prompt validation without a borrowed character cap. OpenAI [generations](https://developers.openai.com/api/reference/resources/images/methods/generate) and [edits](https://developers.openai.com/api/reference/resources/images/methods/edit) use a 32,000 Unicode-code-point cap on trimmed submitted text. Standard arrays and pinned GNBP single-object data.b64_json retain all returned images. CR/LF and strict PNG/JPEG/WebP Base64 data-URL wrappers are normalized only within raw/normalized/decoded budgets, with MIME and canonical padding checks. Native image validation remains mandatory; URL-only responses are not downloaded.

Gemini choices participate in draft persistence, task/result snapshots, reuse, explicit PNG parameters and projected settings backup. Native export validates temperature, safety_threshold and response_modalities as Gemini-only allowlisted fields; ordinary PNG remains metadata-free. Drawing settings module v2 declares minimumReaderVersion 2, while document v5/envelope v1/schema v8 remain unchanged. Old settings read without writes and reset advanced overrides when replaced. Future unknown security/output structures reject before writes. Input original bytes, HTTPS/TLS/header authentication, normal runtime proxy policy, shared URL construction and multipart MIME/boundary contracts remain unchanged. Official docs were reread; synthetic tests do not establish live relay compatibility.

### Implemented reference-image inputs (#86, 2026-10-01)

Reference-image selection follows GNBP's PNG/JPG/JPEG/WebP/BMP formats. Ayase adds no input image-count, byte-size or pixel caps and leaves model/relay compatibility validation to the service, reporting failures without silently omitting images. Output-response budgets (originally #84/#85; updated by #148 above) remain separate and must not become reference-input limits. Local unreadable, damaged or unavailable files still fail visibly.

Only an explicit official protocol requirement can justify image preprocessing; otherwise the original private bytes, dimensions, format and alpha are preserved. No automatic resizing, JPEG conversion, lossy compression, cropping or alpha flattening is approved. Base64/multipart encoding and accurate MIME declaration are request packaging, not image preprocessing. The reviewed [Gemini image-editing example](https://aistudio.google.com/docs/image-generation?generate-content=true) reads and encodes original PNG bytes, and [OpenAI Images edits](https://developers.openai.com/api/reference/resources/images/methods/edit) uploads original reference files; neither requires GNBP's Gemini-specific 1536-pixel/JPEG-quality-85 preprocessing. Supported input formats and service limits do not themselves require client conversion or authorize additional frontend compatibility gates.

Gemini appends ordered `inlineData` parts after the prompt using the actual image MIME. OpenAI Images uses multipart `image[]` files and `/images/edits` when references exist, retaining model/prompt, `n:1`, `output_format:png` and explicit size/quality; FormData supplies its own boundary header. Without references, the existing JSON `/images/generations` contract remains. The shared endpoint resolver accepts the generation/edit operation; multipart filenames use generated reference numbers, never original filenames or source paths. Input read failure blocks dispatch and is visible. [#86 implementation](ISSUE-86-IMPLEMENTATION.md) records duplicate handling, retention and offline verification; live provider/relay compatibility remains unverified.

### Implemented OpenAI Images and current size options (#85, 2026-10-01)

`src/drawing/openaiImages.ts` implements the [official Images generations contract](https://developers.openai.com/api/reference/resources/images/methods/generate): one non-stream POST with Bearer auth, model/prompt, `n:1`, `output_format:png`, optional size/quality omitted for automatic mode. `resolveOpenAIImagesEndpoint` shares HTTPS validation and path resolution between settings and dispatch. Root URL defaults to `/v1`; nonempty paths are preserved. No GPT Image `response_format` parameter, DALL·E legacy mapping, URL download, fallback or retry. Reference edits are added by #86 above. Returned bounded `data[].b64_json` images use declared PNG/JPEG/WebP (default PNG); the existing native validator checks real bytes. Limits/error redaction/outcome semantics match Gemini below. Runtime explicitly dispatches the selected drawing protocol; task parameter unions and independent draft groups prevent cross-protocol payloads.

[Current official GPT Image guidance](https://developers.openai.com/api/docs/guides/image-generation) adds xhigh/max for 2.5 Sunburst/Flare and documents GPT Image 2/2.5 custom-size constraints. Gemini's [ImageConfig](https://ai.google.dev/api/generate-content#ImageConfig) still records imageConfig, 14 ratios and `512`/1K/2K/4K, so this integration retains that seam and updates its options. Model-specific restrictions and the Flash Lite guide inconsistency are documented in [#85 implementation](ISSUE-85-IMPLEMENTATION.md). Explicit settings may fail for earlier models/relays; never silently remove or retry them. Official contracts and offline fixtures do not establish live compatibility.

Independent drawing uses `gemini-image` (GenerateContent) and `openai-images` (Images generations/edits) as explicit service-connection protocols. Existing four `ChatProtocol` adapters and chat history remain unchanged. A dedicated image transport owns request mapping, authentication, bounded image responses and redacted errors; an application-owned queue handles scheduling and persistence. Shared configuration and deterministic endpoint preview/resolution must distinguish chat and drawing targets, without guessing capability from model names. Optional image parameters are protocol-specific and omitted in automatic mode.

#83 is the scope index; adapter implementations and deterministic validation are recorded in #84/#85/#86/#101. Those records retain their own live-compatibility boundaries. One requested image per task does not justify discarding extra returned images. Unknown URL-only relays are outside the initial byte-response contract. TLS verification remains enabled, credentials stay in headers/runtime snapshots, and uncertain failures never trigger automatic retries or fallback. [#83](ISSUE-83-DRAWING-SPEC.md) links current contracts and the separate historical proposal.

### Implemented Gemini image slice (#84, 2026-10-01)

`src/drawing/geminiImage.ts` uses the [official GenerateContent API contract](https://ai.google.dev/api/generate-content): one non-stream `:generateContent` POST, a user text part, `candidateCount:1`, `responseModalities:[TEXT,IMAGE]`, optional `imageConfig.aspectRatio`/`imageSize`. Automatic values omit the corresponding field. Models are configured explicitly; model names never infer chat/image capabilities. Unsupported optional settings may be rejected by the selected model rather than silently omitted.

`resolveImageGenerationEndpoint` is shared by settings preview and dispatch. Drawing requires HTTPS and rejects credential URLs, query/hash and empty model IDs; model IDs are encoded. Keys use `x-goog-api-key` only. The Tauri fetch wrapper sets `maxRedirections:0`, while the adapter rejects redirected responses, omits browser credentials and uses a 400-second timeout. No TLS bypass, remote image-URL download, fallback, automatic retry or automatic model probe is provided. Model-directory requests reuse Gemini native only after validating the original drawing protocol; chat connectivity tests cannot exercise drawing targets.

The non-stream JSON parser permits one candidate, skips thought image parts, and retains all returned non-thought inline images (camel/snake fields). Safety blocks, non-STOP finish reasons, text-only/no image, malformed JSON/base64/MIME and budgets fail visibly. Supported originals are PNG/JPEG/WebP: at most 8 images (originally 32 MiB each / 64 MiB total / 90 MiB JSON body / 32,000,000 pixels in #84; superseded by #148 above at 96 MiB each / 192 MiB total / 260 MiB JSON body / 70,000,000 raster pixels with 32,768 edge cap). Native validation checks actual format and decoding. Provider error text is never stored or displayed because it may echo prompts or Keys; only fixed descriptions and HTTP status are retained. Deterministic fixtures validate contracts; live official/relay compatibility has not been probed.

## Independent Exa API and MCP profiles (#80 revision)

The user's later request adds Exa API separately from MCP. API defaults to `https://api.exa.ai`, requires a nonempty independent Key, and sends one POST to normalized base pathname plus `/search`. It rejects query/hash/userinfo/credential URLs and redirects; `x-api-key` is a header. Payload contains only trimmed current query, configured 1–10 `numResults`, `type:auto` and `contents:{text:true}`; no summaries, agent runs, extra queries or model-generated search terms. The [official API contract](https://exa.ai/docs/reference/search) requires authentication and supplies JSON `results` containing URL/title/text. Local normalization uses the same source/excerpt bounds as MCP; unusable/empty JSON blocks answering. Total timeout 30 seconds, response cap 2 MiB, no retry or automatic fallback. No real API request was made for implementation.

Local settings version 3 retains both Exa profiles and adds default-disabled Tavily/Zhipu profiles. Session mode `exa-api` dispatches direct API, `exa-mcp` dispatches the finite MCP adapter below; settings tests use the explicitly selected profile. All external modes suppress native model tools and share final budget, citations, history projection and Anthropic continuation rules. Each request freezes its selected profile and never uses another service's Key. Backup document v3 accepts Exa API mode/snapshots and both Exa profiles; v1/v2 readers retain their original schema limits. Tavily/Zhipu identities require the original search-module v3 stamp in document v4/v5.

## Fixed Exa MCP external search (#80)

Exa is a client-managed pre-generation step separate from four `ChatTransport` adapters. `src/search/exa.ts` supports Streamable HTTP versions `2025-11-25`, `2025-06-18`, `2025-03-26`: initialize, initialized notification, fixed tool/schema confirmation and one `web_search_advanced_exa` call. All requests use the same validated HTTPS endpoint with fixed `tools=web_search_advanced_exa`. Optional search Key uses `x-api-key`; model credentials never reach Exa. Redirects are refused (`maxRedirections:0` in Tauri). No OAuth, legacy SSE fallback, arbitrary tools, retries or model tool loop.

JSON/SSE responses require matching JSON-RPC IDs and negotiated session/version headers. The advanced tool's single text block must contain JSON `results` with valid HTTP(S) URLs and nonempty text; prose is not guessed into sources. No-results/tool errors/429/500/network/timeout block answering. Total timeout is 30 seconds, each response capped at 2 MiB. Cancellation ends local reads promptly with bounded best-effort notifications/session cleanup, without promising remote cancellation.

Query is only current trimmed user text (1–2000 Unicode codepoints); `numResults` is 1–10 and `textMaxCharacters` 1500. Ordered URL-deduplicated results retain at most 10 sources, 300-codepoint titles, 2048-character URLs, 1500-codepoint excerpts each and 8000 excerpt codepoints total. Final budgeting may reduce data further. JSON data/instructions enter only the latest user request copy; stored original content is unchanged. External mode suppresses native search fields in all adapters; Responses remains `store:false`. Ordinary future history projects citations into readable source URLs and omits external replay. Explicit Anthropic continuation reuses prepared messages/sources without re-search.

Pinned public source supports this contract; hosted deployment, anonymous advanced-tool access, authentication and proxy behavior remain subject to authorized live acceptance. See [design](archive/ISSUE-80-EXA-SEARCH-PLAN.md) and [verification](ISSUE-80-IMPLEMENTATION.md).

## Lightweight files (#63, updated by #132)

除 TXT/Markdown 外，CSV/TSV/JSON/XML/YAML、日志与常见代码/配置文件按 UTF-8 解码为 `text/plain`，使用下表同一文本映射，不解析结构、不执行 HTML/代码。DOCX/XLSX/PPTX 在 Responses 映射为 `input_file`（带原名和对应 Office MIME 的 Base64 data URL），在 Gemini 原生协议映射为对应 Office MIME 的 `inlineData`；不使用 Files API，不进行本地内容提取或格式转换。`openai-chat` 与 `anthropic-native` 明确拒绝 Office（包括保留轮次中的历史附件），不丢弃附件或自动降级。

OpenAI 50 MB 检查覆盖同次请求中 PDF 和 Office 的总和，单个文件须小于 50 MB；Gemini 原生协议校验单份 PDF/Office 原始文件不超过官方 50 MB 上限且含内联媒体的整次 UTF-8 JSON 请求不超过官方 100 MB 上限。供应商负责 Office 处理；Responses 下非 PDF 的内嵌图片/图表不保证进入上下文、表格存在服务端行数处理限制，Gemini 文档理解范围由服务端与所选模型决定，中转站支持均尚未验证。官方合同见 [OpenAI 文件输入](https://developers.openai.com/api/docs/guides/file-inputs) 与 [Gemini 文档理解](https://aistudio.google.com/docs/document-processing?generate-content=true#office-documents)。Office 类型以扩展名加 ZIP 文件头识别，不承诺完整 OOXML 验证；发送失败保留已提交引用。

## Conversation title requests (#31)

After the first sent message commits, automatic naming makes one additional request through the existing `ChatTransport`, using the connection and model frozen for that send. The request has its own title instruction, non-streaming configuration, a 256-token output cap, and at most 2,000 Unicode code points of the first user text (attachment filenames if text is absent). It does not inherit the chat persona, search, thinking overrides, custom JSON, history, or attachment contents. Provider-default reasoning may still apply. Existing URL resolution, adapter behavior, and Responses `store: false` remain unchanged.

Naming has an independent abort signal and a 60-second timeout, with no automatic retry, fallback model, or secondary provider. Only normal completed output is accepted; failures, empty output, cancellation, and incomplete terminal reasons keep the locally generated first-message title. This extra request is separate from the main reply and does not alter its messages or errors.

## Neutral request

Every adapter receives a base URL, API key, model, ordered local message history, and optional abort signal. The base URL stops before the protocol resource path.

Issue #5 的中立 `ChatMessage` 可以附带附件列表。已发送记录只持有应用私有目录的相对引用、文件名、MIME 与大小，不含原文件路径/二进制；发请求前将保留轮次的引用加载成只在内存存在的 Base64 字节，缺失/损坏立即停止，不能静默丢弃历史附件。新附件草稿只有点击发送时才入库；生成期间可编辑草稿，但须停止当前生成后才能发送。请求包含本次提交的文本与附件，附件单独也能发送。历史预算以完整用户/助手轮次保留或裁剪，附件跟随所属用户消息，媒资计数只能按原始字节做本地估算，不声称供应商计费准确。

| Adapter | Image | PDF | TXT / Markdown |
| --- | --- | --- | --- |
| OpenAI Chat Completions | user `image_url` data URL | user `file.file_data` data URL + filename | labelled UTF-8 `text` part |
| OpenAI Responses | `input_image.image_url` data URL | `input_file.file_data` data URL + filename | labelled `input_text` part; `store: false` |
| Gemini native | user `parts[].inlineData` MIME/Base64 | user `parts[].inlineData` PDF MIME/Base64 | labelled `parts[].text` |
| Anthropic native | user `image.source` Base64 | user `document.source` Base64 | labelled `text` block |

四种 adapter 仅在用户显式发送时内联请求，不调用任何供应商 Files API；不设统一的 10/20 MB 文件/消息上限，也不以原来的 30 MB 历史预读取或 32 MB 四协议应用上限拦截。映射时按当前协议的官方合同判断：OpenAI 文件输入的单个文件须小于 50 MB、同次请求的 PDF/Office 文件合计不超过 50 MB；Gemini 单份 PDF/Office 原始文件不超过官方 50 MB、含内联媒体的整次 UTF-8 JSON 请求不超过官方 100 MB；Anthropic 内联单张图片的 Base64 数据不超过官方 10 MB、整次 UTF-8 JSON 请求不超过官方 128 MB。这些是各协议自己的限制，不能互相继承；实际第三方平台或中转站若有更低限制，只呈现其响应，不自动改路或重试。普通发送的初始校验在新附件私有复制、用户消息入库和网络请求之前完成，失败不留下已发送记录；历史消息编辑并发送会先暂存并核验新增附件副本，再在替换聊天记录与发起网络请求前校验最终请求体，超限时清理未提交暂存副本且不改动原消息；外部搜索沿用先提交用户消息再检索的时序，若检索正文注入后超出最终上限则在调用模型前拦截并保留已保存消息与检索结果。图片使用可识别的实际 MIME，无法识别时沿用第一阶段支持的文件类型；不要求后缀和内容完全匹配，不在本地完整解码图片，也不先替供应商判定图片/PDF 能否解析。当前模型目录不保存图片/PDF 能力，因此未知模型只提示而不臆断；已知官方注明无视觉输入的 GPT-3.5 Turbo、旧 GPT-4 和 GPT-4 Turbo Preview 则在 UI 与最终映射时禁用图片/PDF 并解释，绝不自动改模型、重试或丢附件。相关官方资料：[OpenAI 图片输入](https://developers.openai.com/api/docs/guides/images-vision)、[OpenAI 文件输入](https://developers.openai.com/api/docs/guides/file-inputs)、[GPT-3.5 Turbo 模型能力](https://developers.openai.com/api/docs/models/gpt-3.5-turbo)、[旧 GPT-4 模型能力](https://developers.openai.com/api/docs/models/gpt-4)、[Gemini 文件输入方式](https://aistudio.google.com/docs/file-input-methods?generate-content=true#method-comparison)、[Gemini 文档理解](https://aistudio.google.com/docs/document-processing?generate-content=true#office-documents)、[Anthropic PDF](https://platform.claude.com/docs/en/build-with-claude/pdf-support)、[Anthropic API 概览](https://platform.claude.com/docs/en/api/overview#request-size-limits)、[Anthropic 图像](https://platform.claude.com/docs/en/build-with-claude/vision#image-limits-and-costs)。

Issue #3 adds a frozen `SessionConfig` to the neutral request. It carries the system instruction, `auto/custom` numeric modes, stream selection and per-protocol custom JSON. The local context budget is applied before `ChatTransport` and never becomes a fabricated provider Body field. Adapters revalidate config while building their final Body, even when the UI was bypassed.

## Connection selection boundary

供应商仅用于设置界面分组，不进入 transport，也不提供字段继承。每条连接独立保存协议、Base URL、API Key 和模型列表。发送只使用当前对话完整配置快照，并从模型唯一父连接取得协议及凭据。助手是新对话模板，设置页选模只更新该模板。请求开始时冻结对话配置和连接，运行中修改只影响下一次请求。

同一供应商可有多条相同协议连接，同一实际模型 ID 可属于不同连接。浏览连接不改变聊天模型；助手默认模型变化不影响已有对话。删除模型或连接后清除相关助手选择，会话保留失效引用并阻止发送，不自动回退。API Key 不复制到模型目录、会话配置、消息或日志。

## Model catalog boundary

对话页快捷选择模型通过模型引用同步选择父连接的协议、地址和凭据，不改变已发出的请求。思考参数仅按协议提供选项；切换时清除不共通的档位、预算、力度和摘要偏好，恢复可用时不自动开启。四协议均接入原生搜索，联网开关保留并由目标协议映射，不跨协议复制工具字段。不按模型名称预测支持情况，供应商拒绝参数时保留错误，不重试或降级。

模型目录请求与生成请求使用同一连接的协议、Base URL 和 Key，但它是一次独立、用户触发的读取操作。OpenAI Chat 与 Responses 使用模型列表资源，Gemini 与 Anthropic 使用各自的原生列表资源；原生分页游标会被顺序读取、稳定合并并设置安全页数上限。返回条目先归一化为临时候选目录，再由用户逐个添加为配置模型；目录缺失、失败、空结果或取消不会修改已添加模型，也不会触发兼容协议或备用 URL 探测。任何上游错误文本在进入状态或界面前都必须删除其中出现的当前凭据。

模型可用性测试复用对应的 `ChatTransport`，只对用户指定的单个模型发送一次极短请求。它不得并行批量测速、自动重试、自动切换当前模型或复用聊天中的未完成请求。

## URL resolution contract

Three values are deliberately distinct:

- **Configured base URL**: the text supplied by the user.
- **Normalized base URL**: the protocol-aware base after deterministic local normalization.
- **Resolved endpoint**: the exact URL used for the HTTP request and shown in settings.

`urlResolution.ts` validates and resolves all generation and model-directory routes. It trims surrounding whitespace and redundant trailing slashes; only an OpenAI root gains `/v1`. Native Gemini and Anthropic routes append `/v1beta` and `/v1` respectively unless the configured path already ends with that version. Normalization never changes the effective scheme, host, or port and never probes alternative routes. Invalid URLs, non-HTTP(S) schemes, query, fragment, or URL userinfo are rejected before a request. Repeated normalization returns the same result.

| Adapter | Configured example | Normalized base | Resolved endpoint |
| --- | --- | --- | --- |
| OpenAI Chat | `https://relay.example.com` | `https://relay.example.com/v1` | `https://relay.example.com/v1/chat/completions` |
| OpenAI Chat | `https://relay.example.com/custom/v1` | `https://relay.example.com/custom/v1` | `https://relay.example.com/custom/v1/chat/completions` |
| OpenAI Responses | `https://relay.example.com/` | `https://relay.example.com/v1` | `https://relay.example.com/v1/responses` |
| Gemini native | `https://relay.example.com` | `https://relay.example.com` | `https://relay.example.com/v1beta/models/{encoded-model}:streamGenerateContent?alt=sse` |
| Anthropic native | `https://relay.example.com` | `https://relay.example.com` | `https://relay.example.com/v1/messages` |

The UI previews the resolved endpoint but stores the configured value. Gemini has no final endpoint preview until that connection's model is explicitly selected; its model ID is URI-component encoded in the final route. OpenAI SDK requests use the normalized base and are tested against the same resolved endpoint returned to the UI. Invalid addresses use the same resolver message in the editor and send-before-network checks. Automatic fallback from one endpoint to another is prohibited because an ambiguous failure could otherwise duplicate a generation.

## Neutral events

- `text-delta`: append text to the active assistant message.
- `thinking-delta`: append provider-readable reasoning or summary to a separate local display field (all four protocols); never append to answer text or input history.
- `completed`: one successful terminal event, optionally carrying finish reason and token usage.
- `failed`: one terminal event with normalized kind, message, HTTP status, and retryability.
- `aborted`: one terminal event when the caller cancels.

Adapters ignore unknown non-terminal provider events. They must not emit events after a terminal event.

## Endpoint matrix

| Adapter | Method and path | Stream framing | Text event |
| --- | --- | --- | --- |
| OpenAI Chat | `POST /chat/completions` under an OpenAI `/v1` base URL | SSE plus `[DONE]` | `choices[].delta.content` |
| OpenAI Responses | `POST /responses` under an OpenAI `/v1` base URL | named SSE events | `response.output_text.delta` |
| Gemini native | `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` | SSE data records | `candidates[].content.parts[].text` |
| Anthropic native | `POST /v1/messages` | named SSE events | `content_block_delta` with `text_delta` |

With stream disabled, OpenAI Chat and Responses use the same POST paths with `stream: false`; Gemini uses `POST /v1beta/models/{model}:generateContent` (without `alt=sse`); Anthropic uses `POST /v1/messages` with `stream: false`. The shared URL resolver takes the request mode, so the generation endpoint preview and actual Gemini URL agree. Non-streaming adapters parse complete JSON and route readable summary and answer fields independently before exactly one terminal event. Cancellation or error yields exactly one `aborted` or `failed`.

| Config | OpenAI Chat | OpenAI Responses | Gemini Native | Anthropic Native |
| --- | --- | --- | --- | --- |
| System instruction | leading `system` message | `instructions` | `systemInstruction.parts[].text` | top-level `system` |
| Temperature | `temperature` | `temperature` | `generationConfig.temperature` | `temperature` |
| Top-P | `top_p` | `top_p` | `generationConfig.topP` | `top_p` |
| Top-K | unsupported | unsupported | `generationConfig.topK` when user explicitly requests it; model ability may be unknown | `top_k` on models where supported |
| Max output | `max_completion_tokens` | `max_output_tokens` | `generationConfig.maxOutputTokens` | required `max_tokens`, Ayase auto fallback 4096 |

Auto omits optional numeric request fields. Custom sampling values are forwarded without model-specific limits or confirmation. Only finite numbers/safe integers, protocol field mapping and local history-budget constraints are checked. OpenAI Responses always sends `store: false` with local history. Custom JSON cannot set model, input/history, system instruction, stream, output cap, `store`, URL, headers, key, tools, provider-managed state or aliases/nested variants. A positive allowlist limits safe supplements: OpenAI Chat `seed`, `presence_penalty`, `frequency_penalty`, `stop`; OpenAI Responses text-only `metadata`; Gemini `generationConfig.stopSequences` and `generationConfig.seed`; Anthropic `stop_sequences`. Non-allowlisted fields fail validation instead of being forwarded. Each protocol's JSON text is retained separately when the selected protocol changes.

Model IDs do not gate sampling or thinking. The provider decides whether a model accepts a value or a combination of values; the client does not impose thinking-budget/output-cap relations or Anthropic thinking/sampling restrictions. OpenAI Top-K remains unavailable because this client has no mapping for it. An incomplete finish is stored as an incomplete local reply and its whole user/assistant round is omitted from the next input history. Gemini prompt block feedback remains a provider failure even when no candidates are returned.

Official references checked for Issue #3: [OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat/create), [OpenAI Responses](https://platform.openai.com/docs/api-reference/responses/create), [OpenAI reasoning-model guidance](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-5.2), [Gemini GenerateContent and GenerationConfig](https://ai.google.dev/api/generate-content), [Gemini 3.x guidance](https://ai.google.dev/gemini-api/docs/generate-content/whats-new-gemini-3.5), [Gemini model metadata and Top-K support](https://ai.google.dev/api/models), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), and [Anthropic parameter deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations). Relay compatibility is observed separately; it does not define official defaults or model capabilities.

## Relay observations

### Gemini thinking first slice

Gemini 思考首版（2026-09-16）曾按精确型号提供选项。2026-09-19 用户明确取消型号准入与供应商能力预判，当前四协议规则统一如下；旧记录中的显式配置仍保留。

## Issue #16 thinking controls and readable summaries

按用户 2026-09-19 的修订，`thinking.ts` / `geminiThinking.ts` 只描述协议选项和字段映射，不包含模型白名单或名称推断。任意模型 ID（包括新型号、中转别名、跨厂商兼容型号）均使用连接所选协议，模型 ID 原样传递给 adapter；Gemini 保留端点资源名处理。下面列的是客户端能构造的选项，不承诺任何具体模型或线路支持所有值。

| 协议 | 思考选项与请求映射 | 摘要 |
| --- | --- | --- |
| OpenAI Chat | 关闭→`reasoning_effort: "none"`；minimal / low / medium / high / xhigh / max 原值发送 | 按显示偏好读取兼容服务的 `reasoning_content`；不增加请求字段 |
| OpenAI Responses | 同样的强度写入 `reasoning.effort` | 显式开启时 `reasoning.summary: "auto"` |
| Gemini Native | minimal / low / medium / high→`thinkingLevel`；动态→`thinkingBudget: -1`；关闭→0；自定义→输入整数 | 显式开启时 `includeThoughts: true` |
| Anthropic Native | off→disabled；adaptive→adaptive；budget→enabled + `budget_tokens`；独立 low / medium / high / xhigh / max→`output_config.effort` | 显式思考模式下按偏好写入 summarized / omitted |

全部协议都提供“默认”，省略可选模式、强度或预算；Anthropic effort 的默认独立省略 `output_config`。未配置摘要时默认关闭，不额外请求摘要；已有明确保存的 `includeSummary: true` 继续生效。Anthropic 摘要开关本身不会开启思考。Responses 保持 `store: false` 和本地历史。

本地只验证这些控件配置的结构及是否能映射到所选协议；预算为可精确表示的整数，不设型号上下限，不检查预算与输出上限、采样参数间的兼容关系。有限采样数值照用户配置发送，不再要求 Temperature/Top-P 二次确认。供应商返回的拒绝作为请求失败展示，不删字段、改档位或自动重发。自定义 JSON 的受保护字段、附件安全边界、本地历史预算不属于本次取消型号限制的范围。

思考配置按协议分区保存在每个对话的完整设置中，新建时从助手复制。输入区快捷修改只保存当前对话。切换模型或连接不重置参数，切换协议使用对应分区；发送使用冻结快照。未知型号不猜测支持能力或禁用控件。

Responses 解码 reasoning item 的 `summary[].summary_text` 与 `content[].reasoning_text`，协调各自 text delta/done、summary part done、output item done 与 terminal 完整快照；summary/content 的索引独立，已显示部分不重复追加。相同文字但不同事件序号的合法增量保留。Chat 在流式 `choices[].delta.reasoning_content` 和非流式 `choices[0].message.reasoning_content` 读取字符串扩展；缺失/null 忽略，开启显示时错误类型作为协议错误，不从正文 `<think>` 标签推断思考。Anthropic 按 block index 路由 `thinking_delta`，处理初始 thinking block，忽略 signature、redacted 和不透明数据。非流式也使用独立中立思考事件。关闭显示时 adapter 与运行时都丢弃意外返回的片段；取消/失败保留此前已经显示并保存的可读部分。来源：[Responses 流式事件](https://developers.openai.com/api/reference/resources/responses/streaming-events)、[Claude 流式 thinking](https://platform.claude.com/docs/en/build-with-claude/thinking#streaming-thinking)。

2026-09-21 对照官方文档：OpenAI Responses 规范定义 reasoning_text 事件，但 [OpenAI 推理指南](https://developers.openai.com/api/docs/guides/reasoning) 对其托管模型提供的是可选摘要，不承诺公开原始思考；[Chat 官方参考](https://developers.openai.com/api/reference/resources/chat/subresources/completions) 未定义 reasoning_content。该 Chat 字段依据 [DeepSeek 思考文档](https://api-docs.deepseek.com/guides/thinking_mode/) 作为兼容扩展支持。[DeepSeek Responses](https://api-docs.deepseek.com/api/create-response/) 返回 reasoning_text，接受 summary 参数但不生成摘要。加密字段继续忽略，不回传本地展示文本。DeepSeek 的 Chat 关闭思考要求 thinking.type=disabled；当前通用 Chat 的 off 映射不等同于该供应商开关，本次仅修复返回内容显示，不改变通用请求合同或自动重写供应商参数。

DeepSeek 配置可直接使用现有 OpenAI Chat 或 OpenAI Responses 连接，Base URL 填 `https://api.deepseek.com`，Key 填官方密钥，模型通过连接的模型目录读取后选择。#39 本轮按用户要求收窄为修复现有协议，未增加供应商模板；用户已确认桌面手测通过并要求按修订范围关闭。Chat 关闭思考参数差异由低优先级 [#40](https://github.com/AyaseMinami/AyaseStudio/issues/40) 跟踪，暂缓实施。

2026-11-26（#143）对照 DeepSeek 现行官方文档（[思考模式](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/)、[Chat Completions API 参考](https://api-docs.deepseek.com/zh-cn/api/create-chat-completion/)、[Responses API 参考](https://api-docs.deepseek.com/zh-cn/api/create-response/)、[Messages API 参考](https://api-docs.deepseek.com/zh-cn/api/create-message/)）复核更新：DeepSeek Chat Completions 在省略 `thinking` 时已明确由 `reasoning_effort` 决定思考开关与强度（`reasoning_effort: "none"` 可直接关闭思考，默认开启且强度 `high`），无需引入非标准的 `thinking: { type }` 双字段；Chat Completions、Responses 与 Anthropic Messages 三协议既有思考强度映射与思维链解码均已对齐并固化确定性回归测试，详见 [#143 设计案](ISSUE-143-DESIGN.md)。本地确定性测试不代替真实供应商或中转线路实测。

纯聊天、无工具调用的 Claude 多轮允许省略旧 thinking blocks；Ayase 只回传普通正文，不保存/回传签名或把展示摘要伪装成模型原始思考。工具调用轮次的完整 block 回传要求不属于本 Issue。参见 [Preserving thinking blocks](https://platform.claude.com/docs/en/build-with-claude/thinking#preserving-thinking-blocks)。Issue #16 当时未执行真实线路探针；本轮 DeepSeek 实测见 DEVELOPMENT.md。没有新增中转站覆盖规则、自动降级或重试。

The initial relay returned HTTP 200 and `text/event-stream` for all four streaming routes. OpenAI Responses also emitted non-standard `codex.rate_limits` and `codex.response.metadata` events. These are treated as optional unknown events; Ayase Studio depends only on standard terminal and text events.

On 2026-09-14, explicit live probes completed successfully for all four adapters across two relays. OpenAI Chat also produced one HTTP 524 before succeeding on a single diagnostic retry; its successful first delta arrived after roughly 12.6 seconds. This is treated as relay latency/timeout behavior, not a reason to add automatic application retries. A public cleartext HTTP endpoint passed protocol probes but is intentionally outside the desktop capability scope.

## Error policy

Issue #14 的“重新生成”是用户确认后发起的一次新请求，使用点击时的当前会话有效配置和连接。它以对应用户消息为末条输入，排除切点后的历史；助手正文不会转换成用户输入。预检通过后旧回复及后续消息被截断，失败/停止保留新请求终态，不回退或自动重发。Anthropic 暂停后的“继续”仍使用原请求保存的配置快照。正文编辑、删除和分支创建不调用 transport。单条删除留下的孤立消息继续展示；上下文预算仍只收集归属匹配且完成的用户/助手轮次。

- 429 is `rate-limit` and retryable.
- 500-599 is `server` and retryable.
- Other non-success HTTP statuses are `http`; retryability depends on the status.
- HTTP failures retain the full response body and status; provider error events retain their payload instead of only the message field. Configured keys, credential fields and Bearer credentials are redacted before display. The UI renders errors as text, never raw HTML. Empty or unreadable bodies use a fallback message.
- Provider-declared stream errors without an HTTP status are `provider`, unless their code identifies a rate limit or server overload.
- Fetch rejection is `network`, unless the request signal is aborted.
- Invalid JSON in a data-bearing standard event is `protocol`.
- v0.1 reports retryable failures but does not retry automatically, avoiding duplicate generations after ambiguous disconnects.

## Native web search (#6)

开启时 Responses 声明 `web_search` 并 include `web_search_call.action.sources`，Chat 设置 `web_search_options:{}`，Gemini GenerateContent 声明 `googleSearch:{}`，Anthropic 声明 `web_search_20250305`。关闭省略本功能字段，不改变 Responses 的 `store:false`。不建立型号白名单或自动兼容降级；搜索专用模型本身可能始终联网。

Gemini 使用标准 JSON 驼峰字段 `googleSearch`。2026-09-19 同线路实测中，`google_search` 请求缺少 grounding 元数据，仅替换为 `googleSearch` 后返回搜索词、来源、引用和建议。这个结果说明该线路的字段兼容差异，不表示 Google 官方废弃下划线写法；不采用失败后自动换字段重试。

引用和来源由响应结构产生，Chat 运行时 annotations 是否存在取决于线路；Gemini grounding 坐标使用 Part 内 UTF-8 字节偏移；Anthropic 网页引用附着于 text block。HTTP 200 搜索工具错误单独展示。Anthropic replay 保留 encrypted/signature 内容，pause_turn 仅由用户继续，不自动循环。具体合同和来源见 [#6 实施记录](ISSUE-6-NATIVE-SEARCH-PLAN.md)。
