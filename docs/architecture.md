# Sahana Medicare: architecture and database

The diagrams are written in Mermaid, so GitHub shows them on this page. The `.mmd` files are the sources, and the `.svg` / `.png` files are ready to paste into reports.
Re-create the ER diagram after a schema change with `node scripts/er-diagram.mjs > docs/er-diagram.mmd`.

## 1. System architecture

```mermaid
flowchart LR
  subgraph Users
    P["Patient<br/>web / mobile browser<br/>si · en · ta"]
    S["Staff<br/>Admin · Doctor · Cashier · Reception"]
  end
  subgraph Web["Web app (React, served by nginx)"]
    PW["Patient pages<br/>doctors · booking · queue<br/>AI chat · voice"]
    SP["Staff portals"]
    SR["Web Speech API<br/>speech to text / text to speech"]
  end
  subgraph API["API server (Node.js, Express, Prisma)"]
    AUTH["Auth<br/>JWT · SMS code · roles"]
    BK["Booking & sessions"]
    Q["OPD queue"]
    PAY["Payments · payouts · revenue"]
    BOT["Chatbot engine<br/>tools + RAG (BM25)<br/>safety filter"]
    NOTI["Notifications<br/>+ scheduled jobs"]
  end
  DB[("PostgreSQL")]
  ML["ML service (FastAPI)<br/>wait-time model"]
  CL["Claude API"]
  OFF["Offline assistant<br/>(fallback)"]
  SMS["SMS gateway<br/>Notify.lk"]
  MAIL["Email (SMTP)"]
  BKP[("Nightly backups<br/>14 d · 8 w · 12 m")]

  P --> PW
  P --> SR
  S --> SP
  PW -->|HTTPS /api| API
  SP -->|HTTPS /api| API
  API --> DB
  Q -->|predict wait| ML
  BOT -->|messages + tools| CL
  BOT -.->|if Claude fails| OFF
  NOTI --> SMS
  NOTI --> MAIL
  DB -->|pg_dump 2:00 AM| BKP
```

| Part | Technology | Job |
|---|---|---|
| Web app | React 19, Vite, Tailwind CSS 4, i18next | Patient pages in Sinhala, English and Tamil; staff portals; voice through the browser Web Speech API |
| API server | Node.js 22, Express 5, TypeScript, Prisma | Business rules, security, chatbot, notifications, scheduled jobs |
| Database | PostgreSQL 16 | All records (26 tables, see section 3) |
| ML service | Python, FastAPI, scikit-learn | OPD wait-time prediction and retraining |
| AI | Claude API (prompt caching, tool use) + offline fallback | Patient assistant for text and voice |
| Messaging | Notify.lk SMS, SMTP email | Sign-in codes, booking confirmations, reminders, queue alerts |

## 2. Deployment

```mermaid
flowchart TB
  NET(("Internet<br/>HTTPS"))
  subgraph Host["Hospital server / cloud VM (docker compose)"]
    WEB["web<br/>nginx :8080<br/>static files + /api proxy<br/>security headers"]
    APIc["api<br/>Node.js :4000"]
    MLc["ml<br/>FastAPI :8000<br/>internal only, token"]
    DBc[("db<br/>PostgreSQL 16<br/>volume dbdata")]
    BK["backup<br/>pg_dump nightly<br/>volume backups"]
  end
  EXT1["Claude API"]
  EXT2["Notify.lk SMS"]
  EXT3["SMTP email"]
  OFFS[("Off-site copy<br/>e.g. Google Drive")]
  NET --> WEB --> APIc
  APIc --> DBc
  APIc --> MLc
  BK --> DBc
  BK -.->|BACKUP_COPY_CMD| OFFS
  APIc --> EXT1
  APIc --> EXT2
  APIc --> EXT3
```

## 3. Database (ER diagram)

Built from `backend/prisma/schema.prisma`. Legend: PK primary key, FK foreign key, UK unique. `||--o{` means one to many, and `|o` means the link is optional.

