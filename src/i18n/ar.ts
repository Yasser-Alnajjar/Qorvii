// Arabic. The English text is the key; anything missing here shows in English.
// Keep every {placeholder} exactly as it is in the key.

export const ar: Record<string, string> = {
  // Plural words (see plural() in lib/format.ts)
  file: "ملف",
  files: "ملفات",
  "missing file": "ملف مفقود",
  "missing files": "ملفات مفقودة",
  change: "تغيير",
  changes: "تغييرات",
  move: "نقل",
  moves: "عمليات نقل",
  rename: "إعادة تسمية",
  renames: "إعادات تسمية",
  time: "مرة",
  times: "مرات",
  "more match": "نتيجة أخرى",
  "more matches": "نتائج أخرى",
  day: "يوم",
  days: "أيام",
  hour: "ساعة",
  hours: "ساعات",
  script: "سكربت",
  scripts: "سكربتات",
  workspace: "مساحة عمل",
  workspaces: "مساحات عمل",
  note: "ملاحظة",
  notes: "ملاحظات",
  header: "ترويسة",
  headers: "ترويسات",
  folder: "مجلد",
  folders: "مجلدات",
  task: "مهمة",
  tasks: "مهام",
  pattern: "نمط",
  patterns: "أنماط",
  "other device": "جهاز آخر",
  "other devices": "أجهزة أخرى",
  // Two of something is the dual, said without the number.
  "two|file": "ملفان",
  "two|missing file": "ملفان مفقودان",
  "two|change": "تغييران",
  "two|move": "عمليتا نقل",
  "two|rename": "إعادتا تسمية",
  "two|time": "مرتان",
  "two|more match": "نتيجتان أخريان",
  "two|day": "يومان",
  "two|hour": "ساعتان",
  "two|script": "سكربتان",
  "two|note": "ملاحظتان",
  "two|header": "ترويستان",
  "two|folder": "مجلدان",
  "two|task": "مهمتان",
  "two|pattern": "نمطان",
  "two|other device": "جهازان آخران",
  // From 11 to 99 an Arabic count takes the singular, accusative where it shows.
  "many|file": "ملفاً",
  "many|missing file": "ملفاً مفقوداً",
  "many|change": "تغييراً",
  "many|move": "عملية نقل",
  "many|day": "يوماً",
  "many|script": "سكربتاً",
  "many|folder": "مجلداً",
  "many|pattern": "نمطاً",
  "many|other device": "جهازاً آخر",

  // Sidebar and shell
  Qorvii: "Qorvii",
  "Page history": "سجل الصفحات",
  Back: "رجوع",
  "Back ({MOD}[)": "رجوع ({MOD}[)",
  Forward: "تقدّم",
  "Forward ({MOD}])": "تقدّم ({MOD}])",
  "Search everything": "ابحث في كل شيء",
  Main: "الرئيسية",
  Home: "الصفحة الرئيسية",
  Tasks: "المهام",
  Notes: "الملاحظات",
  Global: "عام",
  Pinned: "المثبّتة",
  "Script library": "مكتبة السكربتات",
  Settings: "الإعدادات",
  "Light theme": "السمة الفاتحة",
  "System theme": "سمة النظام",
  "Dark theme": "السمة الداكنة",
  "Backend unavailable": "الخلفية غير متاحة",
  "v{version} · schema {schema_version}":
    "الإصدار {version} · البنية {schema_version}",
  Theme: "السمة",
  "No AI tool connected": "لا توجد أداة ذكاء اصطناعي متصلة",
  "{n} connected · read only": "{n} متصلة · للقراءة فقط",
  "{n} connected": "{n} متصلة",
  "1 AI tool": "أداة ذكاء اصطناعي واحدة",
  "{n} AI tools": "{n} أدوات ذكاء اصطناعي",
  "AI tools connect through MCP. Set one up in Settings.":
    "تتصل أدوات الذكاء الاصطناعي عبر MCP. أعدّ واحدة من الإعدادات.",
  "An AI tool is using Qorvii's MCP server":
    "أداة ذكاء اصطناعي تستخدم خادم MCP الخاص بـ Qorvii",

  // Add folder / workspaces
  "Add folder": "إضافة مجلد",
  "Add a folder": "إضافة مجلد",
  "Link to workspace": "ربط بمساحة عمل",
  Workspace: "مساحة العمل",
  "No workspace": "بدون مساحة عمل",
  "Its files join now, and files that appear there later join too.":
    "تنضم ملفاته الآن، وكذلك الملفات التي تظهر فيه لاحقًا.",
  Cancel: "إلغاء",
  Add: "إضافة",
  "Add & link": "إضافة وربط",
  "{path} is linked to {name}": "تم ربط {path} بـ {name}",
  "the workspace": "مساحة العمل",
  Workspaces: "مساحات العمل",
  "Couldn't load workspaces": "تعذّر تحميل مساحات العمل",
  "No workspaces yet · Create one": "لا توجد مساحات عمل بعد · أنشئ واحدة",
  "Every file, in any workspace or none":
    "كل الملفات، في أي مساحة عمل أو بدونها",
  "All Workspaces": "كل مساحات العمل",
  "The whole folder": "المجلد كله",
  "An archived workspace named “{name}” already exists":
    "توجد مساحة عمل مؤرشفة باسم «{name}» بالفعل",
  "A workspace named “{name}” already exists":
    "توجد مساحة عمل باسم «{name}» بالفعل",
  "Edit workspace": "تعديل مساحة العمل",
  "New workspace": "مساحة عمل جديدة",
  Name: "الاسم",
  "e.g. Falcon Logistics": "مثال: شركة المثال للخدمات",
  Colour: "اللون",
  Create: "إنشاء",
  Folders: "المجلدات",
  "Couldn't load folders": "تعذّر تحميل المجلدات",
  "No folders yet · Add one": "لا توجد مجلدات بعد · أضف مجلدًا",
  Indexing: "جارٍ الفهرسة",
  Offline: "غير متصل",
  Managed: "مُدار",
  "Index only": "فهرسة فقط",
  "{path} is no longer linked · {files} changed":
    "لم يعد {path} مرتبطًا · تغيّر {files}",
  "{path} is linked to {name} · {files} changed":
    "تم ربط {path} بـ {name} · تغيّر {files}",
  For: "لـ",
  Archived: "مؤرشفة",
  "Unlinks the folder and clears the workspace from its files.":
    "يفصل المجلد ويزيل مساحة العمل من ملفاته.",
  "Its files join now, and files that appear there later join too. Subfolders linked elsewhere keep their own workspace.":
    "تنضم ملفاته الآن، وكذلك الملفات التي تظهر فيه لاحقًا. المجلدات الفرعية المرتبطة بمكان آخر تحتفظ بمساحة عملها.",
  Save: "حفظ",

  // Settings: ignore list, AI tools
  "Ignore list": "قائمة التجاهل",
  "Written like a {gitignore} and applied to every folder, as if the file sat at its top. {a} or {b} match anywhere; {c} only at the top; {d} folders only; {e} any depth; {f} brings a file back; {g} starts a comment. A full path like {h} ignores just that file or folder. Case doesn't matter. Saving rescans all folders.":
    "تُكتب مثل {gitignore} وتُطبّق على كل مجلد كما لو كان الملف في أعلاه. {a} أو {b} تطابق في أي مكان؛ {c} في الأعلى فقط؛ {d} للمجلدات فقط؛ {e} بأي عمق؛ {f} يُعيد ملفًا؛ {g} يبدأ تعليقًا. مسار كامل مثل {h} يتجاهل ذلك الملف أو المجلد فقط. حالة الأحرف لا تهم. الحفظ يعيد فحص كل المجلدات.",
  "Use defaults": "استخدام الافتراضي",
  Discard: "تجاهل التغييرات",
  "Claude Code": "Claude Code",
  "Claude Desktop, Cursor": "Claude Desktop وCursor",
  Copied: "تم النسخ",
  "Couldn't copy. Select the text and copy it.": "تعذّر النسخ. حدّد النص وانسخه.",
  "AI tools": "أدوات الذكاء الاصطناعي",
  "Tasks and scripts": "المهام والسكربتات",
  General: "عام",
  "Start the tour": "ابدأ الجولة",
  "Let Claude Code, Claude Desktop, Cursor or any tool that supports MCP read your notes and tasks, and add notes, diagrams and tasks. It runs on this computer; the tool starts it when it needs it and nothing is uploaded.":
    "اسمح لـ Claude Code أو Claude Desktop أو Cursor أو أي أداة تدعم MCP بقراءة ملاحظاتك ومهامك وإضافة ملاحظات ومخططات ومهام. يعمل على هذا الجهاز؛ تشغّله الأداة عند الحاجة ولا يُرفع أي شيء.",
  "No AI tool is connected right now.": "لا توجد أداة ذكاء اصطناعي متصلة الآن.",
  "{n} connected now, read only.": "{n} متصلة الآن، للقراءة فقط.",
  "1 AI tool is": "أداة ذكاء اصطناعي واحدة",
  "{n} AI tools are": "{n} أدوات ذكاء اصطناعي",
  "{n} connected now.": "{n} متصلة الآن.",
  "AI tool": "أداة الذكاء الاصطناعي",
  "Read only": "للقراءة فقط",
  "Setup text": "نص الإعداد",
  "Loading…": "جارٍ التحميل…",
  Copy: "نسخ",
  "Run it in a terminal, then start a new Claude Code session.":
    "شغّله في الطرفية، ثم ابدأ جلسة Claude Code جديدة.",
  "Add it to the tool's MCP settings, then restart the tool.":
    "أضفه إلى إعدادات MCP في الأداة، ثم أعد تشغيلها.",
  "Read only: the tool can look, but can't add or change anything.":
    "للقراءة فقط: تستطيع الأداة الاطلاع، لكن لا تستطيع إضافة أو تغيير أي شيء.",
  "The tool can add notes, diagrams and tasks, and edit them. It can't delete anything.":
    "تستطيع الأداة إضافة الملاحظات والمخططات والمهام وتعديلها. لا تستطيع حذف أي شيء.",
  "If you move or update Qorvii, copy this again, because it points at this copy of the app.":
    "إذا نقلت Qorvii أو حدّثته، انسخ هذا مرة أخرى لأنه يشير إلى هذه النسخة من التطبيق.",

  // Context menu
  "Quick actions": "إجراءات سريعة",
  Reopen: "إعادة فتح",
  "Mark done": "تحديد كمنجزة",
  "Due today": "تستحق اليوم",
  "Due tomorrow": "تستحق غدًا",
  "Clear due date": "مسح تاريخ الاستحقاق",
  "Alert snoozed for 10 minutes": "تم تأجيل التنبيه 10 دقائق",
  "Snooze alert 10 min": "تأجيل التنبيه 10 دقائق",
  "Alert snoozed for 1 hour": "تم تأجيل التنبيه ساعة",
  "Snooze alert 1 hour": "تأجيل التنبيه ساعة",
  "{title} (copy)": "{title} (نسخة)",
  Duplicate: "تكرار",
  "Deleted “{title}”": "تم حذف «{title}»",
  Delete: "حذف",
  Run: "تشغيل",
  "Command copied": "تم نسخ الأمر",
  "Copy command": "نسخ الأمر",
  "Search “{short}”": "بحث عن «{short}»",
  "Task created": "تم إنشاء المهمة",
  "Create task from selection": "إنشاء مهمة من التحديد",
  Cut: "قص",
  Paste: "لصق",
  "Link copied": "تم نسخ الرابط",
  "Copy link": "نسخ الرابط",
  Reload: "إعادة تحميل",

  // Welcome
  "Welcome to Qorvii": "مرحبًا بك في Qorvii",
  "Add a folder you work in. Qorvii leaves your files where they are and indexes their names, sizes and dates. It reads a small part of each file only to recognize it after a move or rename. Nothing on disk changes unless you switch the folder to Managed and approve a plan.":
    "أضف مجلدًا تعمل فيه. يترك Qorvii ملفاتك في مكانها ويفهرس أسماءها وأحجامها وتواريخها. يقرأ جزءًا صغيرًا من كل ملف فقط ليتعرّف عليه بعد النقل أو إعادة التسمية. لا يتغيّر شيء على القرص ما لم تحوّل المجلد إلى «مُدار» وتوافق على خطة.",
  "Add a folder. Its files can be searched in seconds.":
    "أضف مجلدًا. يمكن البحث في ملفاته خلال ثوانٍ.",
  "Make a workspace per company or project and link folders to it.":
    "أنشئ مساحة عمل لكل شركة أو مشروع واربط المجلدات بها.",
  "Press {key} to find any file, folder, script or task.":
    "اضغط {key} للعثور على أي ملف أو مجلد أو سكربت أو مهمة.",
  "Add your first folder": "أضف أول مجلد",
  "Skip for now": "تخطَّ الآن",

  // Files: selection, inspector, table
  "Every file, in any workspace": "كل الملفات في أي مساحة عمل",
  "{file} selected": "تم تحديد {file}",
  "Clear selection": "إلغاء التحديد",
  "Clear selection (Esc)": "إلغاء التحديد (Esc)",
  "and {n} more": "و{n} أخرى",
  "Pin all": "تثبيت الكل",
  "Unpin all": "إلغاء تثبيت الكل",
  "Workspace…": "مساحة العمل…",
  "Tags…": "الوسوم…",
  "Ctrl/⌘-click adds or removes a file. Shift-click selects a range.":
    "النقر مع Ctrl/⌘ يضيف ملفًا أو يزيله. النقر مع Shift يحدد نطاقًا.",
  "{files} updated": "تم تحديث {files}",
  "Pinned {files}": "تم تثبيت {files}",
  "Unpinned {files}": "تم إلغاء تثبيت {files}",
  Tags: "الوسوم",
  "For {files}. Adding puts the tag on all of them; ✕ takes it off all of them.":
    "لـ {files}. الإضافة تضع الوسم على كلها؛ و✕ تُزيله من كلها.",
  "No tags yet": "لا توجد وسوم بعد",
  "On every selected file": "على كل الملفات المحددة",
  "On {n} of {total}": "على {n} من {total}",
  "Remove tag {tag} from all": "إزالة الوسم {tag} من الكل",
  "Add a tag to all and press Enter": "أضف وسمًا للكل واضغط Enter",
  "New tag": "وسم جديد",
  Done: "تم",
  "Details of {name}": "تفاصيل {name}",
  "Close details": "إغلاق التفاصيل",
  "Close (Esc)": "إغلاق (Esc)",
  Open: "فتح",
  Unpin: "إلغاء التثبيت",
  Pin: "تثبيت",
  None: "لا شيء",
  "Change…": "تغيير…",
  "Edit…": "تعديل…",
  Category: "الفئة",
  Location: "الموقع",
  "Copy path": "نسخ المسار",
  "Actions for {name}": "إجراءات لـ {name}",
  "Open terminal in path": "فتح الطرفية في المسار",
  "Copy name": "نسخ الاسم",
  "Forget this file…": "نسيان هذا الملف…",
  "Ignore this file…": "تجاهل هذا الملف…",
  "Ignore folder “{folderName}”…": "تجاهل المجلد «{folderName}»…",
  State: "الحالة",
  Modified: "التعديل",
  Size: "الحجم",
  "Only files tagged {tag}": "الملفات الموسومة بـ {tag} فقط",
  "Newest first": "الأحدث أولًا",
  "Oldest first": "الأقدم أولًا",
  "Largest first": "الأكبر أولًا",
  "Smallest first": "الأصغر أولًا",
  "Name, Z to A": "الاسم، من ي إلى أ",
  "Name, A to Z": "الاسم، من أ إلى ي",
  "Location, Z to A": "الموقع، من ي إلى أ",
  "Location, A to Z": "الموقع، من أ إلى ي",
  "Filter files": "تصفية الملفات",
  "Search files by name or path…": "ابحث في الملفات بالاسم أو المسار…",
  All: "الكل",
  "Tag:": "الوسم:",
  "Clear the tag filter": "مسح تصفية الوسم",
  "Drop every file listed here that can't be found, instead of waiting for it to age out":
    "إسقاط كل ملف مدرج هنا لا يمكن العثور عليه، بدل انتظار انتهاء مدته",
  "Forget all missing ({toLocaleString})":
    "نسيان كل المفقودة ({toLocaleString})",
  "Show each folder's files in its own collapsible section":
    "عرض ملفات كل مجلد في قسم قابل للطي",
  "Group by folder": "تجميع حسب المجلد",
  "Forget {files}?": "نسيان {files}؟",
  "Qorvii drops the files it can’t find with the tag “{tag}” from this list now, with their workspace, tags and pins, instead of keeping them in case they come back. Files that are still there stay, and nothing on disk changes.":
    "يُسقط Qorvii الملفات التي لا يجدها والموسومة بـ «{tag}» من هذه القائمة الآن، مع مساحة عملها ووسومها وتثبيتها، بدل الاحتفاظ بها تحسبًا لعودتها. الملفات الموجودة تبقى، ولا يتغيّر شيء على القرص.",
  "Qorvii drops the files it can’t find from this list now, with their workspace, tags and pins, instead of keeping them in case they come back. Files that are still there stay, and nothing on disk changes.":
    "يُسقط Qorvii الملفات التي لا يجدها من هذه القائمة الآن، مع مساحة عملها ووسومها وتثبيتها، بدل الاحتفاظ بها تحسبًا لعودتها. الملفات الموجودة تبقى، ولا يتغيّر شيء على القرص.",
  "Forgot {files}": "تم نسيان {files}",
  Forget: "نسيان",
  "No files match these filters.": "لا توجد ملفات تطابق هذه المرشحات.",
  "Forget this file?": "نسيان هذا الملف؟",
  "Qorvii drops it from the list now, with its workspace, tags and pin, instead of keeping it in case it comes back. Nothing on disk changes. If a file with this name appears again, it is indexed as a new file.":
    "يُسقطه Qorvii من القائمة الآن، مع مساحة عمله ووسومه وتثبيته، بدل الاحتفاظ به تحسبًا لعودته. لا يتغيّر شيء على القرص. إذا ظهر ملف بهذا الاسم مرة أخرى فسيُفهرس كملف جديد.",
  "{name} is forgotten": "تم نسيان {name}",
  "Forget {files} in “{name}”?": "نسيان {files} في «{name}»؟",
  "Qorvii drops the files it can’t find in this folder and its subfolders now, with their workspace, tags and pins, instead of keeping them in case they come back. Files that are still there stay, and nothing on disk changes.":
    "يُسقط Qorvii الملفات التي لا يجدها في هذا المجلد ومجلداته الفرعية الآن، مع مساحة عملها ووسومها وتثبيتها، بدل الاحتفاظ بها تحسبًا لعودتها. الملفات الموجودة تبقى، ولا يتغيّر شيء على القرص.",
  "Drop this folder's missing files from Qorvii":
    "إسقاط الملفات المفقودة من هذا المجلد في Qorvii",
  "Forget {toLocaleString} missing…": "نسيان {toLocaleString} مفقودة…",
  "Show more ({toLocaleString} left)": "عرض المزيد (تبقّى {toLocaleString})",
  "Ignore this folder?": "تجاهل هذا المجلد؟",
  "Ignore this file?": "تجاهل هذا الملف؟",
  "Qorvii stops indexing this folder and everything inside it, and forgets its files' workspace, tags and pins.":
    "يتوقف Qorvii عن فهرسة هذا المجلد وكل ما بداخله، وينسى مساحة عمل ملفاته ووسومها وتثبيتها.",
  "Qorvii stops indexing this file and forgets its workspace, tags and pin.":
    "يتوقف Qorvii عن فهرسة هذا الملف وينسى مساحة عمله ووسومه وتثبيته.",
  "Nothing on disk changes. To undo, remove the line from the ignore list under the folder's Index and mode tab.":
    "لا يتغيّر شيء على القرص. للتراجع، احذف السطر من قائمة التجاهل في تبويب «الفهرسة والوضع» للمجلد.",
  "{shown} is ignored": "تم تجاهل {shown}",
  Ignore: "تجاهل",
  "Pinned files": "الملفات المثبّتة",
  "{path} (can't be reached)": "{path} (لا يمكن الوصول إليه)",
  "Can't be reached": "لا يمكن الوصول إليه",
  "For {name}. Tags live in Qorvii only.":
    "لـ {name}. الوسوم موجودة في Qorvii فقط.",
  "Remove tag {tag}": "إزالة الوسم {tag}",
  "Add a tag and press Enter": "أضف وسمًا واضغط Enter",

  // Whiteboard help
  Tools: "الأدوات",
  Select: "تحديد",
  "V or 1": "V أو 1",
  Rectangle: "مستطيل",
  "R or 2": "R أو 2",
  Diamond: "معيّن",
  "D or 3": "D أو 3",
  Ellipse: "إهليلج",
  "O or 4": "O أو 4",
  Arrow: "سهم",
  "A or 5": "A أو 5",
  Line: "خط",
  "L or 6": "L أو 6",
  Draw: "رسم",
  "P or 7": "P أو 7",
  Text: "نص",
  "T or 8": "T أو 8",
  "Insert image": "إدراج صورة",
  Eraser: "ممحاة",
  "E or 0": "E أو 0",
  "Hand (pan)": "اليد (تحريك)",
  "Keep the tool after drawing": "إبقاء الأداة بعد الرسم",
  Edit: "تعديل",
  Undo: "تراجع",
  Redo: "إعادة",
  "Select all": "تحديد الكل",
  "Select {name}": "تحديد {name}",
  "Copy / Paste": "نسخ / لصق",
  "Group / Ungroup": "تجميع / فك التجميع",
  "Add text to a shape": "إضافة نص إلى شكل",
  "Enter, or double-click it": "Enter، أو انقر عليه مرتين",
  "Keep a line straight or a shape square": "إبقاء الخط مستقيمًا أو الشكل مربعًا",
  "Hold {SHIFT}": "اضغط مطولًا على {SHIFT}",
  "Draw from the centre": "الرسم من المركز",
  "Hold {ALT}": "اضغط مطولًا على {ALT}",
  View: "العرض",
  "Move the canvas": "تحريك اللوحة",
  "Space + drag, or the mouse wheel": "المسافة + السحب، أو عجلة الفأرة",
  Zoom: "تكبير/تصغير",
  "Zoom to fit everything": "ملاءمة كل المحتوى",
  "Export as an image": "تصدير كصورة",
  "This help": "هذه المساعدة",
  "Whiteboard shortcuts": "اختصارات السبورة",
  Close: "إغلاق",
  Shortcuts: "الاختصارات",
  "Shortcuts (?)": "الاختصارات (?)",

  // Notes
  words: "كلمة",
  Markdown: "Markdown",
  Diagram: "مخطط",
  "A free whiteboard: shapes, arrows, text and sketches.":
    "سبورة حرة: أشكال وأسهم ونصوص ورسومات.",
  "Pick Markdown files (.md, .markdown or .txt)":
    "اختر ملفات Markdown (‎.md أو ‎.markdown أو ‎.txt)",
  "New note": "ملاحظة جديدة",
  "Note type": "نوع الملاحظة",
  Title: "العنوان",
  "e.g. Meeting notes": "مثال: ملاحظات الاجتماع",
  "e.g. System overview": "مثال: نظرة عامة على النظام",
  "Each file becomes its own note": "كل ملف يصبح ملاحظة مستقلة",
  "Import .md files": "استيراد ملفات .md",
  "Importing…": "جارٍ الاستيراد…",
  Saved: "تم الحفظ",
  "Unsaved changes": "تغييرات غير محفوظة",
  "Saving…": "جارٍ الحفظ…",
  "Not saved. Retrying on the next change":
    "لم يُحفظ. ستتم إعادة المحاولة عند التغيير التالي",
  "Hide the notes list": "إخفاء قائمة الملاحظات",
  "Show the notes list": "إظهار قائمة الملاحظات",
  "Workspace this note belongs to": "مساحة العمل التي تنتمي إليها الملاحظة",
  " (archived)": " (مؤرشفة)",
  "Exit full screen": "الخروج من ملء الشاشة",
  "Full screen": "ملء الشاشة",
  "Exit full screen (Esc or {MOD}⇧F)": "الخروج من ملء الشاشة (Esc أو {MOD}⇧F)",
  "Full screen ({MOD}⇧F)": "ملء الشاشة ({MOD}⇧F)",
  "Delete note": "حذف الملاحظة",
  "Loading the whiteboard…": "جارٍ تحميل السبورة…",
  "Search notes": "بحث في الملاحظات",
  "Show notes from one workspace": "عرض ملاحظات مساحة عمل واحدة",
  "Any workspace": "أي مساحة عمل",
  Type: "النوع",
  "No note matches.": "لا توجد ملاحظة مطابقة.",
  "Delete “{title}”?": "حذف «{title}»؟",
  "The note is removed for good.": "ستُحذف الملاحظة نهائيًا.",
  "Empty note": "ملاحظة فارغة",
  "No notes in {name} yet. Make one here, or open a note in Notes and choose this workspace.":
    "لا توجد ملاحظات في {name} بعد. أنشئ واحدة هنا، أو افتح ملاحظة في «الملاحظات» واختر مساحة العمل هذه.",

  // Organize
  "Nothing organized here yet. Each time you apply a plan, it shows here and can be undone.":
    "لم يُنظَّم شيء هنا بعد. كل مرة تطبّق فيها خطة تظهر هنا ويمكن التراجع عنها.",
  "Organize history": "سجل التنظيم",
  "{file} organized · {created_at}": "تم تنظيم {file} · {created_at}",
  Undone: "تم التراجع",
  "{done} put back; {rest} changed since and stayed. Undo tries them again.":
    "أُعيد {done}؛ وتغيّر {rest} منذ ذلك الحين وبقي. يحاول التراجع معها مرة أخرى.",
  "Put back {files}": "أُعيد {files}",
  "Put back {files}; {left} changed since and stayed: {paths}":
    "أُعيد {files}؛ وتغيّر {left} منذ ذلك الحين وبقي: {paths}",
  "Put back {files}; {left} changed since and stayed":
    "أُعيد {files}؛ وتغيّر {left} منذ ذلك الحين وبقي",
  "Done. Undo puts the whole batch back.": "تم. التراجع يعيد الدفعة كلها.",
  "This is the plan only: nothing has moved until you approve it.":
    "هذه الخطة فقط: لن يُنقل شيء حتى توافق عليها.",
  Organize: "تنظيم",
  "Managed folder. This is the plan only: nothing has moved yet.":
    "مجلد مُدار. هذه الخطة فقط: لم يُنقل شيء بعد.",
  "Back to plan": "العودة إلى الخطة",
  "Include every change": "تضمين كل التغييرات",
  Before: "قبل",
  After: "بعد",
  Note: "ملاحظة",
  "Making the plan…": "جارٍ إعداد الخطة…",
  "Nothing to move: every file with a workspace is already where the template puts it.":
    "لا شيء لنقله: كل ملف له مساحة عمل موجود بالفعل حيث يضعه القالب.",
  "Include {from}": "تضمين {from}",
  "Showing {ROW_LIMIT} of {v} · grouped by workspace":
    "عرض {ROW_LIMIT} من {v} · مجمّعة حسب مساحة العمل",
  "{changes} · grouped by workspace": "{changes} · مجمّعة حسب مساحة العمل",
  "{files} already in place": "{files} في مكانها بالفعل",
  " · {size} left out": " · استُبعد {size}",
  Template: "القالب",
  "Placeholders: {workspace}, {category}, {year}, {name}":
    "العناصر النائبة: {workspace}، {category}، {year}، {name}",
  "Saved templates": "القوالب المحفوظة",
  "Edit rules": "تعديل القواعد",
  "files move": "ملفات ستُنقل",
  "name conflicts, numbered": "تعارض في الأسماء، ستُرقَّم",
  "left in place, no workspace": "تبقى في مكانها، بلا مساحة عمل",
  "Give these files a workspace, or add a rule, to organize them too":
    "امنح هذه الملفات مساحة عمل، أو أضف قاعدة، لتنظيمها أيضًا",
  "Where files will go": "أين ستذهب الملفات",
  "All changes": "كل التغييرات",
  "No file is deleted or overwritten. Undo puts the whole batch back.":
    "لا يُحذف أي ملف ولا يُستبدل. التراجع يعيد الدفعة كلها.",
  "Moving…": "جارٍ النقل…",
  "Approve & apply {chosen}": "موافقة وتطبيق {chosen}",
  "Collapse {name}": "طيّ {name}",
  "Expand {name}": "توسيع {name}",
  "Name taken, numbered": "الاسم مستخدم، سيُرقَّم",
  Move: "نقل",
  Rename: "إعادة تسمية",
  "Move + rename": "نقل + إعادة تسمية",
  rule: "قاعدة",
  "file moved": "ملف نُقل",
  "files moved": "ملفات نُقلت",
  "skipped, changed since the plan": "تم تخطيها، تغيّرت منذ الخطة",
  "Each move is logged. You can also undo this batch later from the folder's History.":
    "تُسجَّل كل عملية نقل. يمكنك أيضًا التراجع عن هذه الدفعة لاحقًا من «السجل» في المجلد.",
  "Undoing…": "جارٍ التراجع…",
  " and ": " و",
  Templates: "القوالب",
  "A template says where files go. Use {workspace}, {category}, {year} and {name}, ending with {name2}. A rule's template wins over its workspace's, and that wins over the general one in the Organize panel.":
    "يحدد القالب أين تذهب الملفات. استخدم {workspace} و{category} و{year} و{name}، وانتهِ بـ {name2}. قالب القاعدة يتغلب على قالب مساحة عملها، وهذا يتغلب على القالب العام في لوحة التنظيم.",
  "Add template": "إضافة قالب",
  Placeholders: "المتغيرات",
  "Add {placeholder} to the template": "إضافة {placeholder} إلى القالب",
  "The workspace's folder, like Clients/Example Co":
    "مجلد مساحة العمل، مثل Clients/Example Co",
  "The file's kind: Contracts, Finance, Documents, Images, Code, Archives, Media or Other":
    "نوع الملف: Contracts أو Finance أو Documents أو Images أو Code أو Archives أو Media أو Other",
  "The year the file was last changed, like 2026, or Undated":
    "سنة آخر تعديل للملف، مثل 2026، أو Undated",
  "The file's own name, like invoice.pdf. Only in the last part":
    "اسم الملف نفسه، مثل invoice.pdf. في الجزء الأخير فقط",
  "No templates yet.": "لا توجد قوالب بعد.",
  "Used {times}": "استُخدم {times}",
  "Not used": "غير مستخدم",
  "Edit template {name}": "تعديل القالب {name}",
  "Delete template {name}": "حذف القالب {name}",
  "Rules and workspaces using it go back to the general template":
    "القواعد ومساحات العمل التي تستخدمه تعود إلى القالب العام",
  "Template name": "اسم القالب",
  "Invoices by year": "الفواتير حسب السنة",
  "{workspace}/Invoices/{year}/{name}": "{workspace}/Invoices/{year}/{name}",
  "{file} organized · every change is logged":
    "تم تنظيم {file} · تُسجَّل كل التغييرات",
  Dismiss: "إخفاء",

  // Scripts
  "Edit command": "تعديل الأمر",
  "New command": "أمر جديد",
  "e.g. Tail API logs": "مثال: متابعة سجلات API",
  Command: "الأمر",
  "Runs in your login shell on Mac and in PowerShell on Windows, in your home folder.":
    "يعمل في صدفة تسجيل الدخول على Mac وفي PowerShell على Windows، داخل مجلدك الرئيسي.",
  "Runs on": "يعمل على",
  Parameters: "المعاملات",
  "One per line, with an optional default. Passed as environment variables.":
    "واحد في كل سطر، مع قيمة افتراضية اختيارية. تُمرَّر كمتغيرات بيئة.",
  Secrets: "الأسرار",
  "Ask to confirm before running": "اطلب التأكيد قبل التشغيل",
  Scripts: "السكربتات",
  Running: "قيد التشغيل",
  "Saved command": "أمر محفوظ",
  "Values come from what you type, then the workspace Env, then the script default. Sent as environment variables.":
    "تأتي القيم مما تكتبه، ثم من متغيرات بيئة مساحة العمل، ثم من القيمة الافتراضية للسكربت. تُرسل كمتغيرات بيئة.",
  "Secrets stay in the system keychain and are hidden in the output.":
    "تبقى الأسرار في سلسلة مفاتيح النظام وتُخفى من المخرجات.",
  "Asks to confirm before running.": "يطلب التأكيد قبل التشغيل.",
  "Delete command": "حذف الأمر",
  "Open file": "فتح الملف",
  Stop: "إيقاف",
  "Set {join} first": "عيّن {join} أولًا",
  "The header names workspace “{workspace_hint}”, which doesn't exist. Create it, or change the header, to use its Env.":
    "تذكر الترويسة مساحة العمل «{workspace_hint}» وهي غير موجودة. أنشئها، أو غيّر الترويسة، لاستخدام متغيراتها.",
  "1 header line was skipped": "تم تخطي سطر ترويسة واحد",
  "{n} header lines were skipped": "تم تخطي {n} من أسطر الترويسة",
  Required: "مطلوب",
  "From the workspace Env": "من متغيرات مساحة العمل",
  "Script default": "افتراضي السكربت",
  "Change or remove the saved value": "تغيير القيمة المحفوظة أو إزالتها",
  "Save a value in the keychain": "حفظ قيمة في سلسلة المفاتيح",
  "From Keychain": "من سلسلة المفاتيح",
  "Not set · Set…": "غير معيّن · تعيين…",
  "Run {name}?": "تشغيل {name}؟",
  "This script asks to be confirmed before it runs.":
    "يطلب هذا السكربت التأكيد قبل تشغيله.",
  "No runs yet": "لا عمليات تشغيل بعد",
  "… {dropped} earlier lines not shown":
    "… {dropped} من الأسطر السابقة غير معروضة",
  "Output shows here when the script runs.":
    "تظهر المخرجات هنا عند تشغيل السكربت.",
  "Recent runs": "عمليات التشغيل الأخيرة",
  Latest: "الأحدث",
  "exit {exit_code}": "رمز الخروج {exit_code}",
  " · exit {exit}": " · رمز الخروج {exit}",
  "Change {name}": "تغيير {name}",
  "Set {name}": "تعيين {name}",
  "Saved in the system keychain, not in Qorvii's database.":
    "يُحفظ في سلسلة مفاتيح النظام، وليس في قاعدة بيانات Qorvii.",
  "Every script in {workspaceName} that uses {name} gets it.":
    "كل سكربت في {workspaceName} يستخدم {name} يحصل عليه.",
  "Every script without a workspace that uses {name} gets it.":
    "كل سكربت بلا مساحة عمل يستخدم {name} يحصل عليه.",
  Value: "القيمة",
  "New value": "قيمة جديدة",
  Remove: "إزالة",

  // Search
  Everything: "كل شيء",
  Files: "الملفات",
  "Path copied": "تم نسخ المسار",
  Search: "بحث",
  "Search files, scripts, tasks and notes":
    "ابحث في الملفات والسكربتات والمهام والملاحظات",
  Filters: "المرشحات",
  "Only {name}": "{name} فقط",
  "Archived included": "تشمل المؤرشفة",
  "+ Archived": "+ المؤرشفة",
  "Type to search file names, paths, tags, scripts, tasks and notes.":
    "اكتب للبحث في أسماء الملفات والمسارات والوسوم والسكربتات والمهام والملاحظات.",
  "Open the folder ({key})": "فتح المجلد ({key})",
  "Open the folder {name} is in": "فتح المجلد الذي يوجد فيه {name}",
  "Nothing matches “{trim}”.": "لا شيء يطابق «{trim}».",
  "{matches} in archived workspaces.": "{matches} في مساحات العمل المؤرشفة.",
  "Turn on Archived": "تفعيل المؤرشفة",
  "to see them.": "لعرضها.",
  "palette|move": "تنقّل",
  open: "فتح",
  "open folder": "فتح المجلد",
  "show in Finder": "إظهار في Finder",
  "show in Explorer": "إظهار في Explorer",
  "copy path": "نسخ المسار",

  // Theme editor and preview
  "Pick {toLowerCase}": "اختر {toLowerCase}",
  "{label} colour": "لون {label}",
  "{label} hex code": "رمز {label} السداسي",
  "Ship the notes page": "إطلاق صفحة الملاحظات",
  "Today 17:00": "اليوم 17:00",
  High: "عالية",
  "Review the theme editor": "مراجعة محرر السمات",
  Tomorrow: "غدًا",
  Medium: "متوسطة",
  "Write the release notes": "كتابة ملاحظات الإصدار",
  "2 days late": "متأخرة يومين",
  Low: "منخفضة",
  "Preview of the {name} theme. Click a part to edit its colour.":
    "معاينة السمة {name}. انقر على جزء لتعديل لونه.",
  Falcon: "Example",
  "Light themes": "السمات الفاتحة",
  "Dark themes": "السمات الداكنة",
  Yours: "سماتك",
  "Text on background": "النص على الخلفية",
  "Secondary text on background": "النص الثانوي على الخلفية",
  "Accent on background": "لون التمييز على الخلفية",
  "← Settings": "→ الإعدادات",
  "Pick a look, or make your own. Changes apply to the whole app as you make them.":
    "اختر مظهرًا أو صمّم مظهرك. تُطبَّق التغييرات على التطبيق كله فور إجرائها.",
  Themes: "السمات",
  "Start from {name}": "البدء من {name}",
  "New theme": "سمة جديدة",
  "Copy of {name}": "نسخة من {name}",
  "{name} · custom accent": "{name} · لون تمييز مخصص",
  "{v} copy": "نسخة من {v}",
  "Hover a colour to see where it is used. Click a part of the preview to jump to its colour.":
    "مرّر على لون لترى أين يُستخدم. انقر على جزء من المعاينة للانتقال إلى لونه.",
  "Edit {name}": "تعديل {name}",
  "A built-in theme can’t be changed. Copy it to make it yours.":
    "لا يمكن تغيير سمة مدمجة. انسخها لتجعلها سمتك.",
  "Copy and edit": "نسخ وتعديل",
  "Untitled theme": "سمة بلا عنوان",
  "Light or dark": "فاتحة أو داكنة",
  "Delete theme": "حذف السمة",
  Readability: "قابلية القراءة",
  Readable: "مقروءة",
  "Hard to read": "صعبة القراءة",
  "Delete “{name}”?": "حذف «{name}»؟",
  "The app goes back to the default {base} theme.":
    "يعود التطبيق إلى السمة الافتراضية ({base}).",
  "In use": "قيد الاستخدام",
  Light: "فاتح",
  Dark: "داكن",
  System: "النظام",
  "Primary buttons, links, the open page in the sidebar, focus rings":
    "الأزرار الرئيسية والروابط والصفحة المفتوحة في الشريط الجانبي وحلقات التركيز",
  "The main area behind every page, dialogs, inputs":
    "المنطقة الرئيسية خلف كل صفحة والنوافذ وحقول الإدخال",
  "The side panel and zebra stripes": "اللوحة الجانبية والصفوف المتناوبة",
  "Titles, body text and icons": "العناوين ونص المحتوى والأيقونات",
  "Secondary text": "النص الثانوي",
  "Descriptions, counts, hints, placeholders":
    "الأوصاف والأعداد والتلميحات والنصوص التوضيحية",
  "Lines between sections, card and input outlines":
    "الخطوط بين الأقسام وحدود البطاقات وحقول الإدخال",
  "Chips, code blocks, hover and segmented controls":
    "الرقاقات وكتل الكود والتمرير والعناصر المقسّمة",
  "Delete buttons, errors, high priority":
    "أزرار الحذف والأخطاء والأولوية العالية",
  "Late and nearly-due tasks": "المهام المتأخرة وقريبة الاستحقاق",

  // Tour
  "This short tour shows you where everything is, one step at a time. It takes about a minute.":
    "تُريك هذه الجولة القصيرة مكان كل شيء، خطوة بخطوة. تستغرق نحو دقيقة.",
  "Use {right} and {left} to move, or {esc} to close it. You can replay it any time from Settings.":
    "استخدم {right} و{left} للتنقل، أو {esc} لإغلاقها. يمكنك إعادتها في أي وقت من الإعدادات.",
  Esc: "Esc",
  "Step 1: Add a folder": "الخطوة 1: أضف مجلدًا",
  "Start with a folder you work in, such as Documents or a project folder. Press the folder button next to {folders} and pick it.":
    "ابدأ بمجلد تعمل فيه، مثل «المستندات» أو مجلد مشروع. اضغط زر المجلد بجانب {folders} واختره.",
  "Your files stay where they are. Qorvii only indexes their names, sizes and dates so you can find them.":
    "تبقى ملفاتك في مكانها. يفهرس Qorvii أسماءها وأحجامها وتواريخها فقط لتتمكن من العثور عليها.",
  "Add a folder now": "أضف مجلدًا الآن",
  "Folder added. Now let's group your work.":
    "تمت إضافة المجلد. الآن لنجمّع عملك.",
  "Step 2: Make a workspace": "الخطوة 2: أنشئ مساحة عمل",
  "A workspace groups everything for one company, client or project: its folders, files, tasks, notes and scripts.":
    "تجمع مساحة العمل كل ما يخص شركة أو عميلًا أو مشروعًا: مجلداته وملفاته ومهامه وملاحظاته وسكربتاته.",
  "Press {plus} next to Workspaces, give it a name, then link folders to it.":
    "اضغط {plus} بجانب «مساحات العمل»، وأعطها اسمًا، ثم اربط المجلدات بها.",
  "Create a workspace now": "أنشئ مساحة عمل الآن",
  "Workspace created.": "تم إنشاء مساحة العمل.",
  "Step 3: Search everything": "الخطوة 3: ابحث في كل شيء",
  "Press {key} from anywhere to find a file, folder, workspace, script or task by name. This is the fastest way around the app.":
    "اضغط {key} من أي مكان للعثور على ملف أو مجلد أو مساحة عمل أو سكربت أو مهمة بالاسم. هذه أسرع طريقة للتنقل في التطبيق.",
  "Step 4: Home": "الخطوة 4: الصفحة الرئيسية",
  "Home shows what needs you today: tasks that are due, recent files and your workspaces at a glance.":
    "تعرض الصفحة الرئيسية ما يحتاجك اليوم: المهام المستحقة والملفات الحديثة ومساحات عملك في لمحة.",
  "Step 5: Tasks": "الخطوة 5: المهام",
  "Write down what you need to do. Give each task a priority and a due date, and Qorvii reminds you before it is due. Tasks can belong to a workspace.":
    "دوّن ما تريد إنجازه. أعطِ كل مهمة أولوية وتاريخ استحقاق، وسيذكّرك Qorvii قبل موعدها. يمكن أن تنتمي المهام إلى مساحة عمل.",
  "Step 6: Notes": "الخطوة 6: الملاحظات",
  "Step 7: Pinned and scripts": "الخطوة 7: المثبّتات والسكربتات",
  "{pinned} keeps the files you open most one click away. Right-click any file and choose Pin.":
    "تُبقي {pinned} الملفات التي تفتحها أكثر على بُعد نقرة. انقر بزر الفأرة الأيمن على أي ملف واختر «تثبيت».",
  "{library} saves commands you run often, so you can start them with one click.":
    "تحفظ {library} الأوامر التي تشغّلها كثيرًا لتبدأها بنقرة واحدة.",
  "Step 8: Settings and AI tools":
    "الخطوة 8: الإعدادات وأدوات الذكاء الاصطناعي",
  "Change the theme, reminders and shortcuts here. You can also connect an AI tool, so it can read and add your notes and tasks.":
    "غيّر هنا السمة والتذكيرات والاختصارات. ويمكنك أيضًا ربط أداة ذكاء اصطناعي لتقرأ ملاحظاتك ومهامك وتضيف إليها.",
  "You're ready": "أنت جاهز",
  "The best first step is to add a folder. Everything else builds on it.":
    "أفضل خطوة أولى هي إضافة مجلد. كل شيء آخر يُبنى عليه.",
  "To see this tour again, open Settings and press {replay}.":
    "لرؤية هذه الجولة مرة أخرى، افتح الإعدادات واضغط {replay}.",
  "Replay the tour": "إعادة الجولة",
  Updates: "التحديثات",
  "Qorvii checks for a new version when it opens. Nothing is downloaded until you choose Install.":
    "يبحث Qorvii عن إصدار جديد عند فتحه، ولا يُنزَّل أي شيء حتى تختار التثبيت.",
  "Qorvii {version} is ready to install.": "Qorvii {version} جاهز للتثبيت.",
  "Qorvii {version} is available. Install it from Settings.":
    "Qorvii {version} متاح. ثبّته من الإعدادات.",
  "Install and restart": "التثبيت وإعادة التشغيل",
  "Downloading Qorvii {version}…": "جارٍ تنزيل Qorvii {version}…",
  "Downloading Qorvii {version}… {percent}%":
    "جارٍ تنزيل Qorvii {version}… {percent}%",
  "Checking…": "جارٍ البحث…",
  "You have the latest version.": "لديك أحدث إصدار.",
  "Check for updates": "البحث عن تحديثات",
  "The update didn't work: {message}": "تعذّر التحديث: {message}",
  "No update information could be found. Check your internet connection, or try again later.":
    "لم يتم العثور على معلومات التحديث. تحقق من اتصالك بالإنترنت، أو حاول لاحقًا.",
  "Folder added.": "تمت إضافة المجلد.",
  "Step {n} of {total}": "الخطوة {n} من {total}",
  "Skip tour": "تخطي الجولة",
  Finish: "إنهاء",
  Start: "ابدأ",
  Next: "التالي",

  // Dates and times
  Time: "الوقت",
  Hour: "الساعة",
  Minute: "الدقيقة",
  AM: "ص",
  "AM or PM": "صباحًا أو مساءً",
  "No time": "بلا وقت",
  PM: "م",
  Today: "اليوم",
  Yesterday: "أمس",
  "{days} before": "قبل {days}",
  "{hours} before": "قبل {hours}",
  "{m} minutes before": "قبل {m} دقيقة",
  "{m} min": "{m} د",
  "{h} h {r} min": "{h} س {r} د",
  "{h} h": "{h} س",
  "overdue by {m}": "متأخرة بمقدار {m}",
  "overdue since {when}": "متأخرة منذ {when}",
  "due now": "مستحقة الآن",
  "due in {m} ({time})": "تستحق بعد {m} ({time})",
  "due {when}": "تستحق {when}",
  "overdue by {days}": "متأخرة بمقدار {days}",
  "due today": "تستحق اليوم",
  "due tomorrow": "تستحق غدًا",
  "“{title}” is {when}.": "«{title}» {when}.",
  "{title}: {when}": "{title}: {when}",
  "…and {n} more": "…و{n} أخرى",
  "Task deadline": "موعد المهمة",
  "{n} tasks near their deadline": "{n} مهام اقترب موعدها",
  "Today {time}": "اليوم {time}",
  "Yesterday {time}": "أمس {time}",
  "just now": "الآن",
  "{n} min ago": "منذ {n} د",
  "{n} h ago": "منذ {n} س",
  "Missing since today": "مفقود منذ اليوم",
  "Missing for {days}": "مفقود منذ {days}",
  "{v} s": "{v} ث",
  "{m} min {v} s": "{m} د {v} ث",

  // Library labels
  "Reveal in Finder": "إظهار في Finder",
  "Show in Explorer": "إظهار في Explorer",
  "Name copied": "تم نسخ الاسم",
  Contracts: "العقود",
  Finance: "المالية",
  Documents: "المستندات",
  Images: "الصور",
  Code: "الكود",
  Archives: "الأرشيفات",
  Media: "الوسائط",
  Other: "أخرى",
  Normal: "عادي",
  Missing: "مفقود",
  B: "ب",
  KB: "ك.ب",
  MB: "م.ب",
  GB: "ج.ب",
  TB: "ت.ب",
  "Everything is back where it was": "عاد كل شيء إلى مكانه",
  "Add a folder to Qorvii": "أضف مجلدًا إلى Qorvii",
  Python: "Python",
  Node: "Node",
  Shell: "Shell",
  Mac: "Mac",
  Windows: "Windows",
  "No platform": "بلا منصة",
  Finished: "انتهى",
  Failed: "فشل",
  Stopped: "أُوقف",
  "Timed out": "انتهت المهلة",
  "Couldn't run": "تعذّر التشغيل",
  Interrupted: "انقطع",
  Todo: "للإنجاز",
  "In progress": "قيد التنفيذ",
  Succeeded: "نجح",
  Error: "خطأ",

  // Folder page
  "{files} across every workspace and folder":
    "{files} في كل مساحات العمل والمجلدات",
  "No files yet. Add a folder from the sidebar and its files show up here.":
    "لا توجد ملفات بعد. أضف مجلدًا من الشريط الجانبي وستظهر ملفاته هنا.",
  "Couldn't load this folder": "تعذّر تحميل هذا المجلد",
  "Folder not found": "المجلد غير موجود",
  "It may have been removed.": "ربما أُزيل.",
  "Go to Home": "الذهاب إلى الصفحة الرئيسية",
  "Linked to {name}. Change or unlink it.": "مرتبط بـ {name}. غيّره أو افصله.",
  "Link this folder to a workspace: its files join it, now and later":
    "اربط هذا المجلد بمساحة عمل: تنضم ملفاته إليها الآن ولاحقًا",
  "Link workspace": "ربط بمساحة عمل",
  "Show this folder in your file manager": "إظهار هذا المجلد في مدير الملفات",
  Reveal: "إظهار",
  "Read the folder again from the start": "قراءة المجلد من جديد من البداية",
  Rescan: "إعادة الفحص",
  "Organize moves files, so it works in Managed folders only. Switch under Index and mode.":
    "التنظيم ينقل الملفات، لذا يعمل في المجلدات المُدارة فقط. بدّل ذلك من «الفهرسة والوضع».",
  "Wait for the scan to finish": "انتظر انتهاء الفحص",
  "Plan where each file goes, then approve it": "خطّط أين يذهب كل ملف، ثم وافق",
  "Folder sections": "أقسام المجلد",
  History: "السجل",
  "Index and mode": "الفهرسة والوضع",
  "Files show up here as the scan finds them.":
    "تظهر الملفات هنا فور أن يجدها الفحص.",
  "No files here. Check the ignore list under Index and mode.":
    "لا توجد ملفات هنا. راجع قائمة التجاهل في «الفهرسة والوضع».",
  "Can't reach this folder right now. What Qorvii knows about it is kept.":
    "لا يمكن الوصول إلى هذا المجلد الآن. ما يعرفه Qorvii عنه محفوظ.",
  "Indexing {done} of {total}…": "جارٍ فهرسة {done} من {total}…",
  "Looking through the folder… {file} found":
    "جارٍ استعراض المجلد… تم العثور على {file}",
  "Waiting to scan…": "بانتظار الفحص…",
  "Files that were indexed and can't be found now. They're kept for 30 days in case they come back.":
    "ملفات فُهرست ولم يعد يمكن العثور عليها. تُحفظ 30 يومًا تحسبًا لعودتها.",
  "Can't reach this folder. If it's on an external disk, connect it. Everything indexed stays as it is, and Qorvii picks it up again when it's back.":
    "لا يمكن الوصول إلى هذا المجلد. إن كان على قرص خارجي فصِله. يبقى كل ما فُهرس كما هو، ويلتقطه Qorvii مجددًا عند عودته.",
  "The last scan failed: {message}": "فشل آخر فحص: {message}",
  "Up to date · watching for changes · last full scan {when}":
    "محدّث · يراقب التغييرات · آخر فحص كامل {when}",
  "Not scanned yet": "لم يُفحص بعد",
  "Index status": "حالة الفهرسة",
  "Qorvii drops them from this folder now, with their workspace, tags and pins, instead of keeping them in case they come back. Nothing on disk changes.":
    "يُسقطها Qorvii من هذا المجلد الآن، مع مساحة عملها ووسومها وتثبيتها، بدل الاحتفاظ بها تحسبًا لعودتها. لا يتغيّر شيء على القرص.",
  "{file} can’t be found. They are kept for a while in case they come back.":
    "تعذّر العثور على {file}. تُحفظ لبعض الوقت تحسبًا لعودتها.",
  "Forget missing": "نسيان المفقودة",
  "Qorvii reads and watches this folder. Workspaces, tags and pins live in Qorvii only. Nothing on disk is ever changed.":
    "يقرأ Qorvii هذا المجلد ويراقبه. مساحات العمل والوسوم والتثبيت موجودة في Qorvii فقط. لا يتغيّر شيء على القرص إطلاقًا.",
  "Everything in Index only, and Organize may move and rename files inside this folder, after you approve each plan. Every change is logged and can be undone.":
    "كل ما في «فهرسة فقط»، ويمكن للتنظيم نقل الملفات وإعادة تسميتها داخل هذا المجلد بعد موافقتك على كل خطة. تُسجَّل كل التغييرات ويمكن التراجع عنها.",
  Mode: "الوضع",
  Default: "افتراضي",
  "Remove {path}?": "إزالة {path}؟",
  "Qorvii forgets this folder and what it knows about its {files}, such as workspace labels and tags. Nothing on disk is touched. You can add the folder again later.":
    "ينسى Qorvii هذا المجلد وما يعرفه عن {files}، مثل تسميات مساحات العمل والوسوم. لا يُمَسّ شيء على القرص. يمكنك إضافة المجلد مرة أخرى لاحقًا.",
  "Remove folder": "إزالة المجلد",

  // Home
  "Good morning": "صباح الخير",
  "Good afternoon": "مساء الخير",
  "Good evening": "مساء الخير",
  "Open tasks": "المهام المفتوحة",
  "{overdue} overdue": "{overdue} متأخرة",
  "{v} archived": "{v} مؤرشفة",
  "{offline} offline": "{offline} غير متصلة",
  "Files indexed": "الملفات المفهرسة",
  "Up next": "التالي",
  "All tasks": "كل المهام",
  "{inProgress} in progress · {dueToday} due today · {overdue} overdue":
    "{inProgress} قيد التنفيذ · {dueToday} تستحق اليوم · {overdue} متأخرة",
  "Nothing open. Enjoy the quiet.": "لا شيء مفتوح. استمتع بالهدوء.",
  "No workspaces yet.": "لا توجد مساحات عمل بعد.",
  Online: "متصل",
  "Scanned {last_scan_at}": "فُحص {last_scan_at}",
  "No folders added yet.": "لم تُضف مجلدات بعد.",
  "No scripts have run yet.": "لم يُشغَّل أي سكربت بعد.",

  // Pinned, rules, scripts page
  "{files} you keep at hand": "{files} تُبقيها في متناولك",
  "Nothing pinned yet. Choose Pin from a file's ⋯ menu to keep it here.":
    "لا شيء مثبّت بعد. اختر «تثبيت» من قائمة ⋯ الخاصة بالملف لإبقائه هنا.",
  "Organize rules": "قواعد التنظيم",
  "A rule gives matching files a workspace, a category, a template or any mix when Organize plans. A file's own workspace always wins; the highest priority rule that matches is used.":
    "تمنح القاعدة الملفات المطابقة مساحة عمل أو فئة أو قالبًا أو مزيجًا منها عند تخطيط التنظيم. مساحة عمل الملف نفسه تتغلب دائمًا؛ وتُستخدم القاعدة المطابقة الأعلى أولوية.",
  "Add rule": "إضافة قاعدة",
  "Patterns ignore case: {star} is any text and {q} one character. With a {slash}, the pattern matches the path inside the folder, otherwise the file name. Examples: {e1}, {e2}, {e3}.":
    "الأنماط لا تراعي حالة الأحرف: {star} أي نص و{q} حرف واحد. مع {slash} يطابق النمط المسار داخل المجلد، وإلا يطابق اسم الملف. أمثلة: {e1}، {e2}، {e3}.",
  "No rules yet.": "لا توجد قواعد بعد.",
  "Higher runs first": "الأعلى يعمل أولًا",
  "Priority {priority}": "الأولوية {priority}",
  "Edit rule {pattern}": "تعديل القاعدة {pattern}",
  "Delete rule {pattern}": "حذف القاعدة {pattern}",
  Pattern: "النمط",
  "Its own category": "فئتها الخاصة",
  "Workspace's template": "قالب مساحة العمل",
  Priority: "الأولوية",
  "Priority: higher runs first": "الأولوية: الأعلى يعمل أولًا",
  "{display_path} is a script folder: Organize leaves its files where they are":
    "{display_path} مجلد سكربتات: يترك التنظيم ملفاته في مكانها",
  "{scripts} from your folders": "{scripts} من مجلداتك",
  "Read {headers} · {scripts}": "قُرئت {headers} · {scripts}",
  "Read script headers again": "قراءة ترويسات السكربتات من جديد",
  Refresh: "تحديث",
  "Keep a folder's scripts in place: Organize won't move files in it":
    "إبقاء سكربتات مجلد في مكانها: لن ينقل التنظيم ملفاته",
  "Add script folder": "إضافة مجلد سكربتات",
  "Script folders": "مجلدات السكربتات",
  "Stop keeping {display_path} as a script folder":
    "التوقف عن اعتبار {display_path} مجلد سكربتات",
  "Organize may move its files again. Its scripts stay, and nothing on disk changes.":
    "قد ينقل التنظيم ملفاته مجددًا. تبقى سكربتاته، ولا يتغيّر شيء على القرص.",
  "Each {py}, {js}, {sh} and {ps1} file in your folders becomes a script you can run here, as soon as it’s indexed. A header like {header} adds a field for it.":
    "يصبح كل ملف {py} و{js} و{sh} و{ps1} في مجلداتك سكربتًا يمكنك تشغيله هنا بمجرد فهرسته. ترويسة مثل {header} تضيف حقلًا له.",
  "Delete {name}?": "حذف {name}؟",
  "The saved command is removed. Nothing else changes.":
    "يُحذف الأمر المحفوظ. لا يتغيّر شيء آخر.",

  // Settings
  Off: "متوقف",
  "Saved on this computer only.": "محفوظ على هذا الجهاز فقط.",
  "Missing files": "الملفات المفقودة",
  "When a file disappears, Qorvii keeps its workspace, tags and notes for a while in case it comes back, such as an unplugged disk or a sync that hasn't finished.":
    "عندما يختفي ملف، يحتفظ Qorvii بمساحة عمله ووسومه وملاحظاته لبعض الوقت تحسبًا لعودته، مثل قرص مفصول أو مزامنة لم تكتمل.",
  "Keep for": "الاحتفاظ لمدة",
  "A run that goes on longer than this is stopped, along with anything it started. 0 means no limit.":
    "يُوقَف أي تشغيل يطول عن هذه المدة، مع كل ما بدأه. القيمة 0 تعني بلا حد.",
  "Stop after": "الإيقاف بعد",
  minutes: "دقائق",
  "Rules give files a workspace and a category when Organize plans where they go.":
    "تمنح القواعد الملفات مساحة عمل وفئة عندما يخطط التنظيم أين تذهب.",
  "Getting started": "البدء",
  "A short tour of the window, step by step: adding a folder, workspaces, search, tasks and notes.":
    "جولة قصيرة في النافذة خطوة بخطوة: إضافة مجلد، ومساحات العمل، والبحث، والمهام، والملاحظات.",
  "· schema": "· البنية",
  Appearance: "المظهر",
  "Mode ": "الوضع ",
  Language: "اللغة",
  "Choose or edit themes": "اختيار السمات أو تعديلها",
  "Search opens with {global_shortcut}": "يُفتح البحث بـ {global_shortcut}",
  "Shortcut turned off": "تم إيقاف الاختصار",
  "Search shortcut": "اختصار البحث",
  "Opens Qorvii with search ready from any app. Inside Qorvii, {key} always works.":
    "يفتح Qorvii والبحث جاهز من أي تطبيق. داخل Qorvii يعمل {key} دائمًا.",
  "Search shortcut. Click, then press the keys.":
    "اختصار البحث. انقر ثم اضغط المفاتيح.",
  "Press the keys…": "اضغط المفاتيح…",
  "Use {DEFAULT_SHORTCUT}": "استخدم {DEFAULT_SHORTCUT}",
  "Turn off": "إيقاف",
  "{title}: saved": "{title}: تم الحفظ",
  "Use a whole number from {min} to {max}.":
    "استخدم عددًا صحيحًا من {min} إلى {max}.",
  "On the day it's due": "في يوم الاستحقاق",
  "1 day before": "قبل يوم",
  "{n} days before": "قبل {n} أيام",
  "Deadline alerts": "تنبيهات المواعيد",
  "Get a notification when an open task is nearly due. A task with a time alerts once before that time and once when it arrives. A task with only a date alerts once a day. Overdue tasks are included.":
    "احصل على إشعار عندما يقترب موعد مهمة مفتوحة. المهمة التي لها وقت تُنبَّه مرة قبل وقتها ومرة عند حلوله. المهمة التي لها تاريخ فقط تُنبَّه مرة في اليوم. وتشمل التنبيهات المهام المتأخرة.",
  Alerts: "التنبيهات",
  "Timed tasks": "المهام ذات الوقت",
  "How long before a task's time to alert": "قبل كم من وقت المهمة يُرسل التنبيه",
  "Date only": "التاريخ فقط",
  "When to start alerting": "متى يبدأ التنبيه",

  // Tasks
  "One list of your own. A task can carry a workspace label or stand alone.":
    "قائمة واحدة خاصة بك. يمكن أن تحمل المهمة تسمية مساحة عمل أو تقف وحدها.",
  Status: "الحالة",
  "No tasks yet. Add one above.": "لا توجد مهام بعد. أضف واحدة أعلاه.",
  "Nothing here. Add a task above.": "لا شيء هنا. أضف مهمة أعلاه.",
  "Click the circle to move a task: Todo, In progress, Done.":
    "انقر الدائرة لتحريك المهمة: للإنجاز، قيد التنفيذ، تمت.",
  List: "قائمة",
  "Task added": "أُضيفت المهمة",
  "One list for every folder: {patterns}. Saving it rescans all folders.":
    "قائمة واحدة لكل المجلدات: {patterns}. حفظها يعيد فحص كل المجلدات.",
  "Edit in Settings": "تعديل في الإعدادات",
  "Up to date": "كل شيء محدّث",
  Folder: "المجلد",
  "Sync between your devices": "المزامنة بين أجهزتك",
  "Pick a folder in a cloud you already use (iCloud Drive, Dropbox, OneDrive, Google Drive), then pick the same folder in Qorvii on your other devices. Workspaces, tasks and notes stay the same on all of them. Qorvii has no server and no account: only your cloud sees the files.":
    "اختر مجلدًا في خدمة سحابية تستخدمها بالفعل (iCloud Drive أو Dropbox أو OneDrive أو Google Drive)، ثم اختر المجلد نفسه في Qorvii على أجهزتك الأخرى. تبقى مساحات العمل والمهام والملاحظات واحدة على كل أجهزتك. لا خادم لـ Qorvii ولا حساب: ملفاتك تراها سحابتك فقط.",
  "Not synced: workspace Env values and secrets, which stay on each device, and your folders, files and scripts, whose paths differ per device. When something changed on two devices, the later change wins.":
    "لا يُزامَن: قيم Env لمساحات العمل والأسرار، فهي تبقى على كل جهاز، ولا المجلدات والملفات والسكربتات لأن مساراتها تختلف من جهاز لآخر. إذا تغيّر شيء على جهازين، يُعتمد التغيير الأحدث.",
  "This device": "هذا الجهاز",
  "Last synced": "آخر مزامنة",
  "Not yet": "لم تتم بعد",
  "{devices} found": "وُجد {devices}",
  "Syncing…": "جارٍ المزامنة…",
  "Sync now": "زامن الآن",
  "Change folder": "تغيير المجلد",
  "Stop syncing": "إيقاف المزامنة",
  "Choose a sync folder": "اختر مجلد المزامنة",
  "Sync is on": "المزامنة تعمل",
  "Sync is off": "المزامنة متوقفة",
  "{changes} from your other devices": "{changes} من أجهزتك الأخرى",
  "Pick a folder in your cloud for Qorvii to sync through":
    "اختر مجلدًا في سحابتك ليزامن Qorvii من خلاله",
  "Saved on this computer only, apart from what you choose to sync.":
    "محفوظة على هذا الكمبيوتر فقط، عدا ما تختار مزامنته.",
  Board: "لوحة",
  "No tasks": "لا مهام",
  "Drag a card to another column or place. With a card focused, Alt and the arrow keys move it.":
    "اسحب البطاقة إلى عمود أو مكان آخر. وعند تحديد بطاقة، يحرّكها Alt مع الأسهم.",
  "Cleared {n} done {tasks}": "تم مسح {n} من المهام المنجزة",
  "Clear done ({doneCount})": "مسح المنجزة ({doneCount})",
  "Add a task, press Enter": "أضف مهمة، واضغط Enter",
  "Due date": "تاريخ الاستحقاق",
  "{status}, click for {next}": "{status}، انقر لـ {next}",
  "Click to rename": "انقر لإعادة التسمية",
  "Delete {title}": "حذف {title}",
  "Task title": "عنوان المهمة",
  "One list of your own.": "قائمة واحدة خاصة بك.",
  "Title…": "العنوان…",
  "New task": "مهمة جديدة",
  "Theme name": "اسم السمة",
  "filter|Open": "المفتوحة",
  "Tasks in {name}": "المهام في {name}",
  "No tasks in {name} yet. Add one above.":
    "لا توجد مهام في {name} بعد. أضف واحدة أعلاه.",

  // Workspace page
  "Couldn't load this workspace": "تعذّر تحميل مساحة العمل هذه",
  "Workspace not found": "مساحة العمل غير موجودة",
  "{display_path} is linked to {name}": "تم ربط {display_path} بـ {name}",
  "Hide it from the sidebar. Its files, scripts and tasks stay as they are.":
    "إخفاؤها من الشريط الجانبي. تبقى ملفاتها وسكربتاتها ومهامها كما هي.",
  Archive: "أرشفة",
  "Delete this workspace. Its files, scripts and tasks stay, without a workspace.":
    "حذف مساحة العمل هذه. تبقى ملفاتها وسكربتاتها ومهامها، بلا مساحة عمل.",
  "Link a folder: its files join this workspace, now and later":
    "اربط مجلدًا: تنضم ملفاته إلى مساحة العمل هذه، الآن ولاحقًا",
  "Plan where this workspace's files go, then approve it":
    "خطّط أين تذهب ملفات مساحة العمل هذه، ثم وافق",
  "Organize moves files, so it needs a folder in Managed mode":
    "التنظيم ينقل الملفات، لذا يحتاج إلى مجلد في الوضع المُدار",
  "Workspace sections": "أقسام مساحة العمل",
  Env: "المتغيرات",
  "This workspace is archived. It's hidden from the sidebar list and nothing in it was removed.":
    "مساحة العمل هذه مؤرشفة. هي مخفية من قائمة الشريط الجانبي ولم يُزل منها شيء.",
  Unarchive: "إلغاء الأرشفة",
  "This can't be undone. Its {file}, {script} and tasks stay, but they won't belong to a workspace any more, and its linked folders and rules are removed. Nothing on disk changes. To just hide it, archive it instead.":
    "لا يمكن التراجع عن هذا. تبقى {file} و{script} والمهام، لكنها لن تنتمي إلى مساحة عمل بعد الآن، وتُزال مجلداتها وقواعدها المرتبطة. لا يتغيّر شيء على القرص. لإخفائها فقط، أرشفها بدلًا من ذلك.",
  "{name} deleted": "تم حذف {name}",
  "Needs a name": "يحتاج إلى اسم",
  "Use letters, digits and _, not starting with a digit":
    "استخدم أحرفًا وأرقامًا و_، دون البدء برقم",
  "{key} is already set above": "{key} معيّن بالفعل أعلاه",
  "Environment variables": "متغيرات البيئة",
  "Scripts in this workspace get these as environment variables. Values are stored as plain text, so keep passwords and tokens for secrets in the keychain. Paste a {env} file into a name field to add many at once.":
    "تحصل السكربتات في مساحة العمل هذه على هذه القيم كمتغيرات بيئة. تُخزَّن القيم كنص عادي، لذا احتفظ بكلمات المرور والرموز كأسرار في سلسلة المفاتيح. الصق ملف {env} في حقل الاسم لإضافة الكثير دفعة واحدة.",
  "Name of variable {v}": "اسم المتغير {v}",
  value: "القيمة",
  "Value of {name}": "قيمة {name}",
  "variable {n}": "المتغير {n}",
  "Remove {name}": "إزالة {name}",
  "Add variable": "إضافة متغير",
  "Linked folders": "المجلدات المرتبطة",
  "Link folder": "ربط مجلد",
  "No files in {name} yet. {add} to it, or open a folder from the sidebar and choose Workspace… on its files.":
    "لا توجد ملفات في {name} بعد. {add} إليها، أو افتح مجلدًا من الشريط الجانبي واختر «مساحة العمل…» على ملفاته.",
  "Open {path}": "فتح {path}",
  "Unlink {display_path}": "فصل {display_path}",
  "Unlink from this workspace": "فصل عن مساحة العمل هذه",
  "Unlink {display_path}?": "فصل {display_path}؟",
  "Its {file} leave {name}, and new files there won't join it any more. Files you put in another workspace by hand stay there. Nothing on disk changes.":
    "تغادر {file} مساحة العمل {name}، ولن تنضم إليها الملفات الجديدة هناك بعد الآن. الملفات التي وضعتها يدويًا في مساحة عمل أخرى تبقى فيها. لا يتغيّر شيء على القرص.",
  "{display_path} unlinked": "تم فصل {display_path}",
  Unlink: "فصل",
  "Organize moves files, so it needs a folder in Managed mode that you can reach. Switch a folder to Managed under its Index and mode tab.":
    "التنظيم ينقل الملفات، لذا يحتاج إلى مجلد في الوضع المُدار يمكنك الوصول إليه. حوّل مجلدًا إلى «مُدار» من تبويب «الفهرسة والوضع».",
  "Template for this workspace": "قالب مساحة العمل هذه",
  "General template": "القالب العام",
  "Files here follow {pattern}. A rule with its own template still comes first.":
    "تتبع الملفات هنا {pattern}. القاعدة التي لها قالبها الخاص تأتي أولًا.",
  "No scripts in {name} yet. A script joins it with a {header} header, or by sitting in a folder linked to it. See every script in the {library}, or {save}.":
    "لا توجد سكربتات في {name} بعد. ينضم السكربت إليها بترويسة {header}، أو بوجوده في مجلد مرتبط بها. شاهد كل السكربتات في {library}، أو {save}.",
  "save a command": "احفظ أمرًا",
  // Workspace ignore list
  "tab|Ignore": "التجاهل",
  "Ignore in {name}": "التجاهل في {name}",
  "Lines here apply only inside the {folders} linked to this workspace, as if a {gitignore} sat at the top of each, on top of the {global}. For example {a} skips design files, and {b} skips a drafts folder right inside each linked folder. Saving rescans those folders; ignored files leave the index, and nothing on disk changes.":
    "تنطبق هذه الأسطر فقط داخل {folders} المرتبطة بمساحة العمل هذه، كأن ملف {gitignore} موجود في أعلى كل منها، إضافةً إلى {global}. مثلًا {a} يتجاهل ملفات التصميم، و{b} يتجاهل مجلد المسودات الموجود مباشرةً داخل كل مجلد مرتبط. الحفظ يعيد فحص تلك المجلدات؛ تخرج الملفات المتجاهلة من الفهرس، ولا يتغير شيء على القرص.",
  "ignore list in Settings": "قائمة التجاهل في الإعدادات",
  "No folders are linked yet, so nothing is ignored until you link one.":
    "لا توجد مجلدات مرتبطة بعد، لذلك لن يُتجاهل شيء حتى تربط مجلدًا.",
  // Notification center
  Notifications: "الإشعارات",
  "Notifications ({n} unread)": "الإشعارات ({n} غير مقروءة)",
  "Mark all as read": "تعليم الكل كمقروء",
  "Clear all": "مسح الكل",
  "No notifications yet": "لا توجد إشعارات بعد",
  "Qorvii {version} is available": "Qorvii {version} متاح",
  "Install it from Settings.": "ثبّته من الإعدادات.",
  "“{name}” finished": "انتهى “{name}”",
  "“{name}” failed": "فشل “{name}”",
  // Workspace Overview tab
  Overview: "نظرة عامة",
  "Recent notes": "أحدث الملاحظات",
  "All notes": "كل الملاحظات",
  "Files by type": "الملفات حسب النوع",
  "All files": "كل الملفات",
  "No notes in this workspace yet.": "لا توجد ملاحظات في مساحة العمل هذه بعد.",
  "No files in this workspace yet. Link a folder to add some.":
    "لا توجد ملفات في مساحة العمل هذه بعد. اربط مجلدًا لإضافة ملفات.",
  "No folders linked yet.": "لم يُربط أي مجلد بعد.",
  "{done} done": "{done} منجزة",
  "{missing} missing": "{missing} مفقودة",
  "Add a task to {name}, press Enter": "أضف مهمة إلى {name}، ثم اضغط Enter",
  Untitled: "بلا عنوان",
  "Start writing…": "ابدأ الكتابة…",
  Formatting: "التنسيق",
  "Markdown source": "نص Markdown",
  "Show the Markdown behind the note": "اعرض نص Markdown للملاحظة",
  "Normal text": "نص عادي",
  "Heading 1": "عنوان 1",
  "Heading 2": "عنوان 2",
  "Heading 3": "عنوان 3",
  "Link address": "عنوان الرابط",
  "Text style": "نمط النص",
  Bold: "عريض",
  Italic: "مائل",
  Underline: "تسطير",
  Strikethrough: "يتوسطه خط",
  "Inline code": "كود",
  Link: "رابط",
  "Bulleted list": "قائمة نقطية",
  "Numbered list": "قائمة مرقمة",
  Checklist: "قائمة مهام",
  Quote: "اقتباس",
  "Code block": "كتلة كود",
  Divider: "فاصل",
  Table: "جدول",
  "Insert row above": "إدراج صف أعلى",
  "Insert row below": "إدراج صف أسفل",
  "Insert column before": "إدراج عمود قبل",
  "Insert column after": "إدراج عمود بعد",
  "Toggle header row": "إظهار/إخفاء صف العناوين",
  "Delete row": "حذف الصف",
  "Delete column": "حذف العمود",
  "Delete table": "حذف الجدول",
  "{r} by {c} table": "جدول {r} × {c}",
  "Pick a size": "اختر الحجم",
  "Choose “Save as PDF” in the print window":
    "اختر «حفظ كـ PDF» في نافذة الطباعة",
  "Plain text": "نص عادي",
  "Exported to {path}": "تم التصدير إلى {path}",
  Export: "تصدير",
  Document: "مستند",
  "Write like in Word: headings, lists and tables. Or import .md files.":
    "اكتب كما في Word: عناوين وقوائم وجداول. أو استورد ملفات ‎.md.",
  "Write documents with tables, or draw a diagram. Like tasks, a note can belong to a workspace.":
    "اكتب مستندات تحتوي على جداول، أو ارسم مخططًا. مثل المهام، يمكن أن تنتمي الملاحظة إلى مساحة عمل.",
  "No notes yet. Make a document, import .md files, or draw a diagram.":
    "لا توجد ملاحظات بعد. أنشئ مستندًا، أو استورد ملفات ‎.md، أو ارسم مخططًا.",
  "{notes}: documents and diagrams": "{notes}: مستندات ومخططات",
  "Ignore script": "تجاهل السكريبت",
  "Script ignored. Bring it back from the list below the scripts.":
    "تم تجاهل السكريبت. تقدر ترجّعه من القائمة تحت السكريبتات.",
  "Ignored scripts ({n})": "سكريبتات متجاهلة ({n})",
  "Bring back": "إرجاع",
  Source: "المحتوى",
  "Only the start of the file is shown. Open the file to see all of it.":
    "المعروض بداية الملف فقط. افتح الملف عشان تشوفه كله.",
  "Archive instead": "أرشفة بدلاً من الحذف",
  "Step 1: Your workspace": "الخطوة 1: مساحة عملك",
  "Step 2: Add a folder": "الخطوة 2: أضف فولدر",
  "Step 7: Files and scripts": "الخطوة 7: الملفات والسكريبتات",
  "Folder added to this workspace.": "تمت إضافة الفولدر لمساحة العمل دي.",
  "{n} selected": "{n} محدد",
  "{n} ignored": "تم تجاهل {n}",
  "Selected scripts": "السكريبتات المحددة",
  Clear: "مسح التحديد",
  "Saved commands can't be ignored. Delete them instead.":
    "الأوامر المحفوظة مينفعش تتجاهل. احذفها بدل كده.",
  "Read-only": "للقراءة فقط",
  Editing: "تعديل",
  "The file is too long to edit here. Only its start is shown. Use Open file to edit all of it.":
    "الملف طويل أوي ومينفعش يتعدل هنا. المعروض بدايته بس. استخدم Open file عشان تعدله كله.",
  "Undo save": "تراجع عن الحفظ",
  "Redo save": "إعادة الحفظ",
  "Put back the version from before the last save":
    "يرجّع النسخة اللي كانت قبل آخر حفظ",
  "Put back the version you undid": "يرجّع النسخة اللي تراجعت عنها",
  "Everything in Qorvii lives in a workspace: one per company, client or project. It holds that company's folders, files, scripts, tasks and notes, and nothing from the others.":
    "كل شيء في Qorvii يعيش داخل مساحة عمل: واحدة لكل شركة أو عميل أو مشروع. تضم فولدرات الشركة وملفاتها وسكريبتاتها ومهامها وملاحظاتها، ولا يظهر فيها شيء من المساحات الأخرى.",
  "Name your first workspace": "سمِّ أول مساحة عمل لك",
  "e.g. Example Co": "مثال: شركة المثال",
  "Create workspace": "إنشاء مساحة العمل",
  "Now add a folder {name} works in. Qorvii leaves your files where they are and indexes their names, sizes and dates. It reads a small part of each file only to recognize it after a move or rename. Nothing on disk changes unless you switch the folder to Managed and approve a plan.":
    "الآن أضف فولدرًا تعمل عليه {name}. يترك Qorvii ملفاتك في أماكنها ويفهرس أسماءها وأحجامها وتواريخها. ويقرأ جزءًا صغيرًا من كل ملف فقط ليتعرّف عليه بعد نقله أو إعادة تسميته. لا يتغيّر شيء على القرص ما لم تحوّل الفولدر إلى Managed وتوافق على خطة.",
  "Its files can be searched in seconds.": "يمكن البحث في ملفاته خلال ثوانٍ.",
  "Add tasks, notes and scripts to the workspace as you go.":
    "أضف المهام والملاحظات والسكريبتات إلى مساحة العمل أثناء العمل.",
  "Press {key} to find any file, folder, script or task in it.":
    "اضغط {key} للعثور على أي ملف أو فولدر أو سكريبت أو مهمة فيها.",
  "Switch workspace": "تبديل مساحة العمل",
  "Move this note to another workspace": "نقل هذه الملاحظة إلى مساحة عمل أخرى",
  "Qorvii keeps each company, client or project in its own workspace. You see one at a time, with only its own folders, files, scripts, tasks and notes.":
    "يحتفظ Qorvii بكل شركة أو عميل أو مشروع في مساحة عمل خاصة به. ترى واحدة في كل مرة، بفولدراتها وملفاتها وسكريبتاتها ومهامها وملاحظاتها فقط.",
  "This is the workspace you are in. Open the list to switch to another, or to make a new one for the next company or project.":
    "هذه مساحة العمل التي أنت فيها. افتح القائمة للتبديل إلى أخرى، أو لإنشاء مساحة جديدة للشركة أو المشروع التالي.",
  "Everything below belongs to the workspace you picked, and nothing from the others shows up.":
    "كل ما تحتها يخص مساحة العمل التي اخترتها، ولا يظهر شيء من المساحات الأخرى.",
  "Add a folder this workspace works in, such as a project folder. Press the folder button next to {folders} and pick it.":
    "أضف فولدرًا تعمل عليه مساحة العمل هذه، مثل فولدر مشروع. اضغط زر الفولدر بجانب {folders} واختره.",
  "Step 3: Search the workspace": "الخطوة 3: ابحث في مساحة العمل",
  "Press {key} from anywhere to find a file, folder, script, task or note in this workspace by name. A chip lets you search the other workspaces too.":
    "اضغط {key} من أي مكان للعثور على ملف أو فولدر أو سكريبت أو مهمة أو ملاحظة في مساحة العمل هذه بالاسم. وبزر صغير يمكنك البحث في المساحات الأخرى أيضًا.",
  "Step 4: Overview": "الخطوة 4: نظرة عامة",
  "The overview shows what needs you in this workspace: tasks that are due, recent notes and files, and its folders and scripts at a glance.":
    "تعرض النظرة العامة ما يحتاج انتباهك في مساحة العمل هذه: المهام المستحقة والملاحظات والملفات الحديثة، مع فولدراتها وسكريبتاتها في لمحة.",
  "Write down what you need to do in this workspace. Give each task a priority and a due date, and Qorvii reminds you before it is due.":
    "دوّن ما تريد إنجازه في مساحة العمل هذه. حدّد لكل مهمة أولوية وموعدًا، وسيذكّرك Qorvii قبل حلوله.",
  "Write documents with tables, or draw a diagram. Like tasks, notes stay in their workspace.":
    "اكتب مستندات بجداول أو ارسم مخططًا. وكالمهام، تبقى الملاحظات داخل مساحة عملها.",
  "{files} lists everything in this workspace's folders. Right-click any file and choose Pin to keep it at the top.":
    "يعرض {files} كل ما في فولدرات مساحة العمل هذه. انقر بزر الفأرة الأيمن على أي ملف واختر Pin لتثبيته في الأعلى.",
  "{scripts} saves the commands you run for this company, with their own Env values and secrets, so you can start them with one click.":
    "يحفظ {scripts} الأوامر التي تشغّلها لهذه الشركة، بقيم Env وأسرارها الخاصة، لتبدأها بنقرة واحدة.",
  "The best first step is to add a folder to your workspace. Everything else builds on it.":
    "أفضل خطوة أولى هي إضافة فولدر إلى مساحة عملك. كل شيء آخر يُبنى عليها.",
  "No notes in {name} yet. Make a document, import .md files, or draw a diagram.":
    "لا توجد ملاحظات في {name} بعد. أنشئ مستندًا، أو استورد ملفات .md، أو ارسم مخططًا.",
  "Delete this workspace with its tasks, notes and scripts. Nothing on disk changes.":
    "احذف مساحة العمل هذه مع مهامها وملاحظاتها وسكريبتاتها. لا يتغيّر شيء على القرص.",
  "This can't be undone. It deletes {tasks}, {notes} and {scripts} in this workspace, and stops tracking {folders} that belong only to it. Nothing on disk changes: your files stay where they are. Other devices you sync with delete them too. To just hide it, archive it instead.":
    "لا يمكن التراجع عن هذا. سيحذف {tasks} و{notes} و{scripts} في مساحة العمل هذه، ويتوقف عن تتبّع {folders} التي تخصها وحدها. لا يتغيّر شيء على القرص: ملفاتك تبقى في أماكنها. وستحذفها الأجهزة الأخرى المتزامنة معك أيضًا. وإن أردت إخفاءها فقط، فأرشفها بدلًا من ذلك.",
  "A short tour of the window, step by step: workspaces, folders, search, tasks and notes.":
    "جولة قصيرة في النافذة خطوة بخطوة: مساحات العمل والفولدرات والبحث والمهام والملاحظات.",
  "Keep a folder's scripts in place: Organize won't move files in it. The folder is linked to this workspace.":
    "أبقِ سكريبتات الفولدر في مكانها: لن ينقل Organize ملفاته. والفولدر مرتبط بمساحة العمل هذه.",
  "No scripts in {name} yet. A script joins it with a {header} header, or by sitting in a folder linked to it, or {save}.":
    "لا توجد سكريبتات في {name} بعد. ينضم السكريبت إليها بترويسة {header}، أو بوجوده في فولدر مرتبط بها، أو {save}.",
  "Step 4: Files": "الخطوة 4: الملفات",
  "{files} lists everything in this workspace's folders, found by name, type or tag. Right-click a file to pin it, tag it or show it in Finder.":
    "يعرض {files} كل ما في فولدرات مساحة العمل هذه، ويمكنك إيجاده بالاسم أو النوع أو الوسم. انقر بزر الفأرة الأيمن على أي ملف لتثبيته أو وسمه أو إظهاره في Finder.",
  "Qorvii only reads your folders. Nothing is moved, renamed or deleted unless you approve it.":
    "يقرأ Qorvii فولدراتك فقط. لا يُنقل شيء ولا يُعاد تسميته ولا يُحذف إلا بموافقتك.",
  "Step 5: Scripts": "الخطوة 5: السكريبتات",
  "{scripts} finds the scripts in this workspace's folders, and lets you save the commands you type often. Run one with a click and watch its output live.":
    "يعثر {scripts} على السكريبتات في فولدرات مساحة العمل هذه، ويتيح لك حفظ الأوامر التي تكتبها كثيرًا. شغّل أي منها بنقرة وتابع مخرجاته مباشرة.",
  "Each workspace has its own {env} values, like HOST or BRANCH, and secrets such as tokens stay in the system Keychain, never in a file. The same script runs against the right company.":
    "لكل مساحة عمل قيم {env} الخاصة بها، مثل HOST أو BRANCH، وتبقى الأسرار مثل الـ tokens في Keychain النظام، ولا تُكتب في أي ملف. فيعمل السكريبت نفسه على الشركة الصحيحة.",
  "Step 6: Organize": "الخطوة 6: التنظيم",
  "{organize} files into folders by rules you set, such as by type or date. It shows the whole plan first and moves nothing until you approve it.":
    "يرتّب {organize} الملفات في فولدرات حسب قواعد تضعها، مثل النوع أو التاريخ. يعرض الخطة كاملة أولًا ولا ينقل شيئًا حتى توافق عليها.",
  "Every move can be undone, and files in script folders are left where they are.":
    "يمكن التراجع عن كل عملية نقل، وتبقى الملفات في فولدرات السكريبتات في أماكنها.",
  "Step 7: Tasks and notes": "الخطوة 7: المهام والملاحظات",
  "Tasks and notes live in the workspace too, next to its files and scripts. Give a task a priority and a due date, and Qorvii reminds you before it is due.":
    "المهام والملاحظات أيضًا داخل مساحة العمل، بجانب ملفاتها وسكريبتاتها. حدّد لكل مهمة أولوية وموعدًا، وسيذكّرك Qorvii قبل حلوله.",
  "The {overview} page gathers what needs you today in this workspace.":
    "تجمع صفحة {overview} ما يحتاج انتباهك اليوم في مساحة العمل هذه.",
  "Step 8: AI tools and settings":
    "الخطوة 8: أدوات الذكاء الاصطناعي والإعدادات",
  "Connect an AI tool, such as Claude, and it can read your workspaces and add tasks and notes to the right one for you. Everything stays on this computer.":
    "اربط أداة ذكاء اصطناعي مثل Claude، فتستطيع قراءة مساحات عملك وإضافة المهام والملاحظات إلى المساحة الصحيحة نيابةً عنك. كل شيء يبقى على هذا الجهاز.",
  "Theme, reminders and shortcuts are here too.":
    "المظهر والتذكيرات والاختصارات هنا أيضًا.",
  "Create a workspace first, in step 1.": "أنشئ مساحة عمل أولًا، في الخطوة 1.",
  "Qorvii backup": "نسخة Qorvii الاحتياطية",
  "Backup saved to {path}": "تم حفظ النسخة الاحتياطية في {path}",
  Backup: "نسخة احتياطية",
  "Save a copy of everything Qorvii keeps on this computer: workspaces, tasks, notes, folders, tags, pins, rules and settings. It is one file you can keep anywhere.":
    "احفظ نسخة من كل ما يحتفظ به Qorvii على هذا الجهاز: مساحات العمل والمهام والملاحظات والفولدرات والوسوم والمثبّتات والقواعد والإعدادات. هي ملف واحد يمكنك الاحتفاظ به في أي مكان.",
  "Secrets are not in it, because they stay in the system Keychain. To restore, quit Qorvii and replace the database file (its path is at the bottom of this page) with your backup, named qorvii.db.":
    "الأسرار ليست فيها، لأنها تبقى في Keychain النظام. للاستعادة، أغلق Qorvii واستبدل ملف قاعدة البيانات (مساره أسفل هذه الصفحة) بنسختك الاحتياطية بعد تسميتها qorvii.db.",
  "Back up now…": "احفظ نسخة الآن…",
  "Restore from a backup…": "استعادة من نسخة احتياطية…",
  "Restore this backup?": "استعادة هذه النسخة الاحتياطية؟",
  "It holds {workspaces}, {tasks}, {notes} and {folders}.":
    "تحتوي على {workspaces} و{tasks} و{notes} و{folders}.",
  "Everything in Qorvii now is replaced by it, and Qorvii restarts. What you have now is kept first, in a file named qorvii.before-restore.db next to the database, in case you change your mind. Your files on disk are not touched.":
    "سيُستبدل كل ما في Qorvii الآن بها، ثم يُعاد تشغيل Qorvii. ما لديك الآن يُحفظ أولًا في ملف اسمه qorvii.before-restore.db بجانب قاعدة البيانات، تحسبًا لتغيير رأيك. ملفاتك على القرص لا تُمسّ.",
  "Replace and restart": "استبدل وأعد التشغيل",
  "Restoring…": "جارٍ الاستعادة…",
  "Secrets are not in it, because they stay in the system Keychain: enter them again after restoring.":
    "الأسرار ليست فيها، لأنها تبقى في Keychain النظام: أدخلها مجددًا بعد الاستعادة.",
};
