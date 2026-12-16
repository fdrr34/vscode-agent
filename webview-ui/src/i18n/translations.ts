import type { UiLanguage } from '../../../src/shared/protocol';

export interface Translations {
  planMode: string; actMode: string; planHint: string; actHint: string;
  newSession: string; history: string; settings: string; rulesAndSkills: string;
  compactNow: string; compactionCardTitle: string;
  // Model Switcher
  switchModel: string; modelSwitcherTitle: string; profilesSection: string;
  quickOllamaModels: string; scanOllama: string; manageProfiles: string;
  activeForMode: string;
  // RAG Indexing
  ragTitle: string; ragShort: string; ragIndexNow: string; ragReindex: string;
  ragRebuild: string; ragClear: string; ragIndexing: string; ragNotIndexed: string;
  ragAutoToggle: string; ragAutoHint: string; ragSourcesRetrieved: string;
  ragEmbeddingMode: string; ragEmbeddingUrl: string; ragEmbeddingModel: string;
  ragTopK: string; ragChunkLines: string; ragTab: string;
  // Graphify
  graphifyActive: string; graphifyReload: string; graphifyNotFound: string;
  graphifySectionTitle: string; graphifyEnable: string; graphifyPathLabel: string; graphifyAutoInject: string;
  // Empty & Chat
  emptyTitle: string; emptySubtitle: string; emptyIndexCta: string;
  quickTipQueue: string; quickTipAnnotate: string; quickTipRag: string; quickTipSkills: string;
  send: string; enqueue: string; stop: string;
  composerPlaceholder: string; composerBusyPlaceholder: string;
  queueTitle: string; clearQueue: string;
  annotationBarTitle: string; annotationPlaceholder: string; annotationNextStep: string;
  annotationInterrupt: string; annotationPending: string; annotationApplied: string;
  annotateThisStep: string; clearTarget: string; reasoningLabel: string;
  copyCode: string; copied: string; checkpointLabel: string; restoreCheckpoint: string; diffCheckpoint: string;
  approvalRequired: string; approve: string; approveRemember: string; deny: string; denyFeedbackPlaceholder: string; previewDiff: string;
  backToChat: string; saveSettings: string;
  providersTab: string; routingTab: string; safetyTab: string; mcpTab: string;
  addProfile: string; providerType: string; baseUrl: string; modelName: string;
  apiKey: string; apiKeySavedHint: string; contextWindow: string; maxOutputTokens: string;
  temperature: string; toolProtocol: string; discoverOllama: string; discovering: string;
  ollamaKeepAlive: string; ollamaThink: string; planModelProfile: string; actModelProfile: string;
  autoApproveTitle: string; autoApproveRead: string; autoApproveWrite: string; autoApproveSafeCmd: string;
  autoApproveDangerCmd: string; autoApproveMcp: string; safeCommandPrefixes: string;
  autoDiagnostics: string; llmCompactionLabel: string; compactionThreshold: string; maxAgentSteps: string;
  mcpAddServer: string; mcpRefresh: string; mcpDisconnected: string; mcpToolsCount: string;
  historyTitle: string; noSessions: string; messagesCount: string;
  toolStatusPending: string; toolStatusRunning: string; toolStatusCompleted: string; toolStatusFailed: string; toolStatusDenied: string;
  rulesTab: string; skillsTab: string; addRule: string; addSkill: string;
  editItem: string; saveItem: string; cancel: string; scopeWorkspace: string; scopeGlobal: string;
  ruleNamePlaceholder: string; ruleDescPlaceholder: string; ruleGlobsPlaceholder: string; ruleContentPlaceholder: string;
  skillNamePlaceholder: string; skillSlugPlaceholder: string; skillDescPlaceholder: string; skillTriggersPlaceholder: string; skillInstructionsPlaceholder: string;
  noRulesYet: string; noSkillsYet: string; alwaysActive: string; slashCommandsHint: string;
  executionStepsTitle: string; executionStepsRunning: string;
  toolsExecutedLabel: string; filesEditedLabel: string; kbNavHint: string;
}

