const path = require('path');
// Read backend/.env whichever folder the server is started from.
require('dotenv').config({ path: path.join(__dirname, '.env') });
const mongoose = require('mongoose');

const missing = ['MONGODB_URI', 'JWT_SECRET'].filter(name => !process.env[name]);
if (missing.length) {
  console.error(`❌ Missing environment variables: ${missing.join(', ')}. See backend/.env.example.`);
  process.exit(1);
}

const app = require('./app');

mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch(err => {
    // Exit so the host restarts the server, instead of running without a database.
    console.error('❌ MongoDB Connection Error:', err.message);
    process.exit(1);
  });

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
