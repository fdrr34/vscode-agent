# مستندات فنی جامع و راهنمای صحت‌سنجی — Forge Code Agent (v1.3.0)

این مستند تمام لایه‌ها، ماژول‌ها، جریان داده‌ها، الگوریتم‌ها و روش دقیق تست و صحت‌سنجی هر بخش از اکستنشن **Forge Code Agent** را توضیح می‌دهد.

---

## ۱. معماری کلان و چرخه ارتباطی (Clean Architecture + Typed RPC)

پروژه از دو فرآیند کاملاً ایزوله تشکیل شده که از طریق کانال تایپ‌سیف (`src/shared/protocol.ts`) روی `webview.postMessage` / `window.addEventListener('message')` با هم صحبت می‌کنند:

1. **Extension Host (`src/`, Node.js + VS Code API):**
   - `src/extension.ts` (Composition Root): همه سرویس‌ها را نمونه‌سازی کرده، به هم تزریق (DI) می‌کند و کامندهای VS Code، `ForgeDiffContentProvider` و `ChatViewProvider` را ثبت می‌کند.
   - `src/domain/`: قراردادهای خالص بدون وابستگی به VS Code (`ILlmProvider`, `ITool`, `ISecretStore`, `ISessionRepository`, `ICheckpointManager`, `IMcpClientManager`).
   - `src/application/`: منطق کسب‌وکار ایجنت (`AgentOrchestrator`, `ContextBuilder`, `tokenCompactor`, `PermissionService`).
   - `src/infrastructure/`: پیاده‌سازی واقعی آداپتورها (Providers, RAG, Graphify, Rules/Skills, Tools, MCP, Shadow Git, Storage).
   - `src/presentation/`: پل ارتباطی Webview (`ChatViewProvider`) با Content-Security-Policy دارای `nonce` تصادفی، و ارائه‌دهنده Diff بومی (`ForgeDiffContentProvider` با اسکیم `forge-diff://`).
2. **Webview UI (`webview-ui/`, React 18 + TypeScript + Vite + Tailwind CSS):**
   - خروجی بیلد در `dist/webview/` قرار می‌گیرد و تنها منبع استاتیک مجاز در `localResourceRoots` است.
   - وضعیت کل برنامه به‌صورت یک Snapshot منسجم (`AgentStateSnapshot`) از Host به Webview فرستاده می‌شود و تکه‌های استریم متن/استدلال با پیام سبک `streamDelta` بدون بازنویسی کل State آپدیت می‌شوند.

---

## ۲. لایه مدل‌های زبانی (`src/infrastructure/providers/`)

### الف) `OpenAiCompatibleProvider` (`openaiCompatibleProvider.ts`)
- از `fetch` بومی Node.js همراه با `fetchWithRetry` (تلاش مجدد با Exponential Backoff برای خطاهای `429`, `408`, `5xx` و احترام به هدر `Retry-After`) استفاده می‌کند.
- آدرس Endpoint را هوشمندانه نرمال‌سازی می‌کند (`/v1/chat/completions` یا مسیر کامل).
- استریم SSE (`data: {...}`) را خط‌به‌خط می‌خواند، `reasoning_content` / `reasoning` (برای DeepSeek/OpenRouter/vLLM) و همچنین تگ‌های `<think>...</think>` را از طریق `ThinkTagStreamSplitter` جدا می‌کند.
- تجمیع تکه‌ای `delta.tool_calls` را بر اساس `index` انجام می‌دهد و در حالت `auto` یا `xml-fallback`، بلوک‌های `<tool_call>{...}</tool_call>` را هم استخراج می‌کند.
- API Key هر پروفایل هرگز در فایل تنظیمات یا Webview ذخیره نمی‌شود؛ فقط از طریق `VsCodeSecretStore` (`vscode.SecretStorage`) خوانده می‌شود.

### ب) `OllamaProvider` (`ollamaProvider.ts`)
- مستقیماً به Endpoint بومی `/api/chat` متصل می‌شود تا پارامترهای کلیدی `options.num_ctx`، `options.num_predict`، `keep_alive` و `think` دقیقاً اعمال شوند.
- **مکانیزم Auto-Fallback:** اگر `toolCallProtocol` روی `auto` باشد و مدل لوکال روی Tool Calling بومی خطای HTTP 400 (`does not support tools`) بدهد، آداپتور به‌طور خودکار درخواست را با دستورالعمل XML Structured Prompt دوباره می‌فرستد.
- **کشف خودکار مدل‌ها (`discoverModels`):** لیست مدل‌ها را از `/api/tags` می‌گیرد و برای هر مدل با `/api/show` مقدار دقیق `*.context_length` را استخراج می‌کند.

