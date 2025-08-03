const mergeEngine = require('../services/mergeEngine');
const postgresService = require('../services/postgresService');
const path = require('path');

class ProcessController {
  /**
   * Merge multiple files based on configuration
   */
  async mergeFiles(req, res) {
    try {
      const { fileIds, joinConfig } = req.body;

      // Validate input
      if (!fileIds || !Array.isArray(fileIds) || fileIds.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'At least 2 file IDs required for merging'
        });
      }

      if (!joinConfig || !joinConfig.joinType || !joinConfig.joinColumns) {
        return res.status(400).json({
          success: false,
          error: 'Join configuration required (joinType, joinColumns)'
        });
      }

      // Get file paths from database
      const files = await Promise.all(
        fileIds.map(async (fileId) => {
          const file = await postgresService.getUploadedFile(fileId);
          if (!file) {
            throw new Error(`File not found: ${fileId}`);
          }
          return {
            id: file.id,
            path: file.file_path,
            name: file.original_name
          };
        })
      );

      // Perform merge operation
      const mergeResult = await mergeEngine.mergeFiles(
        files.map(f => f.path),
        joinConfig
      );

      // Save merge result to database
      const mergedFileData = {
        sourceFileIds: fileIds,
        mergedFilePath: mergeResult.outputPath,
        joinType: joinConfig.joinType,
        joinColumns: joinConfig.joinColumns,
        rowCount: mergeResult.mergedData.rowCount,
        columnCount: mergeResult.mergedData.columnCount,
        metadata: {
          ...mergeResult.metadata,
          sourceFiles: mergeResult.sourceFiles
        }
      };

      const savedMergedFile = await postgresService.createMergedFile(mergedFileData);

      // Save transformation suggestions to database
      for (const transformation of mergeResult.transformations) {
        await postgresService.saveTransformationOutput({
          fileId: savedMergedFile.id,
          transformationType: transformation.transformationType,
          targetColumn: transformation.targetColumn,
          sourceColumns: transformation.sourceColumns,
          config: transformation.config,
          isMatched: transformation.isMatched,
          isApproved: false
        });
      }

