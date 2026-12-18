const { app } = require("@azure/functions");
const { CosmosClient } = require("@azure/cosmos");
const db = require("../db");
const {
  StorageSharedKeyCredential,
  generateBlobSASQueryParameters,
  BlobSASPermissions
} = require("@azure/storage-blob");

let cosmosContainer = null;
if (process.env.COSMOS_CONNECTION_STRING) {
  const cosmosClient = new CosmosClient(process.env.COSMOS_CONNECTION_STRING);
  cosmosContainer = cosmosClient.database("raw_telemetry").container("measurements");
}


function signCameraReadUrl(blobPath) {
  const accountName = process.env.CAMERA_STORAGE_ACCOUNT;
  const accountKey = process.env.CAMERA_STORAGE_KEY;
  const containerName = process.env.CAMERA_CONTAINER || "camera-snapshots";

  if (!blobPath || !accountName || !accountKey) return blobPath;

  const credential = new StorageSharedKeyCredential(accountName, accountKey);
  const sasToken = generateBlobSASQueryParameters(
    {
      containerName,
      blobName: blobPath,
      permissions: BlobSASPermissions.parse("r"),
      startsOn: new Date(Date.now() - 60 * 1000),
      expiresOn: new Date(Date.now() + 15 * 60 * 1000)
    },
    credential
  ).toString();

  return `https://${accountName}.blob.core.windows.net/${containerName}/${blobPath}?${sasToken}`;
}

app.http("getHistory", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "sensors/{sensor_id}/history",
  handler: async (request, context) => {
    const sensorId = request.params.sensor_id;
    const url = new URL(request.url);

    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const limit = Math.min(parseInt(url.searchParams.get("limit") || "50", 10), 500);
    const source = url.searchParams.get("source") || "mysql";

    try {
      if (source === "cosmos" && cosmosContainer) {
        let query = `SELECT TOP ${limit} c.sensor_id, c.sensor_type, c["value"], c.unit, c.location, c.blob_url, c.measured_at FROM c WHERE c.sensor_id = @sensorId`;
        const parameters = [{ name: "@sensorId", value: sensorId }];

        if (from && !isNaN(Date.parse(from))) {
          query += " AND c.measured_at >= @from";
          parameters.push({ name: "@from", value: new Date(from).toISOString() });
        }
        if (to && !isNaN(Date.parse(to))) {
          query += " AND c.measured_at <= @to";
          parameters.push({ name: "@to", value: new Date(to).toISOString() });
        }

        query += " ORDER BY c.measured_at DESC";

        const { resources } = await cosmosContainer.items
          .query({ query, parameters }, { partitionKey: sensorId })
          .fetchAll();

        return { status: 200, jsonBody: resources };
      }
    } catch (err) {
      return {status: 500, jsonBody:{error: err.message}}
    }
    let sql = `
      SELECT sensor_id, sensor_type, value, unit, lat, lon, is_anomaly, blob_url, measured_at
      FROM sensor_measurements
      WHERE sensor_id = ?
    `;
    const params = [sensorId];

    if (from && !isNaN(Date.parse(from))) {
      sql += " AND measured_at >= ?";
      params.push(new Date(from));
    }
    if (to && !isNaN(Date.parse(to))) {
      sql += " AND measured_at <= ?";
      params.push(new Date(to));
    }

    sql += " ORDER BY measured_at DESC LIMIT ?";
    params.push(limit);

    try {
      const formattedRows = rows.map((row) => {
        if (row.sensor_type === "camera" && row.blob_url) {
          return { ...row, blob_url: signCameraReadUrl(row.blob_url) };
        }
        return row;
      });

      return { status: 200, jsonBody: formattedRows };
      const [rows] = await db.execute(sql, params);
      return { status: 200, jsonBody: rows };
    } catch (err) {
      return { status: 500, jsonBody: { error: err.message } };
    }
  }
});