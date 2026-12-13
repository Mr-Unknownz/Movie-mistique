import makeWASocket, {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import pino from 'pino';
import axios from 'axios';
import http from 'http';
import fs from 'fs';

// ==========================================
// MOVIE MISTIQUE CONFIGURATION
// ==========================================
const BOT_NAME = "🎬 Movie Mistique";
const OWNER_NAME = "Bhashana Sandesh";
const PREFIX = ".";
const PORT = process.env.PORT || 3000;

let activeSock = null;
let isConnected = false;

// Public Domain / Sample Movie Database
const MOVIE_DATABASE = {
    "bigbuck": {
        title: "Big Buck Bunny (2008)",
        quality: "720p MP4",
        size: "158 MB",
        url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"
    },
    "sintel": {
        title: "Sintel - Open Movie (2010)",
        quality: "720p MP4",
        size: "120 MB",
        url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4"
    },
    "tears": {
        title: "Tears of Steel (2012)",
        quality: "720p MP4",
        size: "180 MB",
        url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4"
    }
};

// ==========================================
// 1. WHATSAPP BOT ENGINE
// ==========================================
async function startMovieMistique() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        auth: state,
        browser: ["Ubuntu", "Chrome", "20.0.04"]
    });

    activeSock = sock;

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === 'close') {
            isConnected = false;
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
            console.log('Connection closed. Reconnecting:', shouldReconnect);

            if (statusCode === DisconnectReason.loggedOut) {
                // Logged out වුණොත් පරණ session මකලා අලුතෙන් pair වෙන්න සූදානම් කිරීම
                fs.rmSync('auth_info_baileys', { recursive: true, force: true });
                startMovieMistique();
            } else if (shouldReconnect) {
                startMovieMistique();
            }
        } else if (connection === 'open') {
            isConnected = true;
            console.log(`\n✅ ${BOT_NAME} සාර්ථකව Connect විය! | Owner: ${OWNER_NAME}\n`);
        }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const remoteJid = msg.key.remoteJid;
        const pushName = msg.pushName || "Friend";

        const text = msg.message.conversation ||
                     msg.message.extendedTextMessage?.text || "";

        if (!text.startsWith(PREFIX)) return;

        const args = text.slice(PREFIX.length).trim().split(/ +/);
        const command = args.shift().toLowerCase();

        // .menu
        if (command === 'menu' || command === 'help') {
            const menuText = `
╔══════════════════════╗
   *${BOT_NAME}* 🍿
╚══════════════════════╝

👋 ආයුබෝවන් *${pushName}*!
මම *${BOT_NAME}* — ඔබේ Smart Movie Assistant.

📌 *Commands:*
┠ 🎬 *.list* - චිත්‍රපට ලැයිස්තුව
┠ 📥 *.movie <key>* - චිත්‍රපටයක් ලබාගැනීමට
┠ 🔗 *.dl <Direct MP4 URL>* - Link එකෙන් බාගැනීමට
┠ 👑 *.owner* - නිර්මාතෘ විස්තර

──────────────────────
👨‍💻 *Created by:* ${OWNER_NAME}
`;
            await sock.sendMessage(remoteJid, { text: menuText }, { quoted: msg });
        }

        // .owner
        else if (command === 'owner') {
            await sock.sendMessage(remoteJid, {
                text: `🎬 *Bot:* ${BOT_NAME}\n👨‍💻 *Owner:* ${OWNER_NAME}\n⚡ *Engine:* Baileys MD`
            }, { quoted: msg });
        }

        // .list
        else if (command === 'list') {
            let listText = `*🎬 ${BOT_NAME} — AVAILABLE MOVIES 🎬*\n\n`;
            for (const [key, movie] of Object.entries(MOVIE_DATABASE)) {
                listText += `🎥 *${movie.title}*\n`;
                listText += `   ├ 🎞️ ${movie.quality} | 📦 ${movie.size}\n`;
                listText += `   └ 👉 *.movie ${key}*\n\n`;
            }
            listText += `👨‍💻 *By:* ${OWNER_NAME}`;
            await sock.sendMessage(remoteJid, { text: listText }, { quoted: msg });
        }

        // .movie <key>
        else if (command === 'movie') {
            const key = args[0]?.toLowerCase();
            if (!key || !MOVIE_DATABASE[key]) {
                return await sock.sendMessage(remoteJid, {
                    text: `❌ නිවැරදි නමක් දෙන්න. උදා: *.movie bigbuck*\nලැයිස්තුවට *.list* යවන්න.`
                }, { quoted: msg });
            }

            const movie = MOVIE_DATABASE[key];
            await sock.sendMessage(remoteJid, {
                text: `⏳ *${movie.title}* යවමින් පවතී...`
            }, { quoted: msg });

            try {
                await sock.sendMessage(remoteJid, {
                    document: { url: movie.url },
                    mimetype: 'video/mp4',
                    fileName: `${movie.title} - Movie Mistique.mp4`,
                    caption: `🎬 *${movie.title}*\n📦 ${movie.size}\n\n✨ *${BOT_NAME}* by *${OWNER_NAME}*`
                }, { quoted: msg });
            } catch (err) {
                console.error(err);
                await sock.sendMessage(remoteJid, {
                    text: `⚠️ File එක යැවීමේදී දෝෂයක් ඇති විය.`
                }, { quoted: msg });
            }
        }

        // .dl <url>
        else if (command === 'dl') {
            const url = args[0];
            if (!url || !url.startsWith('http')) {
                return await sock.sendMessage(remoteJid, {
                    text: `❌ Direct MP4 URL එකක් ලබා දෙන්න.\nඋදා: *.dl https://example.com/sample.mp4*`
                }, { quoted: msg });
            }

            await sock.sendMessage(remoteJid, {
                text: `📥 Download කරමින් පවතී...`
            }, { quoted: msg });

            try {
                const head = await axios.head(url);
                const bytes = head.headers['content-length'];
                const mb = bytes ? (bytes / (1024 * 1024)).toFixed(2) : "N/A";

                await sock.sendMessage(remoteJid, {
                    document: { url },
                    mimetype: 'video/mp4',
                    fileName: `Movie_Mistique_Download.mp4`,
                    caption: `✅ *Done!*\n📦 Size: ${mb} MB\n\n🎬 *${BOT_NAME}* | *${OWNER_NAME}*`
                }, { quoted: msg });
            } catch (err) {
                console.error(err);
                await sock.sendMessage(remoteJid, {
                    text: `❌ Link එකෙන් වීඩියෝව ලබාගත නොහැක.`
                }, { quoted: msg });
            }
        }
    });
}

