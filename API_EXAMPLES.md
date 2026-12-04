# Dewey API Examples (`curl`)

All examples assume the API is running locally at `http://localhost:3000`.

## 1. Health & Readiness

```bash
curl -s http://localhost:3000/health | jq
curl -s http://localhost:3000/ready | jq
```

## 2. Register User + Organization

```bash
curl -s -X POST http://localhost:3000/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Alice Doe",
    "email": "alice@acme.io",
    "password": "StrongPassword123!",
    "orgName": "Acme Corp",
    "orgSlug": "acme-corp"
  }' | jq
```

Save the returned `accessToken` and `org.id`:

```bash
export TOKEN="<accessToken>"
export ORG_ID="<org.id>"
```

## 3. Create a Scoped API Key

```bash
curl -s -X POST "http://localhost:3000/v1/orgs/${ORG_ID}/api-keys" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Production Widget Key",
    "scopes": ["chat:read", "docs:read"]
  }' | jq
```

## 4. Upload a Document (Multipart File)

```bash
curl -s -X POST http://localhost:3000/v1/documents \
  -H "Authorization: Bearer ${TOKEN}" \
  -F "file=@./README.md;type=text/markdown" \
  -F "title=Dewey README" | jq
```

Poll ingestion stage and progress:

```bash
curl -s "http://localhost:3000/v1/documents/<docId>/status" \
  -H "Authorization: Bearer ${TOKEN}" | jq
```

## 5. Streaming Chat over SSE (`curl -N`)

```bash
curl -N -X POST http://localhost:3000/v1/chat \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "message": "How does Dewey enforce tenant isolation?"
  }'
```

## 6. Usage & Cost Analytics

```bash
curl -s "http://localhost:3000/v1/orgs/${ORG_ID}/usage?days=30" \
  -H "Authorization: Bearer ${TOKEN}" | jq
```

## 7. Toggle Per-Tenant PII Redaction

```bash
curl -s -X PATCH "http://localhost:3000/v1/orgs/${ORG_ID}/settings" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"piiRedactionEnabled": true}' | jq
```
