const express = require('express');
const processController = require('../controllers/processController');

const router = express.Router();

/**
 * @route   POST /api/process/merge
 * @desc    Merge multiple files based on configuration
 * @access  Public
 */
router.post('/merge', processController.mergeFiles);

/**
 * @route   POST /api/process/reprocess
 * @desc    Re-process files with new configuration
 * @access  Public
 */
router.post('/reprocess', processController.reprocessFiles);

/**
 * @route   GET /api/process/status
 * @desc    Get processing status for files
 * @access  Public
 */
router.get('/status', processController.getProcessingStatus);

/**
 * @route   POST /api/process/final
 * @desc    Process final backend simulation
 * @access  Public
 */
router.post('/final', processController.processFinalBackend);

/**
 * @route   GET /api/process/history
 * @desc    Get merge history and statistics
 * @access  Public
 */
router.get('/history', processController.getMergeHistory);

module.exports = router;