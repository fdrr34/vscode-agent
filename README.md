# Forge Code Agent (v1.2.0) — ایجنت کدنویسی حرفه‌ای Dark Navy برای VS Code

اکستنشن فول‌فیچر، مینیمال و مدرن **Visual Studio Code** با طراحی اختصاصی **Dark Navy** و معماری **Clean Architecture**:

## قابلیت‌های کلیدی نسخه 1.2.0
- **طراحی مینیمال مدرن Dark Navy:** پالت سرمه‌ای عمیق (`#070C18` / `#0D1526`)، کارت‌های شیشه‌ای مات، تایپوگرافی فارسی (`Vazirmatn` / `IRANSans`) با چیدمان دو‌سویه RTL/LTR و ایزوله‌سازی خودکار LTR برای کدها.
- **تغییر سریع مدل داخل چت (In-Chat Model Switcher):** منوی کشویی مستقیم در نوار پایین چت برای تغییر فوری پروفایل فعال (OpenAI-Compatible یا Ollama) و انتخاب یک‌کلیکی مدل‌های نصب‌شده Ollama بدون ترک صفحه چت.
- **ایندکس کدبیس و موتور Hybrid RAG (`RagIndexService`):**
  - ایندکس افزایشی (Incremental SHA-256) ذخیره شده در فضای ایزوله VS Code (بدون شلوغ کردن ریپو)
  - تکه‌بندی هوشمند کد (Code-Boundary Chunking) با استخراج نام کلاس‌ها و توابع
  - موتور بازیابی **Code-Aware BM25** (آماده کار بدون نیاز به تنظیمات) + پشتیبانی از **Hybrid Vector Embeddings** (Ollama `/api/embed` مثل `nomic-embed-text` یا OpenAI-Compatible `/v1/embeddings`) با ترکیب **Reciprocal Rank Fusion (RRF)**
  - دکمه **Auto-RAG** در چت، منشن **`@codebase`**، دستور **`/index`**، ابزار **`rag_search`** و نمایش فایل‌های بازیابی‌شده زیر هر پیام
- **Compaction وسط چت:** دکمه `Compact` در هدر، دستور `/compact [تمرکز]` و فشرده‌سازی خودکار هنگام پر شدن کانتکست (مبتنی بر LLM + Fallback محلی).
- **ادغام با Graphify (`graphify-out/graph.json`):** خواندن خودکار گراف و `GRAPH_REPORT.md`، ابزارهای `graphify_overview` و `graphify_query` و منشن `@graph`.
- **موتور Rules & Skills:** پنل گرافیکی افزودن/ویرایش/فعال‌سازی قوانین (`.agent/rules/*.md` و Global) و مهارت‌ها (`.agent/skills/<slug>/SKILL.md` و Global)، دستور `/<skill-slug>` و ابزار `load_skill`.
- **صف اجرای متوالی (FIFO Queue) + اصلاح زنده (Live Annotations):** ارسال پشت‌سرهم پیام‌ها و تزریق یادداشت اصلاحی وسط اجرا (`گام بعد` یا `تغییر مسیر فوری`).
- **حالت‌های Plan/Act، Shadow Git Checkpoints، Diff بومی VS Code و MCP (Stdio & HTTP).**

---

## نصب و اضافه کردن به VS Code

```bash
npm run install:all
npm run package
code --install-extension forge-code-agent-1.2.0.vsix
```
(یا از تب Extensions در VS Code -> آیکون `...` -> **Install from VSIX...** فایل `.vsix` را نصب کنید.)
