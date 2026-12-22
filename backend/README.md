# SSPLP Backend Setup Guide

## Prerequisites
- Node.js (v18 or higher)
- MongoDB (v6 or higher)

## Installation Steps

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Start MongoDB
Make sure MongoDB is running on your system:
```bash
# Windows
mongod

# Or if using MongoDB as a service
net start MongoDB
```

### 3. Configure Environment
Copy `.env.example` to `.env` and fill in:
- PORT: 5000
- MONGODB_URI: for example mongodb://127.0.0.1:27017/ssplp
- JWT_SECRET: a long random value

Then create the demo accounts (password `password123`):
```bash
node scripts/createDemoAccounts.js
```

### 4. Start Backend Server
```bash
# Development mode (with auto-restart)
npm run dev

# Production mode
npm start
```

The API and all the pages run on: http://localhost:5000

### 5. Run the Tests
```bash
MONGODB_TEST_URI=mongodb://127.0.0.1:27017/ssplp-test npm test
```

## API Endpoints

Everything except register, login and health needs the header `Authorization: Bearer <token>`.

### Used by the dashboards
- GET `/api/sync` - Everything the signed-in person can see
- POST `/api/sync` - Save changes. What each role may change is checked in `services/platform.js`

### Authentication
- POST `/api/auth/register` - Register new user
- POST `/api/auth/login` - Login user
- PUT `/api/auth/password` - Change your own password

### Users
- GET `/api/users` - Get the users you can see
- POST `/api/users` - Create an account (admin)
- GET `/api/users/:id` - Get user by ID
- PUT `/api/users/:id` - Update user profile

### Courses
- GET `/api/courses` - Get all approved courses
- POST `/api/courses` - Create new course
- PUT `/api/courses/:id/status` - Update course status

### Quizzes
- GET `/api/quizzes` - Get all approved quizzes
- POST `/api/quizzes` - Create new quiz
- PUT `/api/quizzes/:id/status` - Update quiz status

### Assignments
- GET `/api/assignments` - Get all approved assignments
- POST `/api/assignments` - Create new assignment
- PUT `/api/assignments/:id/status` - Update assignment status

## Testing the API

### Health Check
```bash
curl http://localhost:5000/api/health
```

### Register User
```bash
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Test User","email":"test@example.com","password":"password123","role":"student"}'
```

## Frontend Integration

Each dashboard loads and saves through `js/core/api.js` and `js/core/store.js`. They use the server that served the page.

## Troubleshooting

### MongoDB Connection Error
- Ensure MongoDB is running
- Check MongoDB URI in `.env` file

### Port Already in Use
- Change PORT in `.env` file
- Open the site on the new port

### CORS Errors
- Backend already configured with CORS
- Open the site from the server (http://localhost:5000), not from file://
