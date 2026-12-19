# Qorvii — وصف كامل للتطبيق (لتصميم UI/UX)

> مكتوب من قراءة الكود الفعلي (الإصدار 1.6.0). كل النصوص بين علامات `"..."` أو **Bold بالإنجليزي** هي الـ labels الحقيقية الموجودة في التطبيق حاليًا. الوثيقة دي بتوصف **اللي موجود فعلًا** مش اللي مفروض يتعمل.

---

## 0. التطبيق ببساطة

**Qorvii** تطبيق **Desktop** (macOS + Windows) شغال **Offline بالكامل**، بيرتّب لك الملفات والسكربتات والتاسكات والنوتس **حسب الـ Workspace** (Workspace = شركة أو عميل).

الفكرة: لو بتشتغل مع كذا شركة، ملفاتك متفرقة في فولدرات ودسكات وخدمات sync، وسكربتات الـ deploy بتاعتك في مكان تاني، والتاسكات في مكان تالت. Qorvii بيجمّعهم كلهم **من غير ما ينقل أو ينسخ أي ملف** (إلا لو أنت طلبت).

**مبدأ الأمان الأساسي (مهم في الـ UX copy):**
- التطبيق بيفهرس **الأسماء والأحجام والتواريخ**، وبيقرأ جزء صغير من كل ملف (أول/آخر 64KB) عشان يتعرف عليه لو اتنقل أو اتغير اسمه. مبيخزنش المحتوى ومبيدورش جواه. وبيقرأ تعليقات الـ header في السكربتات.
- مبيغيّرش حاجة على الـ disk إلا في فولدر اتحدد كـ **Managed** وبعد ما اليوزر يوافق على خطة (plan).
- مفيش delete أبدًا، مفيش overwrite، مفيش نقل لـ disk تاني، وكل عملية ليها **Undo**.

**المنصة:** Tauri (Desktop window). مفيش موبايل، مفيش web، مفيش عنوان URL (الـ routing في الذاكرة).
**حجم الشاشة:** النافذة بتبدأ **1200×780**، والحد الأدنى **900×600**. التصميم لازم يشتغل من 900px عرض.
**اللغة:** الواجهة كلها **إنجليزي حاليًا (LTR)**. مفيش دعم RTL ولا ترجمة. (التصنيف التلقائي للعقود بيفهم كلمات عربية زي "عقد"، بس ده في الـ backend.)

---

## 1. المفاهيم اللي لازم الديزاينر يفهمها

| المفهوم | معناه |
|---|---|
| **Workspace** | شركة/عميل. له اسم + لون. بيجمع: ملفات، فولدرات مربوطة، سكربتات، Env variables. التاسكات ممكن تتعلّم بـ workspace بس مش جزء إجباري منه. |
| **Archived workspace** | بدل الحذف: بيتخبّى من الـ sidebar (يظهر في مجموعة "Archived" مطوية)، ومفيش حاجة بتتمسح. |
| **Folder (Root)** | فولدر على الجهاز اليوزر أضافه للتطبيق. التطبيق بيعمله scan ويراقبه. بيظهر في الـ sidebar تحت "Folders". |
| **Mode** (لكل فولدر) | **Index only** (الافتراضي: قراءة فقط، مبيكتبش على الـ disk أبدًا) أو **Managed** (نفس الأول + زرار Organize اللي ممكن ينقل/يعيد تسمية ملفات جوه نفس الفولدر). |
| **Link folder to workspace** | ربط فولدر كامل بـ workspace: ملفاته تنضم دلوقتي، والملفات الجديدة اللي تظهر فيه بعد كده تنضم برضه. الربط الأعمق يكسب على الأقل عمقًا. |
| **File** | ملف متتبَّع بالـ metadata (الاسم، المسار، الحجم، التاريخ). بيتتبع حتى لو اتنقل/اتعاد تسميته. الحالات: عادي / **Missing** (مش لاقيه، محفوظ 30 يوم) / **Offline** (الـ disk مش متوصل). |
| **Category** | تصنيف تلقائي من الامتداد والاسم: Contracts, Finance, Documents, Images, Code, Archives, Media, Other. |
| **Tag** | label حر على الملف (مخزّن في Qorvii بس، حد أقصى 40 حرف). |
| **Pin** | تثبيت ملف للوصول السريع. |
| **Script** | ملف `.py .js .sh .ps1` يتلقى تلقائيًا من الفولدرات، أو **Saved command** (سطر أوامر واحد اليوزر يحفظه). تتشغل من جوه التطبيق. |
| **Script header** | تعليقات في أول الملف (`# @name`, `# @param`, `# @secret`, `# @confirm`, `# @platforms`, `# @workspace`) بتعرّف التطبيق بالسكربت وبارامتراته. |
| **Secret** | قيمة حساسة (token) بتتخزن في الـ OS Keychain، مش في الـ database، ومبتتعرضش أبدًا. |
| **Env** | متغيرات بيئة لكل workspace (زي `HOST`) بتتبعت للسكربتات. |
| **Task** | مهمة: title + status (Todo / In progress / Done) + priority (Low/Medium/High) + workspace اختياري + due date + due time اختياري. |
| **Note** | نوعين: **Markdown note** أو **Diagram** (whiteboard حر زي Miro، مبني على Excalidraw). |
| **Organize rule** | قاعدة بـ pattern (زي `*invoice*`) بتدّي ملفات معينة workspace و/أو category وقت الـ Organize. |
| **Ignore list** | قائمة بصيغة `.gitignore` بتستثني ملفات/فولدرات من الفهرسة، مشتركة بين كل الفولدرات. |
| **AI tools (MCP)** | تقدر تربط Claude Code / Claude Desktop / Cursor بالتطبيق عشان يقروا ويضيفوا Notes و Diagrams و Tasks. |

---

## 2. الـ Design System الحالي (اللي الـ dev مبني عليه)

### الألوان (Light الافتراضي)
- Accent: `#0b5d63` (teal غامق) — الأزرار الأساسية، الروابط، الصفحة النشطة في الـ sidebar، focus ring
- Background: `#ffffff` · Sidebar: `#f4f6f6` · Text: `#14161a` · Muted text: `#5b6670`
- Borders: `#e2e7e8` · Surface/Chips: `#eef2f2` · Danger: `#c0392b` · Warning: `#b4410c`
- Priority: Low `#2f855a` (أخضر) · Medium `#b7791f` (كهرماني) · High `#c0392b` (أحمر)
- **Dark:** bg `#10171a`، sidebar `#0b1113`، text `#e6ecec`، muted `#93a2a3`، borders `#22302f`، chips `#18242a`، danger `#ef6f5e`، warn `#f29a6b`. في الدارك الـ accent بيتفتّح تلقائيًا (خلط مع الأبيض 50%).
- لوان الـ Workspace (8 ألوان للاختيار): `#0e8a7e` `#4c6ef5` `#c2410c` `#9c36b5` `#d6336c` `#2f9e44` `#e8a317` `#64748b`. الـ workspace الجديد بياخد اللون الأقل استخدامًا تلقائيًا.

### الخطوط والمقاسات
- نص عام: **Inter**، 14px، line-height 1.45. كود/مسارات/اختصارات: **JetBrains Mono**.
- Radius: 5px (صغير) / 8px (عادي) / 10px (كبير). عرض الـ sidebar: **248px**.
- ارتفاع صف جدول الملفات: **46px**.

