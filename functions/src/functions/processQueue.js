const { app } = require("@azure/functions");
const { CosmosClient } = require("@azure/cosmos");
const db = require("../db");

let cosmosContainer = null;
if (process.env.COSMOS_CONNECTION_STRING) {
  const cosmosClient = new CosmosClient(process.env.COSMOS_CONNECTION_STRING);
  cosmosContainer = cosmosClient.database("raw_telemetry").container("measurements");
}


app.storageQueue("processQueue", {
  queueName: "telemetry-queue",
  connection: "AzureWebJobsStorage",
  handler: async (queueItem, context) => {
    let data;
    if (typeof queueItem === "object" && queueItem !== null) {
      data = queueItem; 
    } else if (typeof queueItem === "string") {
      try {
        data = JSON.parse(queueItem);
      } catch {
        data = JSON.parse(Buffer.from(queueItem, "base64").toString("utf-8"));
      }
    }

    if (!data || !data.sensor_id || !data.sensor_type || !data.location || !data.measured_at) {
      throw new Error("missing required fields");
    }

    const measuredDate = new Date(data.measured_at);
    if (isNaN(measuredDate.getTime())) {
      throw new Error(`Invalid timestamp: ${data.measured_at}`);
    }

    let processedValue = Number(data.value);
    if (isNaN(processedValue)) {
      throw new Error(`Invalid numeric value: ${data.value}`);
    }

    let processedUnit = data.unit;
    let isAnomaly = false;

    switch (data.sensor_type) {
      case "temperature":
        if (data.unit === "F") {
          processedValue = (processedValue - 32) * (5 / 9);
          processedUnit = "C";
        }
        if (processedValue > 50 || processedValue < -20) isAnomaly = true;
        break;

      case "humidity":
        if (processedValue < 0 || processedValue > 100) {
          throw new Error(`Invalid humidity: ${processedValue}`);
        }
        if (processedValue > 90) isAnomaly = true;
        break;

      case "light":
        if (processedValue < 0) throw new Error("cannot be negative");
        if (processedValue > 80000) isAnomaly = true;
        break;

      case "camera":
        break;

      default:
        throw new Error(`Unknown sensor type: ${data.sensor_type}`);
    }

    const sql = `
      INSERT IGNORE INTO sensor_measurements
      (message_id, sensor_id, sensor_type, value, unit, lat, lon, is_anomaly, blob_url, measured_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await db.execute(sql, [
      data.message_id || context.invocationId,
      String(data.sensor_id),
      data.sensor_type,
      processedValue,
      processedUnit,
      data.location.lat,
      data.location.lon,
      isAnomaly ? 1 : 0,
      data.blob_url || null,
      measuredDate
    ]);

    let cosmosPromise = Promise.resolve();
    if (cosmosContainer) {
      const rawDocument = {
        id: `${data.sensor_id}_${measuredDate.toISOString()}`,
        sensor_id: String(data.sensor_id),
        sensor_type: data.sensor_type,
        value: data.value,
        unit: data.unit,
        location: data.location,
        blob_url: data.blob_url || null,
        measured_at: measuredDate.toISOString(),
        message_id: data.message_id || context.invocationId
      };
      cosmosPromise = cosmosContainer.items.upsert(rawDocument);
    }
  }
});