// ==========================================
// 2. WEB PAIR SITE (HTML + API)
// ==========================================
const HTML_PAGE = `<!DOCTYPE html>
<html lang="si">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Movie Mistique — WhatsApp Pair</title>
    <style>
        * { box-sizing: border-box; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; }
        body {
            margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
            background: radial-gradient(circle at top, #1e1b4b, #090d16); color: #fff; padding: 20px;
        }
        .card {
            background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12);
            backdrop-filter: blur(14px); border-radius: 20px; padding: 32px 26px; width: 100%; max-width: 400px;
            text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,0.6);
        }
        h1 { margin: 0 0 6px; font-size: 26px; color: #38bdf8; }
        .sub { font-size: 13px; color: #94a3b8; margin-bottom: 24px; }
        .badge {
            display: inline-block; padding: 5px 12px; border-radius: 99px; font-size: 12px;
            margin-bottom: 20px; font-weight: 600;
        }
        .online { background: rgba(34, 197, 94, 0.2); color: #4ade80; border: 1px solid #22c55e; }
        .offline { background: rgba(250, 204, 21, 0.15); color: #facc15; border: 1px solid #eab308; }
        input {
            width: 100%; padding: 14px; border-radius: 12px; border: 1px solid #334155;
            background: #0f172a; color: #fff; font-size: 16px; text-align: center; outline: none;
            margin-bottom: 14px; letter-spacing: 1px;
        }
        input:focus { border-color: #38bdf8; }
        button {
            width: 100%; padding: 14px; border-radius: 12px; border: none; font-size: 15px;
            font-weight: 700; cursor: pointer; background: linear-gradient(135deg, #0284c7, #6366f1);
            color: white; transition: 0.2s;
        }
        button:hover { opacity: 0.92; transform: translateY(-1px); }
        button:disabled { opacity: 0.5; cursor: not-allowed; }
        .code-box {
            margin-top: 22px; padding: 16px; border-radius: 14px; background: #0f172a;
            border: 1px dashed #38bdf8; display: none;
        }
        .code-text { font-size: 28px; font-weight: 800; letter-spacing: 4px; color: #38bdf8; margin: 6px 0; }
        .copy-btn {
            margin-top: 10px; padding: 8px 16px; font-size: 13px; width: auto;
            background: #1e293b; border: 1px solid #475569;
        }
        .msg { margin-top: 14px; font-size: 13px; color: #f87171; }
        .footer { margin-top: 26px; font-size: 12px; color: #64748b; }
    </style>
</head>
<body>
    <div class="card">
        <h1>🎬 Movie Mistique</h1>
        <div class="sub">WhatsApp Bot Pairing Portal</div>
        <div id="statusBadge" class="badge offline">Checking status...</div>

        <input type="text" id="phone" placeholder="94771234567" />
        <button id="pairBtn" onclick="getPairCode()">Get Pair Code</button>

        <div id="msg" class="msg"></div>

        <div class="code-box" id="codeBox">
            <div style="font-size:12px; color:#94a3b8;">ඔබේ WhatsApp Pair Code එක:</div>
            <div class="code-text" id="pairCode">XXXX-XXXX</div>
            <button class="copy-btn" onclick="copyCode()">📋 Copy Code</button>
            <div style="font-size:11px; color:#94a3b8; margin-top:10px;">
                WhatsApp → Linked Devices → Link with phone number instead ගිහින් මේ Code එක ගහන්න.
            </div>
        </div>

        <div class="footer">Developed by <b>Bhashana Sandesh</b></div>
    </div>

    <script>
        async function checkStatus() {
            try {
                const res = await fetch('/status');
                const data = await res.json();
                const badge = document.getElementById('statusBadge');
                if (data.connected) {
                    badge.className = 'badge online';
                    badge.innerText = '✅ Bot Already Connected';
                } else {
                    badge.className = 'badge offline';
                    badge.innerText = '⚡ Ready to Pair';
                }
            } catch (e) {}
        }
        checkStatus();
        setInterval(checkStatus, 4000);

        async function getPairCode() {
            const phone = document.getElementById('phone').value.trim();
            const btn = document.getElementById('pairBtn');
            const msg = document.getElementById('msg');
            const codeBox = document.getElementById('codeBox');

            msg.innerText = '';
            codeBox.style.display = 'none';

            if (!phone) {
                msg.innerText = 'කරුණාකර Country Code එක සමඟ අංකය ඇතුළත් කරන්න (උදා: 94771234567)';
                return;
            }

            btn.disabled = true;
            btn.innerText = 'Generating Code...';

            try {
                const res = await fetch('/pair?number=' + encodeURIComponent(phone));
                const data = await res.json();

                if (data.code) {
                    document.getElementById('pairCode').innerText = data.code;
                    codeBox.style.display = 'block';
                } else {
                    msg.innerText = data.error || 'දෝෂයක් ඇති විය.';
                }
            } catch (err) {
                msg.innerText = 'Server එක සමඟ සම්බන්ධ වීමට නොහැකි විය.';
            } finally {
                btn.disabled = false;
                btn.innerText = 'Get Pair Code';
            }
        }

        function copyCode() {
            const code = document.getElementById('pairCode').innerText.replace('-', '');
            navigator.clipboard.writeText(code);
            alert('Pair Code Copied: ' + code);
        }
    </script>
</body>
</html>`;