### الثيمات (Themes)
- الثيم = **9 ألوان بس** يحددها اليوزر (Accent, Background, Sidebar, Text, Secondary text, Borders, Surfaces, Danger, Warning)، وكل حاجة تانية (tints، لون النص على الأزرار، الـ priorities) **بتتحسب تلقائيًا**. يعني أي تصميم لازم يتبني على الـ 9 roles دي بس ومينفعش يعتمد على لون ثابت خارجهم.
- في **18 ثيم جاهز**: Light, Dark (بتوع Qorvii)، GitHub Light, Horizon Bright, Catppuccin Latte, Solarized Light, Gruvbox Light، GitHub Dark, GitHub Dark Dimmed, Horizon, Dracula, One Dark, Tokyo Night, Catppuccin Mocha, Solarized Dark, Gruvbox Dark, Nord, Rosé Pine. + ثيمات يعملها اليوزر.
- **Mode:** Light / System / Dark. (switch صغير بالـ sidebar + في Settings)

### الحركة (Motion)
- transitions قصيرة: 120ms (fast) / 180ms / 260ms، easing `cubic-bezier(0.22,1,0.36,1)`. الأزرار بتصغر لـ 97% عند الضغط. كل الحركات **بتتلغي** مع `prefers-reduced-motion`.

### Components مشتركة
- **Buttons:** `btn` (عادي)، `btn primary` (accent)، `btn danger`، `icon-button` (أيقونة بس، أحيانًا bordered)، `link-button` (نص كرابط).
- **Segmented control:** مجموعة أزرار متصلة (للفلاتر والـ modes).
- **Chips:** فلاتر قابلة للتفعيل (active)، chip بنقط متقطعة (dashed) للـ "+ Archived"، chip خطر.
- **Badges:** `mode-badge` (Index only / Managed / Offline / spinner)، `count` (رقم صغير جنب عنصر)، `ext-badge` (امتداد الملف بحروف كبيرة، أقصى 4 حروف، أو "—")، `tag-chip`، `ws-dot` (نقطة لون الـ workspace؛ فاضية `hollow` للأرشيف / "No workspace").
- **Cards:** `card` بعنوان h2 + `card-intro` (فقرة شرح) + صفوف إعدادات.
- **Inputs:** `input`، `input mono`، textarea، Select (Radix)، Checkbox، Switch، Date picker (popover فيه تقويم + وقت 12 ساعة بـ 3 خانات HH/MM/AM-PM)، Color picker (native).
- **Banner:** شريط معلومات داخل الصفحة (مثلًا "This workspace is archived").
- **Toast:** رسالة صغيرة مؤقتة (واحدة بس في المرة)، `error` بلون مختلف، بتتقفل بالضغط عليها. `role=status`.
- **Modal:** `<dialog>` native: بيقفل بـ Esc أو الضغط على الخلفية. العنوان h2، النص، وصف، وصف أزرار في الآخر (Cancel يسار / الإجراء الأساسي يمين).
- **Spinner**، **Progress bar** (محدد بنسبة أو indeterminate)، **Skeleton rows**.
- **kbd:** شكل الاختصارات (⌘K).

---

## 3. هيكل الـ Layout العام

```
┌──────────────┬──────────────────────────────────────┐
│  Sidebar     │  Content (الصفحة الحالية)             │
│  248px       │   ┌ page-header (العنوان + أزرار) ┐   │
│              │   │ tabs (في بعض الصفحات)         │   │
│              │   └───────────────────────────────┘   │
│              │   page-body (محتوى، scroll)           │
└──────────────┴──────────────────────────────────────┘
   + Search palette (⌘K, overlay) + Toast (أسفل) + Context menus
```

- **page-header:** `h1` + سطر وصف (`p`). في بعض الصفحات صف فيه أزرار على اليمين (`page-header-row`). الصفحات اللي فيها tabs بتحط الـ tabs تحت الهيدر.
- **page-body** له 3 أشكال: عادي (يscroll)، `fill` (ياخد الارتفاع كله، عشان الجداول)، `flush` (من غير padding، للـ master-detail).
- **Navigation:** مفيش URL. فيه history داخلي: زرار Back/Forward في الـ sidebar، واختصار `⌘[` / `⌘]`.
- **Right-click:** التطبيق بيستبدل قائمة الـ right-click الافتراضية بقائمته (القسم 14).
- **Window title:** "Qorvii". **Full screen mode** متاح في صفحة Notes بس (القسم 8).

---

## 4. الـ Sidebar (من فوق لتحت)

1. **Brand row:** اللوجو (دايرة + مربع صغير في الركن) + اسم "Qorvii" + زرارين **Back** و **Forward** (أيقونات أسهم، disabled لما مفيش history، tooltip فيه الاختصار).
2. **زرار البحث:** أيقونة 🔍 + "Search everything" + `⌘K` (أو `Ctrl K` على Windows) → يفتح الـ Search palette.
3. **Main nav:** (خط أعرض شوية)
   - **Home**
   - **Tasks** + badge برقم التاسكات المفتوحة (مش Done)
   - **Notes**
4. **مجموعة Workspaces:** عنوان "Workspaces" + زرار **+** ("New workspace").
   - قائمة الـ workspaces النشطة: نقطة لون + الاسم + badge بعدد الملفات (لو أكتر من 0). tooltip = الاسم.
   - لو مفيش ولا واحد: زرار نصي "No workspaces yet · Create one".
   - لو في أرشيف: صف **Archived** مطوي (سهم chevron + عدد). بيتفتح بالضغط، وبيتفتح تلقائيًا ومتقفلش لو اليوزر شايف workspace مؤرشف. العناصر جواه نقطة فاضية (hollow).
   - حالة خطأ: "Couldn't load workspaces".
5. **مجموعة Global:** عنوان "Global"
   - **Pinned** + عدد الملفات المثبتة
   - **Script library** + عدد السكربتات
   - **Settings**
6. **Footer:**
   - **مجموعة Folders:** عنوان "Folders" + زرار 📁+ ("Add folder"). كل فولدر: الاسم (باهت/مشطوب لو offline) + badge على اليمين: spinner (بيفهرس) / "Offline" / "Managed" / "Index only". tooltip = المسار الكامل. لو فاضي: "No folders yet · Add one". خطأ: "Couldn't load folders".
   - **Status line:** "v1.6.0 · schema N" (tooltip = مسار الـ database) أو "Backend unavailable" بالأحمر، + **Theme switch** (3 أيقونات: شمس / شاشة / قمر، اللي مفعّل `aria-pressed`).

**الصفحة النشطة:** `nav-item active` (خلفية tint من الـ accent).

---

## 5. أول تشغيل — Welcome screen

بتظهر **مرة واحدة** لو: مفيش فولدرات ومفيش workspaces ولسه اليوزر مقفلهاش. بتحل محل المحتوى (الـ sidebar فاضل ظاهر).

- كارد في النص: اللوجو، عنوان **"Welcome to Qorvii"**
- فقرة: "Add a folder you work in. Qorvii leaves your files where they are and indexes their names, sizes and dates. It reads a small part of each file only to recognize it after a move or rename. Nothing on disk changes unless you switch the folder to Managed and approve a plan."
- 3 خطوات مرقمة: (1) Add a folder. Its files can be searched in seconds. (2) Make a workspace per company or project and link folders to it. (3) Press ⌘K to find any file, folder, script or task.
- رسالة خطأ لو فشل.
- زرارين: **"Add your first folder"** (primary، يفتح folder picker الـ native، بعدين ينقل لصفحة الفولدر) و **"Skip for now"**.

---

## 6. صفحة Home (`/`)

**للقراءة فقط** (مفيش تعديل). نظرة عامة.

