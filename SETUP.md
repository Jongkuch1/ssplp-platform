# ⚡ Quick Setup Guide for SSPLP

You need Node.js 18 or higher, Git, and a MongoDB database (a free [MongoDB Atlas](https://cloud.mongodb.com) cluster, or MongoDB on your computer).

## Step 1: Get the Code

```bash
git clone https://github.com/Jongkuch1/ssplp-platform.git
cd ssplp-platform/backend
npm install
```

## Step 2: Add Your Settings

Copy `.env.example` to `.env` and fill in `MONGODB_URI` and `JWT_SECRET`. For MongoDB on your computer, use `mongodb://127.0.0.1:27017/ssplp`.

## Step 3: Create the Demo Accounts

```bash
node scripts/createDemoAccounts.js
```

## Step 4: Start

```bash
npm run dev
```

Wait for `MongoDB Connected`, then open **http://localhost:5000**. The server runs the pages too, so there is nothing else to start.

| Role | Email | Password |
|------|-------|----------|
| Student | `student@ssplp.org` | `password123` |
| Teacher | `teacher@ssplp.org` | `password123` |
| Admin | `admin@ssplp.org` | `password123` |

## 🐛 Quick Troubleshooting

- **Is the server working?** Open `http://localhost:5000/api/health`. It should say `"status": "OK"`.
- **Cannot log in?** Run Step 3 again. After several wrong passwords, sign-in is locked for a while.
- **Students cannot see new content?** An administrator approves it first, under Content Approval.

More help is in [README.md](README.md). To put the site online, see [README_RENDER.md](README_RENDER.md).
