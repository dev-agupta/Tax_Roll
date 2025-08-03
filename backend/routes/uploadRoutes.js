const express = require('express');
const uploadController = require('../controllers/uploadController');

const router = express.Router();

/**
 * @route   POST /api/upload/file
 * @desc    Upload a single file with metadata
 * @access  Public
 */
router.post('/file', uploadController.uploadFile);

/**
 * @route   POST /api/upload/files
 * @desc    Upload multiple files with metadata
 * @access  Public
 */
router.post('/files', uploadController.uploadMultipleFiles);

/**
 * @route   GET /api/upload/files
 * @desc    Get all uploaded files
 * @access  Public
 */
router.get('/files', uploadController.getAllFiles);

/**
 * @route   GET /api/upload/headers/:fileId
 * @desc    Get headers for a specific file
 * @access  Public
 */
router.get('/headers/:fileId', uploadController.getFileHeaders);

/**
 * @route   PUT /api/upload/metadata/:fileId
 * @desc    Update file metadata (state, county, period)
 * @access  Public
 */
router.put('/metadata/:fileId', uploadController.updateFileMetadata);

/**
 * @route   DELETE /api/upload/file/:fileId
 * @desc    Delete an uploaded file
 * @access  Public
 */
router.delete('/file/:fileId', uploadController.deleteFile);

/**
 * @route   POST /api/upload/compare-headers
 * @desc    Compare headers between multiple files
 * @access  Public
 */
router.post('/compare-headers', uploadController.compareHeaders);

module.exports = router;