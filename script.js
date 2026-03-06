// Pomocna funkcia na pockanie na socket
function waitForSocketReady(callback) {
    if (window.socket) {
        callback(window.socket);
    } else {
        setTimeout(() => waitForSocketReady(callback), 100);
    }
}

waitForSocketReady((socket) => {
    // === Inicializacia ===
    const canvas = document.getElementById("gameCanvas");
    const ctx = canvas.getContext("2d");

    const redCarImage = new Image();
    redCarImage.src = "imgs/red_car.png";

    const blueCarImage = new Image();
    blueCarImage.src = "imgs/blue_car.png";

    const speed = 3;
    //this startPoint will be used as a point of the center of drawn finishline
    const startPoint = { x: canvas.width / 2, y: canvas.height / 2 - (canvas.height / 3), angle: 0 };

    const players = [
        { x: canvas.width /2 + 60, y: canvas.height / 2 - 220, angle: 0 },
        { x: canvas.width /2 + 60, y: canvas.height / 2 - 180, angle: 0 }
    ];

    let keys = {};
    document.addEventListener("keydown", (e) => keys[e.key] = true);
    document.addEventListener("keyup", (e) => keys[e.key] = false);

    // === Casovac ===
    let raceTime = 0;
    let raceInterval = null;
    let raceEnded = false;

    // === Stav hry ===
    let myId = null;
    let gameActive = false;
    let raceActive = true;
    let readyToMove = false;
    let totalLaps = 0;
    const laps = [0, 0];
    const finished = [false, false];
    let hasCrossedFinish = false;
    const trackWidth = 120;
    let raceModalShown = false;
    const playerTimes = [0, 0];

    let isReady = false;
    let opponentReady = false;


    // === Penalties ===
    let lastPenaltyTime = 0; 
    let lastCollisionPenaltyTime = 0
    
    // === Cielova ciara ===
    const finishLineX = canvas.width / 2;
    let trackTop, trackBottom;

    // === Lap formular ===
    const lapForm = document.getElementById("lapForm");
    const lapInput = document.getElementById("lapCount");
    const lapButton = document.getElementById("confirmLaps");
    lapButton.addEventListener("click", () => {
        const lapsValue = parseInt(lapInput.value);
        if (!isNaN(lapsValue) && lapsValue > 0 && myId === 0) {
            socket.send(JSON.stringify({ type: "setLaps", laps: lapsValue }));
            lapForm.style.display = "none";
        }
    });

    // === WebSocket komunikacia ===
    socket.addEventListener("message", (event) => {
        const msg = JSON.parse(event.data);

        switch (msg.type) {
            case "init":
                document.getElementById("readySection").style.display = "block";
                myId = msg.playerId;
                document.getElementById("statusText").textContent = `Si hráč ${myId + 1}`;
                if (myId === 1) lapForm.style.display = "none";
                break;
            case "waiting":
                document.getElementById("statusText").textContent = "Čaká sa na druhého hráča...";
                break;
            case "start":
                gameActive = true;
                readyToMove = true;
                break;
            case "setLaps":
                totalLaps = msg.laps;
                document.getElementById("statusText").textContent = `0 / ${totalLaps}`;
                if (!raceInterval) startRaceTimer();
                lapForm.style.display = "none";
                break;
            case "enemyMove":
                const enemyId = myId === 0 ? 1 : 0;
                players[enemyId].x = msg.x;
                players[enemyId].y = msg.y;
                players[enemyId].angle = msg.angle;

                if (msg.time !== undefined) playerTimes[enemyId] = parseFloat(msg.time);
                if (msg.laps !== undefined) laps[enemyId] = parseInt(msg.laps);
                break;
            case "displayTime":
                const who = msg.playerId === myId ? "Tvoj čas" : `Čas hráča ${msg.playerId + 1}`;
                const text = `🏁 ${who}: ${msg.time} sekúnd`;

                // Vložiť do výsledkov na stránke
                const div1 = document.createElement("div");
                div1.textContent = text;
                document.getElementById("results").appendChild(div1);

                // Vložiť aj do modalu
                const div2 = document.createElement("div");
                div2.textContent = text;
                document.getElementById("resultsModal").appendChild(div2);
                break;

            case "bothFinished":
                finished[0] = true;
                finished[1] = true;
                raceActive = false;
                gameActive = false;
                document.getElementById("statusText").textContent = "🏁 Obaja hráči sú v cieli!";
                break;

            case "opponentReady":
                opponentReady = true;
                document.getElementById("opponentReadyStatus").textContent = "Protihráč je pripravený!";
                break;

            case "bothReady":
                document.getElementById("opponentReadyStatus").textContent = "Obaja hráči sú pripravení: začíname!";
                document.getElementById("readySection").style.display = "none";
                gameActive = true;
                readyToMove = true;
                break;


        }
    });

    function normalizeAngle(angle) {
        while (angle > Math.PI) angle -= 2 * Math.PI;
        while (angle < -Math.PI) angle += 2 * Math.PI;
        return angle;
    }


    // === Pohyb ===
    function updateMyMovement() {
        if (myId === null || !gameActive || !readyToMove) return;

        const p = players[myId];
        const oldX = p.x;
        const oldY = p.y;
        const oldAngle = p.angle;

        if (keys["ArrowLeft"]) p.angle -= 0.05;
        if (keys["ArrowRight"]) p.angle += 0.05;
        if (keys["ArrowUp"]) {
            p.x += Math.cos(p.angle) * speed;
            p.y += Math.sin(p.angle) * speed;
        }
        if (keys["ArrowDown"]) {
            p.x -= Math.cos(p.angle) * speed;
            p.y -= Math.sin(p.angle) * speed;
        }

        if (p.x !== oldX || p.y !== oldY || p.angle !== oldAngle) {
            socket.send(JSON.stringify({ type: "move", 
                x: p.x, 
                y: p.y, 
                angle: p.angle,
                time: raceTime.toFixed(1), 
                laps: laps[myId] 
             }));
        }
        checkFinishLineCrossing(p);

        const now = Date.now();
        if (!isOnTrack(p.x, p.y)) {
            if (now - lastPenaltyTime > 2000) { // každé 2 sekundy max
                lastPenaltyTime = now;
                if (laps[myId] > 0) {
                    laps[myId]--;
                    document.getElementById("statusText").textContent = `⚠️ Vybehol si z trate! ${laps[myId]} / ${totalLaps}`;
                } else {
                    document.getElementById("statusText").textContent = `⚠️ Si mimo trate!`;
                }
            }
        }

        // === Penalizácia za náraz zozadu ===
        const enemyId = myId === 0 ? 1 : 0;
        const enemy = players[enemyId];
        const dx = enemy.x - p.x;
        const dy = enemy.y - p.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const angleToEnemy = Math.atan2(dy, dx);
        const angleDiff = Math.abs(normalizeAngle(p.angle - angleToEnemy));

        // Kolízia zozadu = smerujem takmer rovnakým smerom (malý rozdiel uhlov)
        if (distance < 30 && angleDiff < Math.PI / 4) {
            if (now - lastCollisionPenaltyTime > 2000) {
                lastCollisionPenaltyTime = now;
                raceTime += 20;
                document.getElementById("statusText").textContent = `Náraz zozadu! +20 sekúnd penalty. Aktuálny čas: ${raceTime.toFixed(1)}s`;

            }
        }
    }

    function checkFinishLineCrossing(player) {
        const finishLeft = startPoint.x - 10; // 10 = tileSize
        const finishRight = startPoint.x + 10;
        const finishTop = startPoint.y - trackWidth / 2;
        const finishBottom = startPoint.y + trackWidth / 2;

        const inFinishZoneX = player.x >= finishLeft && player.x <= finishRight;
        const inFinishZoneY = player.y >= finishTop && player.y <= finishBottom;

        if (inFinishZoneX && inFinishZoneY && !hasCrossedFinish) {
            hasCrossedFinish = true;
            laps[myId]++;
            document.getElementById("statusText").textContent = `${laps[myId]} / ${totalLaps}`;

            if (laps[myId] >= totalLaps) {
                finished[myId] = true;
                document.getElementById("statusText").textContent = `🎉 Hráč ${myId + 1} dokončil závod!`;

                socket.send(JSON.stringify({
                    type: "finishTime",
                    playerId: myId,
                    time: raceTime.toFixed(1)
                }));
            }
            if (finished[0] && finished[1]) {
                endGame();
            }

        }

        // Reset flagu – mimo cieľovej oblasti
        if (player.x < finishLeft - 30 || player.x > finishRight + 30) {
            hasCrossedFinish = false;
        }
    }

    function endGame() {
        console.log("Obaja hráči sú v cieli!");
        raceActive = false; 
        gameActive = false; 
        stopRaceTimer();
        readyToMove = false;
        document.getElementById("statusText").textContent = "🏁 Obaja hráči sú v cieli!";
    }


    // === Vykreslenie trate ===
    function drawTrack() {
        const centerX = canvas.width / 2;
        const centerY = canvas.height / 2;
        const radiusX = 400;
        const radiusY = 200;

        trackTop = centerY - radiusY + trackWidth / 2;
        trackBottom = centerY + radiusY - trackWidth / 2;

        ctx.strokeStyle = "#444";
        ctx.lineWidth = trackWidth;
        ctx.beginPath();
        ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
        ctx.stroke();

        
        // Vykreslenie šachovnicovej cieľovej pásky centrovanej podľa startPoint
        const tileSize = 10;
        const startX = startPoint.x - tileSize; // aby bola páska stredovo
        const startY = startPoint.y - (trackWidth / 1.85) + tileSize / 2;
        const tilesDown = Math.floor(trackWidth / tileSize);

        for (let i = 0; i < tilesDown; i++) {
            const y = startY + i * tileSize;
            ctx.fillStyle = i % 2 === 0 ? "white" : "black";
            ctx.fillRect(startX, y, tileSize, tileSize);
            ctx.fillStyle = i % 2 === 0 ? "black" : "white";
            ctx.fillRect(startX + tileSize, y, tileSize, tileSize);
        }
    }

    function drawPlayers() {
        players.forEach((p, i) => {
            const img = i === 0 ? redCarImage : blueCarImage;
            const height = 30;
            const aspectRatio = i === 0 ? (3272 / 1996) : (2892 / 1800);
            const width = height * aspectRatio;

            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.drawImage(img, -width / 2, -height / 2, width, height);
            ctx.restore();
        });
    }

    function startRaceTimer() {
        if (raceInterval) return;
        raceTime = 0;
        raceInterval = setInterval(() => {
            raceTime += 0.1;
            playerTimes[myId] = raceTime;
            document.getElementById("timeDisplay").textContent = `⏱️ ${raceTime.toFixed(1)} s`;

            const stats = `
            🟥Hráč 1 - ${laps[0]} / ${totalLaps} | Čas: ${playerTimes[0].toFixed(1)}s
            <br>
            🟦Hráč 2 - ${laps[1]} / ${totalLaps} | Čas: ${playerTimes[1].toFixed(1)}s
        `;
            document.getElementById("liveStats").innerHTML = stats;
        }, 100);
    }


    function stopRaceTimer() {
        if (raceInterval) {
            clearInterval(raceInterval);
            raceInterval = null;
        }
    }

    function showRaceModal(summaryText) {
        const summary = document.getElementById("raceSummary");
        summary.textContent = summaryText;

        const modal = new bootstrap.Modal(document.getElementById("raceModal"));
        modal.show();
    }

    function isOnTrack(x, y) {
        const centerX = canvas.width / 2;
        const centerY = canvas.height / 2;

        const outerRadiusX = 400 + trackWidth / 2;
        const outerRadiusY = 200 + trackWidth / 2;
        const innerRadiusX = 400 - trackWidth / 2;
        const innerRadiusY = 200 - trackWidth / 2;

        // Vypočítame vzdialenosť od stredu pre obe elipsy
        const normOuterX = (x - centerX) / outerRadiusX;
        const normOuterY = (y - centerY) / outerRadiusY;
        const distOuter = normOuterX ** 2 + normOuterY ** 2;

        const normInnerX = (x - centerX) / innerRadiusX;
        const normInnerY = (y - centerY) / innerRadiusY;
        const distInner = normInnerX ** 2 + normInnerY ** 2;

        // Ak je bod medzi vnútornou a vonkajšou elipsou, je na trati
        return distInner > 1 && distOuter < 1;
    }

    document.getElementById("showHelp").addEventListener("click", () => {
        const helpModal = new bootstrap.Modal(document.getElementById("helpModal"));
        helpModal.show();
    });

    document.getElementById("readyButton").addEventListener("click", () => {
        if (!isReady) {
            isReady = true;
            document.getElementById("readyButton").disabled = true;
            socket.send(JSON.stringify({ type: "playerReady" }));
        }
    });


    function gameLoop() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawTrack();
        if (gameActive && raceActive) {
            drawPlayers();
            if (readyToMove) updateMyMovement();
            
        } 
        else if (!raceActive) { 
            console.log("Závod skončil");
            stopRaceTimer();
            readyToMove = false;
            if (!raceModalShown) {
                raceModalShown = true;
                showRaceModal("Preteky ukončené! Pozri si časy nižšie.");
            }
            return;
        }
        requestAnimationFrame(gameLoop);
    }



    gameLoop();
    const autoHelpModal = new bootstrap.Modal(document.getElementById("helpModal"));
    autoHelpModal.show();


});