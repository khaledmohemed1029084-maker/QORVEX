/**
 * QORVEX AI — feature status registry.
 *
 * The single source of truth for the Feature Status dashboard. Statuses are
 * deliberately conservative: a capability is only "available" when this
 * repository implements it end-to-end and it works without external keys.
 *
 * available          — implemented and usable in this build
 * limited            — implemented with documented constraints
 * requires_connection— real implementation exists but needs provider credentials
 * in_development     — not implemented yet; listed on the roadmap
 * not_supported      — cannot run in this hosting environment
 */
import { capabilities } from '../config.js';

export const STATUSES = ['available', 'limited', 'requires_connection', 'in_development', 'not_supported'];

const REGISTRY = [
  { id: 'auth', name: 'Accounts, sessions and roles', nameAr: 'الحسابات والجلسات والأدوار', category: 'platform', phase: 1, status: 'available', detail: 'Email + password registration, scrypt hashing, server-side sessions, admin/user roles, audit log.', detailAr: 'تسجيل بالبريد وكلمة المرور، تشفير scrypt، جلسات على الخادم، أدوار، وسجل تدقيق.' },
  { id: 'workspace', name: 'Unified workspace interface', nameAr: 'واجهة مساحة عمل موحّدة', category: 'platform', phase: 1, status: 'available', detail: 'Responsive shell, command bar, dark/light themes, accent colours, keyboard navigation.', detailAr: 'هيكل متجاوب، شريط أوامر، سمتان داكنة وفاتحة، ألوان تمييز، وتنقل بلوحة المفاتيح.' },
  { id: 'i18n', name: 'Multilingual UI (English + Arabic RTL)', nameAr: 'واجهة متعددة اللغات (إنجليزي وعربي RTL)', category: 'platform', phase: 1, status: 'available', detail: 'Live language switching without reload, full RTL layout, locale-aware dates and numbers.', detailAr: 'تبديل اللغة دون إعادة تحميل، تخطيط كامل من اليمين لليسار، وتواريخ وأرقام حسب اللغة.' },
  { id: 'chat', name: 'AI conversation engine', nameAr: 'محرك المحادثة الذكي', category: 'core', phase: 1, status: 'requires_connection', detail: 'Real provider calls to OpenAI-compatible or Anthropic APIs. Without LLM_API_KEY the API returns an explicit not-configured status and stores no invented answer.', detailAr: 'اتصال حقيقي بمزودي OpenAI أو Anthropic. بدون LLM_API_KEY يعيد النظام حالة "غير مهيأ" ولا يولّد إجابة وهمية.' },
  { id: 'history', name: 'Conversation history', nameAr: 'سجل المحادثات', category: 'core', phase: 1, status: 'available', detail: 'Persistent conversations with per-user isolation, rename, archive and delete.', detailAr: 'محادثات محفوظة معزولة لكل مستخدم، مع إعادة تسمية وأرشفة وحذف.' },
  { id: 'model-select', name: 'Model selection and orchestration', nameAr: 'اختيار النماذج وتنسيقها', category: 'core', phase: 1, status: 'limited', detail: 'Choose any model your provider key exposes via LLM_MODELS. Cross-provider routing is configured by one key at a time.', detailAr: 'يمكن اختيار أي نموذج متاح لمفتاحك عبر LLM_MODELS. التوجيه بين مزودين متعددين يحتاج مفتاحًا لكل مزود.' },
  { id: 'multi-mind', name: 'QORVEX MULTI-MIND', nameAr: 'QORVEX MULTI-MIND', category: 'core', phase: 6, status: 'requires_connection', detail: 'Role-based multi-model comparison needs at least two provider keys. Not claimed as working until both are configured.', detailAr: 'مقارنة عدة نماذج بأدوار مختلفة تحتاج مفتاحين على الأقل، ولا يُعلن عملها قبل تهيئتهما.' },
  { id: 'docs', name: 'Document upload and extraction', nameAr: 'تحميل المستندات واستخراج النص', category: 'knowledge', phase: 1, status: 'available', detail: 'Local extraction for text, Markdown, CSV, JSON, HTML, XML, YAML and source code, with statistics and keyword search.', detailAr: 'استخراج محلي من النصوص وMarkdown وCSV وJSON وHTML وXML وYAML والشيفرة، مع إحصاءات وبحث.' },
  { id: 'docs-binary', name: 'PDF / Office document reading', nameAr: 'قراءة PDF وملفات Office', category: 'knowledge', phase: 2, status: 'requires_connection', detail: 'PDF and Office parsing needs a conversion service or multimodal model; the upload path rejects them with an explicit message.', detailAr: 'تحليل PDF وOffice يحتاج خدمة تحويل أو نموذجًا متعدد الوسائط؛ يرفض النظام الرفع برسالة صريحة.' },
  { id: 'vision', name: 'Image and video understanding', nameAr: 'فهم الصور والفيديو', category: 'multimodal', phase: 3, status: 'requires_connection', detail: 'Requires a multimodal provider and (for video) a transcription pipeline. No visual claims are made without them.', detailAr: 'يحتاج مزودًا متعدد الوسائط وخط معالجة للنسخ؛ ولا تُقدَّم ادعاءات بصرية بدونه.' },
  { id: 'gen-media', name: 'Image and video generation', nameAr: 'توليد الصور والفيديو', category: 'creative', phase: 3, status: 'requires_connection', detail: 'Requires an image or video generation provider key. The Creative Studio shows connection status instead of fake output.', detailAr: 'يحتاج مفتاح مزود لتوليد الصور أو الفيديو، ويعرض الاستوديو حالة الاتصال بدل مخرجات وهمية.' },
  { id: 'search', name: 'QORVEX SEARCH — quick search', nameAr: 'QORVEX SEARCH — بحث سريع', category: 'research', phase: 2, status: 'requires_connection', detail: 'Live web results through Tavily or Brave. Returns a clear not-configured status without SEARCH_API_KEY; never fabricates results.', detailAr: 'نتائج ويب حقيقية عبر Tavily أو Brave، وتعيد حالة "غير مهيأ" بدون SEARCH_API_KEY دون اختلاق نتائج.' },
  { id: 'deep-search', name: 'Deep Search with citations', nameAr: 'البحث العميق مع المصادر', category: 'research', phase: 2, status: 'limited', detail: 'Deterministic multi-query investigation with an extractive digest, source table, timestamps and stated limitations. Model-written reports require LLM_API_KEY.', detailAr: 'تحقيق متعدد الاستعلامات مع خلاصة استخراجية وجدول مصادر وتواريخ وحدود معلنة. التقرير المكتوب بنموذج يحتاج LLM_API_KEY.' },
  { id: 'research-history', name: 'Research history', nameAr: 'سجل الأبحاث', category: 'research', phase: 2, status: 'available', detail: 'Every research run is stored with its questions, sources and status, per user.', detailAr: 'كل عملية بحث تُحفظ مع أسئلتها ومصادرها وحالتها لكل مستخدم.' },
  { id: 'analyst', name: 'QORVEX DATA ANALYST', nameAr: 'محلل البيانات QORVEX', category: 'data', phase: 2, status: 'available', detail: 'CSV/TSV profiling, descriptive statistics, correlations, trends, grouping and filtering computed from the real rows.', detailAr: 'تحليل CSV/TSV وإحصاءات وصفية وارتباطات واتجاهات وتجميع وتصفية محسوبة من البيانات الفعلية.' },
  { id: 'vault', name: 'Knowledge vault and private search', nameAr: 'خزنة المعرفة والبحث الخاص', category: 'knowledge', phase: 2, status: 'available', detail: 'Notes with tags plus keyword search across your notes, documents and conversations.', detailAr: 'ملاحظات بوسوم وبحث نصي داخل ملاحظاتك ومستنداتك ومحادثاتك.' },
  { id: 'semantic', name: 'Semantic retrieval', nameAr: 'الاسترجاع الدلالي', category: 'knowledge', phase: 6, status: 'in_development', detail: 'Requires an embedding provider and a vector index. Keyword search is available today.', detailAr: 'يحتاج مزود تضمين وفهرس متجهات. البحث النصي متاح حاليًا.' },
  { id: 'projects', name: 'Projects, tasks and task center', nameAr: 'المشاريع والمهام ومركز المهام', category: 'productivity', phase: 1, status: 'available', detail: 'Projects with milestones, tasks with status and priority, and a live task centre.', detailAr: 'مشاريع بمراحل، ومهام بحالة وأولوية، ومركز مهام مباشر.' },
  { id: 'omnia', name: 'QORVEX OMNIA agent engine', nameAr: 'محرك الوكيل QORVEX OMNIA', category: 'agent', phase: 4, status: 'limited', detail: 'Deterministic planner that decomposes a goal, runs real internal tools (workspace audit, document analysis, portfolio review, task creation) and records each step. No shell, filesystem or browser control.', detailAr: 'مخطِّط حتمي يفكك الهدف وينفذ أدوات داخلية حقيقية ويسجل كل خطوة. لا تحكم بنظام الملفات أو المتصفح.' },
  { id: 'companion', name: 'Desktop computer companion', nameAr: 'رفيق الحاسوب المكتبي', category: 'agent', phase: 4, status: 'not_supported', detail: 'A desktop companion needs a native installer and local OS permissions; it cannot run in a hosted web deployment.', detailAr: 'يحتاج رفيق الحاسوب مثبِّتًا أصليًا وأذونات نظام محلي، ولا يعمل في نشر ويب مستضاف.' },
  { id: 'mobile', name: 'Mobile companion app', nameAr: 'تطبيق الرفيق للجوال', category: 'agent', phase: 4, status: 'not_supported', detail: 'Android/iOS companions require native builds and store distribution, which this environment does not provide.', detailAr: 'رفيق Android/iOS يحتاج بناءً أصليًا وتوزيعًا عبر المتاجر، وهو غير متاح في هذه البيئة.' },
  { id: 'connect', name: 'QORVEX CONNECT integrations', nameAr: 'تكاملات QORVEX CONNECT', category: 'integrations', phase: 4, status: 'requires_connection', detail: 'OAuth client credentials are required per service. The Integrations page lists each service with its exact requirement.', detailAr: 'تحتاج بيانات OAuth لكل خدمة، وتعرض صفحة التكاملات متطلبات كل خدمة بدقة.' },
  { id: 'automation', name: 'Automation studio', nameAr: 'استوديو الأتمتة', category: 'automation', phase: 6, status: 'in_development', detail: 'Trigger/condition/action model is designed; execution engine and approval flow are not built yet.', detailAr: 'نموذج المشغّل والشرط والإجراء مصمم، لكن محرك التنفيذ وسير الموافقة لم يُبنَ بعد.' },
  { id: 'appbuilder', name: 'QORVEX APP BUILDER', nameAr: 'باني التطبيقات QORVEX', category: 'development', phase: 3, status: 'in_development', detail: 'Project scaffolding and code generation need a model provider plus an isolated build sandbox. Neither is configured here.', detailAr: 'توليد المشاريع والشيفرة يحتاج مزود نموذج وبيئة بناء معزولة، وكلاهما غير مهيأ هنا.' },
  { id: 'website', name: 'Website builder', nameAr: 'باني المواقع', category: 'development', phase: 3, status: 'in_development', detail: 'Planned on top of the App Builder pipeline once code generation is available.', detailAr: 'مخطط له فوق مسار باني التطبيقات بعد توفر توليد الشيفرة.' },
  { id: 'coding', name: 'Cloud coding environment', nameAr: 'بيئة البرمجة السحابية', category: 'development', phase: 3, status: 'not_supported', detail: 'Arbitrary code execution is intentionally absent: untrusted code must never run on the application server.', detailAr: 'تنفيذ شيفرة عشوائية غير موجود بقصد: لا تُنفَّذ شيفرة غير موثوقة على خادم التطبيق.' },
  { id: 'business', name: 'Business intelligence workspace', nameAr: 'مساحة ذكاء الأعمال', category: 'business', phase: 5, status: 'in_development', detail: 'Business plan and market analysis depend on research and model providers; assumptions UI is designed.', detailAr: 'خطة العمل وتحليل السوق تعتمد على البحث ومزود النموذج، وواجهة الافتراضات مصممة.' },
  { id: 'finance-edu', name: 'Financial education library', nameAr: 'مكتبة التعليم المالي', category: 'finance', phase: 5, status: 'available', detail: 'Eight core lessons on investing, shares, funds, risk, compounding, statements, market data and common mistakes.', detailAr: 'ثمانية دروس أساسية عن الاستثمار والأسهم والصناديق والمخاطر والتراكم والقوائم وبيانات السوق والأخطاء الشائعة.' },
  { id: 'market-data', name: 'Live market data', nameAr: 'بيانات السوق الحية', category: 'finance', phase: 5, status: 'requires_connection', detail: 'Real quotes via Finnhub or Alpha Vantage. Every price shows its source and timestamp; no price is ever invented.', detailAr: 'أسعار حقيقية عبر Finnhub أو Alpha Vantage، ويُعرض مصدر كل سعر ووقته دون اختلاق.' },
  { id: 'paper', name: 'Paper trading simulator', nameAr: 'محاكي التداول الورقي', category: 'finance', phase: 5, status: 'available', detail: 'Virtual cash, buy/sell with position accounting, trade log, and every trade tagged as simulated.', detailAr: 'نقد افتراضي وشراء وبيع بمحاسبة المراكز وسجل صفقات، وكل صفقة موسومة بأنها محاكاة.' },
  { id: 'risk', name: 'Risk and scenario analysis', nameAr: 'تحليل المخاطر والسيناريوهات', category: 'finance', phase: 5, status: 'available', detail: 'Concentration (HHI), diversification label and ±20% scenario arithmetic with explicit non-forecast notes.', detailAr: 'تركّز المحفظة وتصنيف التنويع وحساب سيناريوهات ±20% مع تنبيهات صريحة أنها ليست تنبؤات.' },
  { id: 'education', name: 'Learning environment', nameAr: 'بيئة التعلّم', category: 'education', phase: 5, status: 'in_development', detail: 'Quizzes, flashcards and study plans need generated content; the lesson library ships first.', detailAr: 'الاختبارات والبطاقات وخطط الدراسة تحتاج محتوى مولّدًا، ومكتبة الدروس تسبقها.' },
  { id: 'productivity', name: 'Productivity suite', nameAr: 'حزمة الإنتاجية', category: 'productivity', phase: 1, status: 'limited', detail: 'Tasks, projects and notes are live. Calendar, reminders, habits and focus sessions are not built yet.', detailAr: 'المهام والمشاريع والملاحظات تعمل. التقويم والتذكيرات والعادات وجلسات التركيز غير مبنية بعد.' },
  { id: 'presentations', name: 'Presentation builder', nameAr: 'باني العروض', category: 'creative', phase: 3, status: 'in_development', detail: 'Outline generation requires a model provider; slide rendering is not implemented.', detailAr: 'توليد المخطط يحتاج مزود نموذج، وعرض الشرائح غير منفذ.' },
  { id: 'social', name: 'Social content manager', nameAr: 'مدير المحتوى الاجتماعي', category: 'creative', phase: 6, status: 'in_development', detail: 'Content calendar and publishing require social platform integrations that are not connected.', detailAr: 'تقويم المحتوى والنشر يحتاج تكاملات منصات اجتماعية غير متصلة.' },
  { id: 'assistant', name: 'Personal assistant / daily overview', nameAr: 'المساعد الشخصي والنظرة اليومية', category: 'productivity', phase: 5, status: 'limited', detail: 'The workspace home shows real tasks, projects and conversations. Proactive notifications are off by default and not scheduled.', detailAr: 'تعرض الصفحة الرئيسية المهام والمشاريع والمحادثات الفعلية. التنبيهات الاستباقية متوقفة افتراضيًا وغير مجدولة.' },
  { id: 'memory', name: 'Preferences and memory controls', nameAr: 'التفضيلات والتحكم بالذاكرة', category: 'platform', phase: 1, status: 'available', detail: 'User-controlled preferences, memory opt-in flag, data export and account deletion. No secrets are stored.', detailAr: 'تفضيلات يتحكم بها المستخدم، وخيار ذاكرة، وتصدير بيانات وحذف حساب. لا تُخزَّن أسرار.' },
  { id: 'security', name: 'Security center', nameAr: 'مركز الأمان', category: 'security', phase: 1, status: 'available', detail: 'Session listing and revocation, password change, rate limits, CSP, audit log, per-user data isolation.', detailAr: 'عرض الجلسات وإبطالها، تغيير كلمة المرور، حدود معدل، سياسة CSP، سجل تدقيق، وعزل بيانات كل مستخدم.' },
  { id: 'admin', name: 'Administration center', nameAr: 'مركز الإدارة', category: 'security', phase: 1, status: 'available', detail: 'User management, role changes, usage counters, audit trail, integration health and password-reset links.', detailAr: 'إدارة المستخدمين وتغيير الأدوار وعدّادات الاستخدام وسجل التدقيق وحالة التكاملات وروابط إعادة تعيين كلمة المرور.' },
  { id: 'plans', name: 'Subscriptions and usage limits', nameAr: 'الاشتراكات وحدود الاستخدام', category: 'billing', phase: 6, status: 'limited', detail: 'Plan tiers and usage counters are displayed. No payment provider is configured, so nothing can be charged.', detailAr: 'تُعرض الخطط وعدّادات الاستخدام. لا يوجد مزود دفع مهيأ، لذا لا يمكن تحصيل أي مبلغ.' },
  { id: 'devapi', name: 'Developer API and keys', nameAr: 'واجهة المطورين والمفاتيح', category: 'development', phase: 6, status: 'in_development', detail: 'The REST API is session-authenticated only; public API keys, webhooks and quotas are not implemented.', detailAr: 'واجهة REST تعمل بجلسة المستخدم فقط؛ مفاتيح API العامة وWebhooks والحصص غير منفذة.' },
  { id: 'plugins', name: 'Plugin marketplace', nameAr: 'متجر الإضافات', category: 'extensibility', phase: 6, status: 'in_development', detail: 'No plugin runtime, permission model or review process exists yet.', detailAr: 'لا يوجد بعد نظام تشغيل إضافات أو نموذج أذونات أو مراجعة.' },
  { id: 'multi-agent', name: 'Multi-agent project team', nameAr: 'فريق وكلاء متعدد', category: 'agent', phase: 6, status: 'in_development', detail: 'Role separation is designed; parallel agent execution needs provider keys and a job queue.', detailAr: 'فصل الأدوار مصمم، والتنفيذ المتوازي يحتاج مفاتيح مزود وقائمة مهام.' },
  { id: 'command', name: 'Global command center', nameAr: 'مركز الأوامر العام', category: 'platform', phase: 1, status: 'available', detail: 'Ctrl/Cmd+K routes commands to modules; sensitive actions still require an explicit confirmation step.', detailAr: 'Ctrl/Cmd+K يوجّه الأوامر إلى الوحدات، والإجراءات الحساسة تتطلب تأكيدًا صريحًا.' },
  { id: 'reliability', name: 'Reliability and observability', nameAr: 'الموثوقية والمراقبة', category: 'platform', phase: 1, status: 'limited', detail: 'Timeouts, retries at the provider boundary, structured errors, health endpoint and audit log. No external metrics pipeline.', detailAr: 'مهل زمنية وإعادة محاولة عند المزود وأخطاء منظمة ونقطة صحة وسجل تدقيق. لا خط مقاييس خارجي.' },
];

export function featureStatuses() {
  const caps = capabilities();
  const rows = REGISTRY.map((feature) => {
    let status = feature.status;
    let live = null;
    if (feature.status === 'requires_connection') {
      const map = {
        chat: caps.llm,
        'multi-mind': caps.llm,
        search: caps.search,
        'deep-search': caps.search,
        'market-data': caps.market,
        vision: caps.vision,
        'docs-binary': caps.vision,
        connect: caps.oauth,
        'gen-media': caps.vision,
      };
      const cap = map[feature.id];
      if (cap) {
        live = { configured: cap.configured, reason: cap.reason, requiredEnv: cap.requiredEnv || [] };
        if (cap.configured) status = 'available';
      }
    }
    return { ...feature, status, live };
  });
  const summary = STATUSES.reduce((acc, status) => {
    acc[status] = rows.filter((row) => row.status === status).length;
    return acc;
  }, {});
  return {
    generatedAt: new Date().toISOString(),
    version: '0.1.0',
    statuses: STATUSES,
    summary,
    total: rows.length,
    capabilities: caps,
    features: rows,
  };
}

export function findFeature(id) {
  return REGISTRY.find((feature) => feature.id === id) || null;
}
