const express = require('express');
const llmController = require('../controllers/llmController');

const router = express.Router();

/**
 * @route   POST /api/llm/merge-suggestions
 * @desc    Generate merge suggestions based on file headers
 * @access  Public
 */
router.post('/merge-suggestions', llmController.generateMergeSuggestions);

/**
 * @route   POST /api/llm/transformation-suggestions
 * @desc    Generate transformation suggestions for merged data
 * @access  Public
 */
router.post('/transformation-suggestions', llmController.generateTransformationSuggestions);

/**
 * @route   GET /api/llm/analyze-patterns/:fileId
 * @desc    Analyze data patterns and provide insights
 * @access  Public
 */
router.get('/analyze-patterns/:fileId', llmController.analyzeDataPatterns);

module.exports = router;