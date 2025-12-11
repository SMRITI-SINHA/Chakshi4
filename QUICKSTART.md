# 🚀 Chakshi Legal AI - Quick Start Guide

## What Was Built

A complete, production-ready legal AI chatbot system with:

### ✅ Backend (Node.js + Express)
- **Multi-layer RAG engine** with 3-tier reasoning (GPT-4o-mini → GPT-4 → o1-pro)
- **Document processing** pipeline (PDF, DOCX, images with OCR)
- **Legal drafting** engine with template support
- **Smart model routing** based on query complexity
- **PostgreSQL + pgvector** for vector embeddings
- **WebSocket** real-time streaming
- **Cost tracking** (₹0.40/query, ₹1/document)
- **JWT authentication** with RBAC
- **Admin APIs** for knowledge base management

### ✅ Frontend (React + Vite + Tailwind)
- **Chat interface** with real-time WebSocket updates
- **Document upload** with drag-and-drop
- **Admin dashboard** for knowledge management
- **Testing interface** for evaluating responses
- **Beautiful UI** with responsive design
- **Multi-page routing** (Chat, Admin, Testing, Login)

### ✅ Infrastructure
- **Docker Compose** setup
- **PostgreSQL + pgvector** database
- **Redis** for job queues
- **Nginx** reverse proxy
- **Health checks** and monitoring

---

## 🏃 Getting Started (Development)

### Prerequisites
```bash
# Install if not already installed
- Node.js 18+
- PostgreSQL 14+ with pgvector
- Redis
- OpenAI API key
```

### 1️⃣ Install Dependencies

**Backend:**
```bash
cd backend
npm install
```

**Frontend:**
```bash
cd frontend
npm install
```

### 2️⃣ Configure Environment

**Backend (.env):**
```bash
cd backend
cp .env.example .env

# Edit .env and add:
OPENAI_API_KEY=sk-your-key-here
POSTGRES_URL=postgresql://user:pass@localhost:5432/chakshi_legal
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-secret-key
```

**Frontend (.env):**
```bash
cd frontend
cp .env.example .env

# Already configured for localhost
```

### 3️⃣ Setup Database

```bash
# Create database
createdb chakshi_legal

# Enable pgvector
psql chakshi_legal -c "CREATE EXTENSION IF NOT EXISTS vector;"

# Tables auto-created on first run
```

### 4️⃣ Start Development Servers

**Terminal 1 - Backend:**
```bash
cd backend
npm run dev
```

**Terminal 2 - Frontend:**
```bash
cd frontend
npm run dev
```

### 5️⃣ Access Application

- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:3000
- **Health Check:** http://localhost:3000/health

---

## 🐳 Getting Started (Docker)

### 1️⃣ Configure Environment

```bash
# Edit .env in root directory
DB_PASSWORD=your-secure-password

# Edit backend/.env
OPENAI_API_KEY=sk-your-key-here
```

### 2️⃣ Start with Docker Compose

```bash
docker-compose up -d
```

### 3️⃣ Access Application

- **Frontend:** http://localhost
- **Backend:** http://localhost:3000

---

## 📝 First Steps

### 1. Create Account
1. Go to http://localhost:5173
2. Click "Sign Up"
3. Create your account

### 2. Upload Documents
- Click paperclip icon in chat
- Upload PDF/DOCX legal documents
- Documents are processed automatically

### 3. Ask Questions
Try these example queries:
```
"Summarize the key obligations in this contract"
"What is the limitation period for filing a civil suit?"
"Draft a petition under Section 138 NI Act"
"Compare IBC 2016 with Companies Act provisions"
```

### 4. Generate Legal Drafts
- Ask for drafts: "Draft a notice under Consumer Protection Act"
- Provide facts and parties
- Get formatted legal document

---

## 📁 Project Structure

```
Chakshi4/
├── backend/                # Node.js backend
│   ├── src/
│   │   ├── config/        # Database, OpenAI, Storage
│   │   ├── services/      # RAG, Drafting, Processing
│   │   ├── routes/        # API endpoints
│   │   ├── middleware/    # Auth, Error handling
│   │   └── utils/         # Vector store, Cost tracker
│   └── package.json
│
├── frontend/              # React frontend
│   ├── src/
│   │   ├── pages/        # Chat, Admin, Testing, Login
│   │   ├── components/   # Reusable components
│   │   ├── hooks/        # Custom hooks (useChat)
│   │   ├── services/     # API, WebSocket
│   │   └── store/        # Zustand state management
│   └── package.json
│
├── docker-compose.yml    # Docker orchestration
├── README.md            # Full documentation
└── CONTRIBUTING.md      # Contribution guide
```

---

## 🔑 Key Features

### Multi-Layer RAG
- **Layer 1 (Mini):** Fast answers for simple queries
- **Layer 2 (Standard):** Verification and fact-checking
- **Layer 3 (Pro):** Deep reasoning for complex cases

### Smart Model Selection
Automatically chooses model based on:
- Query complexity
- Legal domain
- Stakes (low/medium/high)
- Document count

### Cost Optimization
- Average ₹0.40 per query
- ₹1 per document processing
- Real-time cost tracking

---

## 🧪 Testing

### Using Test Interface
1. Navigate to http://localhost:5173/test
2. Enter query or use quick tests
3. View detailed metrics:
   - Model used
   - Cost breakdown
   - Confidence score
   - Response time

### Running Tests
```bash
cd backend
npm test
```

---

## 🛠️ Troubleshooting

### Database Issues
```bash
# Check PostgreSQL
psql -c "SELECT version();"

# Verify pgvector
psql chakshi_legal -c "SELECT * FROM pg_extension WHERE extname = 'vector';"
```

### OpenAI API
```bash
# Test API key
curl https://api.openai.com/v1/models \
  -H "Authorization: Bearer $OPENAI_API_KEY"
```

### Port Conflicts
```bash
# Backend already running on 3000?
lsof -i :3000
kill -9 <PID>

# Frontend already running on 5173?
lsof -i :5173
kill -9 <PID>
```

---

## 📚 Next Steps

1. **Upload Training Documents**
   - Add legal documents to knowledge base
   - Use Admin dashboard for bulk uploads

2. **Customize Templates**
   - Add legal draft templates
   - Configure for specific jurisdictions

3. **Integrate External APIs**
   - Indian Kanoon API
   - Regulatory website scrapers

4. **Deploy to Production**
   - Use Docker Compose
   - Configure AWS S3
   - Set up monitoring

---

## 📖 Documentation

- **Full README:** See README.md
- **API Docs:** See API section in README
- **Contributing:** See CONTRIBUTING.md

---

## 🆘 Support

For issues:
- GitHub Issues
- Email: support@chakshi.ai

---

Built with ❤️ for the legal community
