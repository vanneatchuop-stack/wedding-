'use strict';

/* The Telegram Mini App: the invitation (invite.js) with a reply form in place of the link to the bot.
   Telegram opens /app with signed sign-in data in the address (#tgWebAppData=…). The server checks the
   signature, so it knows which guest is reading without a password or code. Text written by the couple
   or a guest only reaches the page through textContent (invite.js h()). */
(() => {
  const STORE_KEY = 'wedding-app-init';
  const fromAddress = new URLSearchParams(window.location.hash.slice(1)).get('tgWebAppData') || '';
  let initData = fromAddress;
  try {
    if (fromAddress) sessionStorage.setItem(STORE_KEY, fromAddress);
    else initData = sessionStorage.getItem(STORE_KEY) || ''; // the page was reloaded inside Telegram
  } catch {
    /* storage blocked: the address is enough */
  }

  /** Talk to the Telegram app, with the same events Telegram's own script sends. */
  function tg(eventType, eventData = {}) {
    try {
      if (window.TelegramWebviewProxy?.postEvent) {
        window.TelegramWebviewProxy.postEvent(eventType, JSON.stringify(eventData)); // Android, iOS, desktop
      } else if (window.parent !== window) {
        window.parent.postMessage(JSON.stringify({ eventType, eventData }), 'https://web.telegram.org'); // Telegram Web
      }
    } catch {
      /* not inside Telegram */
    }
  }

  if (initData) {
    tg('web_app_ready');
    tg('web_app_expand');
    tg('web_app_set_header_color', { color: '#6b1d2c' });
    tg('web_app_set_background_color', { color: '#f8f2e7' });
    // Maps, calendars and the dashboard open in the browser (or in Telegram), not inside the Mini App.
    document.addEventListener('click', (event) => {
      const link = event.target.closest?.('a[target="_blank"]');
      if (!link || !/^https?:$/.test(link.protocol)) return;
      event.preventDefault();
      if (link.hostname === 't.me') tg('web_app_open_tg_link', { path_full: link.pathname + link.search });
      else tg('web_app_open_link', { url: link.href });
    });
  }

  async function call(path, body = {}) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ ...body, initData }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { userMessage: data.error });
    return data;
  }

  /** The invitation for whoever opened the Mini App. A code connects their personal invitation first. */
  function load(code = '') {
    if (!initData && !window.WEDDING_DEMO) {
      // Opened in a browser rather than in Telegram: show the web invitation instead.
      window.location.replace('/i');
      return new Promise(() => {});
    }
    return call('/api/app', { code: code || new URLSearchParams(window.location.search).get('c') || '' });
  }

  let justSaved = false;

  // ---------- The reply section ----------

  function rsvpBlock(info, kit) {
    const { h, section, km } = kit;
    const app = info.app || {};
    if (!info.rsvpOpen || !app.reply) return kit.defaultRsvpBlock(info); // closed: the web invitation's words
    const body = [];
    if (app.notice) body.push(h('p', { class: 'form-error', role: 'alert', text: app.notice }));
    if (app.needsCode) {
      body.push(codeForm(kit));
    } else {
      const reply = app.reply;
      if (justSaved) body.push(h('p', { class: 'saved', role: 'status', text: 'បានរក្សាទុកការឆ្លើយតបរបស់អ្នកហើយ — សូមអរគុណ! 💐' }));
      if (reply.status === 'attending') {
        body.push(h('p', { class: 'status', text: `✅ អ្នកបានឆ្លើយតបថា មកចូលរួម (${km(reply.partySize)} នាក់)` }));
      } else if (reply.status === 'declined') {
        body.push(h('p', { class: 'status', text: '💐 អ្នកបានប្រាប់ថា មិនអាចមកបាន' }));
      } else {
        body.push(h('p', { text: 'សូមជួយប្រាប់យើងខ្ញុំផង ថាតើអ្នកអាចអញ្ជើញមកចូលរួមបានដែរឬទេ។' }));
        if (info.rsvpDeadline) body.push(h('p', { class: 'muted small', text: `សូមឆ្លើយតបមុន ${kit.formalDate(info.rsvpDeadline)}` }));
      }
      const form = replyForm(app, kit);
      if (reply.status !== 'pending') {
        // Already answered: the form waits behind a button.
        form.hidden = true;
        const edit = h('button', { class: 'btn btn-outline', type: 'button', text: '✏️ កែប្រែការឆ្លើយតប' });
        const actions = h('div', { class: 'actions' }, edit);
        edit.addEventListener('click', () => {
          actions.hidden = true;
          form.hidden = false;
          form.querySelector('input, select, textarea')?.focus();
        });
        body.push(actions);
      }
      body.push(form);
    }
    justSaved = false;
    const block = section('ការឆ្លើយតប', body);
    block.id = 'rsvp';
    return block;
  }

  let ids = 0;
  const nextId = () => `f${(ids += 1)}`;

  function replyForm(app, kit) {
    const { h, km } = kit;
    const r = app.reply;
    const field = (label, control, hint) => {
      control.id = nextId();
      return h('div', { class: 'field' }, h('label', { class: 'label', for: control.id, text: label }), control, hint && h('p', { class: 'hint', text: hint }));
    };
    const radios = (legend, name, options, checked) =>
      h(
        'fieldset',
        null,
        h('legend', { class: 'label', text: legend }),
        options.map(([value, text]) => h('label', { class: 'choice' }, h('input', { type: 'radio', name, value, checked: value === checked, required: true }), h('span', { text }))),
      );

    const name = app.askName && field('ឈ្មោះពេញរបស់អ្នក', h('input', { class: 'input', name: 'name', value: r.name, required: true, minlength: 2, maxlength: 80, autocomplete: 'name' }));
    const attend = radios(
      'តើអ្នកអាចអញ្ជើញមកចូលរួមបានទេ?',
      'status',
      [
        ['attending', '🥂 បាទ/ចាស ខ្ញុំនឹងមក'],
        ['declined', '😢 សូមទោស ខ្ញុំមិនអាចមកបាន'],
      ],
      r.status,
    );

    // Asked only of guests who are coming, like in the chat.
    const side = !r.side && radios('តើអ្នកជាភ្ញៀវខាងណា?', 'side', app.sides.map((s) => [s, s]), '');
    const party =
      app.maxParty > 1 &&
      field(
        'ចំនួនមនុស្ស (រួមទាំងអ្នក)',
        h('select', { class: 'input', name: 'partySize' }, Array.from({ length: app.maxParty }, (_, i) => h('option', { value: i + 1, selected: i + 1 === r.partySize, text: `${km(i + 1)} នាក់` }))),
      );
    const companions = field('ឈ្មោះអ្នកមកជាមួយ', h('textarea', { class: 'input', name: 'companions', rows: 2, maxlength: 800 }, r.companions.join('\n')), 'មួយបន្ទាត់មួយនាក់ (មិនចាំបាច់)');
    const meals = h('div', { class: 'meals' });
    const dietary = field('តម្រូវការអាហារពិសេស ឬអាឡែហ្ស៊ី', h('input', { class: 'input', name: 'dietary', value: r.dietary, maxlength: 300 }), 'បើគ្មាន សូមទុកចន្លោះទទេ');
    const phone =
      app.askPhone &&
      field('លេខទូរស័ព្ទ', h('input', { class: 'input', name: 'phone', type: 'tel', inputmode: 'tel', value: r.phone, maxlength: 30, autocomplete: 'tel' }), 'ដើម្បីងាយស្រួលទាក់ទងនៅថ្ងៃកម្មវិធី (មិនចាំបាច់)');
    const coming = h('fieldset', { class: 'attending' }, side, party, companions, meals, dietary, phone);

    const message = field('ពាក្យជូនពរ', h('textarea', { class: 'input', name: 'message', rows: 3, maxlength: 1000 }, r.message), 'មិនចាំបាច់');
    const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
    const label = r.status === 'pending' ? '💌 បញ្ជូនការឆ្លើយតប' : '💾 រក្សាទុកការកែប្រែ';
    const submit = h('button', { class: 'btn btn-maroon btn-block', type: 'submit', text: label });
    const form = h('form', { class: 'rsvp-form' }, name, attend, coming, message, error, submit);

    // One meal choice per person.
    let mealCount = -1;
    function drawMeals(count) {
      if (!app.mealOptions.length || count === mealCount) return;
      const chosen = [...meals.querySelectorAll('select')].map((s) => s.value);
      mealCount = count;
      meals.replaceChildren(
        ...Array.from({ length: count }, (_, i) =>
          field(
            i === 0 ? 'ម្ហូបសម្រាប់អ្នក' : `ម្ហូបសម្រាប់ភ្ញៀវទី ${km(i + 1)}`,
            h('select', { class: 'input', name: 'meal', required: true }, h('option', { value: '', text: 'សូមជ្រើសរើស…' }), app.mealOptions.map((m) => h('option', { value: m, selected: m === (chosen[i] ?? r.meals[i]), text: m }))),
          ),
        ),
      );
    }

    // Show only the questions that apply; disabled fields are neither checked nor sent.
    function sync() {
      const attending = form.elements.status.value === 'attending';
      coming.hidden = !attending;
      coming.disabled = !attending;
      const count = Number(form.elements.partySize?.value || 1);
      companions.hidden = count < 2;
      companions.querySelector('textarea').disabled = count < 2;
      drawMeals(count);
    }
    form.addEventListener('change', sync);
    sync();
    // Once something is typed, Telegram asks before closing, so a half-written reply is not lost.
    form.addEventListener('input', () => tg('web_app_setup_closing_behavior', { need_confirmation: true }), { once: true });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const f = form.elements;
      const reply = {
        name: f.name?.value,
        status: f.status.value,
        side: f.side?.value || '',
        partySize: f.partySize?.value || 1,
        companions: f.companions.value,
        meals: [...form.querySelectorAll('select[name="meal"]')].map((s) => s.value),
        dietary: f.dietary.value,
        phone: f.phone?.value || '',
        message: f.message.value,
      };
      submit.disabled = true;
      submit.textContent = 'កំពុងបញ្ជូន…';
      error.hidden = true;
      try {
        const next = await call('/api/app/rsvp', reply);
        justSaved = true;
        tg('web_app_setup_closing_behavior', { need_confirmation: false });
        tg('web_app_trigger_haptic_feedback', { type: 'notification', notification_type: 'success' });
        kit.render(next);
        document.getElementById('rsvp')?.scrollIntoView({ block: 'start' });
      } catch (err) {
        error.textContent = err.userMessage || 'មិនអាចបញ្ជូនបានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ហើយព្យាយាមម្តងទៀត។';
        error.hidden = false;
        submit.disabled = false;
        submit.textContent = label;
        tg('web_app_trigger_haptic_feedback', { type: 'notification', notification_type: 'error' });
      }
    });
    return form;
  }

  /** Invite-only weddings: a guest who has not opened their personal link types their code once. */
  function codeForm(kit) {
    const { h } = kit;
    const input = h('input', { class: 'input code-input', id: 'invite-code', name: 'code', required: true, maxlength: 16, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
    const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
    const submit = h('button', { class: 'btn btn-maroon btn-block', type: 'submit', text: 'បន្ត' });
    const form = h(
      'form',
      { class: 'rsvp-form' },
      h('p', { class: 'center', text: 'ការឆ្លើយតបនេះ សម្រាប់តែភ្ញៀវដែលបានអញ្ជើញ 💌' }),
      h('div', { class: 'field' }, h('label', { class: 'label', for: 'invite-code', text: 'លេខកូដអញ្ជើញ' }), input, h('p', { class: 'hint', text: 'លេខកូដមាននៅក្នុងសារអញ្ជើញរបស់អ្នក (ឧ. K7M2XQ9P)' })),
      error,
      submit,
    );
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      error.hidden = true;
      try {
        const next = await load(input.value);
        if (next.app?.notice) throw Object.assign(new Error(next.app.notice), { userMessage: next.app.notice });
        kit.render(next);
        document.getElementById('rsvp')?.scrollIntoView({ block: 'start' });
      } catch (err) {
        error.textContent = err.userMessage || 'មិនអាចភ្ជាប់បានទេ។ សូមព្យាយាមម្តងទៀត។';
        error.hidden = false;
        submit.disabled = false;
      }
    });
    return form;
  }

  // ---------- For the couple: replies so far, above the invitation, and their dashboard ----------

  const DASHBOARD = window.WEDDING_DEMO ? 'index.html?tg=1' : '/app/dashboard'; // stays inside the Mini App

  function before(info, kit) {
    const s = info.app?.summary;
    if (!s) return null;
    const { h, km } = kit;
    if (!document.getElementById('host-open')) {
      document.getElementById('open-btn')?.after(h('a', { id: 'host-open', class: 'btn-host', href: DASHBOARD, text: '⚙️ ផ្ទាំងគ្រប់គ្រង' }));
    }
    const tile = (label, value, sub) => h('div', null, h('dt', { text: label }), h('dd', null, value, sub && h('small', { text: sub })));
    return h(
      'section',
      { class: 'host-card', 'aria-labelledby': 'host-title' },
      h('h2', { id: 'host-title', class: 'moul', text: 'សម្រាប់ម្ចាស់កម្មវិធី' }),
      h(
        'dl',
        { class: 'host-stats' },
        tile('✅ មកចូលរួម', `${km(s.attendingPeople)} នាក់`, `${km(s.attendingParties)} ការអញ្ជើញ`),
        tile('💐 មិនអាចមក', km(s.declinedParties)),
        tile('⏳ មិនទាន់ឆ្លើយ', km(s.pendingParties)),
      ),
      s.recent.length > 0 &&
        h(
          'div',
          null,
          h('h3', { class: 'host-sub', text: 'ការឆ្លើយតបចុងក្រោយ' }),
          h('ul', { class: 'host-recent' }, s.recent.map((g) => h('li', null, h('span', { text: g.name }), h('span', { class: 'muted', text: g.status === 'attending' ? `✅ ${km(g.partySize)} នាក់` : '💐 មិនមក' })))),
        ),
      h('div', { class: 'actions' }, h('a', { class: 'btn btn-maroon', href: DASHBOARD, text: '⚙️ បើកផ្ទាំងគ្រប់គ្រង' })),
    );
  }

  window.WEDDING_INVITE = { load, rsvpBlock, before };
})();
