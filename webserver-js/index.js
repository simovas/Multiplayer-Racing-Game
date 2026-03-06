const WebSocket = require('ws');

//pustame server na porte 8081
const wss = new WebSocket.Server({ port: 8081 });

const clients = [];
const readyStatus = [false, false];

let finishedPlayers = new Set();

wss.on('connection', (ws) => {
    // Ak sú už pripojení dvaja hráči, ďalšieho odmietni
    if (clients.length >= 2) {
        ws.send(JSON.stringify({
            type: "full",
            message: "Hra je už plná. Nie je možné sa pripojiť."
        }));
        ws.close();
        return;
    }


    console.log('Player connected');
    clients.push(ws);

    const playerId = clients.length - 1;
    ws.send(JSON.stringify({ type: "init", playerId }));


    ws.on('message', (message) => {
       // console.log(`Received message: ${message}`);
        try {
            const data = JSON.parse(message);

            if (data.type === "move") {
                clients.forEach(client => {
                    if (client !== ws && client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify({
                            type: "enemyMove",
                            x: data.x,
                            y: data.y,
                            angle: data.angle,
                            time: data.time,    
                            laps: data.laps 
                        }));
                    }
                });
            }

            if (data.type === "setLaps") {
                clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify({ type: "setLaps", laps: data.laps }));
                    }
                });
            }

            if (data.type === "playerReady") {
                const index = clients.indexOf(ws); 
                if (index !== -1) {
                    readyStatus[index] = true;

                    // Informuj protihráča
                    clients.forEach((client, i) => {
                        if (client !== ws && client.readyState === WebSocket.OPEN) {
                            client.send(JSON.stringify({ type: "opponentReady" }));
                        }
                    });

                    // Ak sú obaja pripravení
                    if (readyStatus[0] && readyStatus[1]) {
                        clients.forEach(client => {
                            if (client.readyState === WebSocket.OPEN) {
                                client.send(JSON.stringify({ type: "bothReady" }));
                                client.send(JSON.stringify({ type: "start" })); 
                            }
                        });
                    }
                }
            }


            if (data.type === "finishTime") {
                // Pošli čas hráča obom
                clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify({
                            type: "displayTime",
                            playerId: data.playerId,
                            time: data.time
                        }));
                    }
                });

                finishedPlayers.add(data.playerId);

                if (finishedPlayers.size === 2) {
                    clients.forEach(client => {
                        if (client.readyState === WebSocket.OPEN) {
                            client.send(JSON.stringify({
                                type: "bothFinished"
                            }));
                        }
                    });
                    finishedPlayers.clear();
                }
            }



        } catch (err) {
            console.log("⚠️ Chyba pri parsovaní správy:", message);
        }
    });


    ws.on('close', () => {
        console.log('Client disconnected');
        const index = clients.indexOf(ws);
        if (index !== -1) {
            clients.splice(index, 1);
            readyStatus.splice(index, 1); 
        }
    });
});

console.log('WebSocket server is running on ws://localhost:8081');