---

## ۳. موتور ارکستراتور، صف متوالی و Live Annotations (`agentOrchestrator.ts`)

### الف) چرخه اجرا (`executeTurn`)
در هر گام (تا سقف `maxAgentSteps`):
1. یادداشت‌های اصلاحی `pending` کاربر را مصرف و در قالب `<user_live_annotation>` تزریق می‌کند.
2. **خواندن پویای مدل فعال:** در ابتدای هر گام `settingsManager.getProfileByMode(this.mode)` را می‌خواند؛ بنابراین تغییر مدل داخل چت حتی وسط کار فوراً روی گام بعدی اثر می‌گذارد.
3. System Prompt را از `ContextBuilder` می‌سازد (شامل ساختار پروژه، فایل باز در ادیتور، وضعیت RAG، خلاصه Graphify، `AGENTS.md`، قوانین Glob-matched و کاتالوگ Skills).
4. مصرف توکن را محاسبه کرده و در صورت عبور از `compactionThreshold` به‌صورت خودکار Compaction اجرا می‌کند.
5. پاسخ مدل را استریم کرده، در صورت وجود Tool Calls هر ابزار را پس از عبور از `PermissionService` اجرا می‌کند و بعد از ویرایش فایل‌ها (اگر `autoDiagnosticsAfterEdit` فعال باشد) ۳۵۰ میلی‌ثانیه صبر کرده و خطاهای کامپایلر را از VS Code به خروجی آخرین ابزار اضافه می‌کند تا ایجنت خودش خطاهایش را اصلاح کند.

### ب) صف اجرای متوالی (Sequential FIFO Queue)
- تمام پیام‌ها (چه در حالت آزاد و چه هنگام اجرا) وارد آرایه `this.queue` می‌شوند و حلقه `drainQueueLoop` آن‌ها را دقیقاً به ترتیب اجرا می‌کند.
- کاربر می‌تواند از پنل صف (`QueuePanel.tsx`) ترتیب پیام‌ها را بالا/پایین ببرد یا آیتمی را قبل از اجرا حذف کند.

### ج) اصلاح زنده وسط اجرا (`LiveAnnotationBar` + Dual `AbortController`)
- ارکستراتور دو `AbortController` مجزا دارد:
  - `runAbortController`: لغو کل تسک و صف فعلی (دکمه Stop).
  - `stepAbortController`: لغو **فقط گام استریم فعلی**.
- وقتی کاربر Annotation با اولویت **`next-step`** ثبت می‌کند، در شروع گام بعدی تزریق می‌شود.
- وقتی اولویت **`interrupt`** انتخاب می‌شود، فلگ `interruptedByAnnotation = true` شده، فقط `stepAbortController.abort()` صدا زده می‌شود، استریم فعلی متوقف و یادداشت اصلاحی بلافاصله به گام بعدی تزریق می‌شود بدون آنکه تسک یا صف پیام‌ها از بین برود.

---

## ۴. موتور ایندکس کدبیس و Hybrid RAG (`src/infrastructure/rag/ragIndexService.ts`)

1. **جمع‌آوری و ایندکس افزایشی (Incremental SHA-256):**
   - فایل‌های سورس مجاز (با پسوندهای کدی و حداکثر ۳۵۰ کیلوبایت، تا ۱۵۰۰ فایل، با رعایت `.agentignore`) اسکن می‌شوند.
   - برای هر فایل هش `SHA-256` محاسبه می‌شود؛ فایل‌هایی که تغییر نکرده‌اند دوباره تکه‌بندی یا Embed نمی‌شوند. فایل‌های حذف‌شده از ایندکس پاک می‌شوند.
   - ایندکس در مسیر ایزوله `globalStorageUri/rag-index/<workspaceHash>.json` ذخیره می‌شود.
2. **تکه‌بندی هوشمند کد (Code-Boundary Chunking):**
   - فایل‌ها با اندازه `chunkLines` (پیش‌فرض ۶۰ خط) و همپوشانی `chunkOverlap` (۱۲ خط) قطعه‌بندی می‌شوند و نقطه پایان قطعه روی نزدیک‌ترین خط خالی یا اعلان کلاس/تابع/اینترفیس تنظیم می‌شود.
   - نام سمبل اصلی هر قطعه (`symbol`) با Regex استخراج می‌شود.