- **Header:** تحية حسب الوقت ("Good morning" / "Good afternoon" / "Good evening") + التاريخ (يوم الأسبوع، يوم، شهر).
- **صف إحصائيات (6 خانات):** كل خانة label + رقم كبير + ملاحظة صغيرة اختيارية:
  - Open tasks (ملاحظة "N overdue" بتحذير)
  - Workspaces (ملاحظة "N archived")
  - Folders (ملاحظة "N offline" بتحذير)
  - Files indexed (ملاحظة الحجم الكلي، مثلًا "2.4 GB")
  - Pinned
  - Scripts
- **شبكة 4 كروت:**
  1. **Up next** + رابط "All tasks": سطر ملخص "N in progress · N due today · N overdue"، وأول 6 تاسكات مفتوحة (نقطة الحالة، العنوان، نقطة لون الـ workspace، الأولوية High/Medium/Low، تاريخ الاستحقاق — بالأحمر لو متأخر). فاضي: "Nothing open. Enjoy the quiet."
  2. **Workspaces:** كل workspace نشط كصف قابل للضغط: نقطة لون، الاسم، "N files · N scripts". فاضي: "No workspaces yet."
  3. **Folders:** نقطة حالة (أخضر online / رمادي offline)، الاسم، المسار (mono)، "N files · size"، "Scanned X ago" أو "Not scanned yet". فاضي: "No folders added yet."
  4. **Recent runs** + رابط "Script library": آخر 5 تشغيلات: نقطة بلون الحالة، اسم السكربت، "Succeeded · 5 min ago". حالات: Running, Succeeded, Failed, Stopped, Timed out, Error, Interrupted. فاضي: "No scripts have run yet."

---

## 7. صفحة Tasks (`/tasks`)

الـ Header: **"Tasks"** — "One list of your own. A task can carry a workspace label or stand alone."

### أ) Toolbar
- **Segmented tabs للحالة** مع عدّاد جنب كل واحد: **All · Open · Todo · In progress · Done** (الافتراضي All). "Open" = أي حاجة مش Done.
- **Chip bar لفلتر الـ Workspace:** "Any workspace" · (chip لكل workspace نشط بنقطة لونه) · "No workspace". لما تختار workspace، بيبقى هو الافتراضي لأي تاسك جديد.

### ب) فورم إضافة تاسك (صف واحد)
أيقونة + | خانة نص "Add a task, press Enter" (حد أقصى 300 حرف) | Select **Priority** (High/Medium/Low، مع نقطة بلون الأولوية) | Select **Workspace** (No workspace + القائمة) | **Date picker** "Due date" (+ وقت اختياري) | زرار **Add** (disabled لو العنوان فاضي).
- لو اتحدد وقت من غير تاريخ → التاريخ بيبقى النهارده تلقائيًا. لو اتشال التاريخ → الوقت بيتشال.

### ج) قائمة التاسكات (كل تاسك صف)
من اليسار لليمين:
1. **دايرة الحالة** (زرار): فاضية = Todo، نص مليانة = In progress، مليانة بعلامة صح = Done. الضغط بيدور: Todo → In progress → Done → Todo. (tooltip: "Todo, click for In progress")
2. **العنوان** (زرار): الضغط بيحوّله لـ input للتعديل. Enter يحفظ، Esc يلغي، blur يحفظ.
3. **Workspace** (Select inline): نقطة لون + اسم، أو "No workspace" باهت. الـ workspace المؤرشف لسه بيظهر عشان يتغير.
4. **Priority** (Select inline): 3 شرطات بأحجام مختلفة (الأعلى مضيئة حسب المستوى) + النص.
5. **Due date** (date picker بشكل نص): بتتلوّن:
   - **أحمر (late):** متأخر، أو مستحق النهارده
   - **تحذيري (soon):** قريب من الموعد حسب إعدادات الـ alerts
6. **زرار Delete** (أيقونة سلة).
- التاسك الـ Done: مشطوب/باهت.
- **الترتيب:** In progress → Todo → Done. جوه كل مجموعة: أولوية أعلى أولًا، ثم أقرب due date، ثم أقرب وقت.
- **حالة فاضية:** "No tasks yet. Add one above." أو "Nothing here. Add a task above." لو الفلتر مفيش فيه نتائج.
- **من البحث:** لو فتحت تاسك من الـ Search → بيتصفّر الفلتر، بيعمل scroll للتاسك ويعمله highlight لثانيتين.

### د) Footer
نص: "Click the circle to move a task: Todo, In progress, Done." + زرار **"Clear done (N)"** (outline، disabled لو N=0). بعد التنفيذ toast: "Cleared N done tasks".

> التعديل **optimistic** (الواجهة بتتحدث فورًا قبل الـ backend).

---

## 8. صفحة Notes (`/notes`)

Header: **"Notes"** — "N notes: Markdown text and diagrams" + زرار **"+ New note"** (primary) على اليمين.

**حالة فاضية:** "No notes yet. Make a Markdown note, import .md files, or draw a diagram." + زرار New note.

### التخطيط (master-detail)
- **قائمة على اليسار** (ممكن تتخبّى): خانة "Search notes" + segmented **All / Markdown / Diagram** + عناصر القائمة. كل عنصر: أيقونة النوع، **العنوان بالبولد**، سطر preview (أو "Diagram" / "Empty note")، وقت آخر تعديل ("5 min ago"). النشط highlighted. لو مفيش نتائج: "No note matches." الترتيب: الأحدث.
- **المحرر على اليمين:** بيفتح أحدث note تلقائيًا لو مفيش حاجة مختارة.

### شريط أعلى المحرر (note bar)
[زرار إظهار/إخفاء القائمة] — [خانة العنوان (حد 200 حرف، Enter يحفظ)] — [badge النوع "Markdown"/"Diagram"] — [حالة الحفظ] — [زرار Full screen] — [زرار Delete].
- **حالة الحفظ (autosave):** "Saved" / "Unsaved changes" / "Saving…" / "Not saved. Retrying on the next change". الحفظ تلقائي بعد 700ms (300ms للـ diagram).
- يحفظ لما تبدّل note أو تخرج من الصفحة.

### Markdown editor
- Toolbar: segmented **Edit / Split / Preview** + عدّاد كلمات "N words".
- الافتراضي: Preview لو فيه محتوى، Split لو فاضي.
- Edit = textarea (placeholder: "Write Markdown here: # heading, **bold**, - list, `code`, tables, [ ] tasks"). Preview = render (GFM: جداول، checkboxes، إلخ). الروابط بتفتح في المتصفح الخارجي (http/https/mailto بس). فاضي: "Nothing to preview yet."

### Diagram editor (Excalidraw)
- whiteboard كامل: أشكال، أسهم، نص، رسم حر، صور؛ pan/zoom.
- القائمة الرئيسية مقصوصة لـ 3 بس: Save as image · Clear canvas · Change canvas background (من غير أي روابط خارجية).
- بيتبع Light/Dark بتاع التطبيق.
- زرار **"?"** عايم → مودال **"Whiteboard shortcuts"** (3 أقسام: Tools / Edit / View) بأكتر من 30 اختصار. كمان بيتفتح بضغط `?`.
- لودينج: "Loading the whiteboard…" (بيتحمل lazy لأنه تقيل).

### Full screen (`⌘⇧F` أو الزرار)
بيخفي الـ sidebar والـ page header، يقفل قائمة الـ notes، والنافذة نفسها بتدخل full screen. بيخرج بـ Esc (إلا لو اليوزر بيكتب أو جوه الـ whiteboard/dialog) أو نفس الاختصار.

