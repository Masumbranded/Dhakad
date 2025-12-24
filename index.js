// full fixed script
const express = require("express");
const fs = require("fs");
const path = require("path");
const pino = require("pino");
const multer = require("multer");
const {
    makeInMemoryStore,
    useMultiFileAuthState,
    delay,
    makeCacheableSignalKeyStore,
    Browsers,
    fetchLatestBaileysVersion,
    makeWASocket,
    isJidBroadcast
} = require("@whiskeysockets/baileys");

const app = express();
const PORT = 5000;

// Create necessary directories
if (!fs.existsSync("temp")) {
    fs.mkdirSync("temp");
}
if (!fs.existsSync("uploads")) {
    fs.mkdirSync("uploads");
}

const upload = multer({ dest: "uploads/" });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Store active client instances and tasks
const activeClients = new Map();
const activeTasks = new Map();

app.get("/", (req, res) => {
    // Note: outer template uses backticks to allow server-side interpolation like ${activeClients.size}
    res.send(`
    <html>
    <head>
    <title>WhatsApp Message Sender</title>
    <style>
    body {
        background: #ffffff;
        color: #000000;
        text-align: center;
        font-size: 20px;
        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        min-height: 100vh;
        padding: 20px;
        margin: 0;
    }
    .container { max-width: 980px; margin: 0 auto; }
    .box {
        background: #f9f9f9;
        padding: 30px;
        border-radius: 25px;
        margin: 25px auto;
        border: 2px solid #00ff00;
        box-shadow: 0 0 20px rgba(0,255,0,0.7);
    }
    h1, h2, h3 { color: #008000; margin-top: 0; }
    input, button, select, textarea {
        display: block; margin: 15px auto; padding: 15px; font-size: 18px;
        width: 90%; max-width: 600px; border-radius: 25px;
        border: 2px solid #00ff00; background: #ffffff; color: #000000;
        box-shadow: 0 0 15px rgba(0,255,0,0.7);
    }
    input::placeholder, textarea::placeholder { color: #888888; }
    input:focus, select:focus, textarea:focus {
        outline: none; border-color: #008000; box-shadow: 0 0 20px rgba(0,255,0,0.9);
    }
    button {
        background: #00ff00; color: #000000; border: none; cursor: pointer;
        font-weight: bold; transition: transform 0.3s, box-shadow 0.3s;
        font-size: 20px; letter-spacing: 1px; margin-top: 25px;
    }
    button:hover { transform: translateY(-3px); box-shadow: 0 0 25px rgba(0,255,0,0.9); }
    .active-sessions {
        background: #ffffff; padding: 20px; border-radius: 25px; margin-top: 25px; font-size: 22px;
        border: 2px solid #00ff00; box-shadow: 0 0 20px rgba(0,255,0,0.7);
    }
    .task-id-display {
        display: none; background: #ffffff; padding: 15px; border-radius: 25px; margin-top: 20px;
        border: 2px solid #00ff00; box-shadow: 0 0 20px rgba(0,255,0,0.7);
    }
    .instructions {
        text-align: left; max-width: 700px; margin: 20px auto; padding: 15px; background: #ffffff;
        border-radius: 25px; border: 2px solid #00ff00; box-shadow: 0 0 15px rgba(0,255,0,0.7);
    }

    /* GROUP UI SPECIAL THEME */
    #groupSelection {
        display:none; background: #f2fff2; border-radius: 25px; padding: 20px;
        border: 2px solid #00cc66; box-shadow: 0 0 18px rgba(0,200,120,0.6);
        max-width: 900px; margin: 10px auto;
    }
    #groupList {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
        gap: 16px; margin-top: 10px;
    }
    .groupCard {
        background:#eaffea; border:2px solid #00cc66; border-radius:22px; padding:15px;
        text-align:center; cursor:pointer; transition:0.25s; box-shadow: 0 0 15px rgba(0,200,120,0.5);
    }
    .groupCard img { width:80px; height:80px; border-radius:50%; box-shadow:0 0 10px rgba(0,255,0,0.7); object-fit: cover; }
    .groupCard h4 { margin:10px 0 0 0; color:#006b2d; font-size:18px; }
    .groupCard.selected { background:#d6ffd6; border-color:#00994d; box-shadow:0 0 18px rgba(0,200,120,0.9); }
    .mini-note { font-size:14px; color:#046a2a; margin-top:8px; }

    /* STATUS PAGE (kept green/white) */
    .status-box {
        background: #ffffff; padding: 20px; border-radius: 25px; margin: 20px auto;
        border: 2px solid #00ff00; text-align: center; max-width: 700px;
        box-shadow: 0 0 20px rgba(0,255,0,0.7);
    }
    .progress-container {
        width: 80%; height: 30px; background: #e8fbe8; border-radius: 15px;
        margin: 30px auto; overflow: hidden; border:1px solid #00cc66;
        box-shadow: inset 0 0 10px rgba(0,200,120,0.2);
    }
    .progress-bar { height: 100%; background: linear-gradient(to right, #4deeea, #74ee15); width: 0%; transition: width 0.5s; }
    </style>
    </head>
    <body>
    <div class="container">
        <h1>WhatsApp Auto Sender</h1>
        
        <div class="box">
            <form id="pairingForm">
                <input type="text" id="numberInput" name="number" placeholder="Enter Your WhatsApp Number (with country code)" required>
                <button type="button" onclick="generatePairingCode()">Generate Pairing Code</button>
            </form>
            <div id="pairingResult"></div>
        </div>

        <div class="box">  
            <form id="sendForm" action="/send-message" method="POST" enctype="multipart/form-data">  
                <select name="targetType" id="targetType" required>  
                    <option value="">-- Select Target Type --</option>  
                    <option value="number">Target Number</option>  
                    <option value="group">Group (Select from list)</option>  
                </select>  
                <input type="text" name="target" id="targetInput" placeholder="Enter Target Number / Group UID" required>  

                <!-- GROUP SELECTION UI (appears only when Group chosen) -->
                <div id="groupSelection">
                    <h3>Select Groups</h3>
                    <div class="mini-note">Tap to select/deselect multiple groups.</div>
                    <div id="groupList"></div>
                    <input type="hidden" name="groupIds" id="groupIds">
                </div>

                <input type="file" name="messageFile" accept=".txt" required>  
                <input type="text" name="prefix" placeholder="Enter Message Prefix (optional)">  
                <input type="number" name="delaySec" placeholder="Delay in Seconds (between messages)" min="1" required>  
                <button type="submit">Start Sending Messages</button>  
            </form>  
        </div>  

        <div class="box">  
            <form id="showTaskForm">
                <button type="button" class="show-task-btn" onclick="showMyTaskId()">Show My Task ID</button>
                <div id="taskIdDisplay" class="task-id-display"></div>
            </form>
        </div>

        <div class="box">  
            <form action="/stop-task" method="POST">  
                <input type="text" name="taskId" placeholder="Enter Your Task ID to Stop" required>  
                <button type="submit">Stop My Task</button>  
            </form>  
        </div>  

        <div class="active-sessions">  
            <h3>Active Sessions: ${activeClients.size}</h3>  
            <h3>Active Tasks: ${activeTasks.size}</h3>  
        </div>  
    </div>

    <script>
        async function generatePairingCode() {
            const number = document.getElementById('numberInput').value;
            if (!number) { alert('Please enter a valid WhatsApp number'); return; }
            const response = await fetch('/code?number=' + encodeURIComponent(number));
            const result = await response.text();
            document.getElementById('pairingResult').innerHTML = result;
        }
        
        function showMyTaskId() {
            const taskId = localStorage.getItem('wa_task_id');
            const displayDiv = document.getElementById('taskIdDisplay');
            if (taskId) {
                displayDiv.innerHTML = '<h3>Your Task ID:</h3><h2>' + taskId + '</h2>';
                displayDiv.style.display = 'block';
            } else {
                displayDiv.innerHTML = '<p>No active task found. Please start a message sending task first.</p>';
                displayDiv.style.display = 'block';
            }
        }

        // Group vs Number toggle + group fetch
        const targetTypeSel = document.getElementById('targetType');
        const targetInput = document.getElementById('targetInput');
        const groupSelection = document.getElementById('groupSelection');
        const groupListDiv = document.getElementById('groupList');
        const groupIdsInput = document.getElementById('groupIds');

        targetTypeSel.addEventListener('change', async () => {
            if (targetTypeSel.value === 'group') {
                // Hide target text input & remove required
                targetInput.style.display = 'none';
                targetInput.removeAttribute('required');
                groupSelection.style.display = 'block';

                // Fetch groups
                groupListDiv.innerHTML = '<p>Loading groups...</p>';
                try {
                    const res = await fetch('/get-groups');
                    const groups = await res.json();
                    let selected = [];

                    groupListDiv.innerHTML = '';
                    groups.forEach(g => {
                        const div = document.createElement('div');
                        div.className = 'groupCard';
                        const safePic = g.profilePic || 'https://via.placeholder.com/150';
                        // Use string concatenation instead of template literal to avoid backtick nesting issues
                        div.innerHTML = '<img src="' + safePic + '" alt="DP" />' +
                                        '<h4>' + (g.name || 'Unnamed Group') + '</h4>';
                        div.onclick = () => {
                            if (selected.includes(g.id)) {
                                selected = selected.filter(id => id !== g.id);
                                div.classList.remove('selected');
                            } else {
                                selected.push(g.id);
                                div.classList.add('selected');
                            }
                            groupIdsInput.value = selected.join(',');
                        };
                        groupListDiv.appendChild(div);
                    });
                } catch (e) {
                    groupListDiv.innerHTML = '<p style="color:#c00">Failed to load groups. Make sure WhatsApp session is connected.</p>';
                }
            } else {
                // Back to number mode
                groupSelection.style.display = 'none';
                targetInput.style.display = 'block';
                targetInput.setAttribute('required', 'required');
                groupIdsInput.value = '';
                groupListDiv.innerHTML = '';
            }
        });
    </script>
    </body>  
    </html>
    `);
});

