'use strict';

const roomCode = document.getElementById('room-code');
const codeHint = document.getElementById('code-error');
const initialHint = codeHint.textContent;
function latinDigits(text) {
  return text.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
}
roomCode.addEventListener('input', () => {
  roomCode.value = latinDigits(roomCode.value).replace(/\D/g, '').slice(0, 4);
  roomCode.removeAttribute('aria-invalid');
  codeHint.textContent = initialHint;
});
document.getElementById('join-form').addEventListener('submit', event => {
  event.preventDefault();
  const code = latinDigits(roomCode.value.trim());
  if (!/^[1-9]\d{3}$/.test(code)) {
    codeHint.textContent = 'تأكّد من رمز الغرفة، لازم يكون ٤ أرقام ويبدأ من ١ إلى ٩';
    roomCode.setAttribute('aria-invalid', 'true');
    roomCode.focus();
    return;
  }
  location.assign('/play?room=' + code);
});

const categories = {
  quiz: ['seen', 'letters', 'feud', 'truth', 'top10', 'mystery', 'auction'],
  social: ['herd', 'outsider', 'mafia', 'who', 'scam', 'faker', 'scale'],
  speed: ['time', 'letters', 'truth', 'fazaa', 'auction', 'dallal'],
  coop: ['fazaa', 'dallal']
};
function searchable(text) {
  return latinDigits(text).toLowerCase().replace(/[\u0640\u064b-\u065f\u0670\s؟]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
}
const games = Array.from(document.querySelectorAll('.game-tile[data-theme]'), tile => ({
  tile, id: tile.dataset.theme, text: searchable(tile.textContent + tile.dataset.theme)
}));
const filters = document.querySelectorAll('[data-filter]');
const search = document.getElementById('game-search');
const empty = document.getElementById('empty-catalog');
let category = 'all';
function filterGames() {
  const query = searchable(search.value);
  let count = 0;
  for (const { tile, id, text } of games) {
    tile.hidden = !(category === 'all' || categories[category].includes(id)) || !text.includes(query);
    if (!tile.hidden) count++;
  }
  for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === category));
  document.getElementById('game-count').textContent = count.toLocaleString('ar-SA') + ' ' + (count >= 3 && count <= 10 ? 'ألعاب' : 'لعبة');
  empty.hidden = count > 0;
}
for (const button of filters) button.addEventListener('click', () => {
  category = button.dataset.filter;
  filterGames();
});
search.addEventListener('input', filterGames);
empty.querySelector('button').addEventListener('click', () => {
  category = 'all';
  search.value = '';
  filterGames();
  search.focus();
});
window.addEventListener('pageshow', filterGames);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
