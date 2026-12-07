const express = require("express");
const router = express.Router();
const c = require("../controllers/emailTemplateController");

// Mount with your auth middleware:
//   app.use("/api/email-templates", authenticate, require("./routes/emailTemplates"));
router.get("/", c.listTemplates);
router.get("/:key", c.getTemplate);
router.put("/:key", c.saveTemplate);
router.delete("/:key", c.resetTemplate); // = reset to default
router.post("/:key/preview", c.previewTemplate);
router.post("/:key/test", c.sendTestTemplate);

module.exports = router;