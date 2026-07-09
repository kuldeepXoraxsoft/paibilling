const {
  matchesCDRAuthentication,
  revenue,
  cost,
} = require("./reportHelpers");

const revenueFromCDR = (cdr) =>
  (
    Number(cdr.fee || 0) +
    Number(cdr.tax || 0) +
    Number(cdr.suitefee || 0) +
    Number(cdr.incomefee || 0) +
    Number(cdr.incometax || 0)
  );

const costFromCDR = (cdr) =>
  (
    Number(cdr.agentfee || 0) +
    Number(cdr.agenttax || 0) +
    Number(cdr.agentsuitefee || 0)
  );

module.exports = {
  normalizeAuthValues,
  matchesCDRAuthentication,
  revenueFromCDR,
  costFromCDR
};