### Dialogs
- **New note:** كارتين اختيار (radio): **Markdown note** ("Write in Markdown with a live preview, or import .md files.") و **Diagram** ("A free whiteboard: shapes, arrows, text and sketches, like Miro."). حقل Title (placeholder "e.g. Meeting notes" / "e.g. System overview"). زرار **"Import .md files"** (للـ Markdown بس؛ بيقبل .md .markdown .txt إلخ، متعدد، كل ملف = note) — Cancel — **"Create note"/"Create diagram"**. "Importing…" أثناء الاستيراد. خطأ: "Pick Markdown files (.md, .markdown or .txt)".
- **Delete:** "Delete “title”?" — "The note is removed for good." — Cancel / **Delete** (danger).

---

## 9. صفحة الـ Workspace (`/workspaces/:id/:tab`)

### Header
- `h1`: نقطة لون كبيرة + اسم الـ workspace. سطر: "N folders · N files · N scripts".
- أزرار (من اليسار): **Edit** (قلم) · **Archive** (يختفي لو مؤرشف بالفعل؛ tooltip "Hide it from the sidebar. Its files, scripts and tasks stay as they are.") · **Delete** (danger، tooltip: "Delete this workspace. Its files, scripts and tasks stay, without a workspace.") · **Add folder** (يفتح folder picker وبيربطه) · **Organize** (primary، ✨؛ disabled لو مفيش أي فولدر Managed وOnline، tooltip: "Organize moves files, so it needs a folder in Managed mode").
- **Tabs:** **Files** · **Scripts** (+عدد) · **Notes** · **Env** (+عدد).
- **Banner لو مؤرشف:** "This workspace is archived. It's hidden from the sidebar list and nothing in it was removed." + زرار **Unarchive**.

### Tab: Files
1. **Linked folders:** شريط chips لكل فولدر مربوط (أيقونة فولدر + المسار mono + زرار ✕ لفك الربط). tooltip فيه المسار الكامل وعدد الملفات.
2. **Pinned cards** (لو في ملفات مثبتة في الـ workspace): شبكة كروت (القسم 11).
3. **Files view** (القسم 10) مع زرار **"Group by folder"**، من غير عمود Workspace. فاضي: "No files in {name} yet. Add a folder to it, or open a folder from the sidebar and choose Workspace… on its files."
4. **مودال Unlink:** "Unlink {path}?" — "Its N files leave {ws}, and new files there won't join it any more. Files you put in another workspace by hand stay there. Nothing on disk changes." — Cancel / Unlink (danger).

### Tab: Scripts
- فاضي: "No scripts in {ws} yet. A script joins it with a `# @workspace: {ws}` header, or by sitting in a folder linked to it. See every script in the Script library, or save a command."
- غير كده: واجهة السكربتات الكاملة (القسم 12).

### Tab: Notes
**Placeholder حاليًا:** "Notes arrive in a later milestone." (غير مبني — الديزاينر يقدر يقترح تصميمه.)

### Tab: Env
- عنوان "Environment variables" + شرح: "Scripts in this workspace get these as environment variables. Values are stored as plain text, so keep passwords and tokens for secrets in the keychain (M6). Paste a .env file into a name field to add many at once." (فيه إشارة "M6" داخلية محتاجة تتشال من الـ copy.)
- جدول: رأس **Name | Value** | صفوف (input mono للاسم، input mono للقيمة، زرار ✕). placeholders للصف الأول: `API_URL` / `https://staging.example.com`.
- **Paste ذكي:** لصق نص بصيغة `KEY=value` في خانة الاسم بيتحول لصفوف متعددة.
- Enter في آخر قيمة بيضيف صف جديد. الاختصار `⌘S` بيحفظ.
- **Validation inline لكل صف:** "Needs a name" / "Use letters, digits and _, not starting with a digit" / "{key} is already set above".
- أسفل: زرار **"+ Add variable"** — (مساحة) — "Unsaved changes" + **Discard** (لو في تغيير) + **Save** (primary، disabled لو مفيش تغيير أو في أخطاء).

### Dialogs
- **New/Edit workspace:** حقل Name (حد 60، placeholder "e.g. Falcon Logistics"، بيتحقق من التكرار حتى مع المؤرشف: "A workspace named “X” (archived) already exists") + **Colour** (8 دوائر radio) + Cancel / Create أو Save.
- **Delete workspace:** "Delete {name}?" — "This can't be undone. Its N files, N scripts and tasks stay, but they won't belong to a workspace any more, and its linked folders and rules are removed. Nothing on disk changes. To just hide it, archive it instead." — Cancel / Delete (danger).

---

## 10. صفحة الفولدر (`/folders/:id/:tab`)

### Header
- `h1`: أيقونة فولدر + اسم الفولدر. تحته المسار الكامل (mono).
- أزرار: **[Link workspace]** (لو مربوط: بيعرض نقطة لون + اسم الـ workspace؛ غير كده أيقونة + "Link workspace") · **Reveal** (يفتح في Finder/Explorer؛ disabled لو offline) · **Rescan** (disabled أثناء الفهرسة) · **Remove** (✕) · **Organize** (primary؛ disabled لو الفولدر مش Managed أو offline أو بيفهرس، والـ tooltip بيشرح السبب).
- **Tabs:** **Files** (+عدد) · **History** · **Index and mode**.

### Tab: Files
- فوق الجدول **BusyLine** (سطر رفيع):
  - Offline: "Can't reach this folder right now. What Qorvii knows about it is kept."
  - Waiting: "Waiting to scan…"
  - Walking: "Looking through the folder… N files found"
  - Indexing: "Indexing N of M files…"
- Files view (القسم 10 تحت). فاضي: "Files show up here as the scan finds them." أو "No files here. Check the ignore list under Index and mode."

### Tab: History
- قائمة دفعات الـ Organize السابقة. كل دفعة: **"N files organized · وقت"** + الـ template (mono) + حالة: "Undone {time}" أو تحذير "N put back; M changed since and stayed. Undo tries them again." + زرار **Undo** (لو لسه applied).
- فاضي: "Nothing organized here yet. Each time you apply a plan, it shows here and can be undone."

### Tab: Index and mode (3 كروت)
1. **Index status:** 3 إحصائيات (Files / Size / Missing — الـ Missing لها tooltip توضح إنها محفوظة 30 يوم). لو في missing: "N files can't be found. They are kept for a while in case they come back." + زرار **Forget missing** (يفتح مودال تأكيد). سطر الحالة (مهم):
   - "Looking through the folder… N files found"
   - "Indexing N of M files" + **progress bar** بنسبة
   - "Waiting to scan…"
   - Offline: "Can't reach this folder. If it's on an external disk, connect it. Everything indexed stays as it is, and Qorvii picks it up again when it's back."
   - Error: "The last scan failed: {message}" (أحمر)
   - جاهز: "Up to date · watching for changes · last full scan 5 min ago"
   - "Not scanned yet"
2. **Mode:** radio cards: **Index only** [Default] — "Qorvii reads and watches this folder. Workspaces, tags and pins live in Qorvii only. Nothing on disk is ever changed." / **Managed** — "Everything in Index only, and Organize may move and rename files inside this folder, after you approve each plan. Every change is logged and can be undone."
3. **Ignore list** (مشترك بين كل الفولدرات، موجود برضه في Settings): textarea mono + شرح الصيغة (.gitignore-style: `node_modules`, `*.tmp`, `/build`, `logs/`, `**`, `!keep.tmp`, `#` تعليق، مسار كامل زي `~/Downloads/old/`، مش حساس لحالة الأحرف، "Saving rescans all folders"). أزرار: **Use defaults** — (مساحة) — **Discard** — **Save**. الافتراضيات: `.git`, `node_modules`, `.DS_Store`, `Thumbs.db`, `desktop.ini`, `*.tmp`, `*.temp`, `*.swp`, `*.crdownload`, `*.part`, `~$*`, `.~lock.*`.

