const { app } = require("@azure/functions");
const { QueueClient } = require("@azure/storage-queue");

const dbQueueClient = new QueueClient(process.env.AzureWebJobsStorage, "db-write-queue");

app.storageQueue("processQueue", {
  queueName: "telemetry-queue",
  connection: "AzureWebJobsStorage",
  handler: async (queueItem, context) => {
    const rawText = Buffer.from(queueItem, "base64").toString("utf-8");
    const data = JSON.parse(rawText);

    let processedValue = data.value;
    let processedUnit = data.unit;
    let isAnomaly = false;

    switch (data.sensor_type) {
      case "temperature":
        if (data.unit === "F") {
          processedValue = (data.value - 32) * (5 / 9);
          processedUnit = "C";
        }
        if (processedValue > 50 || processedValue < -20) isAnomaly = true;
        break;

      case "humidity":
        if (data.value < 0 || data.value > 100) {
          throw new Error(`Invalid value: ${data.value}`);
        }
        if (data.value > 90) isAnomaly = true;
        break;

      case "light":
        if (data.value < 0) throw new Error("cannot be negative");
        if (data.value > 80000) isAnomaly = true;
        break;
    }

    const processedRecord = {
      message_id: data.message_id,
      sensor_id: data.sensor_id,
      sensor_type: data.sensor_type,
      value: processedValue,
      unit: processedUnit,
      lat: data.location.lat,
      lon: data.location.lon,
      is_anomaly: isAnomaly ? 1 : 0,
      blob_url: data.blob_url || null,
      measured_at: data.measured_at
    };

    await dbQueueClient.createIfNotExists();
    await dbQueueClient.sendMessage(
      Buffer.from(JSON.stringify(processedRecord)).toString("base64")
    );

    context.log(`processed ${data.sensor_type} `);
  }
});