'use strict';

// Build speech only from fields displayed to the whole room in this phase.
// Judge answers, phone payloads, fast-money sheets and private-role games
// must never become narration sources, even when the host can peek at them.
function publicPrompt(game, view) {
  const { phase, round, current } = view;
  let text;
  let item;
  switch (game) {
    case 'herd':
      if (phase === 'question') text = view.question;
      break;
    case 'who':
      if (phase === 'question') text = round?.question;
      break;
    case 'truth':
      if (phase === 'statement') text = round?.statement;
      break;
    case 'seen':
      if (['question', 'steal'].includes(phase) && !current?.question?.audio) {
        text = current?.question?.q;
        item = current?.tileId;
      }
      break;
    case 'letters':
      if (phase === 'question') {
        text = current?.question;
        item = current?.cell;
      }
      break;
    case 'feud':
      if (['faceoff', 'choose', 'play', 'steal'].includes(phase)) text = round?.q;
      break;
    case 'top10':
      if (phase === 'playing') text = round?.q;
      break;
    case 'faker':
      if (['discuss', 'vote'].includes(phase)) {
        text = round?.prompt;
        item = round?.taskNumber;
      }
      break;
    case 'mystery':
      if (['discuss', 'vote'].includes(phase)) text = round?.mainQuestion;
      break;
    case 'scale':
      if (phase === 'guess') text = round?.clue;
      break;
    case 'auction':
      if (phase === 'bidding') text = round?.category;
      break;
    case 'dallal':
      if (phase === 'arrange') text = 'كيف تصفّون الدلال؟';
      break;
    default:
      return null;
  }
  if (typeof text !== 'string' || !text.trim()) return null;
  return { id: JSON.stringify([game, view.roundNumber, item]), text: text.trim() };
}

module.exports = { publicPrompt };
