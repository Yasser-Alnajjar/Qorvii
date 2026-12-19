# Qorvii بينظّم ملفاتك حسب الشركة، من غير ما ينسخ ولا ملف

تطبيق offline على Mac و Windows. بتدّيله access على فولدرات، فيعمل لها index ويربط كل ملف بـ workspace خاص بشركة. الملفات بتفضل مكانها، والتطبيق بيحفظ عنها معلومات بس. وجواه كمان مكتبة scripts بتشتغل على النظامين، وتاسكات لكل شركة.

وثيقة تصميم Qorvii · الإصدار الأول offline، والويب مؤجّل · القرارات المفتوحة اتقفلت (آخر الصفحة) · الـ scaffold اتعمل في `~/Workspace/Qorvii`

السهم الأخضر هو الوحيد اللي بيعدّل حاجة على الـ disk، وبيشتغل بس في الفولدرات اللي وضعها Managed وبعد موافقتك. كل الأسهم التانية قراءة أو metadata.

[Workspaces](#model) [وضعين الفولدر](#modes) [زرار Organize](#organize) [تتبّع الملفات](#identity) [السكربتات](#scripts) [Data model](#data) [الـ Stack](#stack) [خطة التنفيذ](#mvp) [القرارات المعتمدة](#open)

## كل حاجة بتتجمع حوالين الـ Workspace

كل شركة ليها workspace منفصل. ولما تسيب الشركة، الـ workspace بيتعمل له Archive بدل ما يتمسح.

الـ workspace فيه ملفات الشركة وسكربتاتها وتاسكاتها وملاحظاتها، وكمان متغيرات زي `host` أو `vpn` بتستخدمها السكربتات. أي ملف مش تبع شركة يفضل في الـ Global، وفيه الملفات المثبتة والسكربتات العامة.

البحث (⌘K على الـ Mac و Ctrl+K على الـ Windows) بيدوّر في كل حاجة مرة واحدة: أسماء الملفات والـ tags والسكربتات والتاسكات. والـ archived workspaces بتظهر في البحث بس لو فعّلت الفلتر بتاعها.

**Workspace: Company X** *active* ├── Files & folders *linked by path* ├── Scripts *deploy, db-backup…* ├── Tasks ├── Notes └── Env *HOST, VPN_NAME…* **Workspace: Company Y** *archived* └── … *كله محفوظ زي ما هو* **Global** ├── Pinned files └── Script library

## كل فولدر بتضيفه ليه وضع من اتنين

الوضع الافتراضي إن التطبيق يقرا بس. ولو عايزه يعدّل، بتغيّر الوضع للفولدر ده بنفسك.

### Index only افتراضي

- يعمل scan للفولدر ويراقبه.
- الـ workspaces والـ tags والـ pins بتتحفظ جوه التطبيق بس.
- **مفيش أي تعديل على الـ disk.**
- مناسب لفولدرات الشركة اللي عليها sync، أو أي حاجة مش عايز حد يلمسها.

### Managed

- كل اللي في Index only.
- وكمان زرار **Organize** بينقل الملفات ويغيّر أسماءها **جوه نفس الفولدر**.
- كل عملية بتتسجل وتقدر ترجعها.
- تقدر ترجّع الفولدر لـ Index only في أي وقت.

## زرار Organize بيحسب الخطة ويعرضها عليك قبل ما ينفذ

الخطة بتتعمل كلها في الذاكرة الأول، ومفيش ملف بيتحرك غير بعد ما توافق.

1. **Plan**يحسب المكان الجديد لكل ملف من القالب. مثلًا: 43 نقل، 5 rename، 2 تعارض.
2. **Preview**يعرض before → after، وتقدر تشيل علامة الصح من أي ملف مش عايزه يتحرك.
3. **Apply**ينفذ ويسجل كل عملية في `op_batches`.
4. **Undo**يرجّع الـ batch كله بضغطة، بالعكس.

### القالب

```
{workspace}/{category}/{year}/{name}

# مثال
~/Work/Invoice-March.pdf  →  ~/Work/CompanyX/Finance/2026/Invoice-March.pdf
```

`category` بيتحسب من نوع الملف واسمه: Documents و Images و Code و Archives و Finance و Contracts (لو الاسم فيه contract أو عقد). وكل workspace يقدر يكون له قالب وقواعد خاصة بيه.

### ضمانات ثابتة

**مفيش delete**أقصى حاجة الـ Trash أو الـ Recycle Bin.

**مفيش overwrite**لو الاسم موجود، يضيف رقم: `report (2).pdf`.

**مفيش نقل لـ disk تاني**لأنه copy وبعدين delete، فيترفض.

**skip للملف اللي اتغيّر**لو الـ mtime أو الـ hash اتغيروا بعد الـ Plan.

## التطبيق بيعرف الملف حتى لو نقلته من Finder

لو اعتمدنا على الـ path لوحده، أي نقل يدوي هيضيّع الـ workspace والـ tags اللي على الملف.

كل ملف ليه `file_key`، وده الـ **inode** على الـ Mac أو الـ **File ID** على الـ Windows، وبيفضل ثابت لو الملف اتنقل جوه نفس الـ disk. ومعاه `quick_hash`، وده hash لأول وآخر 64KB مع الحجم. ده بيستخدم backup لو الملف اتنسخ أو جه من sync.

| الحدث | التطبيق يعمل إيه |
| --- | --- |
| Rename أو move جوه الـ root | نفس `file_key`، فيحدّث الـ path بس |
| ملف اتمسح واتعمل تاني | يدوّر بالـ `quick_hash` والحجم، ويقترح يربطه |
| ملف مش لاقيه | يتعلّم `missing`، ومش بيتمسح من الـ index لمدة 30 يوم |
| الـ disk الخارجي مش متوصّل | الـ root كله يبقى offline والـ metadata تفضل زي ما هي |

## السكربتات ملفات عادية، والـ metadata مكتوبة جواها

كده السكربت يفضل يشتغل من غير التطبيق، وتقدر تحطه في git، والتطبيق يقرا الـ header ويعرض له form.

```
# @name: Deploy staging
# @workspace: company-x
# @param: host = staging.company-x.com
# @param: branch = main
# @secret: DEPLOY_TOKEN
# @confirm: true
# @platforms: mac, windows
import os
print(f"Deploying {os.environ['BRANCH']} to {os.environ['HOST']}")
```

### المتغيرات بتتبعت كـ environment variables

مش بنستبدل `{{host}}` جوه النص، لأن ده ممكن يكسر السكربت أو يفتح ثغرة injection. الـ `@param` بيتحول لـ `HOST`، وبتقراه بـ `$HOST` أو `$env:HOST` أو `os.environ`.

القيمة بتيجي بالترتيب ده: اللي كتبته في الـ form، وبعدين الـ Env بتاع الـ workspace، وبعدين الـ default.

الـ `@secret` بيتقرا من Keychain أو Credential Manager عن طريق `keyring` crate، وبيتبعت للسكربت وقت التشغيل بس. مش بيتحفظ في الـ database ولا في الـ history.

### نوع السكربت

| النوع | الامتداد | امتى تستخدمه |
| --- | --- | --- |
| **Python أو Node** الاختيار الأساسي | `.py` `.js` | أي سكربت مشترك بين الـ Mac والـ Windows بنفس الملف |
| Shell | `.sh` | حاجات خاصة بالـ Mac بس، ومش مدعوم على الـ Windows |
| PowerShell | `.ps1` | الـ shell الوحيد على الـ Windows في الإصدار الأول، وPowerShell 7 بيشتغل على الـ Mac كمان |
| نسختين | `deploy.sh` و `deploy.ps1` | نفس الاسم، والتطبيق يختار النسخة اللي تناسب الجهاز |
| Command | من غير ملف | أمر سطر واحد محفوظ في التطبيق |

### التشغيل على كل نظام

| النوع | Mac | Windows |
| --- | --- | --- |
| Shell | `/bin/zsh -l -c` | Git Bash لو Git for Windows متثبّت، وإلا WSL |
| PowerShell | `pwsh -NoProfile -File` | PowerShell 7 (`pwsh`)، ولو مش موجود Windows PowerShell 5.1 (`powershell.exe -NoProfile -ExecutionPolicy Bypass -File`) |
| Python | `python3` | `py -3` وبعده `python` |
| Node | `node` | `node` |

على الـ Mac، التطبيق بيقرا الـ PATH من `zsh -l` مرة واحدة أول ما يفتح. السبب إن الـ apps اللي بتتفتح من الواجهة مش بتاخد الـ PATH بتاعك، فمن غير الخطوة دي `brew` و `node` مش هيتلاقوا. ولو الـ interpreter مش موجود، التطبيق يقولك بالظبط إيه اللي ناقص بدل ما يفشل وخلاص.

واجهة التشغيل فيها output بيظهر live (stdout و stderr منفصلين)، وexit code، وزرار Stop، وtimeout، و`@confirm` بيسألك قبل التشغيل. وكل تشغيلة بتتسجل في `script_runs`، والـ output بيتحفظ في ملف log في مجلد التطبيق.

## الـ Data model: قاعدة SQLite واحدة

بتتحفظ في مجلد بيانات التطبيق على كل نظام، وحجمها بيفضل كام MB حتى مع عشرات الآلاف من الملفات.

| الجدول | الأعمدة الأساسية | الغرض |
| --- | --- | --- |
| `roots` | `id, path, mode, volume_id, online` | الفولدرات اللي اديت لها access، ووضع كل واحد |
| `files` | `id, root_id, rel_path, name, ext, size, mtime, file_key, quick_hash, workspace_id, missing_since` | الـ index نفسه |
| `files_fts` | `name, rel_path, tags, notes` | بحث FTS5 |
| `workspaces` | `id, name, color, status, env_json, organize_template` | شركة لكل workspace، و status فيه active أو archived |
| `tags`، `file_tags` | `id, name` · `file_id, tag_id` | Tags حرة |
| `pins` | `id, file_id?, script_id?, sort` | اللي بتستخدمه باستمرار |
| `scripts` | `id, file_id?, name, runtime, command?, platforms_json, params_json, secrets_json, workspace_id, confirm` | من الـ header، أو أمر في `command` من غير ملف. `platforms_json` بييجي من `@platforms`، والـ secrets بتتحفظ بأساميها بس. |
| `script_runs` | `id, script_id, started, ended, exit_code, log_path` | سجل التشغيل |
| `tasks` | `id, workspace_id, title, status, priority, due, notes, sort` | تاسكات لكل شركة. `status` فيه todo أو in_progress أو done، و`priority` رقم قيمته الافتراضية 0 ومستوياته لسه ما اتحددتش، و`sort` هو الترتيب جوه كل status. كده الـ Kanban بعدين هيبقى view جديد على نفس الجدول من غير ما الجدول يتغيّر. |
| `rules` | `id, pattern, workspace_id, category, priority` | اقتراح الـ workspace والـ category |
| `op_batches` | `id, root_id, created, status` | كل ضغطة Apply، و status فيه applied أو undone |
| `operations` | `id, batch_id, kind, from_path, to_path, file_key, status` | كل نقل أو rename أو trash، عشان الـ Undo |

## Tauri و Rust و React و SQLite

نفس الكود بيطلع Mac و Windows، والـ UI يتنقل للويب بعدين زي ما هو.

| الجزء | الاختيار |
| --- | --- |
| Desktop shell | **Tauri 2**، والـ app حوالي 10MB مقابل 150MB في Electron |
| Core | **Rust**: `walkdir` و `notify` و `rusqlite` و `keyring` و `trash` |
| UI | **React + Vite + TypeScript** |
| Database | **SQLite + FTS5** مع migrations |
| بعدين | Web عن طريق sync للـ metadata بس |

qorvii/ ├── src-tauri/src/ │ ├── **indexer/** *scan, watcher, file identity* │ ├── **organizer/** *plan, apply, undo* │ ├── **scripts/** *header parser, runner mac/win* │ ├── **db/** *SQLite, migrations* │ └── commands.rs *Tauri commands للـ UI* └── src/ ├── workspaces/ ├── files/ ├── scripts/ ├── tasks/ └── search/ *⌘K palette*

## خطة التنفيذ على 3 مراحل

كل مرحلة بتطلع تطبيق تقدر تستخدمه فعلًا قبل المرحلة اللي بعدها.

### 1 · الأساس

1. Scaffold لـ Tauri و SQLite اتعمل
2. إضافة roots، و scan، و watcher
3. Workspaces مع Archive
4. ربط الملفات والفولدرات بـ workspace، و tags، و pins
5. بحث ⌘K

### 2 · السكربتات والتاسكات

1. Header parser
2. Runner على Mac و Windows مع live output
3. Params و Env و secrets في الـ Keychain
4. Tasks في List View، بحالات Todo و In Progress و Done، وأولوية، و Due date

### 3 · التنظيم

1. Rules لاقتراح الـ workspace
2. وضع Managed
3. Plan، و Preview، و Apply، و Undo
4. Global shortcut يفتح البحث من أي مكان

بعد الـ MVP: الـ Kanban view للتاسكات، والـ Reminders. (الاتنين اتعملوا.)

## القرارات المعتمدة

- **اسم التطبيق:** Qorvii.
- **Shell scripts على الـ Windows:** الأساسي PowerShell 7، ولو مش موجود Windows PowerShell 5.1. ملفات `.sh` بتشتغل بـ Git Bash لو Git for Windows متثبّت، وإلا في WSL.
- **السكربتات المشتركة بين الـ Mac والـ Windows:** Python و Node.js هما الاختيار الأساسي.
- **واجهة التاسكات:** List View بسيطة، بحالات Todo و In Progress و Done، وأولوية، و Due date.
- **Kanban:** موجود كـ view تاني في صفحة المهام، على نفس جدول `tasks` من غير ما هيكل قاعدة البيانات يتغيّر.
- **Reminders:** مؤجّلة لبعد الـ MVP.