3. **رتبه‌بندی هیبرید (Code-Aware BM25 + Vector Embeddings + RRF):**
   - **Code-Aware Tokenizer:** شناسه‌های `camelCase` و `snake_case` را به کلمات مجزا می‌شکند (مثلاً `getUserAuthToken` -> `get`, `user`, `auth`, `token`) و از متن فارسی نیز پشتیبانی می‌کند.
   - **BM25:** امتیاز TF-IDF با پارامترهای `k1=1.4`, `b=0.72` + امتیاز اضافه برای تطابق مسیر فایل و نام سمبل.
   - **Vector Embeddings (اختیاری):** در حالت `ollama` به `/api/embed` (و fallback به `/api/embeddings`) و در حالت `openai-compatible` به `/v1/embeddings` وصل شده و بردارهای نرمال‌شده را با Cosine Similarity (ضرب داخلی) امتیازدهی می‌کند. در صورت خطا، بدون توقف به BM25 برمی‌گردد.
   - **Reciprocal Rank Fusion (RRF):** ترکیب رتبه BM25 و رتبه برداری با فرمول `1/(60 + rank_bm25) + 1.25/(60 + rank_vec)` همراه با محدودیت تنوع (حداکثر ۲ قطعه از یک فایل) تا کانتکست تکراری نشود.
4. **نحوه استفاده:** خودکار هنگام فعال بودن `Auto-RAG`، دستی با `@codebase` / `@codebase:<query>`، دستور `/index` و ابزار `rag_search`.

---

## ۵. ادغام Graphify (`src/infrastructure/graphify/graphifyService.ts`)

- فایل `graphify-out/graph.json` (فرمت استاندارد NetworkX با آرایه `nodes` و `links`/`edges`) و فایل اختیاری `graphify-out/GRAPH_REPORT.md` را می‌خواند.
- گراف را به نقشه یال‌های ورودی/خروجی (`incoming`/`outgoing`)، `communities` و درجه هر نود (`degreeById`) تبدیل می‌کند.
- **Top Hub Nodes** را در System Prompt تزریق می‌کند تا ایجنت معماری کلان پروژه را ببیند.
- ابزار `graphify_overview` نمای کلان + گزیده `GRAPH_REPORT.md` را برمی‌گرداند، و `graphify_query` با جستجوی وزنی Seedها و الگوریتم **BFS** تا عمق ۱ تا ۳ هاپ روابط و فایل‌های مرتبط را استخراج می‌کند.

---

## ۶. موتور Rules & Skills (`src/infrastructure/rules/rulesAndSkillsManager.ts`)

- **دو سطح ذخیره‌سازی:**
  - `workspace`: فایل‌های Markdown با YAML Frontmatter در `.agent/rules/*.md` و `.agent/skills/<slug>/SKILL.md` (قابل Commit در Git تیمی).
  - `global`: ذخیره در `vscode.globalState` (قابل استفاده در همه پروژه‌ها).
- **قوانین شرطی (Glob-Matched Rules):** اگر `globs` خالی باشد، قانون همیشه فعال است؛ در غیر این صورت فقط وقتی فایل باز در ادیتور یا فایل‌های منشن/بازیابی‌شده با الگوی Glob (مثلاً `src/**/*.ts`) تطابق داشته باشند تزریق می‌شود.
- **Progressive Disclosure برای Skills:** در System Prompt فقط لیست سبک مهارت‌ها قرار می‌گیرد. متن کامل مهارت فقط با تایپ `/<slug>` توسط کاربر یا فراخوانی ابزار `load_skill` توسط مدل وارد کانتکست می‌شود.

---

## ۷. Compaction وسط چت (`src/application/context/tokenCompactor.ts`)

- تخمین توکن با دو ضریب مجزا برای کاراکترهای ASCII (~۳.۶ کاراکتر/توکن) و غیر-ASCII/فارسی (~۱.۸ کاراکتر/توکن).
- **حالت هوشمند (`llmPoweredCompaction = true`):** پیام‌های قدیمی را با پرامپت ساختاریافته (اهداف، فایل‌های ویرایش‌شده، خطاها، گام‌های بعدی + `focusInstruction` اختیاری کاربر) توسط مدل فعال خلاصه کرده و ۴ پیام آخر را حفظ می‌کند (خروجی ابزارهای حجیم هم هرس می‌شوند).
- **Fallback محلی (`compactConversationHeuristic`):** در صورت خاموش بودن یا خطای مدل، خلاصه قطعی و فوری تولید می‌کند.