### Dialogs
- **Remove folder:** "Remove {path}?" — "Qorvii forgets this folder and what it knows about its N files, such as workspace labels and tags. Nothing on disk is touched. You can add the folder again later." — Cancel / Remove folder (danger). بعدها يرجع Home.
- **Link folder to workspace (FolderWorkspaceDialog):** عنوان "Workspace". قائمة radio: كل workspace نشط (+ المؤرشف لو الفولدر فيه أصلًا، بعلامة "Archived") + "No workspace". شرح ديناميكي: لو None → "Unlinks the folder and clears the workspace from its files." وإلا → "Its files join now, and files that appear there later join too. Subfolders linked elsewhere keep their own workspace." Cancel / Save (disabled لو مفيش تغيير). Toast: "{path} is linked to {ws} · N files changed".
- **Add folder (من الـ sidebar لما يكون في workspaces):** عنوان "Add folder"، المسار، "Link to workspace" radio (No workspace + القائمة)، تلميح لو اخترت workspace، Cancel / **Add** أو **Add & link**.

---

## 11. جدول الملفات (Files view) — أهم مكوّن في التطبيق

بيتستخدم في: صفحة الفولدر، تاب Files بالـ workspace، صفحة Pinned. **بيتحمل 50,000 ملف** (virtualized: بس الصفوف الظاهرة موجودة، والبيانات بتتجاب صفحات 200).

### شريط الفلاتر (chip bar)
- **All N** ثم **chip لكل Category** فيه ملفات، بعدد (Contracts, Finance, Documents, Images, Code, Archives, Media, Other). الضغط مرتين يلغي. لو category فضيت بعد تغيير → يرجع لـ All تلقائيًا.
- **Tag filter:** chip "Tag: {name} ✕" بيظهر لما تضغط على tag في صف.
- **ملاحظة الترتيب الحالي:** "Newest first" / "Oldest first" / "Largest first" / "Smallest first" / "Name, A to Z" / "Name, Z to A" / "Location, A to Z" / "Location, Z to A".
- **"Forget all missing (N)"** (chip أحمر، بيظهر لو في missing) → مودال تأكيد.
- **"Group by folder"** (chip toggle، في تاب الـ workspace بس، بيتحفظ كتفضيل).

### الأعمدة
**Name** (badge الامتداد + الاسم قابل للضغط يفتح "Reveal in Finder / Show in Explorer" + أيقونة 📌 لو مثبّت) · **Location** (mono، المسار النسبي؛ لو الملف missing بيعرض "Missing for N days") · **Tags** (chips قابلة للضغط للفلترة) · **Workspace** (نقطة+اسم أو "—"؛ بتظهر بس لو الصفحة بتعرض أكتر من workspace) · **Modified** ("Today" / "Yesterday" / "Dec 2" / "Feb 3, 2025") · **Size** (محاذاة يمين، "2.4 MB") · **⋯ menu**.
- العناوين Name / Location / Modified / Size قابلة للترتيب (سهم اتجاه). الـ Modified والـ Size أول ضغطة تنازلي.

### سلوك الصف
- **Double-click** = Reveal. **Right-click** أو زرار **⋯** = قائمة الملف (القسم 14).
- **صف Missing/Offline:** باهت، الاسم مش قابل للضغط.
- **صف Loading:** skeleton.
- الصف ارتفاعه 46px.

### وضع "Group by folder"
شجرة قابلة للطي: كل فولدر صف بسهم chevron + أيقونة + الاسم + "N files". جواه subfolders أولًا ثم الملفات المباشرة. كل الفولدرات **مقفولة** في البداية. لو الفولدر فيه missing → زرار "Forget N missing…" جنبه (مودال تأكيد خاص بالفولدر). لو الملفات كتير: "Show more (N left)".

### Pinned cards
شبكة كروت: badge الامتداد + الاسم + سطر ثانوي (اسم الفولدر الأب، أو "Can't be reached" لو الملف مش متاح؛ الكارت بيبقى باهت). الضغط = Reveal. Right-click = قائمة الملف.

---

## 12. السكربتات (Script library + تاب Scripts بالـ workspace)

### صفحة Script library (`/scripts`)
- Header: **"Script library"** — "N scripts from your folders". أزرار: **Refresh** (يقرأ الـ headers تاني، toast: "Read N headers · N scripts") · **+ New command** · **Add script folder** (primary؛ tooltip: "Keep a folder's scripts in place: Organize won't move files in it").
- **Script folders:** شريط chips بتاع الفولدرات المضافة (مسار mono + عدد + ✕ لإزالتها كـ script folder).
- فاضي: "Each .py, .js, .sh and .ps1 file in your folders becomes a script you can run here, as soon as it's indexed. A header like `# @param: HOST` adds a field for it."

### التخطيط (master-detail)
**يسار — قائمة:** كل سكربت: [نقطة خضراء تدور لو شغال] الاسم + chip الـ runtime (Python / Node / Shell / PowerShell…) + سطر ثانوي (اسم الـ workspace بنقطته + "·" + المنصات "Mac, Windows" أو سبب عدم التوفر بتحذير).

**يمين — تفاصيل السكربت:**
1. **الهيدر:** اسم السكربت (h2) + سطر mono: "المكان · runtime · platforms". أزرار: لو Saved command → **Edit** + 🗑 Delete؛ لو ملف → **Open file**. وبعدين **Run** (primary ▶) أو **Stop** (■، أثناء التشغيل).
   - Run disabled لو: السكربت مش متاح على المنصة دي، أو في secrets لسه متحطتش (tooltip: "Set X first").
2. **Banners/تحذيرات:** سبب عدم التوفر، "The header names workspace “X”, which doesn't exist. Create it, or change the header, to use its Env.", و `<details>` قابل للطي: "N header lines were skipped" + القائمة.
3. **Parameters grid:** لكل `@param` خانة input (placeholder = قيمة الـ Env أو الـ default أو "Required"). لكل `@secret` زرار بأيقونة قفل: "From Keychain" / "Not set · Set…" (أحمر لو مش متحط).
4. **ملاحظة:** "Values come from what you type, then the workspace Env, then the script default. Sent as environment variables." / "Secrets stay in the system keychain and are hidden in the output." / "Asks to confirm before running."
5. **Console** (لوحة داكنة دايمًا): 
   - head: نقطة الحالة + "Succeeded · exit 0 · 2.3 s" + وقت.
   - الإخراج mono: سطر الأمر (`$ ...`) بلون مختلف، stderr بالأحمر، "… N earlier lines not shown"، رسائل خطأ. بيعمل auto-scroll إلا لو اليوزر طلع فوق.
   - فاضي: "Output shows here when the script runs." / "No runs yet".
   - **Recent runs:** أزرار صغيرة (آخر 5 + "Latest" لو في تشغيل لايف): "Today 14:02 · exit 0" (الفاشل بلون مختلف).
- **حالات التشغيل:** Running, Succeeded, Failed, Stopped, Timed out, Error, Interrupted.