const fa: Translations = {
  planMode: 'طراحی', actMode: 'اجرا',
  planHint: 'حالت Plan (فقط‌خواندنی برای تحلیل، RAG، Graphify و برنامه‌ریزی)',
  actHint: 'حالت Act (ویرایش کد، Diff و اجرای دستورات)',
  newSession: 'جلسه جدید', history: 'تاریخچه', settings: 'تنظیمات', rulesAndSkills: 'قوانین و مهارت‌ها',
  compactNow: 'Compaction وسط چت', compactionCardTitle: 'کانتکست فشرده‌سازی شد (Compaction)',
  switchModel: 'تغییر مدل فعال داخل چت', modelSwitcherTitle: 'انتخاب مدل فعال',
  profilesSection: 'پروفایل‌های پیکربندی‌شده', quickOllamaModels: 'مدل‌های نصب‌شده Ollama',
  scanOllama: 'اسکن Ollama', manageProfiles: 'مدیریت پروفایل‌ها و API Key',
  activeForMode: 'فعال برای حالت',
  ragTitle: 'ایندکس کدبیس (RAG)', ragShort: 'RAG', ragIndexNow: 'ایندکس پروژه (RAG)',
  ragReindex: 'به‌روزرسانی ایندکس', ragRebuild: 'بازسازی کامل ایندکس', ragClear: 'پاک کردن ایندکس',
  ragIndexing: 'در حال ایندکس کدبیس...', ragNotIndexed: 'پروژه هنوز ایندکس نشده',
  ragAutoToggle: 'RAG خودکار', ragAutoHint: 'بازیابی خودکار کدهای مرتبط برای هر پیام',
  ragSourcesRetrieved: 'منابع RAG بازیابی‌شده',
  ragEmbeddingMode: 'موتور بازیابی و Embedding', ragEmbeddingUrl: 'آدرس سرور Embedding',
  ragEmbeddingModel: 'مدل Embedding', ragTopK: 'تعداد نتایج (Top-K)', ragChunkLines: 'اندازه هر قطعه (خط)',
  ragTab: 'RAG و گراف',
  graphifyActive: 'گراف Graphify فعال', graphifyReload: 'بارگذاری مجدد Graphify',
  graphifyNotFound: 'فایل graphify-out/graph.json پیدا نشد',
  graphifySectionTitle: 'ادغام با Graphify (graphify-out/graph.json)',
  graphifyEnable: 'فعال‌سازی خواندن graphify-out/graph.json',
  graphifyPathLabel: 'مسیر فایل گراف (نسبت به ریشه پروژه)',
  graphifyAutoInject: 'تزریق خلاصه نودهای کلیدی در System Prompt',
  emptyTitle: 'فورج ایجنت — آماده کدنویسی',
  emptySubtitle: 'مدل را مستقیم از پایین چت عوض کنید، پروژه را برای RAG ایندکس کنید و با صف پیام و Annotation پیش بروید.',
  emptyIndexCta: 'ایندکس کردن پروژه برای RAG هوشمند',
  quickTipQueue: 'صف متوالی پیام‌ها: حتی وسط اجرا دستور بعدی را بفرستید.',
  quickTipAnnotate: 'Annotation زنده: مسیر اشتباه ایجنت را وسط اجرا اصلاح کنید.',
  quickTipRag: 'RAG و Graphify: از @codebase، @graph و @file برای کانتکست دقیق استفاده کنید.',
  quickTipSkills: 'اسلش کامندها: /compact، /index و /<skill-slug>.',
  send: 'ارسال', enqueue: 'در صف', stop: 'توقف',
  composerPlaceholder: 'دستور خود را بنویسید... (@codebase، @file، @graph، /compact)',
  composerBusyPlaceholder: 'ایجنت در حال اجراست — پیام بعدی را برای صف بنویسید...',
  queueTitle: 'صف اجرای متوالی', clearQueue: 'پاک کردن',
  annotationBarTitle: 'اصلاح زنده (Live Annotation)',
  annotationPlaceholder: 'یادداشت اصلاحی وسط کار (مثلاً: از fetch استفاده کن نه axios)...',
  annotationNextStep: 'گام بعد', annotationInterrupt: 'تغییر مسیر فوری',
  annotationPending: 'در انتظار', annotationApplied: 'اعمال شد', annotateThisStep: 'اصلاح این مرحله', clearTarget: 'حذف هدف',
  reasoningLabel: 'استدلال مدل', copyCode: 'کپی', copied: 'کپی شد',
  checkpointLabel: 'نقطه بازیابی', restoreCheckpoint: 'بازگردانی', diffCheckpoint: 'مقایسه',
  approvalRequired: 'نیاز به تایید اجرای ابزار', approve: 'تایید و اجرا', approveRemember: 'تایید همیشگی دسته',
  deny: 'رد کردن', denyFeedbackPlaceholder: 'توضیح اختیاری برای ایجنت هنگام رد کردن...', previewDiff: 'مشاهده Diff',
  backToChat: 'بازگشت', saveSettings: 'ذخیره',
  providersTab: 'مدل‌ها و API', routingTab: 'RAG و Graphify', safetyTab: 'امنیت و Compact', mcpTab: 'MCP',
  addProfile: 'پروفایل جدید', providerType: 'نوع سرویس‌دهنده', baseUrl: 'Base URL', modelName: 'نام مدل',
  apiKey: 'API Key (ذخیره امن)', apiKeySavedHint: 'کلید API به صورت امن ذخیره شده است',
  contextWindow: 'کانتکست (num_ctx)', maxOutputTokens: 'حداکثر خروجی', temperature: 'Temperature',
  toolProtocol: 'پروتکل ابزار', discoverOllama: 'شناسایی مدل‌های Ollama', discovering: 'در حال اسکن...',
  ollamaKeepAlive: 'keep_alive', ollamaThink: 'حالت Think در Ollama',
  planModelProfile: 'پروفایل پیش‌فرض Plan Mode', actModelProfile: 'پروفایل پیش‌فرض Act Mode',
  autoApproveTitle: 'تایید خودکار ابزارها', autoApproveRead: 'خواندن فایل، RAG، Graphify و Diagnostics',
  autoApproveWrite: 'ایجاد، ویرایش و حذف فایل‌ها', autoApproveSafeCmd: 'دستورات بی‌خطر ترمینال',
  autoApproveDangerCmd: 'سایر دستورات ترمینال', autoApproveMcp: 'ابزارهای MCP',
  safeCommandPrefixes: 'پیشوند دستورات بی‌خطر (هر خط یک مورد)', autoDiagnostics: 'بررسی خودکار خطاها بعد از ویرایش',
  llmCompactionLabel: 'خلاصه‌سازی هوشمند با مدل هنگام Compaction (با Fallback خودکار)',
  compactionThreshold: 'آستانه Compaction خودکار', maxAgentSteps: 'حداکثر گام خودکار',
  mcpAddServer: 'افزودن سرور MCP', mcpRefresh: 'اتصال مجدد', mcpDisconnected: 'قطع', mcpToolsCount: 'ابزار',
  historyTitle: 'تاریخچه جلسات', noSessions: 'هنوز جلسه‌ای ذخیره نشده است.', messagesCount: 'پیام',
  toolStatusPending: 'در انتظار تایید', toolStatusRunning: 'در حال اجرا', toolStatusCompleted: 'انجام شد', toolStatusFailed: 'خطا', toolStatusDenied: 'رد شد',
  rulesTab: 'قوانین (Rules)', skillsTab: 'مهارت‌ها (Skills)', addRule: 'افزودن Rule جدید', addSkill: 'افزودن Skill جدید',
  editItem: 'ویرایش', saveItem: 'ذخیره', cancel: 'انصراف', scopeWorkspace: 'پروژه فعلی (.agent/)', scopeGlobal: 'عمومی (همه پروژه‌ها)',
  ruleNamePlaceholder: 'نام قانون (مثلاً: قوانین Clean Architecture)', ruleDescPlaceholder: 'توضیح کوتاه',
  ruleGlobsPlaceholder: 'الگوی فایل اختیاری (src/**/*.ts — خالی = همیشه)', ruleContentPlaceholder: 'دستورالعمل‌هایی که ایجنت باید رعایت کند...',
  skillNamePlaceholder: 'نام مهارت (مثلاً: ساخت ماژول NestJS)', skillSlugPlaceholder: 'اسلاگ (nest-module)',
  skillDescPlaceholder: 'توضیح کوتاه برای تشخیص خودکار', skillTriggersPlaceholder: 'کلمات کلیدی با کاما (اختیاری)',
  skillInstructionsPlaceholder: 'دستورالعمل کامل مهارت (Markdown)...',
  noRulesYet: 'هنوز Rule سفارشی اضافه نشده است.', noSkillsYet: 'هنوز Skill اضافه نشده است.',
  alwaysActive: 'همیشه فعال', slashCommandsHint: 'اسلش کامند (/)',
  executionStepsTitle: 'مراحل اجرای ایجنت', executionStepsRunning: 'در حال اجرای مراحل...',
  toolsExecutedLabel: 'ابزار', filesEditedLabel: 'فایل ویرایش شد', kbNavHint: '↑↓ حرکت · Enter/Tab انتخاب · Esc بستن',
};

