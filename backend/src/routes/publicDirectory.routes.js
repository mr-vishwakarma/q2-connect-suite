const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const {
  listPublicHostels,
  getPublicHostelDetail,
  getDynamicSitemapXml,
} = require('../controllers/publicDirectory.controller');
const { getPublicIdentityBySlug } = require('../controllers/hostelIdentity.controller');

const publicDirLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(publicDirLimiter);

router.get('/hostels', listPublicHostels);
router.get('/hostels/:slug', getPublicHostelDetail);
router.get('/identity/:slug', getPublicIdentityBySlug);
router.get('/sitemap.xml', getDynamicSitemapXml);

module.exports = router;