http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url, `http://${req.headers.host}`);

    // Main Web UI
    if (reqUrl.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(HTML_PAGE);
    }

    // Connection Status API
    if (reqUrl.pathname === '/status') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ connected: isConnected }));
    }

    // Pair Code Generator API
    if (reqUrl.pathname === '/pair') {
        res.writeHead(200, { 'Content-Type': 'application/json' });

        if (isConnected) {
            return res.end(JSON.stringify({ error: 'Bot දැනටමත් WhatsApp සමඟ Connect වී ඇත!' }));
        }

        const rawNumber = reqUrl.searchParams.get('number') || '';
        const cleanNumber = rawNumber.replace(/[^0-9]/g, '');

        if (cleanNumber.length < 10) {
            return res.end(JSON.stringify({ error: 'නිවැරදි WhatsApp අංකයක් ඇතුළත් කරන්න (උදා: 94771234567).' }));
        }

        try {
            if (!activeSock) {
                return res.end(JSON.stringify({ error: 'Bot ආරම්භ වෙමින් පවතී. තත්පර 5කින් නැවත උත්සාහ කරන්න.' }));
            }
            let code = await activeSock.requestPairingCode(cleanNumber);
            code = code?.match(/.{1,4}/g)?.join('-') || code;
            return res.end(JSON.stringify({ code }));
        } catch (err) {
            console.error('Pair Error:', err);
            return res.end(JSON.stringify({ error: 'Pair Code ලබාගත නොහැකි විය. අංකය පරීක්ෂා කර නැවත උත්සාහ කරන්න.' }));
        }
    }

    res.writeHead(404);
    res.end('Not Found');
}).listen(PORT, () => {
    console.log(`🌐 Movie Mistique Web Pair Portal running on port ${PORT}`);
    startMovieMistique();
});
