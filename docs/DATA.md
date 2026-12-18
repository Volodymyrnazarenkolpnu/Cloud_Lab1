Схема - (message_id, sensor_id, sensor_type, value, unit, lat, lon, is_anomaly, blob_url, measured_at) \
curl -i -X POST "http://74.248.120.236/api/telemetry" \\ \
  -H "Content-Type: application/json" \\ \
  -H "x-api-key: lab3_lab3" \\ \
  -d '{ \
    "sensor_id": "2", \
    "sensor_type": "temperature", \ 
    "value": 30, \
    "unit": "F", \
    "location": {"lat": 50.0, "lon": 20.0}, \
    "measured_at": "2026-12-01T12:27:28+00:00" \
  }' \
HTTP/1.1 202 Accepted \
Date: Fri, 18 Dec 2026 10:52:07 GMT \
Content-Type: application/json \
Transfer-Encoding: chunked \
Connection: keep-alive \
Server: Kestrel \
\ 
\ 
curl -i -X GET "http://74.248.120.236/api/sensors/2/history" \
HTTP/1.1 200 OK \
Date: Fri, 18 Dec 2026 10:52:33 GMT \
Content-Type: application/json \
Transfer-Encoding: chunked \ 
Connection: keep-alive \ 
Server: Kestrel \ 

[{"sensor_id":"2","sensor_type":"temperature","value":-1.1111111111111112,"unit":"C","lat":"50.00000000","lon":"20.00000000","is_anomaly":0,"blob_url":null,"measured_at":"2026-12-01T12:27:28.000Z"}] \
\
\
Підключення функцій до БД обмежені і в цьому проблема, бо якщо сервер може надсилати повідомлення по черзі, а усі функції надсилають 1 повідомлення по 1 під'єднанню.
