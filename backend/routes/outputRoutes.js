const express = require('express');
const outputController = require('../controllers/outputController');

const router = express.Router();

/**
 * @route   GET /api/output/transformations/:fileId?
 * @desc    Get transformation outputs for a specific file or all files
 * @access  Public
 */
router.get('/transformations/:fileId?', outputController.getTransformationOutputs);

/**
 * @route   PUT /api/output/transformation/:transformationId/approval
 * @desc    Approve or reject transformation outputs
 * @access  Public
 */
router.put('/transformation/:transformationId/approval', outputController.updateTransformationApproval);

/**
 * @route   POST /api/output/transformations/bulk-update
 * @desc    Bulk approve/reject multiple transformations
 * @access  Public
 */
router.post('/transformations/bulk-update', outputController.bulkUpdateTransformations);

/**
 * @route   POST /api/output/save-approved
 * @desc    Save analyst-approved transformations for processing
 * @access  Public
 */
router.post('/save-approved', outputController.saveApprovedTransformations);

/**
 * @route   GET /api/output/analytics
 * @desc    Get transformation statistics and analytics
 * @access  Public
 */
router.get('/analytics', outputController.getTransformationAnalytics);

/**
 * @route   GET /api/output/export
 * @desc    Export transformation data in various formats
 * @access  Public
 */
router.get('/export', outputController.exportTransformationData);

/**
 * @route   GET /api/output/search
 * @desc    Search transformations with advanced filters
 * @access  Public
 */
router.get('/search', outputController.searchTransformations);

module.exports = router;