### Dialogs
- **New / Edit command:** حقول: Name (حد 80، "e.g. Tail API logs") · Command (textarea mono، placeholder `ssh "$HOST" tail -f /var/log/api.log`، تلميح "Runs in your login shell on Mac and in cmd on Windows, in your home folder.") · Workspace (Select، None + القائمة) · Runs on (Checkboxes: Mac / Windows) · Parameters (textarea، سطر لكل واحد `NAME = default`) · Secrets (input، مفصولة بفاصلة) · Checkbox "Ask to confirm before running" — Cancel / Create أو Save.
- **Run confirm:** "Run {name}?" — "This script asks to be confirmed before it runs." — Cancel / Run.
- **Secret:** "Set X" / "Change X". "Saved in the system keychain, not in Qorvii's database. Every script in {ws} that uses X gets it." حقل Value من نوع password (placeholder "New value" لو متحدد قبل كده)، زرار **Remove** (danger، بيظهر لو متحدد) — Cancel / Save. القيمة **مبتتعرضش أبدًا**.
- **Delete command:** "Delete {name}?" — "The saved command is removed. Nothing else changes."

---

## 13. صفحة Pinned (`/pinned`)

Header: **"Pinned"** — "N files you keep at hand". المحتوى: Pinned cards + Files view بفلتر pinned وعمود Workspace. فاضي: "Nothing pinned yet. Choose Pin from a file's ⋯ menu to keep it here."

---

## 14. Organize (الميزة الأساسية للتنظيم)

### الدخول
زرار **Organize** في صفحة فولدر Managed أو صفحة workspace. الشرط: فولدر Managed + online + مش بيفهرس.

### Organize dialog (مودال كبير)
- **Header:** "Organize {path/workspace name}" + سطر: "Managed folder. This is the plan only: nothing has moved yet." (بعد التنفيذ: "Done. Undo puts the whole batch back.") + زرار إغلاق ✕.
- **Template:** input mono (الافتراضي مثلًا `{workspace}/{category}/{year}/{name}`؛ المتغيرات `{workspace}` `{category}` `{year}` `{name}`) — بيعيد حساب الخطة لما تضغط Enter أو تخرج من الخانة. + زرار **Edit rules** (يوديك لصفحة القواعد).
- **4 عدّادات (stat boxes):** "N files move" (مميّز بالـ accent) · "N renames" · "N name conflicts, numbered" (تحذير) · "N left in place, no workspace" (tooltip: "Give these files a workspace, or add a rule, to organize them too").
- **جدول المعاينة:** رأس: [checkbox "Include every change" — يدعم حالة indeterminate] | **Before** | → | **After** | **Note**. كل صف: checkbox + المسار القديم (mono) + سهم + المسار الجديد (mono، **اسم الملف بالبولد**) + ملاحظة ("Move" / "Rename" / "Move + rename" / "Name taken, numbered" بتحذير / + اسم الـ workspace لو بقاعدة). الصف غير المختار باهت. الحد الأقصى المعروض 400 صف ("Showing 400 of N · grouped by workspace"). الصفوف مجمعة حسب workspace.
  - Loading: "Making the plan…". فاضي: "Nothing to move: every file with a workspace is already where the template puts it." Footer: "N changes · grouped by workspace · N left out" أو "N files already in place".
- **Footer:** "No file is deleted or overwritten. Undo puts the whole batch back." — **Cancel** — **"Apply N changes"** (primary؛ "Moving…" أثناء التنفيذ). مينفعش تقفل المودال أثناء التنفيذ.
- **بعد التنفيذ (Result view):** عدّادين: "N files moved" + "N skipped, changed since the plan" (تحذير). لو في skipped: قائمة (المسار + السبب). نص: "Each move is logged. You can also undo this batch later from the folder's History." + **Undo** + **Done**.
- **Undo toast:** "Everything is back where it was" أو "Put back N files; M changed since and stayed".

### صفحة Organize rules (`/rules`)
- Header: **"Organize rules"** — "A rule gives matching files a workspace, a category or both when Organize plans. A file's own workspace always wins; the highest priority rule that matches is used."
- **فورم إضافة قاعدة (صف واحد):** Pattern (mono، placeholder `*invoice*`) | Select Workspace ("Any workspace" + القائمة) | Select Category ("Its own category" + الـ 8) | Priority (رقم) | **Add rule** (disabled لو الـ pattern فاضي أو مفيش workspace ولا category).
- تلميح: "Patterns ignore case: `*` is any text and `?` one character. With a `/`, the pattern matches the path inside the folder, otherwise the file name. Examples: `*invoice*`, `orbit-*.csv`, `Clients/Falcon/*`."
- **القائمة:** كل قاعدة: `pattern` (code) → [workspace بنقطته] [chip الـ category] — "Priority N" (tooltip "Higher runs first") — ✏️ Edit (بيحول الصف لنفس الفورم + Cancel/Save) — 🗑 Delete. فاضي: "No rules yet."

---

## 15. Search palette (⌘K / Ctrl K)

**مودال في النص** بيفتح من أي مكان (الزرار، الاختصار، أو **اختصار عام** من خارج التطبيق: افتراضي `⌘⇧K`/`Ctrl+Shift+K`، قابل للتغيير). بيفتكر آخر بحث (متحدد بالكامل عشان الكتابة تستبدله).

- **Input** كبير بأيقونة بحث + placeholder "Search files, scripts, tasks and notes" + `esc`.
- **صف فلاتر (chips):** Everything · Files · Folders · Scripts · Tasks · [chip بنقطة لون ال workspace الحالي لو أنت جوه workspace — يحصر النتائج فيه] · **"+ Archived"** (dashed، يتحول لـ "Archived included").
- **النتائج مجمعة:** 
  - **Files:** badge الامتداد + الاسم + المسار (mono) + الـ workspace + زرار 📁 صغير "open the folder". باهتة لو missing/offline.
  - **Folders:** أيقونة + الاسم + المسار.
  - **Scripts:** أيقونة كود + الاسم + المكان أو "Saved command" + workspace.
  - **Tasks:** أيقونة الحالة + العنوان (مشطوب لو Done) + "In progress · Today 17:00".
- **حالات:** قبل الكتابة: "Type to search file names, paths, tags, scripts and tasks." · لا نتائج: "Nothing matches “x”." · خطأ بالأحمر · "N more matches in archived workspaces. Turn on Archived to see them."
- **Footer اختصارات:** `↑ ↓` move · `↵` open · `⌥↵` open folder · `⌘↵` show in Finder · `⌘C` copy path.
- **الحدث على النتيجة:** ملف → يفتح بالبرنامج الافتراضي؛ فولدر → يفتحه؛ سكربت → يروح لـ Script library ويحدده؛ تاسك → يروح لـ Tasks ويعمله highlight. Hover يحرّك التحديد. Ctrl+N / Ctrl+P للتنقل كمان.

---

## 16. القوائم (Context menus)

### قائمة الملف (من ⋯ أو right-click على صف/كارت)
**Open** · **Reveal in Finder / Show in Explorer** · **Open terminal in path** · **Copy path** · **Copy name** — فاصل — **Pin / Unpin** · **Workspace…** · **Tags…** — فاصل — **Forget this file…** (للـ missing بس) · **Ignore this file…** · **Ignore folder “{name}”…** (لو الملف جوه subfolder).
- Open/Reveal/Terminal مقفولة لو الملف missing/offline. بتتحرك بالأسهم، Esc تقفل. بتتحط جوه النافذة تلقائيًا.

### مودالات الملف
- **Workspace (AssignDialog):** "For {file}" + radio list (workspaces + No workspace) + checkbox **"The whole folder {path}"** مع تلميح ديناميكي + Cancel / Save.
- **Tags:** "For {file}. Tags live in Qorvii only." — chips قابلة للحذف (✕) (أو "No tags yet") — input "Add a tag and press Enter" مع اقتراحات (datalist) من الـ tags الموجودة + Add — **Done**. كل تغيير بيتحفظ فورًا.
- **Ignore file/folder:** "Ignore this file?" + المسار + "Qorvii stops indexing this file and forgets its workspace, tags and pin. Nothing on disk changes. To undo, remove the line from the ignore list under the folder's Index and mode tab." — Cancel / Ignore.
- **Forget this file:** "Forget this file?" — يشرح إنه يتشال من القائمة مع workspace/tags/pin، وإنه لو ظهر ملف بنفس الاسم يتفهرس كجديد — Cancel / Forget (danger).