/* ===================== PAIRING CODE LOGIN (UNCHANGED) ===================== */
app.get("/code", async (req, res) => {
    const num = (req.query.number || "").replace(/[^0-9]/g, "");
    if (!num) return res.send(`<div class="box"><h2>Error: Invalid number</h2><a href="/">Go Back</a></div>`);

    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const sessionPath = path.join("temp", sessionId);

    if (!fs.existsSync(sessionPath)) {
        fs.mkdirSync(sessionPath, { recursive: true });
    }

    try {
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
        const { version } = await fetchLatestBaileysVersion();
        
        const waClient = makeWASocket({
            version,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "fatal" }).child({ level: "fatal" }))
            },
            printQRInTerminal: false,
            logger: pino({ level: "fatal" }).child({ level: "fatal" }),
            browser: Browsers.ubuntu('Chrome'),
            syncFullHistory: false,
            generateHighQualityLinkPreview: true,
            shouldIgnoreJid: jid => isJidBroadcast(jid),
            getMessage: async key => ({})
        });

        if (!waClient.authState.creds.registered) {
            await delay(1500);
            const phoneNumber = num.replace(/[^0-9]/g, "");
            const code = await waClient.requestPairingCode(phoneNumber);
            
            activeClients.set(sessionId, {  
                client: waClient,  
                number: num,  
                authPath: sessionPath  
            });  

            res.send(`  
                <div style="margin-top: 20px; padding: 20px; background: #ffffff; border-radius: 10px; border: 2px solid #00ff00; box-shadow:0 0 20px rgba(0,255,0,0.7);">
                    <h2 style="color:#008000">Pairing Code: ${code}</h2>  
                    <p style="font-size: 18px; margin-bottom: 20px;">Save this code to pair your device</p>
                    <div class="instructions" style="background:#fff">
                        <p style="font-size: 16px;"><strong>To pair your device:</strong></p>
                        <ol>
                            <li>Open WhatsApp on your phone</li>
                            <li>Go to Settings → Linked Devices → Link a Device</li>
                            <li>Enter this pairing code when prompted</li>
                            <li>After pairing, start sending messages using the form below</li>
                        </ol>
                    </div>
                    <a href="/" style="display:inline-block;padding:10px 20px;border-radius:25px;border:2px solid #00ff00;box-shadow:0 0 15px rgba(0,255,0,0.7);text-decoration:none;color:#006b2d;font-weight:700;">Go Back to Home</a>  
                </div>  
            `);  
        }  

        waClient.ev.on("creds.update", saveCreds);  
        waClient.ev.on("connection.update", async (s) => {  
            const { connection, lastDisconnect } = s;  
            if (connection === "open") {  
                // changed to concatenation to avoid accidental nested-template parsing issues
                console.log('WhatsApp Connected for ' + num + '! Session ID: ' + sessionId);
            } else if (connection === "close" && lastDisconnect?.error?.output?.statusCode !== 401) {  
                console.log('Reconnecting for Session ID: ' + sessionId + '...');
                await delay(10000);  
                initializeClient(sessionId, num, sessionPath);  
            }  
        });

    } catch (err) {
        console.error("Error in pairing:", err);
        res.send(`<div style="padding: 20px; background: rgba(80,0,0,0.08); border-radius: 10px; border: 2px solid #ff5555;">
                    <h2>Error: ${err.message}</h2><br><a href="/">Go Back</a>
                  </div>`);
    }
});

