/* global $, h, icon, toast, rankBadge, herdReading */
'use strict';

// «حسابي»: log in, see your question banks, paste a new one, share one with
// everyone, connect Claude or ChatGPT so they can add banks for you, and keep
// the groups you play with («👥 شللي»).
(() => {
const app = $('#app');
const params = new URLSearchParams(location.search);
// Where to go after logging in (the AI's consent page, or the host page); same-site paths only.
const next = /^\/(?!\/)/.test(params.get('next') ?? '') ? params.get('next') : null;
let me = null;
let persistent = true;
let data = null; // { banks, games, limits }
let groupsData = null; // { groups, games, limits }
const open = new Set(); // banks shown in full

const NEEDS = {
  seen: 'يحتاج سؤالين على الأقل من كل قيمة (200 و400 و600)',
  letters: 'يحتاج سؤال واحد على الأقل',
  herd: 'يحتاج 3 أسئلة على الأقل',
  outsider: 'يحتاج 4 كلمات على الأقل',
  time: 'يحتاج 15 بطاقة على الأقل',
  auction: 'يحتاج 3 تحدّيات على الأقل',
  fazaa: 'يحتاج 9 أزرار على الأقل',
  dallal: 'يحتاج طقم واحد على الأقل',
};

async function api(path, body) {
  const res = await fetch(`/api/account${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? 'صار خطأ');
  return out;
}

async function copy(text, done = 'انتسخ') {
  try {
    await navigator.clipboard.writeText(text);
    toast(done, 'ok');
  } catch {
    prompt('انسخ من هنا:', text);
  }
}

function nav() {
  return h('nav', { class: 'landing-nav' },
    h('a', { href: '/' }, '→ الصفحة الرئيسية'),
    h('a', { href: '/market' }, icon('library'), ' متجر البنوك'),
    h('a', { href: '/add' }, icon('pen-line'), ' أضف أسئلة للكل'),
    h('a', { href: '/privacy' }, icon('shield'), ' سياسة الخصوصية'));
}

/* ---------- Log in / sign up ---------- */

function renderAuth(mode = 'login', error = '') {
  const username = h('input', { id: 'username', autocomplete: 'username', maxlength: 20, placeholder: 'مثل: abu_fahad' });
  const password = h('input', { id: 'password', type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', placeholder: '8 أحرف على الأقل' });
  app.replaceChildren(nav(), h('form', {
    class: 'card join-form account-auth',
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        await api(mode === 'login' ? '/login' : '/signup', { username: username.value, password: password.value });
        if (next) {
          location.href = next;
          return;
        }
        await start();
      } catch (err) {
        renderAuth(mode, err.message);
      }
    },
  },
    h('h1', { class: 'center' }, mode === 'login' ? [icon('user'), ' تسجيل الدخول'] : [icon('user'), ' حساب جديد']),
    h('div', { class: 'review-tabs' },
      h('button', { type: 'button', class: `btn small${mode === 'login' ? ' primary' : ''}`, onclick: () => renderAuth('login') }, 'دخول'),
      h('button', { type: 'button', class: `btn small${mode === 'signup' ? ' primary' : ''}`, onclick: () => renderAuth('signup') }, 'حساب جديد')),
    error ? h('p', { class: 'banner bad' }, error) : null,
    h('label', { class: 'field' }, h('span', {}, 'اسم المستخدم'), username),
    h('label', { class: 'field' }, h('span', {}, 'كلمة السر'), password),
    h('button', { class: 'btn primary big', type: 'submit' }, mode === 'login' ? 'ادخل' : 'سوّ الحساب'),
    h('p', { class: 'hint center' }, 'بحسابك تحفظ بنوك أسئلة خاصة فيك، وتربط Claude أو ChatGPT عشان يضيفون لك أسئلة.'),
  ));
  username.focus();
}

/* ---------- The account ---------- */

function connectSection() {
  const url = `${location.origin}/mcp`;
  const example = 'سوّ لي بنك «سين جيم» ذكي عن محمد بوجبارة (4 أسئلة لكل قيمة 200 و400 و600) فيه مقاطع صوتية من قصايده عبر يوتيوب وأسئلة ذكية بدون أسئلة مملة، وأضفه لحسابي في ألعاب الشلة.';
  return h('section', { class: 'card contrib-card' },
    h('h2', {}, icon('bot'), ' اربط الذكاء الاصطناعي'),
    h('p', { class: 'muted' }, 'اربط Claude أو ChatGPT بحسابك، واطلب منه بنك أسئلة (نصي، بالصور، أو بمقاطع صوتية يوتيوب)، ويضيفه لك على طول.'),
    h('div', { class: 'mcp-url' }, h('code', {}, url), h('button', { type: 'button', class: 'btn small', onclick: () => copy(url) }, 'نسخ')),
    h('details', { class: 'rules' }, h('summary', {}, 'في Claude'),
      h('ol', { class: 'rules-list' },
        h('li', {}, 'افتح الإعدادات ← Connectors ← Add custom connector.'),
        h('li', {}, 'الصق الرابط فوق، وسمّه «ألعاب الشلة».'),
        h('li', {}, 'اضغط Connect، وبتطلع لك صفحة موقعنا: اكتب اسم المستخدم وكلمة السر واضغط «اسمح».'),
        h('li', {}, 'بعدها اطلب منه على طول: البنوك تنحفظ في الحساب اللي ربطت فيه بدون تسجيل دخول ثاني. لو أحد غيرك يستخدم نفس الربط، يطلب من Claude «اربط حسابي» ويدخل بحسابه.'))),
    h('details', { class: 'rules' }, h('summary', {}, 'في ChatGPT'),
      h('ol', { class: 'rules-list' },
        h('li', {}, 'افتح الإعدادات ← «المكونات الإضافية» (Plugins، واسمها في النسخ القديمة Apps & Connectors)، وشغّل Developer mode من الإعدادات المتقدمة.'),
        h('li', {}, 'لو ما ظهرت له أداة جديدة: الإعدادات ← «المكونات الإضافية» ← «ألعاب الشلة» ← «تحديث الأدوات»، وافتح محادثة جديدة.'),
        h('li', {}, 'اضغط Create، والصق الرابط فوق، واختر OAuth.'),
        h('li', {}, 'بتطلع لك صفحة موقعنا: اكتب اسم المستخدم وكلمة السر واضغط «اسمح».'),
        h('li', {}, 'بعدها اطلب منه على طول: البنوك تنحفظ في الحساب اللي ربطت فيه بدون تسجيل دخول ثاني.'),
        h('li', {}, 'مهم: في كل محادثة جديدة اضغط «+» ← «المزيد» وفعّل «ألعاب الشلة» قبل ما تطلب منه، وإلا بيقول لك إن الأدوات مو متاحة.'))),
    h('p', { class: 'hint' }, 'الميزة هذي تعتمد على اشتراكك في Claude أو ChatGPT. لو قال إنه ما يقدر يحفظ: شيّك إن التطبيق موجود في «', icon('plug'), ' الأجهزة المربوطة» تحت (لو مو موجود اربطه من جديد)، أو انسخ اللي كتبه والصقه في «بنك جديد بالصق»، والأرقام والعناوين تنشال لحالها.'),
    h('div', { class: 'mcp-url' }, h('span', {}, `مثال: «${example}»`), h('button', { type: 'button', class: 'btn small', onclick: () => copy(example) }, 'نسخ')),
  );
}

async function share(bank) {
  let subcategory = null;
  if (bank.game === 'herd') {
    const spec = await (await fetch('/api/contrib/spec')).json();
    const options = spec.games.find((g) => g.id === 'herd').fields.find((f) => f.key === 'subcategory').options;
    const choice = prompt(`أي قسم تروح له الأسئلة؟ اكتب رقمه:\n${options.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}`);
    subcategory = options[Number(choice) - 1]?.value;
    if (!subcategory) return;
  }
  try {
    const out = await api(`/banks/${bank.id}/share`, { subcategory });
    toast(`وصلت ${out.added} لصفحة المراجعة${out.errors.length ? ` (${out.errors.length} موجودة أو ناقصة)` : ''}${out.skipped ? ` · ${out.skipped} بوسائط ما تنرسل` : ''}`, 'ok');
  } catch (err) {
    toast(err.message);
  }
}

function itemText(game, item) {
  switch (game) {
    case 'seen': return `${item.value} · ${item.q} ← ${item.a}`;
    case 'letters': return `${item.letter} · ${item.q} ← ${item.a}`;
    case 'herd': return `${item.mode === 'same' ? 'مع القطيع' : 'عكس القطيع'}: ${item.q}`;
    case 'outsider': return item.word;
    case 'auction': return item.prompt;
    case 'fazaa': return `${item.button} ← ${item.call}`;
    case 'dallal': return item.things.join(' · ');
    default: return item.type === 'image' ? `← ${item.answer}` : `${item.face} ← ${item.answer}`;
  }
}

function itemAudioPreview(bankId, item) {
  if (!item.yt && !item.audio) return null;
  const spec = item.yt
    ? { type: 'youtube', id: item.yt, start: item.start ?? 0, duration: item.duration ?? 18 }
    : { type: 'file', src: item.audio, start: item.start ?? 0, duration: item.duration ?? 18 };
  const startIn = h('input', { type: 'number', min: 0, max: 7200, value: String(spec.start), class: 'bank-timing-in', 'aria-label': 'بداية المقطع بالثواني' });
  const durIn = h('input', { type: 'number', min: 5, max: 60, value: String(spec.duration), class: 'bank-timing-in', 'aria-label': 'مدة المقطع بالثواني' });
  const previewWrap = h('div', { class: 'bank-audio-preview' },
    typeof BlindAudio !== 'undefined' ? BlindAudio.card(spec, { compact: true, registerActive: false }) : null);
  return h('div', { class: 'bank-audio-box' },
    previewWrap,
    h('div', { class: 'bank-timing-row' },
      h('label', {}, 'البداية (ث) ', startIn),
      h('label', {}, 'المدة (ث) ', durIn),
      h('button', {
        type: 'button',
        class: 'btn small',
        onclick: async () => {
          try {
            const out = await api(`/banks/${bankId}/items/${item.id}/timing`, {
              start: Number(startIn.value),
              duration: Number(durIn.value),
            });
            spec.start = out.item.start;
            spec.duration = out.item.duration;
            previewWrap.replaceChildren(typeof BlindAudio !== 'undefined' ? BlindAudio.card({ ...spec }, { compact: true, registerActive: false }) : null);
            toast('تم حفظ توقيت المقطع', 'ok');
          } catch (err) {
            toast(err.message);
          }
        },
      }, icon('save'), ' حفظ التوقيت')),
  );
}

function seenAudioAdder(bank) {
  const valSel = h('select', {}, [200, 400, 600].map((v) => h('option', { value: String(v) }, `${v} نقطة`)));
  const qIn = h('input', { maxlength: 200, value: 'اسمع المقطع وتوقع اسم القصيدة؟', placeholder: 'اسمع المقطع وتوقع اسمه؟' });
  const aIn = h('input', { maxlength: 80, placeholder: 'الجواب الصحيح' });
  const ytIn = h('input', { dir: 'ltr', placeholder: 'https://youtu.be/... أو رابط MP3 مباشر' });
  const fileIn = h('input', { type: 'file', accept: 'audio/*' });
  const startIn = h('input', { type: 'number', min: 0, max: 7200, value: '35' });
  const durIn = h('input', { type: 'number', min: 5, max: 60, value: '18' });
  const readFileBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصوت'));
    reader.readAsDataURL(file);
  });
  return h('details', { class: 'rules bank-audio-adder' },
    h('summary', {}, icon('music'), ' أضف سؤال صوتي (يوتيوب أو MP3)'),
    h('div', { class: 'contrib-fields' },
      h('label', { class: 'field' }, h('span', {}, 'القيمة'), valSel),
      h('label', { class: 'field' }, h('span', {}, 'الجواب'), aIn),
      h('label', { class: 'field wide' }, h('span', {}, 'السؤال'), qIn),
      h('label', { class: 'field wide' }, h('span', {}, 'رابط يوتيوب أو صوت مباشر'), ytIn),
      h('label', { class: 'field wide' }, h('span', {}, 'أو ارفع ملف صوت قصير (MP3 / M4A، حد 3 ميجا)'), fileIn),
      h('label', { class: 'field' }, h('span', {}, 'بداية المقطع (ثانية)'), startIn),
      h('label', { class: 'field' }, h('span', {}, 'مدة التشغيل (ثانية)'), durIn)),
    h('button', {
      type: 'button',
      class: 'btn small primary',
      onclick: async () => {
        try {
          const item = {
            value: Number(valSel.value),
            q: qIn.value.trim(),
            a: aIn.value.trim(),
            audio_start: Number(startIn.value) || 0,
            audio_duration: Number(durIn.value) || 18,
          };
          const file = fileIn.files?.[0];
          const link = ytIn.value.trim();
          if (file) {
            if (file.size > 3 * 1024 * 1024) { toast('ملف الصوت كبير، بالكثير 3 ميجا'); return; }
            item.audio_base64 = await readFileBase64(file);
          } else if (/youtube\.com|youtu\.be/i.test(link)) {
            item.youtube_url = link;
          } else if (link) {
            item.audio_url = link;
          } else {
            toast('حط رابط يوتيوب أو ارفع ملف صوت');
            return;
          }
          const out = await api(`/banks/${bank.id}/items`, { items: [item] });
          if (out.errors?.length) toast(out.errors[0].error);
          else { toast('انضاف السؤال الصوتي!', 'ok'); await refresh(); }
        } catch (err) {
          toast(err.message);
        }
      },
    }, icon('plus'), ' أضف السؤال الصوتي'),
  );
}

async function bankDetails(bank, box) {
  const { bank: full } = await api(`/banks/${bank.id}`);
  const text = h('textarea', { rows: 3, placeholder: data.games.find((g) => g.id === bank.game).paste });
  box.replaceChildren(
    h('ol', { class: 'contrib-queue bank-items' }, full.items.map((item) => h('li', {},
      item.img ? h('img', { class: 'bank-thumb', src: item.img, alt: '', loading: 'lazy' }) : null,
      h('div', { class: 'bank-item-body' },
        item.narration ? herdReading({ text: item.narration, source: item.source }) : null,
        h('span', {}, itemText(bank.game, item)),
        itemAudioPreview(bank.id, item)),
      h('button', {
        type: 'button',
        class: 'x',
        'aria-label': 'احذف',
        onclick: async () => {
          await api(`/banks/${bank.id}/remove`, { ids: [item.id] });
          await refresh();
        },
      }, '×')))),
    bank.game === 'seen' ? seenAudioAdder(bank) : null,
    h('label', { class: 'field' }, h('span', {}, 'أضف بالصق'), text),
    h('button', {
      type: 'button',
      class: 'btn small',
      onclick: async () => {
        try {
          const out = await api(`/banks/${bank.id}/items`, { text: text.value });
          toast(`انضاف ${out.added}${out.errors.length ? ` · ${out.errors.length} ما انضاف` : ''}`, 'ok');
          await refresh();
        } catch (err) {
          toast(err.message);
        }
      },
    }, icon('plus'), ' أضف'),
  );
}

function publicationControls(bank) {
  const categories = data.categories ?? ['عام'];
  const custom = h('input', { type: 'text', maxlength: 40, placeholder: 'اسم التصنيف الجديد', hidden: true });
  const select = h('select', { 'aria-label': 'تصنيف البنك', onchange: () => {
    custom.hidden = select.value !== '';
    if (!custom.hidden) custom.focus();
  } }, categories.map((name) => h('option', { value: name, selected: name === bank.category }, name)),
  h('option', { value: '' }, '+ تصنيف جديد'));
  const change = async (event, published) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api(`/banks/${bank.id}/publication`, {
        published, ...(published ? { category: select.value || custom.value.trim() } : {}),
      });
      toast(published ? 'انحفظ البنك في تصنيف المتجر' : 'سحبت البنك من المتجر', 'ok');
      await refresh();
    } catch (err) { button.disabled = false; toast(err.message); }
  };
  return h('details', { class: 'rules' },
    h('summary', {}, bank.published ? `منشور في «${bank.category}»` : 'انشر مجانًا في المتجر'),
    h('label', { class: 'field' }, h('span', {}, 'تصنيف البنك'), select),
    custom,
    h('button', { type: 'button', class: 'btn small primary', disabled: !bank.playable,
      onclick: (event) => change(event, true) }, bank.published ? 'احفظ التصنيف' : 'انشر البنك'),
    bank.published ? h('button', { type: 'button', class: 'btn small', onclick: (event) => change(event, false) }, 'اسحب من المتجر') : null);
}

function bankRow(bank) {
  const game = data.games.find((g) => g.id === bank.game);
  const details = h('div', { class: 'bank-details' });
  if (open.has(bank.id)) bankDetails(bank, details);
  return h('li', { class: 'card bank-row', 'data-bank': bank.id },
    h('div', { class: 'bank-head' },
      h('b', {}, `${bank.name}`),
      h('span', { class: 'muted' }, ` · ${bank.count} ${game.unit}${bank.images ? ` · ${bank.images} صورة` : ''}${bank.audio ? ` · ${bank.audio} صوت` : ''}`),
      h('span', { class: `bank-state ${bank.playable ? 'good' : ''}` }, bank.playable ? [icon('circle-check'), ' جاهز للعب'] : [icon('hourglass'), ` ${NEEDS[bank.game]}`])),
    h('div', { class: 'review-actions' },
      h('button', { type: 'button', class: 'btn small', onclick: () => { if (open.has(bank.id)) open.delete(bank.id); else open.add(bank.id); render(); } },
        open.has(bank.id) ? 'إخفاء' : 'عرض'),
      publicationControls(bank),
      !['time', 'auction', 'fazaa', 'dallal'].includes(bank.game) ? h('button', { type: 'button', class: 'btn small', onclick: () => share(bank) }, icon('send'), ' أرسله للكل') : null,
      h('button', {
        type: 'button',
        class: 'btn small',
        'aria-label': `غيّر اسم «${bank.name}»`,
        onclick: async () => {
          const name = prompt('اسم يوضح وش في البنك؟', bank.name)?.trim();
          if (!name || name === bank.name) return;
          try {
            await api(`/banks/${bank.id}/rename`, { name });
            toast('تغيّر الاسم', 'ok');
            await refresh();
          } catch (err) { toast(err.message); }
        },
      }, icon('pencil'), ' الاسم'),
      h('button', {
        type: 'button',
        class: 'btn small danger',
        'aria-label': `احذف «${bank.name}»`,
        title: 'احذف',
        onclick: async () => {
          if (!confirm(`تحذف «${bank.name}»؟`)) return;
          await api(`/banks/${bank.id}/delete`, {});
          await refresh();
        },
      }, icon('trash-2'))),
    details,
  );
}

function newBankForm() {
  const game = h('select', { id: 'new-game', onchange: () => { text.placeholder = data.games.find((g) => g.id === game.value).paste; } },
    data.games.map((g) => h('option', { value: g.id }, g.name)));
  const name = h('input', { id: 'new-name', maxlength: 30, placeholder: 'مثل: سوالف الشلة' });
  const text = h('textarea', { id: 'new-text', rows: 6, placeholder: data.games[0].paste });
  return h('section', { class: 'card contrib-card' },
    h('h2', {}, icon('plus'), ' بنك جديد بالصق'),
    h('p', { class: 'hint' }, 'اضغط «انسخ التعليمات» والصقها في أي شات ذكاء اصطناعي، وبعدين الصق اللي يكتبه هنا.'),
    h('div', { class: 'contrib-fields' },
      h('label', { class: 'field' }, h('span', {}, 'اللعبة'), game),
      h('label', { class: 'field' }, h('span', {}, 'اسم البنك'), name),
      h('label', { class: 'field wide' }, h('span', {}, 'الأسئلة'), text)),
    h('div', { class: 'review-actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => copy(data.games.find((g) => g.id === game.value).prompt, 'انتسخت التعليمات') }, icon('clipboard-copy'), ' انسخ التعليمات'),
      h('button', {
        type: 'button',
        class: 'btn primary',
        onclick: async () => {
          try {
            const out = await api('/banks', { game: game.value, name: name.value, text: text.value });
            toast(`انحفظ «${out.bank.name}»: ${out.added}${out.errors.length ? ` · ${out.errors.length} ما انضاف` : ''}`, 'ok');
            open.add(out.bank.id);
            await refresh();
          } catch (err) {
            toast(err.message);
          }
        },
      }, icon('save'), ' احفظ البنك')),
  );
}

async function connectionsSection() {
  const [{ connections }, { links }] = await Promise.all([api('/connections'), api('/links')]);
  return h('section', { class: 'card contrib-card' },
    h('h2', {}, icon('plug'), ' الأجهزة المربوطة'),
    connections.length
      ? h('ul', { class: 'contrib-queue' }, connections.map((c) => h('li', {},
        h('span', {}, `${c.name} · من ${new Date(c.since).toLocaleDateString('ar-SA-u-nu-latn')}`),
        h('button', {
          type: 'button',
          class: 'btn small',
          onclick: async () => {
            await api(`/connections/${encodeURIComponent(c.clientId)}/revoke`, {});
            toast('انلغى الربط', 'ok');
            await refresh();
          },
        }, 'إلغاء الربط'))))
      : links.length ? null : h('p', { class: 'hint' }, 'ما فيه شي مربوط.'),
    links.length ? h('div', { class: 'mcp-url' },
      h('span', {}, `محادثات مربوطة بحسابك: ${links.length}`),
      h('button', {
        type: 'button',
        class: 'btn small',
        onclick: async () => {
          await api('/links/revoke', {});
          toast('انلغى ربط المحادثات', 'ok');
          await refresh();
        },
      }, 'إلغاء ربط كل المحادثات')) : null,
  );
}

function passwordSection() {
  const current = h('input', { type: 'password', autocomplete: 'current-password' });
  const fresh = h('input', { type: 'password', autocomplete: 'new-password' });
  return h('details', { class: 'card contrib-card' }, h('summary', {}, icon('key-round'), ' غيّر كلمة السر'),
    h('label', { class: 'field' }, h('span', {}, 'الحالية'), current),
    h('label', { class: 'field' }, h('span', {}, 'الجديدة'), fresh),
    h('button', {
      type: 'button',
      class: 'btn small',
      onclick: async () => {
        try {
          await api('/password', { current: current.value, next: fresh.value });
          toast('تغيّرت', 'ok');
        } catch (err) {
          toast(err.message);
        }
      },
    }, 'غيّر'));
}

function deleteAccountSection() {
  const pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'أكّد كلمة السر' });
  return h('details', { class: 'card contrib-card' }, h('summary', {}, icon('trash-2'), ' حذف الحساب'),
    h('p', { class: 'hint' }, 'حذف الحساب نهائي ولا يمكن التراجع عنه، ويمسح كل بنوكك وصورك وشللك وجلساتك فوراً.'),
    h('label', { class: 'field' }, h('span', {}, 'كلمة السر'), pw),
    h('button', {
      type: 'button',
      class: 'btn small danger',
      onclick: async () => {
        if (!pw.value) {
          toast('اكتب كلمة السر أول');
          return;
        }
        if (!confirm('متأكد تحذف حسابك وكل بياناتك نهائياً؟')) return;
        try {
          await api('/delete', { password: pw.value });
          me = null;
          toast('انحذف حسابك وكل بياناتك', 'ok');
          renderAuth();
        } catch (err) {
          toast(err.message);
        }
      },
    }, icon('trash-2'), ' احذف حسابي نهائياً'));
}

/* ---------- «👥 شللي» ---------- */

const questionsText = (n) => (n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالين' : n <= 10 ? `${n} أسئلة` : `${n} سؤال`);

function ago(iso) {
  const days = Math.floor((Date.now() - new Date(iso)) / 86400000);
  if (days <= 0) return 'اليوم';
  if (days === 1) return 'أمس';
  return days <= 10 ? `قبل ${days} أيام` : `قبل ${days} يوم`;
}

const openRankings = new Set(); // groups whose whole ranking is showing

function groupRow(group) {
  const games = Object.entries(group.games).map(([id, n]) => {
    const game = groupsData.games.find((g) => g.id === id);
    return game ? h('span', { class: 'category-chip' }, `${game.name} · ${n}`) : null;
  });
  const call = async (path, body, confirmText) => {
    if (confirmText && !confirm(confirmText)) return;
    try {
      await api(path, body);
      await refresh();
    } catch (err) {
      toast(err.message);
    }
  };
  const button = (label, onclick, cls = 'btn small') => h('button', { type: 'button', class: cls, onclick }, label);
  const all = openRankings.has(group.id);
  const ranking = all ? group.ranking : group.ranking.slice(0, 10);
  const member = h('input', { maxlength: 20, placeholder: 'اسم المستخدم حق العضو', 'aria-label': 'اسم المستخدم' });
  const addMember = () => call(`/groups/${group.id}/members`, { username: member.value.trim() });
  member.addEventListener('keydown', (e) => { if (e.key === 'Enter') addMember(); });
  return h('li', { class: 'card group-card', 'data-group': group.id },
    h('div', { class: 'bank-head' },
      h('b', {}, icon('users'), ` ${group.name}`),
      h('span', { class: 'muted' }, `${group.mine ? '' : ` · لـ${group.ownerName}`} · ${group.total ? `لعبتوا ${questionsText(group.total)}` : 'لسا ما لعبتوا معها'}${group.playedAt ? ` · آخر مرة ${ago(group.playedAt)}` : ''}`)),
    group.total ? h('div', { class: 'group-games' }, games) : null,
    h('h3', {}, icon('trophy'), ' الترتيب'),
    group.ranking.length
      ? h('ol', { class: 'standings group-ranking' }, ranking.map((r) => h('li', {},
        h('span', { class: 'rank' }, rankBadge(r.rank)),
        h('span', { class: 'name' }, r.name),
        h('span', { class: 'night-wins', title: 'عدد مرات الفوز' }, icon('medal'), ` ${r.wins} · `, icon('gamepad-2'), ` ${r.games}`),
        h('span', { class: 'score' }, r.points),
        group.mine ? h('button', {
          type: 'button',
          class: 'link-btn small',
          title: 'شيل الاسم من الترتيب',
          onclick: () => call(`/groups/${group.id}/scores/remove`, { name: r.name }, `تشيل «${r.name}» من ترتيب «${group.name}»؟`),
        }, '✕') : null)))
      : h('p', { class: 'hint' }, 'الترتيب يبدأ مع أول لعبة تخلص وأنتم مختارين الشلة.'),
    group.ranking.length > 10
      ? button(all ? 'أول 10 بس' : `الكل (${group.ranking.length})`, () => { if (all) openRankings.delete(group.id); else openRankings.add(group.id); render(); }, 'link-btn small')
      : null,
    h('div', { class: 'group-members' },
      h('small', { class: 'muted' }, 'الأعضاء:'),
      h('span', { class: 'category-chip' }, icon('crown'), ` ${group.mine ? me.username : group.ownerName}`),
      group.members.map((m) => h('span', { class: 'category-chip' }, m.username,
        group.mine ? h('button', {
          type: 'button',
          class: 'link-btn small',
          'aria-label': `شيل ${m.username}`,
          onclick: () => call(`/groups/${group.id}/members/${m.accountId}/remove`, {}, `تشيل ${m.username} من الشلة؟`),
        }, ' ✕') : null))),
    group.mine
      ? h('div', { class: 'group-add' }, member, button([icon('plus'), ' أضف عضو'], addMember))
      : null,
    group.mine ? h('p', { class: 'hint' }, 'كل عضو يسوي حساب في الموقع، وتضيفه باسم المستخدم. بعدها يقدر يفتح غرفة بالشلة من جهازه، والأسئلة ما تتكرر والترتيب يكمل.') : null,
    h('div', { class: 'group-actions' }, group.mine ? [
      button([icon('pencil'), ' الاسم'], () => {
        const name = prompt('الاسم الجديد؟', group.name);
        if (name?.trim() && name.trim() !== group.name) call(`/groups/${group.id}/rename`, { name: name.trim() });
      }),
      group.total ? button([icon('refresh-cw'), ' صفّر الأسئلة'], () => call(`/groups/${group.id}/reset`, {}, `تصفّر أسئلة «${group.name}»؟ بعدها ممكن تنعاد عليهم كل الأسئلة.`)) : null,
      group.ranking.length ? button([icon('refresh-cw'), ' صفّر الترتيب'], () => call(`/groups/${group.id}/scores/reset`, {}, `تصفّر ترتيب «${group.name}»؟`)) : null,
      button([icon('trash-2'), h('span', { class: 'sr-only' }, 'احذف الشلة')], () => call(`/groups/${group.id}/delete`, {}, `تحذف شلة «${group.name}»؟`), 'btn small danger'),
    ] : button([icon('door-open'), ' اطلع من الشلة'], () => call(`/groups/${group.id}/leave`, {}, `تطلع من «${group.name}»؟`))),
  );
}

function groupsSection() {
  const { groups, limits } = groupsData;
  const name = h('input', { id: 'new-group', maxlength: limits.name, placeholder: 'مثل: ولاد خالتي', enterkeyhint: 'done' });
  const add = async () => {
    try {
      await api('/groups', { name: name.value });
      await refresh();
    } catch (err) {
      toast(err.message);
    }
  };
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  return h('section', { class: 'card contrib-card', id: 'groups' },
    h('h2', {}, icon('users'), ' شللي'),
    h('p', { class: 'hint' }, 'الشلة لها ترتيب خاص فيها، وتتذكر الأسئلة اللي انسألت عليهم عشان ما تتكرر. أضف أعضاءها بحساباتهم، وأي واحد منهم يقدر يفتح غرفة بالشلة ويختارها في اللوبي.'),
    groups.length ? h('ol', { class: 'review-list' }, groups.map(groupRow)) : h('p', { class: 'hint center' }, 'لسا ما عندك شلل.'),
    h('div', { class: 'group-row' }, name, h('button', { type: 'button', class: 'btn primary', onclick: add }, icon('plus'), ' أضف شلة')),
  );
}

async function render() {
  const groups = data.games.map((g) => ({ g, list: data.banks.filter((b) => b.game === g.id) })).filter((x) => x.list.length);
  app.replaceChildren(...[
    nav(),
    h('header', { class: 'contrib-hero' },
      h('div', { class: 'logo' }, icon('user')),
      h('h1', {}, `أهلاً ${me.username}`),
      h('button', { type: 'button', class: 'link-btn', onclick: async () => { await api('/logout', {}); me = null; renderAuth(); } }, 'تسجيل الخروج')),
    persistent ? null : h('p', { class: 'banner bad' }, icon('triangle-alert'), ' قاعدة البيانات مو مجهزة على السيرفر، فالحسابات والبنوك تنمسح مع كل تحديث للموقع.'),
    connectSection(),
    h('section', { class: 'card contrib-card' },
      h('h2', {}, icon('library'), ' بنوكي'),
      h('p', { class: 'hint' }, 'افتح غرفة وأنت مسجّل دخول، وبتلقى بنوكك الجاهزة في اللوبي.'),
      groups.length ? null : h('p', { class: 'hint center' }, 'لسا ما عندك بنوك. اطلب من الذكاء الاصطناعي، أو سوّ واحد بالصق تحت.'),
      ...groups.map(({ g, list }) => h('div', { class: 'review-group' },
        h('h3', {}, `${g.name}`),
        h('ol', { class: 'review-list' }, list.map(bankRow))))),
    data.saved?.length ? h('section', { class: 'card contrib-card' },
      h('h2', {}, 'من متجر البنوك'),
      ...data.saved.map((b) => h('div', { class: 'bank-head' }, h('b', {}, b.name), h('span', { class: 'muted' }, b.gameName),
        h('button', { type: 'button', class: 'link-btn small', onclick: async () => {
          try { await api(`/market/${b.id}/save`, { saved: false }); await refresh(); }
          catch (err) { toast(err.message); }
        } }, 'أزل من مكتبتي')))) : null,
    newBankForm(),
    groupsSection(),
    await connectionsSection(),
    passwordSection(),
    deleteAccountSection(),
  ].filter(Boolean));
}

async function refresh() {
  [data, groupsData] = await Promise.all([api('/banks'), api('/groups')]);
  await render();
}

async function start() {
  const out = await api('/me');
  me = out.account;
  persistent = out.persistent;
  if (!me) {
    renderAuth(params.get('signup') ? 'signup' : 'login');
    return;
  }
  await refresh();
  if (location.hash === '#groups') $('#groups')?.scrollIntoView();
}

start().catch((err) => {
  app.replaceChildren(nav(), h('p', { class: 'banner bad' }, err.message));
});
})();