### القائمة العامة للنافذة (right-click في أي مكان تاني)
- **على نص مختار/حقل:** Cut · Copy · Paste (للحقول القابلة للتعديل) · **Search “{النص}”** (يفتح الـ palette بالنص) · **Create task** من النص المختار (toast "Task created") · **Copy link** (لو على رابط).
- **على تاسك:** Mark done / Reopen · Due today · Due tomorrow · Clear due date · Snooze alert 10 min · Snooze alert 1 hour (للمفتوح وله due) · Duplicate (يعمل "{title} (copy)") · Delete.
- **على سكربت:** Run · Copy command (للـ saved commands).
- **دايمًا:** Reload.

---

## 17. Settings (`/settings`)

Header: **"Settings"** — "Saved on this computer only." كروت بالترتيب:

1. **Appearance:** صف Mode (segmented: Light / System / Dark) · صف Theme (chip فيه 3 نقط ألوان + اسم الثيم الحالي + زرار **"Choose or edit themes"** → صفحة الثيم).
2. **Deadline alerts:** شرح: "Get a notification when an open task is nearly due. A task with a time alerts once before that time and once when it arrives. A task with only a date alerts once a day. Overdue tasks are included." — Switch **Alerts** — Select **Timed tasks** (5, 10, 15, 30 min، 1, 2, 3, 6 hours، 1 day before) — Select **Date only** ("On the day it's due" / 1…14 days before). الاتنين disabled لو الـ Alerts مقفولة.
3. **Search shortcut:** "Opens Qorvii with search ready from any app. Inside Qorvii, ⌘K always works." — **Shortcut box** (زرار: بيعرض `⌘⇧K` في kbd؛ بالضغط بيدخل وضع "Press the keys…" وبتضغط التركيبة الجديدة، Esc يلغي) — **Use ⌘⇧K** (لو مختلف عن الافتراضي) — **Turn off**. toast: "Search opens with ⌘⇧K" / "Shortcut turned off". لازم تركيبة فيها modifier.
4. **Missing files:** "When a file disappears, Qorvii keeps its workspace, tags and notes for a while in case it comes back, such as an unplugged disk or a sync that hasn't finished." — "Keep for [رقم] days" (1–3650، الافتراضي 30). بيتحفظ عند blur/Enter، toast "Missing files: saved". خطأ: "Use a whole number from 1 to 3650."
5. **Scripts:** "A run that goes on longer than this is stopped, along with anything it started. 0 means no limit." — "Stop after [رقم] minutes" (0–10080).
6. **AI tools:** (القسم 18)
7. **Organize:** "Rules give files a workspace and a category when Organize plans where they go." + زرار **Edit rules**.
8. **Ignore list:** نفس المحرر بتاع صفحة الفولدر.
9. **سطر أسفل:** "Qorvii 1.6.0 · schema N · {db path}".

> تفضيلات الـ Theme / Alerts / Group-by-folder / Notes list بتتحفظ في localStorage، والباقي في الـ database.

### صفحة Theme (`/settings/theme`)
- Header: رابط "← Settings" + **"Theme"** — "Pick a look, or make your own. Changes apply to the whole app as you make them."
- **معرض الثيمات** (4 مجموعات): **Qorvii** (Light, Dark) · **Light themes** · **Dark themes** · **Yours** (+ كارت **"+ New theme"** "Copy of {current}"). كل كارت: صورة مصغرة (خلفية + sidebar + سطرين + نقطة accent) + الاسم + سطر ("In use" / مصدر الثيم / Light / Dark). (radio group؛ الضغط بيفعّل الثيم فورًا).
- **المحرر (عمودين):**
  - **يسار:** **ThemePreview** = نسخة مصغرة من التطبيق (sidebar، تاسكات بأولويات وحالات، إلخ) مرسومة بالثيم، وكل جزء فيها له `data-role`. لما تعمل hover على لون في القائمة → الأجزاء اللي بيلونها بتتعمل outline. وبالعكس: الضغط على جزء في الـ preview بيودّيك للون بتاعه. نص: "Hover a colour to see where it is used. Click a part of the preview to jump to its colour."
  - **يمين (card):**
    - ثيم جاهز: اسم + "A built-in theme can't be changed. Copy it to make it yours." + **"Copy and edit"** (primary).
    - ثيمك: input الاسم (حد 40؛ لو فاضي → "Untitled theme") + segmented Light/Dark + 🗑 Delete (مودال: "Delete “X”? The app goes back to the default light/dark theme.").
    - **قائمة 9 ألوان:** كل صف = دايرة لون (تفتح color picker) + الاسم بالبولد + سطر الشرح + input hex (7 حروف، بيقبل `abc` أو `#aabbcc`، Enter يحفظ، Esc يلغي، أحمر لو مش صح). الأدوار: Accent ("Primary buttons, links, the open page in the sidebar, focus rings") · Background · Sidebar · Text · Secondary text · Borders · Surfaces · Danger · Warning.
    - **Readability (WCAG):** 3 صفوف: "Text on background" (≥4.5)، "Secondary text on background" (≥4.5)، "Accent on background" (≥3) — كل صف بنسبة "12.4 : 1" + "Readable" / "Hard to read" بلون مختلف.

---

## 18. بطاقة AI tools (جوه Settings)

- شرح: "Let Claude Code, Claude Desktop, Cursor or any tool that supports MCP read your notes and tasks, and add notes, diagrams and tasks. It runs on this computer; the tool starts it when it needs it and nothing is uploaded."
- Segmented اختيار الأداة: **Claude Code** / **Claude Desktop, Cursor**. Switch **Read only**.
- **Snippet block** (mono، قابل للتحديد): أمر terminal (`claude mcp add -s user qorvii -- /path/to/qorvii --mcp`) أو JSON config. بيتولد بمسار التطبيق الحقيقي وبيتغير مع الـ Read only (`--read-only`).
- زرار **Copy** (toast "Copied") + تلميح: "Run it in a terminal, then start a new Claude Code session." / "Add it to the tool's MCP settings, then restart the tool."
- ملاحظة أسفل: Read-only: "the tool can look, but can't add or change anything." وإلا: "The tool can add notes, diagrams and tasks, and edit them. It can't delete anything." + "If you move or update Qorvii, copy this again, because it points at this copy of the app."
- الأدوات اللي بيكشفها الـ MCP: list/read/create/update/append notes، create diagram (بيرسم تلقائيًا من nodes/edges)، list/create/update tasks، list workspaces.
- **مهم للـ UX:** لو الـ AI ضاف note/task والتطبيق في الخلفية، القوائم بتتحدث لما ترجع للنافذة (أو لحظيًا لو مفتوحة). مفيش مؤشر "added by AI" حاليًا.

---

## 19. نظام الإشعارات والـ Alerts

- **Deadline alerts:** بتفحص كل دقيقة. بتبعت **OS notification** (بصوت النظام) + بتظهر **toast** داخل التطبيق لو النافذة في الـ focus أو لو الـ OS notification مش متاحة. العنوان: "Task deadline" (تاسك واحد) أو "N tasks near their deadline". النص: "“X” is due in 45 min (5:00 PM)" / "overdue by 2 days" / "due today" / "due tomorrow".
  - تاسك بوقت: تنبيه قبل بالمدة المختارة + تنبيه عند الموعد. تاسك بتاريخ بس: تنبيه مرة في اليوم. المتأخر محسوب. الـ snooze (10 دقايق / ساعة) من الـ right-click.
