// Vytvor WebSocket a sprístupni ho globálne
window.socket = new WebSocket("wss://node106.webte.fei.stuba.sk/game");

// Debug: ukáž info z pripojenia
window.socket.addEventListener('open', () => {
  console.log("✅ WebSocket spojenie nadviazané.");
});

window.socket.addEventListener('message', ({ data }) => {
  const msg = JSON.parse(data);

  if (msg.type === "init") {
    console.log(`✅ Pripojený ako hráč ${msg.playerId + 1}`);
  }
});