      res.json({
        success: true,
        message: 'Files merged successfully',
        mergedFile: {
          id: savedMergedFile.id,
          fileName: mergeResult.outputFileName,
          path: mergeResult.outputPath,
          rowCount: mergeResult.mergedData.rowCount,
          columnCount: mergeResult.mergedData.columnCount,
          headers: mergeResult.mergedData.headers,
          sampleRows: mergeResult.mergedData.sampleRows
        },
        joinConfig: mergeResult.joinConfig,
        sourceFiles: mergeResult.sourceFiles,
        transformations: mergeResult.transformations,
        metadata: mergeResult.metadata
      });

    } catch (error) {
      console.error('Merge files error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to merge files',
        details: error.message
      });
    }
  }

  /**
   * Re-process files with new configuration
   */
  async reprocessFiles(req, res) {
    try {
      const { mergedFileId, newJoinConfig } = req.body;

      if (!mergedFileId) {
        return res.status(400).json({
          success: false,
          error: 'Merged file ID required for reprocessing'
        });
      }

      // Get original merged file info
      const mergedFile = await postgresService.getMergedFile(mergedFileId);
      if (!mergedFile) {
        return res.status(404).json({
          success: false,
          error: 'Merged file not found'
        });
      }

      // Get source file paths
      const sourceFiles = await Promise.all(
        mergedFile.source_file_ids.map(async (fileId) => {
          const file = await postgresService.getUploadedFile(fileId);
          if (!file) {
            throw new Error(`Source file not found: ${fileId}`);
          }
          return file.file_path;
        })
      );

      // Use new join config or fall back to original
      const joinConfig = newJoinConfig || {
        joinType: mergedFile.join_type,
        joinColumns: JSON.parse(mergedFile.join_columns),
        outputFormat: 'csv'
      };

      // Perform new merge
      const mergeResult = await mergeEngine.mergeFiles(sourceFiles, joinConfig);

      // Update merged file record
      const updatedMergedFileData = {
        sourceFileIds: mergedFile.source_file_ids,
        mergedFilePath: mergeResult.outputPath,
        joinType: joinConfig.joinType,
        joinColumns: joinConfig.joinColumns,
        rowCount: mergeResult.mergedData.rowCount,
        columnCount: mergeResult.mergedData.columnCount,
        metadata: {
          ...mergeResult.metadata,
          reprocessedAt: new Date().toISOString(),
          originalMergeId: mergedFileId
        }
      };

      const newMergedFile = await postgresService.createMergedFile(updatedMergedFileData);

      // Save new transformation suggestions
      for (const transformation of mergeResult.transformations) {
        await postgresService.saveTransformationOutput({
          fileId: newMergedFile.id,
          transformationType: transformation.transformationType,
          targetColumn: transformation.targetColumn,
          sourceColumns: transformation.sourceColumns,
          config: transformation.config,
          isMatched: transformation.isMatched,
          isApproved: false
        });
      }

      res.json({
        success: true,
        message: 'Files reprocessed successfully',
        reprocessedFile: {
          id: newMergedFile.id,
          fileName: mergeResult.outputFileName,
          rowCount: mergeResult.mergedData.rowCount,
          columnCount: mergeResult.mergedData.columnCount,
          headers: mergeResult.mergedData.headers
        },
        changes: {
          oldRowCount: mergedFile.row_count,
          newRowCount: mergeResult.mergedData.rowCount,
          oldColumnCount: mergedFile.column_count,
          newColumnCount: mergeResult.mergedData.columnCount
        },
        joinConfig: mergeResult.joinConfig,
        transformations: mergeResult.transformations
      });

    } catch (error) {
      console.error('Reprocess files error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to reprocess files',
        details: error.message
      });
    }
  }

  /**
   * Get processing status for files
   */
  async getProcessingStatus(req, res) {
    try {
      const { fileIds } = req.query;

      if (!fileIds) {
        // Return status for all files
        const files = await postgresService.getAllUploadedFiles();
        const mergedFiles = await postgresService.getAllMergedFiles();

        res.json({
          success: true,
          status: {
            totalUploadedFiles: files.length,
            processedFiles: files.filter(f => f.is_processed).length,
            totalMergedFiles: mergedFiles.length,
            files: files.map(f => ({
              id: f.id,
              name: f.original_name,
              isProcessed: f.is_processed,
              uploadedAt: f.upload_timestamp
            })),
            mergedFiles: mergedFiles.map(mf => ({
              id: mf.id,
              sourceFileCount: mf.source_file_ids.length,
              joinType: mf.join_type,
              rowCount: mf.row_count,
              createdAt: mf.created_at
            }))
          }
        });
      } else {
        // Return status for specific files
        const fileIdArray = Array.isArray(fileIds) ? fileIds : fileIds.split(',');
        const fileStatuses = await Promise.all(
          fileIdArray.map(async (fileId) => {
            const file = await postgresService.getUploadedFile(fileId);
            if (!file) {
              return { id: fileId, status: 'not_found' };
            }

            const transformations = await postgresService.getTransformationOutputs(fileId);
            
            return {
              id: fileId,
              name: file.original_name,
              isProcessed: file.is_processed,
              uploadedAt: file.upload_timestamp,
              transformationCount: transformations.length,
              approvedTransformations: transformations.filter(t => t.is_approved).length,
              status: file.is_processed ? 'processed' : 'uploaded'
            };
          })
        );

        res.json({
          success: true,
          files: fileStatuses
        });
      }

    } catch (error) {
      console.error('Get processing status error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get processing status'
      });
    }
  }

  /**
   * Process final backend simulation
   */
  async processFinalBackend(req, res) {
    try {
      const { mergedFileId, approvedTransformations } = req.body;

      if (!mergedFileId) {
        return res.status(400).json({
          success: false,
          error: 'Merged file ID required'
        });
      }

      // Get merged file info
      const mergedFile = await postgresService.getMergedFile(mergedFileId);
      if (!mergedFile) {
        return res.status(404).json({
          success: false,
          error: 'Merged file not found'
        });
      }

      // Get approved transformations from database
      const allTransformations = await postgresService.getApprovedTransformations(mergedFileId);
      
      // If specific transformations were provided, filter to those
      let transformationsToProcess = allTransformations;
      if (approvedTransformations && Array.isArray(approvedTransformations)) {
        transformationsToProcess = allTransformations.filter(t => 
          approvedTransformations.includes(t.id)
        );
      }

      // Simulate backend processing
      const processingResult = this.simulateBackendProcessing(
        mergedFile,
        transformationsToProcess
      );

      // Update processed status for source files
      for (const fileId of mergedFile.source_file_ids) {
        await postgresService.updateFileProcessedStatus(fileId, true);
      }

      res.json({
        success: true,
        message: 'Backend processing completed successfully',
        result: processingResult,
        processedTransformations: transformationsToProcess.length,
        mergedFile: {
          id: mergedFile.id,
          rowCount: mergedFile.row_count,
          columnCount: mergedFile.column_count,
          joinType: mergedFile.join_type
        },
        metadata: {
          processedAt: new Date().toISOString(),
          processingDuration: processingResult.processingTime,
          transformationsApplied: transformationsToProcess.map(t => ({
            type: t.transformation_type,
            targetColumn: t.target_column,
            confidence: this.calculateConfidence(t)
          }))
        }
      });

    } catch (error) {
      console.error('Final backend processing error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to process backend simulation',
        details: error.message
      });
    }
  }

  /**
   * Simulate backend processing (placeholder for actual backend integration)
   */
  simulateBackendProcessing(mergedFile, transformations) {
    const startTime = Date.now();
    
    // Simulate processing logic
    const processedRows = Math.floor(mergedFile.row_count * 0.95); // 95% success rate
    const errorsFound = mergedFile.row_count - processedRows;
    
    const simulationResults = {
      processingTime: Date.now() - startTime,
      totalRows: mergedFile.row_count,
      processedRows,
      errorsFound,
      successRate: (processedRows / mergedFile.row_count) * 100,
      transformationsApplied: transformations.length,
      outputSummary: {
        dataQualityScore: Math.floor(Math.random() * 20) + 80, // 80-100
        duplicatesRemoved: Math.floor(Math.random() * 10),
        missingDataFilled: Math.floor(Math.random() * 15),
        formatStandardized: transformations.length
      },
      warnings: this.generateProcessingWarnings(transformations),
      recommendations: this.generateProcessingRecommendations(mergedFile, transformations)
    };

    return simulationResults;
  }

  /**
   * Generate processing warnings based on transformations
   */
  generateProcessingWarnings(transformations) {
    const warnings = [];
    
    if (transformations.length === 0) {
      warnings.push({
        type: 'no_transformations',
        message: 'No transformations were applied to the data',
        severity: 'medium'
      });
    }

    const unmatchedTransformations = transformations.filter(t => !t.is_matched);
    if (unmatchedTransformations.length > 0) {
      warnings.push({
        type: 'unmatched_columns',
        message: `${unmatchedTransformations.length} transformations have unmatched columns`,
        severity: 'high',
        details: unmatchedTransformations.map(t => t.target_column)
      });
    }

    return warnings;
  }

  /**
   * Generate processing recommendations
   */
  generateProcessingRecommendations(mergedFile, transformations) {
    const recommendations = [];

    if (mergedFile.row_count > 10000) {
      recommendations.push({
        type: 'performance',
        message: 'Consider implementing batch processing for large datasets',
        priority: 'medium'
      });
    }

    if (transformations.length > 20) {
      recommendations.push({
        type: 'complexity',
        message: 'Large number of transformations detected - consider simplifying data structure',
        priority: 'low'
      });
    }

    const dateTransformations = transformations.filter(t => 
      t.transformation_type === 'date_format'
    );
    if (dateTransformations.length > 0) {
      recommendations.push({
        type: 'data_quality',
        message: 'Ensure date formats are consistent across all source systems',
        priority: 'high'
      });
    }

    return recommendations;
  }

  /**
   * Calculate transformation confidence score
   */
  calculateConfidence(transformation) {
    let score = 0;
    
    if (transformation.is_matched) score += 40;
    if (transformation.is_approved) score += 30;
    
    const sourceColumns = JSON.parse(transformation.source_columns || '[]');
    if (sourceColumns.length === 1) score += 20;
    else if (sourceColumns.length <= 3) score += 10;
    
    if (transformation.transformation_type !== 'data_mapping') score += 10;
    
    return Math.min(score, 100);
  }

  /**
   * Get merge history and statistics
   */
  async getMergeHistory(req, res) {
    try {
      const mergedFiles = await postgresService.getAllMergedFiles();
      const statistics = await postgresService.getFileStatistics();

      const history = mergedFiles.map(mf => ({
        id: mf.id,
        sourceFileCount: mf.source_file_ids.length,
        joinType: mf.join_type,
        joinColumns: JSON.parse(mf.join_columns),
        rowCount: mf.row_count,
        columnCount: mf.column_count,
        createdAt: mf.created_at,
        metadata: JSON.parse(mf.metadata || '{}')
      }));

      res.json({
        success: true,
        history,
        statistics: {
          totalMergedFiles: mergedFiles.length,
          avgRowCount: history.reduce((sum, h) => sum + h.rowCount, 0) / history.length || 0,
          avgColumnCount: history.reduce((sum, h) => sum + h.columnCount, 0) / history.length || 0,
          mostCommonJoinType: this.getMostCommonJoinType(history),
          fileStatistics: statistics
        }
      });

    } catch (error) {
      console.error('Get merge history error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve merge history'
      });
    }
  }

  /**
   * Get most common join type from history
   */
  getMostCommonJoinType(history) {
    const joinTypeCounts = history.reduce((counts, h) => {
      counts[h.joinType] = (counts[h.joinType] || 0) + 1;
      return counts;
    }, {});

    return Object.keys(joinTypeCounts).reduce((a, b) => 
      joinTypeCounts[a] > joinTypeCounts[b] ? a : b
    ) || 'inner';
  }
}

module.exports = new ProcessController();