const { app } = require("@azure/functions");
const db = require("../db");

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
      const [rows] = await db.execute(sql, params);
      return { status: 200, jsonBody: rows };
    } catch (err) {
      return { status: 500, jsonBody: { error: err.message } };
    }
  }
});