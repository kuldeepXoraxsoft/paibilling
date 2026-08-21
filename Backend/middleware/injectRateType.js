"use strict";

function injectRateType(rateType) {
  return (req, res, next) => {
    req.query = { ...req.query, rateType };
    req.body = { ...(req.body || {}), rateType };
    next();
  };
}

module.exports = injectRateType;