```mermaid
erDiagram
  User {
    Int id PK
    String fullName
    String email UK
    String phone
    String passwordHash
    enum role
    Boolean isActive
    DateTime createdAt
    DateTime lastLoginAt
  }
  Patient {
    Int id PK
    String fullName
    String nic UK
    String phone UK
    String email
    DateTime dateOfBirth
    enum gender
    enum preferredLanguage
    String passwordHash
    String bloodGroup
    String allergies
    String address
    DateTime createdAt
  }
  Specialty {
    Int id PK
    String nameEn UK
    String nameSi
    String nameTa
    String description
    String keywords
  }
  Doctor {
    Int id PK
    Int userId FK,UK
    Int specialtyId FK
    String title
    String fullName
    enum gender
    String photoUrl
    String slmcRegNo UK
    String qualifications
    Int experienceYears
    String bioEn
    String bioSi
    String bioTa
    String languagesSpoken
    Decimal channelingPrice
    Decimal doctorSharePercent
    Int avgConsultMins
    Boolean isActive
    Boolean isVisibleToPatients
    DateTime profileUpdatedAt
  }
  DoctorSchedule {
    Int id PK
    Int doctorId FK
    Int dayOfWeek
    String startTime
    String endTime
    String roomNo
    Int maxPatients
    Boolean isActive
  }
  ChannelSession {
    Int id PK
    Int doctorId FK
    Int scheduleId FK
    DateTime sessionDate
    String startTime
    String endTime
    String roomNo
    Int maxPatients
    Int bookedCount
    Int currentNo
    enum status
    String cancelReason
  }
  Appointment {
    Int id PK
    String referenceNo UK
    Int patientId FK
    Int sessionId FK
    Int serviceId FK
    Int bookedByUserId FK
    Int chatSessionId FK
    Int appointmentNo
    DateTime bookingDate
    String timeSlot
    enum bookingChannel
    enum status
    Decimal price
    Decimal doctorSharePercent
    String notes
    DateTime createdAt
    DateTime checkedInAt
    DateTime cancelledAt
    String cancelReason
  }
  ChatSession {
    Int id PK
    Int patientId FK
    enum language
    enum inputMode
    String provider
    Json state
    DateTime startedAt
    DateTime endedAt
  }
  ChatMessage {
    Int id PK
    Int chatSessionId FK
    Int suggestedSpecialtyId FK
    enum sender
    String messageText
    String audioUrl
    String detectedIntent
    Json cards
    DateTime createdAt
  }
  KnowledgeDocument {
    Int id PK
    Int uploadedByUserId FK
    Int specialtyId FK
    String title
    String content
    enum language
    String vectorId FK
    DateTime updatedAt
  }
  OpdSession {
    Int id PK
    Int doctorId FK
    DateTime sessionDate
    enum shift
    String department
    String roomNo
    Int doctorsOnDuty
    String tokenPrefix
    enum status
  }
  OpdQueueEntry {
    Int id PK
    Int opdSessionId FK
    Int patientId FK
    Int tokenNo
    enum priority
    DateTime arrivalTime
    DateTime consultStartTime
    DateTime consultEndTime
    enum status
  }
  QueuePrediction {
    Int id PK
    Int queueEntryId FK
    Int modelId FK
    Int queuePosition
    Float predictedWaitMins
    Float actualWaitMins
    DateTime predictedAt
  }
  MlModel {
    Int id PK
    String modelName
    String version
    String algorithm
    Float maeMinutes
    Json metrics
    DateTime trainedAt
    Boolean isActive
  }
  Notification {
    Int id PK
    Int patientId FK
    Int appointmentId FK
    Int queueEntryId FK
    enum channel
    enum type
    enum language
    String recipient
    String subject
    String message
    enum status
    String error
    Int attempts
    DateTime createdAt
    DateTime sentAt
  }
  Consultation {
    Int id PK
    Int doctorId FK
    Int patientId FK
    Int appointmentId FK,UK
    Int queueEntryId FK,UK
    String symptoms
    String diagnosis
    String doctorNotes
    DateTime followUpDate
    DateTime createdAt
  }
  PrescriptionItem {
    Int id PK
    Int consultationId FK
    String medicineName
    String dosage
    String frequency
    Int durationDays
  }
  DoctorLeave {
    Int id PK
    Int doctorId FK
    DateTime fromDate
    DateTime toDate
    String reason
    enum status
    Int approvedByUserId FK
    DateTime createdAt
    DateTime decidedAt
  }
  AuditLog {
    Int id PK
    Int userId FK
    String action
    String tableName
    String recordId FK
    Json oldValue
    Json newValue
    DateTime changedAt
  }
  Service {
    Int id PK
    Int createdByUserId FK
    String name
    String nameSi
    String nameTa
    String description
    enum category
    Decimal price
    Decimal doctorSharePercent
    Int durationMin
    Int dailyLimit
    Boolean isOnlineBookable
    Boolean needsDoctor
    String preparation
    Boolean isActive
  }
  Payment {
    Int id PK
    String receiptNo UK
    Int appointmentId FK
    Int queueEntryId FK
    Int collectedByUserId FK
    Int settlementId FK
    Decimal amount
    Decimal doctorFee
    Decimal hospitalFee
    enum method
    enum status
    String refundReason
    Int refundRequestedByUserId FK
    Int refundApprovedByUserId FK
    DateTime paidAt
    DateTime refundedAt
  }
  DoctorSettlement {
    Int id PK
    Int doctorId FK
    Int approvedByUserId FK
    DateTime periodFrom
    DateTime periodTo
    Int patientCount
    Decimal totalDoctorFee
    enum status
    DateTime createdAt
    DateTime paidAt
  }
  HospitalClosure {
    Int id PK
    Int createdByUserId FK
    DateTime closureDate UK
    String reason
    enum closureType
    String openFrom
    String openTo
    Boolean closesChanneling
    Boolean closesOPD
    Boolean closesOnlineBooking
    Boolean isPoya
    DateTime createdAt
  }
  OtpCode {
    Int id PK
    String phone
    String codeHash
    DateTime expiresAt
    Int attempts
    DateTime usedAt
    DateTime createdAt
  }
  Setting {
    String key PK
    Json value
    DateTime updatedAt
  }
  CashierDayClose {
    Int id PK
    Int userId FK
    DateTime closeDate
    Decimal cashCounted
    Decimal systemCash
    Decimal difference
    String note
    DateTime createdAt
  }
  User ||--o| Doctor : "user"
  Specialty ||--o{ Doctor : "specialty"
  Doctor ||--o{ DoctorSchedule : "doctor"
  Doctor ||--o{ ChannelSession : "doctor"
  DoctorSchedule |o--o{ ChannelSession : "schedule"
  Patient ||--o{ Appointment : "patient"
  ChannelSession |o--o{ Appointment : "session"
  Service |o--o{ Appointment : "service"
  User |o--o{ Appointment : "bookedBy"
  ChatSession |o--o{ Appointment : "chatSession"
  Patient |o--o{ ChatSession : "patient"
  ChatSession ||--o{ ChatMessage : "chatSession"
  Specialty |o--o{ ChatMessage : "suggestedSpecialty"
  User ||--o{ KnowledgeDocument : "uploadedBy"
  Specialty |o--o{ KnowledgeDocument : "specialty"
  Doctor |o--o{ OpdSession : "doctor"
  OpdSession ||--o{ OpdQueueEntry : "opdSession"
  Patient ||--o{ OpdQueueEntry : "patient"
  OpdQueueEntry ||--o{ QueuePrediction : "queueEntry"
  MlModel |o--o{ QueuePrediction : "model"
  Patient |o--o{ Notification : "patient"
  Appointment |o--o{ Notification : "appointment"
  OpdQueueEntry |o--o{ Notification : "queueEntry"
  Doctor ||--o{ Consultation : "doctor"
  Patient ||--o{ Consultation : "patient"
  Appointment |o--o| Consultation : "appointment"
  OpdQueueEntry |o--o| Consultation : "queueEntry"
  Consultation ||--o{ PrescriptionItem : "consultation"
  Doctor ||--o{ DoctorLeave : "doctor"
  User |o--o{ DoctorLeave : "approvedBy"
  User |o--o{ AuditLog : "user"
  User ||--o{ Service : "createdBy"
  Appointment |o--o{ Payment : "appointment"
  OpdQueueEntry |o--o{ Payment : "queueEntry"
  User ||--o{ Payment : "collectedBy"
  User |o--o{ Payment : "refundRequestedBy"
  User |o--o{ Payment : "refundApprovedBy"
  DoctorSettlement |o--o{ Payment : "settlement"
  Doctor ||--o{ DoctorSettlement : "doctor"
  User |o--o{ DoctorSettlement : "approvedBy"
  User ||--o{ HospitalClosure : "createdBy"
  User ||--o{ CashierDayClose : "user"
```

