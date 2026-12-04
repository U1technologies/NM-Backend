const express = require('express');
const {
  createOffer, updateOffer, deleteOffer, getOffers, getOfferById, uploadOfferImage,
  getOffersForAdmin, getOfferForAdmin, setOfferStatus, setOfferStatusBulk, importOffers,
} = require('../controllers/offerController');
const verifyToken = require('../middleware/authMiddleware');
const requirePermission = require('../middleware/requirePermission');
const uploadImage = require('../utils/multerImage');

const router = express.Router();
const CAN_REVIEW = requirePermission('settings.manage');

router.get('/', getOffers);
// Admin routes are declared before '/:id' so "admin" is never read as an offer id.
router.get('/admin', verifyToken, CAN_REVIEW, getOffersForAdmin);
router.get('/admin/:id', verifyToken, CAN_REVIEW, getOfferForAdmin);
router.post('/import', verifyToken, CAN_REVIEW, importOffers);
router.post('/bulk-status', verifyToken, CAN_REVIEW, setOfferStatusBulk);
router.patch('/:id/status', verifyToken, CAN_REVIEW, setOfferStatus);
router.get('/:id', getOfferById);
router.post('/', verifyToken, createOffer);
router.post('/upload-image', verifyToken, uploadImage.single('image'), uploadOfferImage);
router.put('/:id', verifyToken, updateOffer);
router.delete('/:id', verifyToken, deleteOffer);

module.exports = router;
