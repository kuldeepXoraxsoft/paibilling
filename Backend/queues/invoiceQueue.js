const { Queue } = require("bullmq");
const connection = require("../redis/connection");

const invoiceQueue = new Queue("invoice-email", {
  
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 5000,
    },
    removeOnComplete: 100,
    removeOnFail: 50,
  },
});

module.exports = { invoiceEmailQueue: invoiceQueue };