### Tables by area

| Area | Tables |
|---|---|
| People and access | `User` (staff: admin, doctor, cashier, receptionist), `Patient`, `OtpCode` (SMS sign-in), `AuditLog` |
| Doctors | `Specialty`, `Doctor`, `DoctorSchedule` (weekly pattern), `ChannelSession` (one dated session), `DoctorLeave` |
| Booking | `Appointment` (channeling or service; web, phone, chatbot or voice), `Service`, `HospitalClosure` (Poya days, holidays, special hours) |
| OPD queue and ML | `OpdSession`, `OpdQueueEntry`, `QueuePrediction`, `MlModel` |
| Money | `Payment` (receipt, refund), `DoctorSettlement` (doctor payouts), `CashierDayClose` |
| Clinical | `Consultation`, `PrescriptionItem` |
| AI chatbot | `ChatSession`, `ChatMessage`, `KnowledgeDocument` (RAG) |
| Messages and settings | `Notification` (SMS and email log), `Setting` |

### Key design rules

- **No double booking.** A booking locks its `ChannelSession` row (`SELECT ... FOR UPDATE`) before it takes the next number. `(doctorId, sessionDate, startTime)` and `(opdSessionId, tokenNo)` are unique.
- **Money never changes silently.** `Payment` keeps the amount and the doctor/hospital split from the moment it was paid. A refund changes the status (refund needs admin approval) and never deletes the row. Doctor payouts group paid payments into one `DoctorSettlement`.
- **History.** Every staff change writes old and new values to `AuditLog` (password hashes removed).
- **Speed.** Indexes on the busy lookups: sessions by doctor and date, appointments by session and status, payments by cashier and day, queue entries by session and status, notifications by status.
- **Privacy.** Patients sign in with SMS codes, so no patient passwords are kept. Codes are stored only as hashes and deleted after a day.