async function initializeClient(sessionId, num, sessionPath) {
    try {
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
        const { version } = await fetchLatestBaileysVersion();
        
        const waClient = makeWASocket({
            version,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "fatal" }).child({ level: "fatal" }))
            },
            printQRInTerminal: false,
            logger: pino({ level: "fatal" }).child({ level: "fatal" }),
            browser: Browsers.ubuntu('Chrome'),
            syncFullHistory: false
        });

        activeClients.set(sessionId, {  
            client: waClient,  
            number: num,  
            authPath: sessionPath  
        });  

        waClient.ev.on("creds.update", saveCreds);  
        waClient.ev.on("connection.update", async (s) => {  
            const { connection, lastDisconnect } = s;  
            if (connection === "open") {  
                console.log('Reconnected successfully for Session ID: ' + sessionId);
            } else if (connection === "close" && lastDisconnect?.error?.output?.statusCode !== 401) {  
                console.log('Reconnecting again for Session ID: ' + sessionId + '...');
                await delay(10000);  
                initializeClient(sessionId, num, sessionPath);  
            }  
        });

    } catch (err) {
        console.error('Reconnection failed for Session ID: ' + sessionId, err);
    }
}

/* ===================== GROUP LIST API (ADDED) ===================== */
app.get("/get-groups", async (req, res) => {
    try {
        // Pick the first active session (same logic as send-message below)
        let sessionId; let clientInfo;
        for (const [key, value] of activeClients.entries()) { sessionId = key; clientInfo = value; break; }
        if (!sessionId || !clientInfo) return res.status(400).json({ error: "No active WhatsApp session found" });

        const waClient = clientInfo.client;
        const groupsMeta = await waClient.groupFetchAllParticipating();
        const groupsArr = Object.values(groupsMeta || {});
        const result = [];
        for (const g of groupsArr) {
            let pic = null;
            try {
                pic = await waClient.profilePictureUrl(g.id, "image");
            } catch { pic = null; }
            result.push({ id: g.id, name: g.subject, profilePic: pic });
        }
        res.json(result);
    } catch (e) {
        console.error("get-groups error:", e);
        res.status(500).json({ error: "Failed to fetch groups" });
    }
});

