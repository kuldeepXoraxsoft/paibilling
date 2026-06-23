const Bull = require("bull");

const invoiceEmailQueue = new Bull("invoice-email", {
  redis: {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: process.env.REDIS_PORT || 6379,
  },
  defaultJobOptions: {
    attempts:    3,
    backoff:     { type: "exponential", delay: 5000 },
    removeOnComplete: 100,
    removeOnFail:     50,
  },
  limiter: {
    max: 1,
    duration: 3000,
  },
});

module.exports = { invoiceEmailQueue };