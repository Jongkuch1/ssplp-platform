// Request counts for the admin dashboard, kept in memory for the last hour.
const HOUR = 3600000;
const startedAt = Date.now();
let requests = [];

const recent = () => {
  const cutoff = Date.now() - HOUR;
  requests = requests.filter(r => r.at > cutoff);
  return requests;
};

function track(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    requests.push({
      at: Date.now(), ms: Number(process.hrtime.bigint() - start) / 1e6, failed: res.statusCode >= 500, user: req.user?.id
    });
    if (requests.length > 20000) recent();
  });
  next();
}

function summary() {
  const all = recent();
  const total = all.length || 1;
  return {
    requestsPerHour: all.length,
    avgResponseTime: all.reduce((sum, r) => sum + r.ms, 0) / total,
    errorRate: (all.filter(r => r.failed).length / total) * 100,
    concurrentUsers: new Set(all.map(r => r.user).filter(Boolean)).size,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000)
  };
}

module.exports = { track, summary };
