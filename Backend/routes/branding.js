const express = require('express');
const router = express.Router();
const brandingController = require('../controllers/brandingController');
const { uploadLogo } = require('../services/branding-service');

// Mounted in index.js as: app.use('/api/branding', authMiddleware, brandingRoutes)

// Sidebar: company name + logo (any logged-in user)
router.get('/', brandingController.getBranding);

// Company logo (admin only). Admin check runs before multer parses the upload.
router.post('/logo', brandingController.adminOnly, uploadLogo, brandingController.uploadCompanyLogo);
router.delete('/logo', brandingController.adminOnly, brandingController.deleteCompanyLogo);

module.exports = router;