/* ===================== SEND MESSAGE (ENHANCED) ===================== */
app.post("/send-message", upload.single("messageFile"), async (req, res) => {
    const { target, targetType, delaySec, prefix, groupIds } = req.body;
    const taskId = `task_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    
    // Find the most recent session (same logic kept)
    let sessionId;
    let clientInfo;
    for (const [key, value] of activeClients.entries()) {
        sessionId = key;
        clientInfo = value;
        break; // Use the first active session
    }

    if (!sessionId || !clientInfo) {
        return res.send(`<div class="box"><h2>Error: No active WhatsApp session found</h2><br><a href="/">Go Back</a></div>`);
    }

    const { client: waClient } = clientInfo;
    const filePath = req.file?.path;

    if (!targetType || !delaySec || !filePath) {
        return res.send(`<div class="box"><h2>Error: Missing required fields</h2><br><a href="/">Go Back</a></div>`);
    }

    // Build recipients respecting Number vs Group (multi-select)
    let recipients = [];
    if (targetType === "group") {
        if (!groupIds) {
            return res.send(`<div class="box"><h2>Error: Please select at least one group</h2><br><a href="/">Go Back</a></div>`);
        }
        recipients = groupIds.split(",").map(id => id.trim()).filter(Boolean); // already g.us ids
    } else {
        if (!target) {
            return res.send(`<div class="box"><h2>Error: Target number is required</h2><br><a href="/">Go Back</a></div>`);
        }
        recipients = [target + "@s.whatsapp.net"];
    }

    try {
        const messages = fs.readFileSync(filePath, "utf-8").split("\n").filter(msg => msg.trim() !== "");
        let index = 0;

        // Store task information
        const taskInfo = {
            sessionId,
            isSending: true,
            stopRequested: false,
            totalMessages: messages.length,
            sentMessages: 0,
            target: targetType === "group" ? `Groups: ${recipients.length}` : target,
            startTime: new Date()
        };
        
        activeTasks.set(taskId, taskInfo);
        
        // Save task ID to localStorage via client
        res.send(`<script>
                    localStorage.setItem('wa_task_id', '${taskId}');
                    window.location.href = '/task-status?taskId=${taskId}';
                  </script>`);
        
        // Start sending messages (cycles through file, sends to all selected recipients per cycle)
        while (taskInfo.isSending && !taskInfo.stopRequested) {  
            let msg = messages[index];  
            if (prefix && prefix.trim() !== "") {  
                msg = prefix.trim() + " " + msg;
            }  

            for (const r of recipients) {
                const recipient = targetType === "group" ? r : r; // r already jid
                await waClient.sendMessage(recipient, { text: msg });  
                console.log('[' + taskId + '] Sent message to ' + recipient);  
                taskInfo.sentMessages++;
                // small spacing to avoid flood
                await delay(400);
            }

            index = (index + 1) % messages.length;  
            await delay(delaySec * 1000);  
        }  

        // Update task status when done
        taskInfo.endTime = new Date();
        taskInfo.isSending = false;

    } catch (error) {
        console.error('[' + taskId + '] Error:', error);
        const taskInfo = activeTasks.get(taskId) || {};
        taskInfo.error = error.message;
        taskInfo.isSending = false;
        activeTasks.set(taskId, taskInfo);
    } finally {
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    }
});

/* ===================== TASK STATUS (UNCHANGED THEME) ===================== */
app.get("/task-status", (req, res) => {
    const taskId = req.query.taskId;
    if (!taskId || !activeTasks.has(taskId)) {
        return res.send(`<div class="box"><h2>Error: Invalid Task ID</h2><br><a href="/">Go Back</a></div>`);
    }

    const taskInfo = activeTasks.get(taskId);
    const pct = Math.min(100, Math.floor((taskInfo.sentMessages / taskInfo.totalMessages) * 100));

    res.send(`
        <html>
        <head>
            <title>Task Status</title>
            <style>
                body { background: #ffffff; color: #000; font-family: Segoe UI, Tahoma, sans-serif; text-align: center; padding: 20px; }
            </style>
        </head>
        <body>
            <div class="container">
                <h1 style="color:#008000;text-shadow:0 0 6px rgba(0,255,0,0.4)">Task Status</h1>
                
                <div class="status-box">
                    <div class="task-id" style="font-size:22px;background:#fff;padding:12px;border-radius:20px;border:2px solid #00ff00;display:inline-block;margin: 10px 0;box-shadow:0 0 15px rgba(0,255,0,0.6);">Your Task ID: ${taskId}</div>
                    
                    <div class="status-item" style="font-size:20px;margin:10px 0;">
                        Status: <span class="status-value" style="font-weight:bold;color:#0a8f2a;">${taskInfo.isSending ? 'RUNNING' : taskInfo.stopRequested ? 'STOPPED' : 'COMPLETED'}</span>
                    </div>
                    
                    <div class="status-item" style="font-size:20px;margin:10px 0;">
                        Target: <span class="status-value" style="font-weight:bold;color:#0a8f2a;">${taskInfo.target}</span>
                    </div>
                    
                    <div class="status-item" style="font-size:20px;margin:10px 0;">
                        Messages Sent: <span class="status-value" style="font-weight:bold;color:#0a8f2a;">${taskInfo.sentMessages} / ${taskInfo.totalMessages}</span>
                    </div>
                    
                    <div class="progress-container">
                        <div class="progress-bar" style="width:${pct}%"></div>
                    </div>
                    
                    <div class="status-item" style="font-size:18px;margin:10px 0;">
                        Start Time: <span class="status-value" style="font-weight:bold;color:#0a8f2a;">${taskInfo.startTime.toLocaleString()}</span>
                    </div>
                    
                    ${taskInfo.endTime ? `
                    <div class="status-item" style="font-size:18px;margin:10px 0;">
                        End Time: <span class="status-value" style="font-weight:bold;color:#0a8f2a;">${taskInfo.endTime.toLocaleString()}</span>
                    </div>
                    ` : ''}
                    
                    ${taskInfo.error ? `
                    <div class="status-item" style="color:#ff5555;font-size:18px;">
                        Error: ${taskInfo.error}
                    </div>
                    ` : ''}
                    
                    <form action="/stop-task" method="POST" style="margin-top:20px;">
                        <input type="hidden" name="taskId" value="${taskId}">
                        <button type="submit" style="background:#ff4d4d;border:none;color:#fff;border-radius:20px;padding:12px 22px;cursor:pointer;box-shadow:0 0 15px rgba(255,0,0,0.5);font-weight:700;">
                            Stop This Task
                        </button>
                    </form>
                </div>
                
                <a href="/" style="display:inline-block;margin-top:20px;padding:10px 20px;border-radius:25px;border:2px solid #00ff00;box-shadow:0 0 15px rgba(0,255,0,0.7);text-decoration:none;color:#006b2d;font-weight:700;">Return to Home</a>
            </div>
        </body>
        </html>
    `);
});

/* ===================== STOP TASK (UNCHANGED) ===================== */
app.post("/stop-task", async (req, res) => {
    const { taskId } = req.body;

    if (!activeTasks.has(taskId)) {
        return res.send(`<div class="box"><h2>Error: Invalid Task ID</h2><br><a href="/">Go Back</a></div>`);
    }

    try {
        const taskInfo = activeTasks.get(taskId);
        taskInfo.stopRequested = true;
        taskInfo.isSending = false;
        taskInfo.endTime = new Date();

        res.send(`  
            <div class="box">  
                <h2>Task ${taskId} stopped successfully</h2>
                <p>Messages sent: ${taskInfo.sentMessages}</p>
                <p>Start time: ${taskInfo.startTime.toLocaleString()}</p>
                <p>End time: ${taskInfo.endTime.toLocaleString()}</p>
                <br><a href="/">Go Back to Home</a>  
            </div>  
        `);

    } catch (error) {
        console.error(`Error stopping task ${taskId}:`, error);
        res.send(`<div class="box"><h2>Error stopping task</h2><p>${error.message}</p><br><a href="/">Go Back</a></div>`);
    }
});

/* ===================== GRACEFUL SHUTDOWN (UNCHANGED) ===================== */
process.on('SIGINT', () => {
    console.log('Shutting down gracefully...');
    activeClients.forEach(({ client }, sessionId) => {
        try { client.end(); } catch {}
        console.log('Closed connection for Session ID: ' + sessionId);
    });
    process.exit();
});

/* ===================== START SERVER ===================== */
app.listen(PORT, () =>20442 {
    console.log('Server running on http://localhost:' + PORT);
});