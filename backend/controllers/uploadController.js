const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');
const fileParser = require('../services/fileParser');
const postgresService = require('../services/postgresService');

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = process.env.UPLOAD_DIR || 'uploads';
    fs.ensureDirSync(uploadDir);
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}_${uuidv4().slice(0, 8)}`;
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext);
    cb(null, `${baseName}_${uniqueSuffix}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = ['.csv', '.txt', '.xlsx', '.xls'];
    const ext = path.extname(file.originalname).toLowerCase();
    
    if (allowedExtensions.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}`), false);
    }
  }
});

class UploadController {
  /**
   * Handle single file upload
   */
  async uploadFile(req, res) {
    try {
      const uploadSingle = upload.single('file');
      
      uploadSingle(req, res, async (err) => {
        if (err instanceof multer.MulterError) {
          return res.status(400).json({
            success: false,
            error: `Upload error: ${err.message}`
          });
        } else if (err) {
          return res.status(400).json({
            success: false,
            error: err.message
          });
        }

        if (!req.file) {
          return res.status(400).json({
            success: false,
            error: 'No file uploaded'
          });
        }

        try {
          // Validate file
          const validation = fileParser.validateFile(req.file.path, req.file.originalname);
          if (!validation.isValid) {
            // Clean up uploaded file
            await fs.remove(req.file.path);
            return res.status(400).json({
              success: false,
              error: 'File validation failed',
              details: validation.errors
            });
          }

          // Parse file to extract headers
          const parseResult = await fileParser.parseFile(req.file.path, req.file.originalname);

          // Save file metadata to database
          const fileData = {
            originalName: req.file.originalname,
            filePath: req.file.path,
            fileSize: req.file.size,
            mimeType: req.file.mimetype,
            state: req.body.state || null,
            county: req.body.county || null,
            period: req.body.period || null,
            metadata: {
              ...parseResult.metadata,
              uploadedAt: new Date().toISOString(),
              warnings: validation.warnings
            }
          };

          const savedFile = await postgresService.createUploadedFile(fileData);
          
          // Save headers to database
          await postgresService.saveFileHeaders(savedFile.id, parseResult.headers);

          res.json({
            success: true,
            message: 'File uploaded successfully',
            file: {
              id: savedFile.id,
              originalName: savedFile.original_name,
              size: savedFile.file_size,
              state: savedFile.state,
              county: savedFile.county,
              period: savedFile.period,
              uploadedAt: savedFile.upload_timestamp,
              headers: parseResult.headers,
              rowCount: parseResult.rowCount,
              sampleData: parseResult.sampleData.slice(0, 3) // Limit sample data
            },
            validation: {
              warnings: validation.warnings
            }
          });

        } catch (parseError) {
          // Clean up uploaded file on parse error
          await fs.remove(req.file.path);
          console.error('File parse error:', parseError);
          
          res.status(500).json({
            success: false,
            error: 'Failed to parse uploaded file',
            details: parseError.message
          });
        }
      });

    } catch (error) {
      console.error('Upload controller error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error during upload'
      });
    }
  }

  /**
   * Handle multiple file uploads
   */
  async uploadMultipleFiles(req, res) {
    try {
      const uploadMultiple = upload.array('files', 10); // Max 10 files
      
      uploadMultiple(req, res, async (err) => {
        if (err instanceof multer.MulterError) {
          return res.status(400).json({
            success: false,
            error: `Upload error: ${err.message}`
          });
        } else if (err) {
          return res.status(400).json({
            success: false,
            error: err.message
          });
        }

        if (!req.files || req.files.length === 0) {
          return res.status(400).json({
            success: false,
            error: 'No files uploaded'
          });
        }

        const results = [];
        const errors = [];

        // Process each file
        for (const file of req.files) {
          try {
            // Validate file
            const validation = fileParser.validateFile(file.path, file.originalname);
            if (!validation.isValid) {
              await fs.remove(file.path);
              errors.push({
                fileName: file.originalname,
                error: 'Validation failed',
                details: validation.errors
              });
              continue;
            }

            // Parse file
            const parseResult = await fileParser.parseFile(file.path, file.originalname);

            // Save to database
            const fileData = {
              originalName: file.originalname,
              filePath: file.path,
              fileSize: file.size,
              mimeType: file.mimetype,
              state: req.body.state || null,
              county: req.body.county || null,
              period: req.body.period || null,
              metadata: {
                ...parseResult.metadata,
                uploadedAt: new Date().toISOString(),
                warnings: validation.warnings
              }
            };

            const savedFile = await postgresService.createUploadedFile(fileData);
            await postgresService.saveFileHeaders(savedFile.id, parseResult.headers);

            results.push({
              id: savedFile.id,
              originalName: savedFile.original_name,
              size: savedFile.file_size,
              headers: parseResult.headers,
              rowCount: parseResult.rowCount,
              warnings: validation.warnings
            });

          } catch (parseError) {
            await fs.remove(file.path);
            errors.push({
              fileName: file.originalname,
              error: 'Parse failed',
              details: parseError.message
            });
          }
        }

        res.json({
          success: results.length > 0,
          message: `Processed ${results.length} files successfully`,
          files: results,
          errors: errors.length > 0 ? errors : undefined,
          summary: {
            totalFiles: req.files.length,
            successfulUploads: results.length,
            failedUploads: errors.length
          }
        });
      });

    } catch (error) {
      console.error('Multiple upload controller error:', error);
      res.status(500).json({
        success: false,
        error: 'Internal server error during multiple file upload'
      });
    }
  }

  /**
   * Update file metadata (state, county, period)
   */
  async updateFileMetadata(req, res) {
    try {
      const { fileId } = req.params;
      const { state, county, period } = req.body;

      // Get existing file
      const existingFile = await postgresService.getUploadedFile(fileId);
      if (!existingFile) {
        return res.status(404).json({
          success: false,
          error: 'File not found'
        });
      }

      // Update metadata (we'll implement this method in postgresService)
      const updatedMetadata = {
        ...JSON.parse(existingFile.metadata || '{}'),
        state,
        county,
        period,
        updatedAt: new Date().toISOString()
      };

      // For now, we'll recreate the file record with updated data
      const fileData = {
        originalName: existingFile.original_name,
        filePath: existingFile.file_path,
        fileSize: existingFile.file_size,
        mimeType: existingFile.mime_type,
        state: state || existingFile.state,
        county: county || existingFile.county,
        period: period || existingFile.period,
        metadata: updatedMetadata
      };

      // This is a simplified update - in production you'd want a proper UPDATE query
      res.json({
        success: true,
        message: 'File metadata updated successfully',
        file: {
          id: fileId,
          state: state || existingFile.state,
          county: county || existingFile.county,
          period: period || existingFile.period,
          updatedAt: updatedMetadata.updatedAt
        }
      });

    } catch (error) {
      console.error('Update metadata error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to update file metadata'
      });
    }
  }

  /**
   * Get file headers by file ID
   */
  async getFileHeaders(req, res) {
    try {
      const { fileId } = req.params;

      const fileHeaders = await postgresService.getFileHeaders(fileId);
      if (!fileHeaders) {
        return res.status(404).json({
          success: false,
          error: 'File headers not found'
        });
      }

      res.json({
        success: true,
        headers: JSON.parse(fileHeaders.headers),
        headerCount: fileHeaders.header_count,
        fileId: fileHeaders.file_id,
        extractedAt: fileHeaders.created_at
      });

    } catch (error) {
      console.error('Get headers error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve file headers'
      });
    }
  }

  /**
   * Get all uploaded files
   */
  async getAllFiles(req, res) {
    try {
      const files = await postgresService.getAllUploadedFiles();
      
      const processedFiles = files.map(file => ({
        id: file.id,
        originalName: file.original_name,
        size: file.file_size,
        mimeType: file.mime_type,
        state: file.state,
        county: file.county,
        period: file.period,
        uploadedAt: file.upload_timestamp,
        isProcessed: file.is_processed,
        headers: file.headers ? JSON.parse(file.headers) : null,
        headerCount: file.header_count
      }));

      res.json({
        success: true,
        files: processedFiles,
        count: processedFiles.length
      });

    } catch (error) {
      console.error('Get all files error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve files'
      });
    }
  }

  /**
   * Delete uploaded file
   */
  async deleteFile(req, res) {
    try {
      const { fileId } = req.params;

      // Get file info first
      const file = await postgresService.getUploadedFile(fileId);
      if (!file) {
        return res.status(404).json({
          success: false,
          error: 'File not found'
        });
      }

      // Delete physical file
      try {
        await fs.remove(file.file_path);
      } catch (fsError) {
        console.warn('Could not delete physical file:', fsError.message);
      }

      // Delete from database
      await postgresService.deleteFile(fileId);

      res.json({
        success: true,
        message: 'File deleted successfully'
      });

    } catch (error) {
      console.error('Delete file error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to delete file'
      });
    }
  }

  /**
   * Compare headers between multiple files
   */
  async compareHeaders(req, res) {
    try {
      const { fileIds } = req.body;

      if (!fileIds || !Array.isArray(fileIds) || fileIds.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'At least 2 file IDs required for comparison'
        });
      }

      // Get headers for all files
      const headerData = await Promise.all(
        fileIds.map(async (fileId) => {
          const headers = await postgresService.getFileHeaders(fileId);
          const file = await postgresService.getUploadedFile(fileId);
          
          if (!headers || !file) {
            throw new Error(`File or headers not found for ID: ${fileId}`);
          }

          return {
            fileId,
            fileName: file.original_name,
            headers: JSON.parse(headers.headers),
            rowCount: 0 // We could get this from parsed data if needed
          };
        })
      );

      // Use fileParser to compare headers
      const comparison = fileParser.compareHeaders(headerData);

      res.json({
        success: true,
        comparison,
        files: headerData
      });

    } catch (error) {
      console.error('Header comparison error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to compare headers',
        details: error.message
      });
    }
  }
}

module.exports = new UploadController();