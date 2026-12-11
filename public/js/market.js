/* global $, h, toast */
'use strict';

(() => {
  const params = new URLSearchParams(location.search);
  const game = $('#game');
  const search = $('#search');
  const category = $('#category');
  let topic = params.get('category') || '';
  const more = $('#more');
  search.value = params.get('q') || '';
  let next = null;
  let request = 0;
  let filter = params.get('game') || '';
  let query = search.value;

  function card(bank, spec, loggedIn) {
    const button = h('button', { type: 'button', class: 'btn small', disabled: bank.owned,
      onclick: async () => {
        if (!loggedIn) {
          location.href = '/account?next=' + encodeURIComponent(location.pathname + location.search);
          return;
        }
        button.disabled = true;
        try {
          const res = await fetch(`/api/account/market/${bank.id}/save`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ saved: !bank.saved }),
          });
          const result = await res.json();
          if (!res.ok) throw new Error(result.error);
          bank.saved = result.saved;
          button.textContent = bank.saved ? 'أزل من مكتبتي' : 'أضف لمكتبتي';
          toast(bank.saved ? 'انضاف لمكتبتك وتلقاه في لوبي اللعبة' : 'انشال من مكتبتك', 'ok');
        } catch (err) { toast(err.message); }
        finally { button.disabled = false; }
      },
    }, bank.owned ? 'من إعدادك' : bank.saved ? 'أزل من مكتبتي' : 'أضف لمكتبتي');
    return h('article', { class: 'card market-card' },
      h('img', { src: `/covers/${bank.game}.webp`, loading: 'lazy', alt: '' }),
      h('small', {}, `${bank.category} · ${spec.name} · ${bank.count} ${spec.unit} · مجاني`),
      h('h2', {}, bank.name), h('span', {}, 'إعداد ', h('bdi', {}, bank.author)), button);
  }

  async function load(append = false) {
    const version = ++request;
    const qs = new URLSearchParams({ game: filter, q: query, category: topic });
    if (append && next) qs.set('before', next);
    more.disabled = true;
    if (!append) { $('#list').replaceChildren(); more.hidden = true; }
    $('#notice').textContent = 'جاري تحميل البنوك…';
    try {
      const res = await fetch('/api/account/market?' + qs);
      if (!res.ok) throw new Error('تعذّر تحميل المتجر');
      const data = await res.json();
      if (version !== request) return;
      if (game.options.length === 1) {
        for (const spec of data.games) game.append(h('option', { value: spec.id }, spec.name));
        game.value = filter;
      }
      category.replaceChildren(h('option', { value: '' }, 'كل التصنيفات'),
        ...data.categories.map((name) => h('option', { value: name }, name)));
      if (topic && !data.categories.includes(topic)) category.append(h('option', { value: topic }, topic));
      category.value = topic;
      for (const b of data.banks) $('#list').append(card(b, data.games.find((g) => g.id === b.game), data.loggedIn));
      $('#notice').textContent = $('#list').childElementCount ? '' : filter || query || topic ? 'ما لقينا بنوك بهالبحث.' : 'ما نُشر أي بنك للحين. تقدر تنشر أول بنك من «بنوكي».';
      next = data.next;
      more.hidden = !next;
    } catch (err) { if (version === request) $('#notice').textContent = err.message; }
    finally { if (version === request) more.disabled = false; }
  }

  function searchMarket() {
    filter = game.value;
    topic = category.value;
    query = search.value.trim();
    const url = new URL(location.href);
    for (const [key, value] of [['game', filter], ['q', query], ['category', topic]]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, '', url);
    load();
  }
  $('#filters').onsubmit = (event) => { event.preventDefault(); searchMarket(); };
  category.onchange = searchMarket;
  game.onchange = searchMarket;
  $('#new-category').onsubmit = async (event) => {
    event.preventDefault();
    const input = $('#category-name');
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    try {
      const res = await fetch('/api/account/market/categories', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: input.value }),
      });
      if (res.status === 401) {
        location.href = '/account?next=' + encodeURIComponent(location.pathname + location.search);
        return;
      }
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      if (![...category.options].some((o) => o.value === result.name)) category.append(h('option', { value: result.name }, result.name));
      category.value = result.name;
      search.value = '';
      input.value = '';
      searchMarket();
      toast('التصنيف متاح لنشر البنوك فيه', 'ok');
    } catch (err) { toast(err.message); }
    finally { button.disabled = false; }
  };
  more.onclick = () => load(true);
  load();
})();
