const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

// Import routes
const uploadRoutes = require('./routes/uploadRoutes');
const processRoutes = require('./routes/processRoutes');
const llmRoutes = require('./routes/llmRoutes');
const outputRoutes = require('./routes/outputRoutes');

// Import services for health checks
const postgresService = require('./services/postgresService');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? ['https://yourdomain.com'] 
    : ['http://localhost:3000'],
  credentials: true
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static file serving for uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/merged', express.static(path.join(__dirname, 'merged')));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const dbHealth = await postgresService.healthCheck();
    const uptime = process.uptime();
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(uptime),
      environment: process.env.NODE_ENV || 'development',
      database: dbHealth,
      services: {
        fileParser: 'healthy',
        mergeEngine: 'healthy',
        llmController: 'healthy'
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// API Routes
app.use('/api/upload', uploadRoutes);
app.use('/api/process', processRoutes);
app.use('/api/llm', llmRoutes);
app.use('/api/output', outputRoutes);

// API documentation endpoint
app.get('/api/docs', (req, res) => {
  res.json({
    title: 'Tax Roll Automation API',
    version: '1.0.0',
    description: 'API for managing tax roll file processing and transformation',
    endpoints: {
      upload: {
        'POST /api/upload/file': 'Upload a single file',
        'POST /api/upload/files': 'Upload multiple files',
        'GET /api/upload/files': 'Get all uploaded files',
        'GET /api/upload/headers/:fileId': 'Get file headers',
        'PUT /api/upload/metadata/:fileId': 'Update file metadata',
        'DELETE /api/upload/file/:fileId': 'Delete file',
        'POST /api/upload/compare-headers': 'Compare file headers'
      },
      process: {
        'POST /api/process/merge': 'Merge files',
        'POST /api/process/reprocess': 'Reprocess files',
        'GET /api/process/status': 'Get processing status',
        'POST /api/process/final': 'Final backend processing',
        'GET /api/process/history': 'Get merge history'
      },
      llm: {
        'POST /api/llm/merge-suggestions': 'Get merge suggestions',
        'POST /api/llm/transformation-suggestions': 'Get transformation suggestions',
        'GET /api/llm/analyze-patterns/:fileId': 'Analyze data patterns'
      },
      output: {
        'GET /api/output/transformations/:fileId?': 'Get transformations',
        'PUT /api/output/transformation/:id/approval': 'Update approval',
        'POST /api/output/transformations/bulk-update': 'Bulk update',
        'POST /api/output/save-approved': 'Save approved transformations',
        'GET /api/output/analytics': 'Get analytics',
        'GET /api/output/export': 'Export data',
        'GET /api/output/search': 'Search transformations'
      }
    }
  });
});

// 404 handler for API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: 'API endpoint not found',
    path: req.path,
    method: req.method
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  
  // Multer errors
  if (error.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      success: false,
      error: 'File too large',
      details: 'Maximum file size is 50MB'
    });
  }
  
  if (error.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({
      success: false,
      error: 'Too many files',
      details: 'Maximum 10 files allowed'
    });
  }
  
  // Database errors
  if (error.code === 'ECONNREFUSED') {
    return res.status(503).json({
      success: false,
      error: 'Database connection failed',
      details: 'Please check database configuration'
    });
  }
  
  // Default error response
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    details: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
  });
});

// Graceful shutdown
const gracefulShutdown = (signal) => {
  console.log(`\nReceived ${signal}. Starting graceful shutdown...`);
  
  server.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });
  
  // Force shutdown after 10 seconds
  setTimeout(() => {
    console.log('Forcing shutdown');
    process.exit(1);
  }, 10000);
};

// Start server
const server = app.listen(PORT, () => {
  console.log(`🚀 Tax Roll Automation API Server running on port ${PORT}`);
  console.log(`📚 API Documentation: http://localhost:${PORT}/api/docs`);
  console.log(`🏥 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`🌟 Environment: ${process.env.NODE_ENV || 'development'}`);
  
  if (process.env.NODE_ENV !== 'production') {
    console.log(`📁 Upload Directory: ${process.env.UPLOAD_DIR || 'uploads'}`);
    console.log(`📁 Merged Directory: ${process.env.MERGED_DIR || 'merged'}`);
  }
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Graceful shutdown handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = app;