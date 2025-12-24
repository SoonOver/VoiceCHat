const express = require('express');
const cors = require('cors');
const path = require('path');
const app = express();

// Configuration
const SECRET_KEY = process.env.SECRET || "pico123";

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Data Store (In Memory)
let positions = {};      // { uuid: {x,y,z,name...} }
let pendingPins = {};    // { "1234": { status: "waiting" } } -> { "1234": { status: "claimed", uuid: "...", name: "..." } }
let lastUpdate = Date.now();

// cleanup old pins
setInterval(() => {
    const now = Date.now();
    for (const [pin, data] of Object.entries(pendingPins)) {
        if (now - data.timestamp > 600000) { // 10 mins expire
            delete pendingPins[pin];
        }
    }
}, 60000);

// ==========================================
//  End points for MINECRAFT PLUGIN (The "Source")
// ==========================================

// 1. Plugin sends player positions every second
app.post('/api/update', (req, res) => {
    const auth = req.headers['authorization'];
    if (auth !== SECRET_KEY) return res.status(403).send("Forbidden");

    positions = req.body; // Full sync
    lastUpdate = Date.now();
    res.send("OK");
});

// 2. Plugin claims a PIN (Player typed /voice <pin>)
app.post('/api/claim', (req, res) => {
    const auth = req.headers['authorization'];
    if (auth !== SECRET_KEY) return res.status(403).send("Forbidden");

    const { pin, uuid, name } = req.body;

    if (pendingPins[pin]) {
        pendingPins[pin] = { status: "claimed", uuid, name, timestamp: Date.now() };
        console.log(`[PIN] ${name} claimed PIN ${pin}`);
        res.send("Claimed");
    } else {
        res.status(404).send("Invalid PIN");
    }
});

// ==========================================
//  End points for WEB CLIENT (The "Listener")
// ==========================================

// 1. Browser requests a new unique PIN to display
app.get('/api/get_pin', (req, res) => {
    // Generate simple 4 digit pin
    let pin;
    do {
        pin = Math.floor(1000 + Math.random() * 9000).toString();
    } while (pendingPins[pin]);

    pendingPins[pin] = { status: "waiting", timestamp: Date.now() };
    res.json({ pin });
});

// 2. Browser checks if their PIN has been claimed
app.get('/api/check_pin/:pin', (req, res) => {
    const pin = req.params.pin;
    const data = pendingPins[pin];

    if (!data) return res.json({ status: "invalid" });
    res.json(data); // Returns { status: "waiting" } or { status: "claimed", uuid, name }
});

// 3. Browser gets positions to draw volume
app.get('/api/positions', (req, res) => {
    // If server hasn't updated in 10s, assume offline
    if (Date.now() - lastUpdate > 10000) return res.json({});
    res.json(positions);
});

// Serve UI
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
    console.log(`PicoVoice Server running on port ${port}`);
});