---

## ۸. ابزارها، Fuzzy Diff، Shadow Git و MCP

- **`apply_diff` (`fuzzyDiff.ts`):** از ۴ سطح تطبیق استفاده می‌کند: ۱) تطبیق دقیق، ۲) تطبیق بدون حساسیت به فاصله‌های ابتدا/انتهای خط با بازتنظیم خودکار Indentation، ۳) تطبیق فازی با Sliding Window (Levenshtein / Bigram Dice با آستانه ۰.۸۶).
- **`run_command` (`terminalTool.ts`):** ابتدا از **VS Code Shell Integration API** استفاده می‌کند؛ اگر شل یکپارچه آماده نباشد، بدون خطا به `child_process.spawn` با حذف کدهای ANSI و استریم زنده خروجی سوئیچ می‌کند.
- **Shadow Git Checkpoints (`shadowCheckpointManager.ts`):** یک ریپوی Bare Git در `globalStorageUri/shadow-checkpoints/<hash>` می‌سازد و با `--git-dir` و `--work-tree` اسنپ‌شات می‌گیرد؛ بنابراین تاریخچه `.git` اصلی پروژه هرگز دستکاری نمی‌شود.
- **MCP (`mcpClientManager.ts`):** پیاده‌سازی JSON-RPC 2.0 برای هر دو ترنسپورت `stdio` و `Streamable HTTP` (پشتیبانی از `Mcp-Session-Id` و SSE).

---

## ۹. رابط کاربری تفکیک‌شده (UI/UX)

- **`groupChatTimeline.ts` + `ExecutionStepsBlock.tsx`:** تمام مراحل میانی یک نوبت (استدلال مدل، یادداشت‌های میانی، ابزارهای اجراشده و Annotationهای وسط کار) را در یک آکاردئون تاشونده جمع می‌کند (هنگام اجرا باز، پس از پایان به‌طور خودکار جمع‌شده) تا حباب پیام کاربر و پاسخ نهایی دستیار کاملاً خوانا و جدا از مراحل فنی بماند.
- **`Composer.tsx`:** سوئیچ `Plan/Act` و `ModelSwitcherPopover` کنار هم در پایین چت؛ منوهای `@` و `/` دارای ناوبری کامل کیبورد (`ArrowUp` / `ArrowDown` / `Enter` / `Tab` / `Escape`) و اسکرول خودکار به آیتم انتخاب‌شده.

---

## ۱۰. چک‌لیست کامل صحت‌سنجی و تست (Verification Guide)

برای اطمینان ۱۰۰٪ از سلامت همه بخش‌ها پس از Extract کردن پروژه، این مراحل را به ترتیب اجرا و بررسی کنید:

### گام ۱: صحت‌سنجی بیلد و تایپ‌اسکریپت (Static Verification)
```bash
npm run install:all
npm run typecheck
npm run build
```
- **معیار قبولی:** خروجی `typecheck` بدون هیچ خطای TypeScript تمام شود و فایل‌های `dist/extension.js` و `dist/webview/index.html` + `dist/webview/assets/index.js` ساخته شوند.

### گام ۲: راه‌اندازی در محیط ایزوله و بررسی DevTools
1. پوشه `forge-code-agent` را در VS Code باز کرده و **F5** بزنید (یا با `npm run package` فایل `.vsix` ساخته و نصب کنید).
2. در پنجره جدید یک پروژه واقعی باز کنید و پنل **Forge Agent** را از Activity Bar باز کنید.
3. برای دیباگ زنده Webview، کلید `Ctrl+Shift+P` -> دستور **Developer: Open Webview Developer Tools** را بزنید و مطمئن شوید در تب Console هیچ خطای قرمز یا CSP violation وجود ندارد.

### گام ۳: صحت‌سنجی هر قابلیت به‌صورت عملی

