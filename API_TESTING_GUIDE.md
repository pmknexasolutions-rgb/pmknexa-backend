# PMK Nexa Backend — Local Setup & API Testing Guide

## 1. Local Setup

```bash
cd pmknexa-backend
npm install
cp .env.example .env
```

Fill in `.env` with your real **MongoDB Atlas** connection string (`MONGODB_URI`) and **SMTP** credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`).

Start the server:

```bash
npm run dev
# or for production:
npm start
```

---

## 2. Endpoints & Example Requests

### Health Check — `GET /api/health`

```bash
curl -i http://localhost:5000/api/health
```

**Expected `200 OK`:**
```json
{
  "ok": true,
  "status": "healthy",
  "database": "connected",
  "timestamp": "2026-12-15T07:00:00.000Z"
}
```

---

### Contact Enquiry — `POST /api/v1/contact`

```bash
curl -X POST http://localhost:5000/api/v1/contact \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Contact",
    "company": "Example Corp",
    "email": "test.contact@example.com",
    "phone": "+91 90000 00001",
    "topic": "General enquiry",
    "message": "Testing contact enquiry persistence.",
    "sourceRoute": "#contact",
    "website": ""
  }'
```

**Expected `201 Created`:**
```json
{
  "ok": true,
  "id": "...",
  "enquiryStatus": "new",
  "emailNotificationStatus": "sent",
  "internalEmailStatus": "sent",
  "visitorEmailStatus": "sent",
  "message": "Your enquiry has been received and confirmation emails were sent."
}
```

---

### Project Enquiry — `POST /api/v1/project-enquiries`

```bash
curl -X POST http://localhost:5000/api/v1/project-enquiries \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Planner",
    "company": "Example Logistics",
    "email": "test.planner@example.com",
    "phone": "+91 90000 00002",
    "service": "Proposal",
    "sourceRoute": "#planner",
    "message": "Need custom workflow automation.",
    "plannerEstimate": {
      "selectedServices": ["Event Operations", "Technical Solutions"],
      "companySize": "20-100 people",
      "durationMonths": 3,
      "monthlyHours": 40,
      "reductionPercent": 35
    },
    "website": ""
  }'
```

**Expected `201 Created`:** Includes server-computed `plannerEstimate.estimatedHoursSaved` (`42`).

---

### Career Application with Résumé Upload — `POST /api/v1/applications`

```bash
curl -X POST http://localhost:5000/api/v1/applications \
  -F "jobId=fullstack-eng" \
  -F "roleTitle=Full-Stack Web & Cloud Developer" \
  -F "name=Test Candidate" \
  -F "email=test.candidate@example.com" \
  -F "phone=+91 90000 00003" \
  -F "experience=2 Years" \
  -F "portfolioUrl=https://github.com/example" \
  -F "message=Test application summary." \
  -F "resume=@sample-resume.pdf;type=application/pdf"
```

**Expected `201 Created`:**
```json
{
  "ok": true,
  "id": "...",
  "applicationStatus": "received",
  "resume": {
    "originalFilename": "sample-resume.pdf",
    "contentType": "application/pdf",
    "sizeBytes": 12345
  },
  "emailNotificationStatus": "sent",
  "internalEmailStatus": "sent",
  "visitorEmailStatus": "sent",
  "message": "Your application and résumé have been received and confirmation emails were sent."
}
```

**Negative test cases:**
- Spoofed signature (`.pdf` containing plain text) → `400 VALIDATION_ERROR`
- File > 5 MB → `413 FILE_TOO_LARGE`
- Missing `resume` or required field → `400 VALIDATION_ERROR`

---

### Newsletter Subscribe — `POST /api/v1/newsletter/subscribe`

```bash
curl -X POST http://localhost:5000/api/v1/newsletter/subscribe \
  -H "Content-Type: application/json" \
  -d '{"email": "test.reader@example.com", "source": "journal", "website": ""}'
```

- First call: **`201 Created`** (`"status": "subscribed"`)
- Duplicate active call: **`200 OK`** (`"status": "already_subscribed"`)
- Unsubscribe via link/token (`GET /api/v1/newsletter/unsubscribe?token=<64-hex-token>`): **`200 OK`** (`"status": "unsubscribed"`)
- Re-subscribing after unsubscribe: **`200 OK`** (`"status": "resubscribed"`)

---

### Rate Limit Test

Sending more than 5 `POST` submissions within 15 minutes from the same IP returns **`429 Too Many Requests`** (`"code": "SUBMISSION_RATE_LIMITED"`).
