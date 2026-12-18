Приклад запиту:
curl -i -X POST "http://74.248.120.236/api/telemetry" \\ \
  -H "Content-Type: application/json" \\ \
  -H "x-api-key: lab3_lab3" \\ \ 
  -d '{ \
    "sensor_id": "1", \ 
    "sensor_type": "temperature", \
    "value": 30, \ 
    "unit": "F", \
    "location": {"lat": 50.0, "lon": 20.0}, \
    "measured_at": "2026-12-01T12:27:26+00:00" \ 
  }' \
HTTP/1.1 202 Accepted \ 
Date: Fri, 18 Dec 2026 10:21:19 GMT \ 
Content-Type: application/json \ 
Transfer-Encoding: chunked \ 
Connection: keep-alive \ 
Server: Kestrel \
Приймач не обробляє запит для розділення помилок і зручного дебагінгу, а також щоб коли проблеми з прийняттям то не падала обробка, і навпаки.