| بخش | سناریوی تست | نتیجه مورد انتظار (Pass Criteria) |
| :--- | :--- | :--- |
| **تم و RTL فارسی** | زبان را روی `FA` و سپس `EN` بزنید و یک پیام فارسی با تکه کد انگلیسی بفرستید | پس‌زمینه مشکی-سرمه‌ای (`#03050A`)، متن فارسی راست‌به‌چپ، کدها و مسیرها دقیقاً `LTR` |
| **کیبورد `@` و `/`** | در باکس پیام `@` بزنید، ۲ بار `ArrowDown` و سپس `Enter` بزنید؛ همین کار را با `/` تکرار کنید | هایلایت آبی بین آیتم‌ها حرکت کرده و با `Enter`/`Tab` آیتم انتخابی داخل متن درج می‌شود |
| **تغییر مدل و Plan/Act در چت** | پایین باکس چت بین `Plan` و `Act` جابه‌جا شوید؛ روی نام مدل کلیک کرده مدل را عوض کنید | بدون رفتن به تنظیمات، مدل جدید با Toast تایید شده و زیر پاسخ بعدی نام مدل جدید ثبت می‌شود |
| **تفکیک چت و مراحل تاشونده** | در حالت `Act` بخواهید فایلی را بخواند و خلاصه کند (مثلاً `package.json` را تحلیل کن) | هنگام اجرا بخش «مراحل اجرای ایجنت» باز است؛ پس از رسیدن پاسخ نهایی، خودکار جمع (Collapse) شده و پاسخ نهایی در حباب چت مجزا نمایش داده می‌شود |
| **ایندکس کدبیس (RAG)** | روی دکمه `Index RAG` (یا `/index`) کلیک کنید؛ سپس با `Auto-RAG` روشن سوالی درباره یکی از توابع پروژه بپرسید | نوار پیشرفت به ۱۰۰٪ می‌رسد، پیل هدر سبز (`RAG Xf`) می‌شود و زیر پیام کاربر برچسب «منابع RAG بازیابی‌شده» با نام فایل و خطوط دقیق نمایش داده می‌شود |
| **Graphify** | فایل `graphify-out/graph.json` در ریشه پروژه بگذارید و روی پیل `Graph` در هدر کلیک کنید؛ سپس `@graph` بفرستید | پیل هدر بنفش شده و تعداد نودها (مثلاً `120n`) را نشان می‌دهد و ابزارهای `graphify_overview`/`graphify_query` بدون خطا پاسخ می‌دهند |
| **Rules & Skills** | از آیکون کتاب در هدر یک Rule (مثلاً «همیشه آخر جواب بنویس OK-RULE») و یک Skill با اسلاگ `test-skill` بسازید | فایل‌ها در `.agent/rules/` و `.agent/skills/test-skill/SKILL.md` ساخته می‌شوند و تایپ `/test-skill` در منوی `/` ظاهر و اجرا می‌شود |
| **صف متوالی (Queue)** | وقتی ایجنت در حال پاسخ دادن است، ۲ پیام دیگر پشت‌سرهم ارسال کنید | پیام‌ها در پنل صف با شماره `#1` و `#2` دیده شده، قابلیت جابه‌جایی/حذف دارند و دقیقاً پس از اتمام پیام فعلی به‌ترتیب اجرا می‌شوند |
| **Live Annotation** | وسط اجرای یک کار چندمرحله‌ای، در نوار Annotation یادداشتی نوشته و **«تغییر مسیر فوری»** بزنید | گام فعلی متوقف، یادداشت در مراحل اجرا با وضعیت «اعمال شد» ثبت، و ایجنت بلافاصله مسیر جدید را اجرا می‌کند |
| **Compaction وسط چت** | پس از حداقل ۳ پیام، `/compact فقط مسیر فایل‌ها را نگه دار` یا دکمه `Compact` در هدر را بزنید | یک کارت آبی تاشونده «کانتکست فشرده‌سازی شد» با مقدار توکن صرفه‌جویی‌شده نمایش داده می‌شود و درصد نوار کانتکست پایین می‌آید |
| **Fuzzy Diff و Checkpoint** | در حالت `Act` بخواهید یک خط کامنت به یک فایل اضافه کند؛ سپس روی دکمه `Diff` و بعد `بازگردانی` (Checkpoint) کلیک کنید | پنجره Diff بومی VS Code باز می‌شود و با زدن بازگردانی، فایل دقیقاً به حالت قبل برمی‌گردد بدون تغییر در `git log` پروژه اصلی |