## 4. Booking through the AI assistant

```mermaid
sequenceDiagram
  autonumber
  actor P as Patient
  participant W as Web app
  participant A as API
  participant C as Claude API
  participant D as PostgreSQL
  participant S as SMS gateway
  P->>W: "I have a skin rash for a week" (text or voice)
  W->>A: POST /chat/sessions/:id/messages
  A->>A: safety filter (danger signs) + RAG search
  A->>C: message + hospital info + tools
  C-->>A: tool call find_doctors(specialty)
  A->>D: doctors + free numbers
  A-->>C: tool result
  C-->>A: short reply
  A-->>W: reply + doctor cards
  P->>W: picks a time
  W->>A: propose booking
  A-->>W: confirmation card
  P->>W: phone number, SMS code, Confirm
  W->>A: POST /chat/sessions/:id/confirm
  A->>D: lock session row, take next number, save appointment
  A->>S: booking SMS
  A-->>W: booking reference (SM000123)
  Note over P,A: Payment is made at the hospital counter (no online payment)
```

## 5. OPD queue and wait-time prediction

```mermaid
flowchart LR
  R["Reception issues token<br/>(priority: normal, elderly,<br/>pregnant, emergency)"] --> E[("OpdQueueEntry")]
  E --> F["Features: patients ahead,<br/>doctors on duty, hour, weekday,<br/>avg consult time, arrivals last hour"]
  F --> M{"ML service up?"}
  M -->|yes| G["Gradient boosting model<br/>predicted minutes"]
  M -->|no| H["Formula: ahead x minutes / doctors"]
  G --> QP[("QueuePrediction")]
  H --> QP
  QP --> L["Live queue page<br/>+ SMS when 3 ahead"]
  D["Doctor calls next"] --> E
  E -->|consult start / end times| T["Training data<br/>admin retrains model"]
  T --> G
```