- **Toast** بيستخدم في: نسخ المسار/الاسم ("Path copied"/"Name copied"/"Copied")، الربط، الحذف، الأخطاء (بلون error)، إلخ.

---

## 20. الاختصارات (Keyboard shortcuts)

| الاختصار | الفعل |
|---|---|
| `⌘K` / `Ctrl K` | فتح/قفل البحث |
| `⌘⇧K` (عام، قابل للتغيير) | يفتح التطبيق على البحث من أي برنامج |
| `⌘[` / `⌘]` | Back / Forward |
| `⌘⇧F` | Full screen للـ Notes |
| `Esc` | قفل أي مودال/قائمة/palette، أو خروج من full screen |
| `↑ ↓` (أو Ctrl+N/P) في البحث | تنقل |
| `↵` / `⌥↵` / `⌘↵` / `⌘C` في البحث | open / open folder / reveal / copy path |
| `⌘S` في Env | حفظ |
| `Enter` في آخر قيمة Env | صف جديد |
| `?` في الـ whiteboard | قائمة اختصارات الـ whiteboard |
| أسهم + Esc + Tab في قائمة الملف | تنقل / قفل |

---

## 21. كل حالات الـ Empty / Loading / Error (للتصميم)

| المكان | Empty | Loading | Error |
|---|---|---|---|
| Sidebar workspaces | "No workspaces yet · Create one" | — | "Couldn't load workspaces" |
| Sidebar folders | "No folders yet · Add one" | spinner على الفولدر | "Couldn't load folders" |
| Home | لكل كارت جملة خاصة | — | — |
| Tasks | "No tasks yet. Add one above." | — | رسالة الخطأ |
| Notes | "No notes yet…" + زرار | — | رسالة الخطأ |
| Note editor | — | "Loading the whiteboard…" | رسالة الخطأ + "Not saved…" |
| Files table | حسب السياق (الأمثلة فوق) | skeleton rows، `aria-busy` | رسالة حمراء |
| Workspace not found | "Workspace not found — It may have been removed. Go to Home" | — | "Couldn't load this workspace" |
| Folder not found | "Folder not found — …" | — | "Couldn't load this folder" |
| Scripts | شرح كامل | — | رسالة |
| Organize plan | "Nothing to move…" | "Making the plan…" | رسالة حمراء |
| Search | "Type to search…" / "Nothing matches…" | — | رسالة حمراء |
| Folder | Offline / Missing files / scan error (القسم 10) | progress bar | — |
| Backend | — | "…" في الـ status line | "Backend unavailable" |

---

## 22. حدود وقيود البيانات (مهمة لتصميم الـ inputs)

- Workspace name: 60 حرف، فريد (case-insensitive، حتى مع المؤرشف).
- Task title: 300 · Note title: 200 · Command name: 80 · Tag: 40 · Theme name: 40.
- Env key: حروف/أرقام/`_`، ميبدأش برقم، فريد.
- Missing retention: 1–3650 يوم (افتراضي 30). Script timeout: 0–10080 دقيقة.
- Priority: 1 Low / 2 Medium (افتراضي) / 3 High.
- Due date `YYYY-MM-DD` + وقت اختياري `HH:MM` (يتعرض 12 ساعة AM/PM).
- Organize preview: أقصى 400 صف معروض. Files table: صفحات 200.

---

## 23. ملاحظات للديزاينر (مشاكل وفرص شفتها في الكود)

> دي ملاحظاتي من القراءة، **مش من تشغيل التطبيق فعليًا بالعين**. اتأكد منها على الـ build الحقيقي.

> **الحالة (19 ديسمبر 2026):** 1 و3 اتحلّوا (تاب Notes شغّال، والملاحظات مربوطة بالـ workspaces وبتظهر في ⌘K). 2 اتشال. 4 اتعمل (multi-select). 5 اتضاف (إضافة مهمة سريعة، وملاحظة جديدة، وفولدر، وبحث من الـ Home). 6 اتعمل (عربي و RTL). 7 اتوحّد: كل الـ dialogs على مكوّن `Modal` ماعدا ⌘K. 8 الـ Folders بقت في نص الـ sidebar مش في الـ footer. 9 القائمة بتتعدّل في Settings بس، وتاب Index بيعرض ملخّص ولينك ليها.

1. **تاب Notes داخل الـ Workspace** لسه placeholder ("Notes arrive in a later milestone"). مساحة تصميم مفتوحة، وهنا هتتربط الـ Notes العامة بالـ workspaces.
2. **نص "(M6)"** في وصف Env هو رقم milestone داخلي ولازم يتشال من الـ copy.
3. **الـ Notes مش مربوطة بـ workspace** حاليًا ولا بالملفات (والبحث ⌘K مبيدورش جوه الـ Notes، بيدور في Files/Folders/Scripts/Tasks بس).
4. **مفيش multi-select ولا bulk actions** للملفات (كل حاجة ملف واحد في المرة، من الـ ⋯).
5. **Home read-only بالكامل** — مفيش quick actions (إضافة task سريعة، إلخ).
6. **اللغة إنجليزي بس وLTR** — لو في خطة لعربي، التصميم محتاج RTL من الأول (الـ sidebar، الجداول، السهم → في Organize، الـ segmented).
7. **تكرار تصميم الـ dialogs:** في 2 pattern (مكوّن `Modal` المشترك، و`<dialog>` مكتوب يدوي في WorkspaceDialog / OrganizeDialog / RemoveDialog / Search). يستاهل توحيد بصري.
8. **الـ sidebar فيها 3 مستويات مجموعات** (Main / Workspaces / Global / Folders) وFolders موجودة في الـ footer مش في الأعلى — ممكن تكون مش مفهومة للمستخدم الجديد؛ فكّر في الـ hierarchy (Workspace vs Folder علاقة مش واضحة بصريًا).
9. **تعدد أماكن لنفس الإعداد:** الـ Ignore list موجودة في Settings **وفي** تاب Index بتاع كل فولدر (نفس القائمة العامة) — ممكن تلخبط.
10. **ألوان الحالة** (late / soon / urgent / done / missing / offline) كلها مشتقة من 9 ألوان الثيم، فأي حالة جديدة لازم تتحسب منهم مش لون ثابت.
11. **الـ accessibility موجودة في الكود** (roles، aria-labels، focus rings، reduced motion، contrast checker في الثيم) — حافظ عليها في التصميم الجديد: خصوصًا focus visible وحجم الـ hit targets للأيقونات الصغيرة (13–16px).
12. **كثافة المعلومات عالية** (جداول 46px، badges صغيرة، نصوص 12–13px) — مناسب لأداة productivity، بس راجع الـ contrast للنصوص الثانوية (muted) خصوصًا في الثيمات الجاهزة.

---

## 24. خريطة الصفحات (سريعة)

```
/                     Home
/tasks                Tasks
/notes                Notes (list + editor، full-screen mode)
/workspaces/:id       Workspace → tabs: files · scripts · notes(placeholder) · env
/folders/:id          Folder    → tabs: files · history · index (status + mode + ignore)
/pinned               Pinned
/scripts              Script library
/rules                Organize rules
/settings             Settings
/settings/theme       Theme gallery + editor
Overlays: Search palette · Organize dialog · Modals · Context menus · Toast
First run: Welcome (يحل محل المحتوى)
```
