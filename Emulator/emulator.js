const fs = require("fs");
const path = require("path");


let fileConfig = {};
const configPath = path.join(__dirname, "config.json");
if (fs.existsSync(configPath)) {
    fileConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
}

const TARGET_URL = (process.env.TARGET_URL || fileConfig.targetUrl || "http://localhost:7071").replace(/\/$/, "");
const API_KEY = process.env.API_KEY || fileConfig.apiKey || "lab3_lab3";
const ENABLE_CAMERA = (process.env.ENABLE_CAMERA || String(fileConfig.enableCamera ?? true)) === "true";

function clampFrequency(val, fallback) {
    const num = parseInt(val ?? fallback, 10);
    return Math.min(Math.max(num, 20), 100);
}

const SENSORS = [
    {
        id: process.env.TEMP_SENSOR_ID || "temp-01",
        type: "temperature",
        unit: "F",
        intervalMs: clampFrequency(process.env.TEMP_INTERVAL_MS, 50),
        location: { lat: 50.4501, lon: 30.5234 },
        generateValue: () => Number((68 + Math.random() * 25).toFixed(2))
    },
{
    id: process.env.HUMIDITY_SENSOR_ID || "hum-01",
    type: "humidity",
    unit: "%",
    intervalMs: clampFrequency(process.env.HUMIDITY_INTERVAL_MS, 75),
    location: { lat: 50.4505, lon: 30.5240 },
    generateValue: () => Number((40 + Math.random() * 35).toFixed(2))
},
{
    id: process.env.LIGHT_SENSOR_ID || "light-01",
    type: "light",
    unit: "lux",
    intervalMs: clampFrequency(process.env.LIGHT_INTERVAL_MS, 90),
    location: { lat: 50.4510, lon: 30.5250 },
    generateValue: () => Math.round(200 + Math.random() * 5000)
}
];

const CAMERA_CONFIG = {
    id: process.env.CAMERA_SENSOR_ID || "cam-01",
    intervalMs: Math.min(Math.max(parseInt(process.env.CAMERA_INTERVAL_MS || "15000", 10), 10000), 30000),
    location: { lat: 50.4520, lon: 30.5260 },
    snapshotSizeKb: parseInt(process.env.CAMERA_SIZE_KB || "64", 10)
};

const stats = {
    sent: 0,
    errors: 0,
    cameraSnapshots: 0
};

let isRunning = true;

async function sendMeasurement(sensor) {
    const payload = {
        sensor_id: sensor.id,
        sensor_type: sensor.type,
        value: sensor.generateValue(),
        unit: sensor.unit,
        location: sensor.location,
        measured_at: new Date().toISOString()
    };

    try {
        const res = await fetch(`${TARGET_URL}/api/telemetry`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-key": API_KEY
            },
            body: JSON.stringify(payload)
        });

        if (res.status === 202 || res.ok) {
            stats.sent++;
        } else {
            stats.errors++;
            const errBody = await res.text();
            console.error(`[ERROR] ${sensor.id} -> HTTP ${res.status}: ${errBody}`);
        }
    } catch (err) {
        stats.errors++;
        console.error(`[NETWORK ERROR] ${sensor.id}: ${err.message}`);
    }
}

async function runSensorLoop(sensor) {
    console.log(`Started ${sensor.type} (${sensor.id}) | Frequency: ${sensor.intervalMs}ms`);
    while (isRunning) {
        await sendMeasurement(sensor);
        await new Promise((resolve) => setTimeout(resolve, sensor.intervalMs));
    }
}

function createMockJpegBuffer(sizeKb) {
    const sizeBytes = Math.min(sizeKb, 1024) * 1024;
    const buf = Buffer.alloc(sizeBytes, 0xab);
    buf[0] = 0xff; buf[1] = 0xd8; buf[2] = 0xff; buf[3] = 0xe0;
    buf[sizeBytes - 2] = 0xff; buf[sizeBytes - 1] = 0xd9;
    return buf;
}

async function sendCameraSnapshot() {
    try {
        const sasRes = await fetch(`${TARGET_URL}/api/camera/${CAMERA_CONFIG.id}/upload-url`, {
            method: "POST",
            headers: { "x-api-key": API_KEY }
        });

        if (!sasRes.ok) {
            throw new Error(`Failed to get SAS URL (HTTP ${sasRes.status}): ${await sasRes.text()}`);
        }

        const { upload_url, blob_path } = await sasRes.json();

        const imageBuffer = createMockJpegBuffer(CAMERA_CONFIG.snapshotSizeKb);

        const uploadRes = await fetch(upload_url, {
            method: "PUT",
            headers: {
                "x-ms-blob-type": "BlockBlob",
                "Content-Type": "image/jpeg"
            },
            body: imageBuffer
        });

        if (!uploadRes.ok) {
            throw new Error(`Blob upload failed (HTTP ${uploadRes.status}): ${await uploadRes.text()}`);
        }

        const telemetryPayload = {
            sensor_id: CAMERA_CONFIG.id,
            sensor_type: "camera",
            value: imageBuffer.length,
            unit: "bytes",
            location: CAMERA_CONFIG.location,
            blob_url: blob_path,
            measured_at: new Date().toISOString()
        };

        const ingestRes = await fetch(`${TARGET_URL}/api/telemetry`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-key": API_KEY
            },
            body: JSON.stringify(telemetryPayload)
        });

        if (ingestRes.status === 202 || ingestRes.ok) {
            stats.sent++;
            stats.cameraSnapshots++;
            console.log(`[CAMERA] Uploaded ${imageBuffer.length} bytes -> ${blob_path} (202 Accepted)`);
        } else {
            stats.errors++;
            console.error(`[CAMERA INGEST ERROR] HTTP ${ingestRes.status}`);
        }
    } catch (err) {
        stats.errors++;
        console.error(`[CAMERA ERROR] ${err.message}`);
    }
}

async function runCameraLoop() {
    console.log(`Started camera (${CAMERA_CONFIG.id}) | Frequency: ${CAMERA_CONFIG.intervalMs}ms`);
    while (isRunning) {
        await sendCameraSnapshot();
        await new Promise((resolve) => setTimeout(resolve, CAMERA_CONFIG.intervalMs));
    }
}

console.log(`Starting IoT Emulator targeting: ${TARGET_URL}`);

const statsInterval = setInterval(() => {
    console.log(`[STATS] Total Sent: ${stats.sent} | Camera Snapshots: ${stats.cameraSnapshots} | Errors: ${stats.errors}`);
}, 5000);

function shutdown() {
    if (!isRunning) return;
    isRunning = false;
    clearInterval(statsInterval);
    console.log(`\nStopping emulator...`);
    console.log(`[FINAL STATS] Total Sent: ${stats.sent} | Camera Snapshots: ${stats.cameraSnapshots} | Errors: ${stats.errors}`);
    process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const loops = SENSORS.map((s) => runSensorLoop(s));
if (ENABLE_CAMERA) {
    loops.push(runCameraLoop());
}

Promise.all(loops).catch((err) => {
    console.error("Fatal emulator error:", err);
    process.exit(1);
});
