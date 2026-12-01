const mysql = require("mysql2/promise");

const requiredEnv = ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"];
for (const envVar of requiredEnv) {
  if (!process.env[envVar]) {
    console.error(`Missing environment variable ${envVar}`);
  }
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "WEB",
  port: 3306,

  connectionLimit: 5,
  waitForConnections: true,
  queueLimit: 0,

  ssl: (process.env.DB_HOST && process.env.DB_HOST !== "localhost")
    ? { rejectUnauthorized: false }
    : undefined
});

(async () => {
  try {
    const createTableSql = `
      CREATE TABLE IF NOT EXISTS sensor_measurements (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        message_id VARCHAR(36) NOT NULL,
        sensor_id VARCHAR(64) NOT NULL,
        sensor_type VARCHAR(32) NOT NULL,
        value DOUBLE NOT NULL,
        unit VARCHAR(16) NOT NULL,
        lat DECIMAL(10, 8) NOT NULL,
        lon DECIMAL(11, 8) NOT NULL,
        is_anomaly TINYINT(1) DEFAULT 0,
        blob_url VARCHAR(512) NULL,
        measured_at DATETIME NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_sensor_time (sensor_id, measured_at),
        INDEX idx_sensor_history (sensor_id, measured_at DESC)
      ) ENGINE=InnoDB;
    `;
    await pool.execute(createTableSql);
    console.log("table ready.");
  } catch (err) {
    console.warn(err.message);
  }
})();

module.exports = pool;