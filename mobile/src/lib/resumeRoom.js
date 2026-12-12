'use strict';

// Shared by Expo and the two browser screens. Only retry requests carrying
// existing credentials. Replaying create or a fresh join could add a duplicate.
async function resumeRoom(socket, event, credentials, current = () => true) {
  const connection = socket.id;
  const active = () => socket.connected && socket.id === connection && current();
  while (active()) {
    const reply = await socket.timeout(8000).emitWithAck(event, credentials).catch(() => null);
    if (!active()) break;
    if (reply?.ok || reply?.sessionExpired) return reply;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  return null;
}

if (typeof module !== 'undefined') module.exports = { resumeRoom };
