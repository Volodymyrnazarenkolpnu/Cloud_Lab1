const { app } = require("@azure/functions");
const { QueueClient } = require("@azure/storage-queue");
const crypto = require("crypto");

const API_KEY = process.env.API_KEY || "lab3_lab3";
const queueClient = new QueueClient(process.env.AzureWebJobsStorage, "telemetry-queue");

const ALLOWED_TYPES = ["temperature", "humidity", "light", "camera"];

app.http("ingest", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "telemetry",
  handler: async (request, context) => {
    const apiKey = request.headers.get("x-api-key");
    if (apiKey !== API_KEY) {
      return { status: 401, jsonBody: { error: "Invalid api key" } };
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return { status: 400, jsonBody: { error: "JSON" } };
    }

    const { sensor_id, sensor_type, value, unit, location, measured_at } = body;

    if (
      !sensor_id ||
      !ALLOWED_TYPES.includes(sensor_type) ||
      typeof value !== "number" ||
      !unit ||
      !location?.lat ||
      !location?.lon ||
      !measured_at ||
      isNaN(Date.parse(measured_at))
    ) {
      return {
        status: 400,
        jsonBody: { error: "Missing or invalid required fields." }
      };
    }

    const messageId = crypto.randomUUID();
    const queuePayload = { message_id: messageId, ...body };

    await queueClient.createIfNotExists();
    await queueClient.sendMessage(
      Buffer.from(JSON.stringify(queuePayload)).toString("base64")
    );

    return {
      status: 202,
      jsonBody: {
        status: "Accepted",
        message_id: messageId,
        received_at: new Date().toISOString()
      }
    };
  }
});