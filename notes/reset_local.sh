#!/bin/bash
# Reset local sample events + rooms for QA (local 8803 only).
cd /workspace/gravcap-events/app
O=$(python3 -c "import json;print(json.load(open('/tmp/qa_tokens.json'))['owner'])")
H=(-H "cookie: gc_session=$O" -H "origin: http://localhost:8803" -H "content-type: application/json")
for a in remove load; do curl -s -X POST "${H[@]}" -d "{\"action\":\"$a\"}" localhost:8803/api/events/admin/sample; done
curl -s -X POST "${H[@]}" -d '{"action":"remove"}' localhost:8803/api/rooms/sample
CI=1 npx wrangler d1 execute gravcap-backoffice --local --command "DELETE FROM settings WHERE key='rooms_sample_loaded'; DELETE FROM event_rate; DELETE FROM event_emails;" >/dev/null 2>&1
curl -s "${H[@]}" localhost:8803/api/rooms/me >/dev/null; echo reset