const en: Translations = {
  planMode: 'Plan', actMode: 'Act',
  planHint: 'Read-only analysis, RAG, Graphify & architectural planning',
  actHint: 'Autonomous code edits, diffs & terminal execution',
  newSession: 'New Session', history: 'History', settings: 'Settings', rulesAndSkills: 'Rules & Skills',
  compactNow: 'Mid-Chat Compact', compactionCardTitle: 'Context Compacted',
  switchModel: 'Switch active model in chat', modelSwitcherTitle: 'Active Model',
  profilesSection: 'Configured Profiles', quickOllamaModels: 'Local Ollama Models',
  scanOllama: 'Scan Ollama', manageProfiles: 'Manage Profiles & API Keys',
  activeForMode: 'Active for',
  ragTitle: 'Codebase RAG Index', ragShort: 'RAG', ragIndexNow: 'Index Codebase',
  ragReindex: 'Update Index', ragRebuild: 'Full Rebuild', ragClear: 'Clear Index',
  ragIndexing: 'Indexing codebase...', ragNotIndexed: 'Codebase not indexed yet',
  ragAutoToggle: 'Auto-RAG', ragAutoHint: 'Automatically retrieve relevant codebase chunks per prompt',
  ragSourcesRetrieved: 'RAG Sources Retrieved',
  ragEmbeddingMode: 'Retrieval & Embedding Engine', ragEmbeddingUrl: 'Embedding Base URL',
  ragEmbeddingModel: 'Embedding Model', ragTopK: 'Top-K Chunks', ragChunkLines: 'Chunk Size (lines)',
  ragTab: 'RAG & Graph',
  graphifyActive: 'Graphify Loaded', graphifyReload: 'Reload Graphify',
  graphifyNotFound: 'graphify-out/graph.json not found',
  graphifySectionTitle: 'Graphify Knowledge Graph (graphify-out/graph.json)',
  graphifyEnable: 'Enable reading graphify-out/graph.json',
  graphifyPathLabel: 'Graph JSON Path (workspace-relative)',
  graphifyAutoInject: 'Auto-inject top hub summary into System Prompt',
  emptyTitle: 'Forge Agent — Ready to Code',
  emptySubtitle: 'Switch models directly in chat, index your workspace for RAG, queue prompts, and steer live.',
  emptyIndexCta: 'Index Codebase for Smart RAG',
  quickTipQueue: 'Sequential Queue: Keep sending prompts while running.',
  quickTipAnnotate: 'Live Annotations: Course-correct assumptions mid-run.',
  quickTipRag: 'RAG & Graphify: Use @codebase, @graph, and @file mentions.',
  quickTipSkills: 'Slash Commands: /compact, /index, and /<skill-slug>.',
  send: 'Send', enqueue: 'Queue', stop: 'Stop',
  composerPlaceholder: 'Describe your task... (@codebase, @file, @graph, /compact)',
  composerBusyPlaceholder: 'Agent is running — type next prompt to queue...',
  queueTitle: 'Prompt Queue', clearQueue: 'Clear',
  annotationBarTitle: 'Live Annotation',
  annotationPlaceholder: 'Course-correct mid-run (e.g., use native fetch instead of axios)...',
  annotationNextStep: 'Next Step', annotationInterrupt: 'Interrupt Now',
  annotationPending: 'Pending', annotationApplied: 'Applied', annotateThisStep: 'Annotate', clearTarget: 'Clear target',
  reasoningLabel: 'Reasoning', copyCode: 'Copy', copied: 'Copied',
  checkpointLabel: 'Checkpoint', restoreCheckpoint: 'Restore', diffCheckpoint: 'Diff',
  approvalRequired: 'Tool Approval Required', approve: 'Approve', approveRemember: 'Always Allow Category',
  deny: 'Deny', denyFeedbackPlaceholder: 'Optional steering note when denying...', previewDiff: 'Preview Diff',
  backToChat: 'Back', saveSettings: 'Save',
  providersTab: 'Models & API', routingTab: 'RAG & Graphify', safetyTab: 'Safety & Compact', mcpTab: 'MCP',
  addProfile: 'New Profile', providerType: 'Provider Type', baseUrl: 'Base URL', modelName: 'Model Name',
  apiKey: 'API Key (Encrypted)', apiKeySavedHint: 'API key securely stored',
  contextWindow: 'Context (num_ctx)', maxOutputTokens: 'Max Output', temperature: 'Temperature',
  toolProtocol: 'Tool Protocol', discoverOllama: 'Auto-Detect Ollama Models', discovering: 'Scanning...',
  ollamaKeepAlive: 'keep_alive', ollamaThink: 'Enable Ollama Think',
  planModelProfile: 'Plan Mode Profile', actModelProfile: 'Act Mode Profile',
  autoApproveTitle: 'Granular Tool Auto-Approve', autoApproveRead: 'Read files, RAG, Graphify & diagnostics',
  autoApproveWrite: 'Create, patch & delete files', autoApproveSafeCmd: 'Safe terminal commands',
  autoApproveDangerCmd: 'Other terminal commands', autoApproveMcp: 'MCP tools',
  safeCommandPrefixes: 'Safe Command Prefixes (one per line)', autoDiagnostics: 'Auto-check diagnostics after edits',
  llmCompactionLabel: 'Use active LLM for smart Compaction summaries (auto fallback)',
  compactionThreshold: 'Auto-Compaction Threshold', maxAgentSteps: 'Max Autonomous Steps',
  mcpAddServer: 'Add MCP Server', mcpRefresh: 'Reconnect', mcpDisconnected: 'Offline', mcpToolsCount: 'tools',
  historyTitle: 'Session History', noSessions: 'No saved sessions yet.', messagesCount: 'msgs',
  toolStatusPending: 'Pending', toolStatusRunning: 'Running', toolStatusCompleted: 'Done', toolStatusFailed: 'Failed', toolStatusDenied: 'Denied',
  rulesTab: 'Rules', skillsTab: 'Skills', addRule: 'Add New Rule', addSkill: 'Add New Skill',
  editItem: 'Edit', saveItem: 'Save', cancel: 'Cancel', scopeWorkspace: 'Workspace (.agent/)', scopeGlobal: 'Global',
  ruleNamePlaceholder: 'Rule Name (e.g. Clean Architecture)', ruleDescPlaceholder: 'Short description',
  ruleGlobsPlaceholder: 'Optional globs (src/**/*.ts — empty = always)', ruleContentPlaceholder: 'Engineering guidelines...',
  skillNamePlaceholder: 'Skill Name (e.g. NestJS Slice)', skillSlugPlaceholder: 'Slug (nest-slice)',
  skillDescPlaceholder: 'Short description for discovery', skillTriggersPlaceholder: 'Comma-separated triggers (optional)',
  skillInstructionsPlaceholder: 'Full step-by-step Markdown instructions...',
  noRulesYet: 'No custom rules yet.', noSkillsYet: 'No custom skills yet.',
  alwaysActive: 'Always', slashCommandsHint: 'Slash Command (/)',
  executionStepsTitle: 'Agent Execution Steps', executionStepsRunning: 'Running steps...',
  toolsExecutedLabel: 'tools', filesEditedLabel: 'files edited', kbNavHint: '↑↓ Navigate · Enter/Tab Select · Esc Close',
};

export function getTranslations(lang: UiLanguage): Translations { return lang === 'fa' ? fa : en; }
