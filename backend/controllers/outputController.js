const postgresService = require('../services/postgresService');

class OutputController {
  /**
   * Get transformation outputs for a specific file or all files
   */
  async getTransformationOutputs(req, res) {
    try {
      const { fileId } = req.params;
      const { includeApproved, transformationType, search } = req.query;

      let transformations;
      
      if (fileId) {
        transformations = await postgresService.getTransformationOutputs(fileId);
      } else {
        transformations = await postgresService.getAllTransformationOutputs();
      }

      // Apply filters
      let filteredTransformations = transformations;

      if (includeApproved === 'false') {
        filteredTransformations = filteredTransformations.filter(t => !t.is_approved);
      } else if (includeApproved === 'true') {
        filteredTransformations = filteredTransformations.filter(t => t.is_approved);
      }

      if (transformationType) {
        filteredTransformations = filteredTransformations.filter(t => 
          t.transformation_type === transformationType
        );
      }

      if (search) {
        const searchLower = search.toLowerCase();
        filteredTransformations = filteredTransformations.filter(t => 
          t.target_column.toLowerCase().includes(searchLower) ||
          t.transformation_type.toLowerCase().includes(searchLower) ||
          (t.analyst_notes && t.analyst_notes.toLowerCase().includes(searchLower))
        );
      }

      // Format the output
      const formattedTransformations = filteredTransformations.map(t => ({
        id: t.id,
        fileId: t.file_id,
        fileName: t.file_name || 'Unknown',
        transformationType: t.transformation_type,
        targetColumn: t.target_column,
        sourceColumns: JSON.parse(t.source_columns || '[]'),
        config: JSON.parse(t.config || '{}'),
        isMatched: t.is_matched,
        isApproved: t.is_approved,
        analystNotes: t.analyst_notes,
        createdAt: t.created_at,
        updatedAt: t.updated_at,
        metadata: {
          state: t.state,
          county: t.county,
          period: t.period
        },
        confidence: this.calculateConfidenceScore(t),
        priority: this.calculatePriority(t)
      }));

      // Calculate summary statistics
      const summary = {
        total: formattedTransformations.length,
        approved: formattedTransformations.filter(t => t.isApproved).length,
        pending: formattedTransformations.filter(t => !t.isApproved).length,
        matched: formattedTransformations.filter(t => t.isMatched).length,
        unmatched: formattedTransformations.filter(t => !t.isMatched).length,
        byType: this.groupByTransformationType(formattedTransformations),
        avgConfidence: this.calculateAverageConfidence(formattedTransformations)
      };

      res.json({
        success: true,
        transformations: formattedTransformations,
        summary,
        filters: {
          fileId: fileId || null,
          includeApproved,
          transformationType,
          search
        }
      });

    } catch (error) {
      console.error('Get transformation outputs error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve transformation outputs',
        details: error.message
      });
    }
  }

  /**
   * Approve or reject transformation outputs
   */
  async updateTransformationApproval(req, res) {
    try {
      const { transformationId } = req.params;
      const { isApproved, analystNotes } = req.body;

      if (typeof isApproved !== 'boolean') {
        return res.status(400).json({
          success: false,
          error: 'isApproved must be a boolean value'
        });
      }

      const updatedTransformation = await postgresService.updateTransformationApproval(
        transformationId,
        isApproved,
        analystNotes
      );

      if (!updatedTransformation) {
        return res.status(404).json({
          success: false,
          error: 'Transformation not found'
        });
      }

      res.json({
        success: true,
        message: `Transformation ${isApproved ? 'approved' : 'rejected'} successfully`,
        transformation: {
          id: updatedTransformation.id,
          isApproved: updatedTransformation.is_approved,
          analystNotes: updatedTransformation.analyst_notes,
          updatedAt: updatedTransformation.updated_at
        }
      });

    } catch (error) {
      console.error('Update transformation approval error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to update transformation approval',
        details: error.message
      });
    }
  }

  /**
   * Bulk approve/reject multiple transformations
   */
  async bulkUpdateTransformations(req, res) {
    try {
      const { transformationIds, isApproved, analystNotes } = req.body;

      if (!Array.isArray(transformationIds) || transformationIds.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'transformationIds must be a non-empty array'
        });
      }

      if (typeof isApproved !== 'boolean') {
        return res.status(400).json({
          success: false,
          error: 'isApproved must be a boolean value'
        });
      }

      const results = await Promise.allSettled(
        transformationIds.map(id => 
          postgresService.updateTransformationApproval(id, isApproved, analystNotes)
        )
      );

      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      res.json({
        success: successful > 0,
        message: `Bulk update completed: ${successful} successful, ${failed} failed`,
        results: {
          total: transformationIds.length,
          successful,
          failed,
          details: results.map((result, index) => ({
            transformationId: transformationIds[index],
            status: result.status,
            error: result.status === 'rejected' ? result.reason.message : null
          }))
        }
      });

    } catch (error) {
      console.error('Bulk update transformations error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to bulk update transformations',
        details: error.message
      });
    }
  }

  /**
   * Save analyst-approved transformations for processing
   */
  async saveApprovedTransformations(req, res) {
    try {
      const { fileId, transformationIds, analystNotes } = req.body;

      if (!fileId) {
        return res.status(400).json({
          success: false,
          error: 'File ID is required'
        });
      }

      // Get file information
      const file = await postgresService.getUploadedFile(fileId);
      if (!file) {
        return res.status(404).json({
          success: false,
          error: 'File not found'
        });
      }

      let transformationsToSave;

      if (transformationIds && Array.isArray(transformationIds)) {
        // Save specific transformations
        transformationsToSave = await Promise.all(
          transformationIds.map(id => 
            postgresService.updateTransformationApproval(id, true, analystNotes)
          )
        );
      } else {
        // Get all approved transformations for the file
        transformationsToSave = await postgresService.getApprovedTransformations(fileId);
      }

      // Generate processing summary
      const processingSummary = this.generateProcessingSummary(transformationsToSave, file);

      res.json({
        success: true,
        message: 'Approved transformations saved successfully',
        savedTransformations: transformationsToSave.length,
        summary: processingSummary,
        file: {
          id: file.id,
          name: file.original_name,
          state: file.state,
          county: file.county,
          period: file.period
        },
        nextSteps: [
          'Review saved transformations',
          'Proceed to final backend processing',
          'Monitor processing results'
        ]
      });

    } catch (error) {
      console.error('Save approved transformations error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to save approved transformations',
        details: error.message
      });
    }
  }

  /**
   * Get transformation statistics and analytics
   */
  async getTransformationAnalytics(req, res) {
    try {
      const { timeRange, groupBy } = req.query;

      const allTransformations = await postgresService.getAllTransformationOutputs();
      
      // Filter by time range if specified
      let filteredTransformations = allTransformations;
      if (timeRange) {
        const cutoffDate = this.calculateCutoffDate(timeRange);
        filteredTransformations = allTransformations.filter(t => 
          new Date(t.created_at) >= cutoffDate
        );
      }

      const analytics = {
        overview: {
          totalTransformations: filteredTransformations.length,
          approvedTransformations: filteredTransformations.filter(t => t.is_approved).length,
          pendingTransformations: filteredTransformations.filter(t => !t.is_approved).length,
          matchedTransformations: filteredTransformations.filter(t => t.is_matched).length,
          avgApprovalRate: this.calculateApprovalRate(filteredTransformations)
        },
        byType: this.groupByTransformationType(filteredTransformations),
        byTimePattern: this.analyzeTimePatterns(filteredTransformations, groupBy),
        qualityMetrics: this.calculateQualityMetrics(filteredTransformations),
        recommendations: this.generateAnalyticsRecommendations(filteredTransformations)
      };

      res.json({
        success: true,
        analytics,
        metadata: {
          timeRange: timeRange || 'all',
          groupBy: groupBy || 'none',
          dataPoints: filteredTransformations.length,
          generatedAt: new Date().toISOString()
        }
      });

    } catch (error) {
      console.error('Get transformation analytics error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve transformation analytics',
        details: error.message
      });
    }
  }

  /**
   * Export transformation data in various formats
   */
  async exportTransformationData(req, res) {
    try {
      const { fileId, format = 'json', includeApproved, transformationType } = req.query;

      // Get transformations based on filters
      let transformations;
      if (fileId) {
        transformations = await postgresService.getTransformationOutputs(fileId);
      } else {
        transformations = await postgresService.getAllTransformationOutputs();
      }

      // Apply filters
      if (includeApproved === 'true') {
        transformations = transformations.filter(t => t.is_approved);
      } else if (includeApproved === 'false') {
        transformations = transformations.filter(t => !t.is_approved);
      }

      if (transformationType) {
        transformations = transformations.filter(t => t.transformation_type === transformationType);
      }

      // Format data for export
      const exportData = transformations.map(t => ({
        transformation_id: t.id,
        file_id: t.file_id,
        file_name: t.file_name || 'Unknown',
        transformation_type: t.transformation_type,
        target_column: t.target_column,
        source_columns: JSON.parse(t.source_columns || '[]').join(', '),
        config: JSON.stringify(JSON.parse(t.config || '{}')),
        is_matched: t.is_matched,
        is_approved: t.is_approved,
        analyst_notes: t.analyst_notes || '',
        created_at: t.created_at,
        updated_at: t.updated_at,
        state: t.state || '',
        county: t.county || '',
        period: t.period || ''
      }));

      // Set appropriate headers based on format
      switch (format.toLowerCase()) {
        case 'csv':
          res.setHeader('Content-Type', 'text/csv');
          res.setHeader('Content-Disposition', 'attachment; filename=transformations.csv');
          res.send(this.convertToCSV(exportData));
          break;
        
        case 'xlsx':
          // For XLSX export, you'd typically use a library like exceljs
          res.status(501).json({
            success: false,
            error: 'XLSX export not yet implemented'
          });
          break;
        
        case 'json':
        default:
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Content-Disposition', 'attachment; filename=transformations.json');
          res.json({
            success: true,
            data: exportData,
            metadata: {
              totalRecords: exportData.length,
              exportedAt: new Date().toISOString(),
              filters: { fileId, format, includeApproved, transformationType }
            }
          });
          break;
      }

    } catch (error) {
      console.error('Export transformation data error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to export transformation data',
        details: error.message
      });
    }
  }

  /**
   * Search transformations with advanced filters
   */
  async searchTransformations(req, res) {
    try {
      const { 
        query, 
        type, 
        isApproved, 
        isMatched, 
        dateFrom, 
        dateTo,
        state,
        county,
        limit = 50,
        offset = 0
      } = req.query;

      const allTransformations = await postgresService.getAllTransformationOutputs();
      
      let results = allTransformations;

      // Apply search filters
      if (query) {
        const searchLower = query.toLowerCase();
        results = results.filter(t => 
          t.target_column.toLowerCase().includes(searchLower) ||
          t.transformation_type.toLowerCase().includes(searchLower) ||
          (t.analyst_notes && t.analyst_notes.toLowerCase().includes(searchLower)) ||
          (t.file_name && t.file_name.toLowerCase().includes(searchLower))
        );
      }

      if (type) {
        results = results.filter(t => t.transformation_type === type);
      }

      if (isApproved !== undefined) {
        results = results.filter(t => t.is_approved === (isApproved === 'true'));
      }

      if (isMatched !== undefined) {
        results = results.filter(t => t.is_matched === (isMatched === 'true'));
      }

      if (dateFrom) {
        results = results.filter(t => new Date(t.created_at) >= new Date(dateFrom));
      }

      if (dateTo) {
        results = results.filter(t => new Date(t.created_at) <= new Date(dateTo));
      }

      if (state) {
        results = results.filter(t => t.state === state);
      }

      if (county) {
        results = results.filter(t => t.county === county);
      }

      // Sort by relevance (for now, just by created date desc)
      results.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      // Apply pagination
      const totalResults = results.length;
      const paginatedResults = results.slice(parseInt(offset), parseInt(offset) + parseInt(limit));

      res.json({
        success: true,
        results: paginatedResults.map(t => ({
          id: t.id,
          fileId: t.file_id,
          fileName: t.file_name,
          transformationType: t.transformation_type,
          targetColumn: t.target_column,
          sourceColumns: JSON.parse(t.source_columns || '[]'),
          isMatched: t.is_matched,
          isApproved: t.is_approved,
          analystNotes: t.analyst_notes,
          createdAt: t.created_at,
          state: t.state,
          county: t.county,
          period: t.period
        })),
        pagination: {
          total: totalResults,
          limit: parseInt(limit),
          offset: parseInt(offset),
          hasMore: parseInt(offset) + parseInt(limit) < totalResults
        },
        searchCriteria: {
          query, type, isApproved, isMatched, dateFrom, dateTo, state, county
        }
      });

    } catch (error) {
      console.error('Search transformations error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to search transformations',
        details: error.message
      });
    }
  }

  // Helper methods

  calculateConfidenceScore(transformation) {
    let score = 0;
    
    if (transformation.is_matched) score += 40;
    if (transformation.is_approved) score += 30;
    
    const sourceColumns = JSON.parse(transformation.source_columns || '[]');
    if (sourceColumns.length === 1) score += 20;
    else if (sourceColumns.length <= 3) score += 10;
    
    const transformationComplexity = {
      'map': 10,
      'trim': 15,
      'convert': 5,
      'standardize_ids': 15,
      'currency_format': 20,
      'date_standardization': 10,
      'address_normalization': 5
    };
    
    score += transformationComplexity[transformation.transformation_type] || 10;
    
    return Math.min(score, 100);
  }

  calculatePriority(transformation) {
    const config = JSON.parse(transformation.config || '{}');
    
    if (config.priority === 'high' || transformation.transformation_type.includes('id')) {
      return 'high';
    } else if (config.priority === 'medium' || transformation.is_matched) {
      return 'medium';
    }
    return 'low';
  }

  groupByTransformationType(transformations) {
    const grouped = {};
    transformations.forEach(t => {
      if (!grouped[t.transformationType || t.transformation_type]) {
        grouped[t.transformationType || t.transformation_type] = {
          total: 0,
          approved: 0,
          pending: 0,
          matched: 0
        };
      }
      const group = grouped[t.transformationType || t.transformation_type];
      group.total++;
      if (t.isApproved || t.is_approved) group.approved++;
      else group.pending++;
      if (t.isMatched || t.is_matched) group.matched++;
    });
    return grouped;
  }

  calculateAverageConfidence(transformations) {
    if (transformations.length === 0) return 0;
    const total = transformations.reduce((sum, t) => sum + (t.confidence || 0), 0);
    return Math.round(total / transformations.length);
  }

  calculateApprovalRate(transformations) {
    if (transformations.length === 0) return 0;
    const approved = transformations.filter(t => t.is_approved).length;
    return Math.round((approved / transformations.length) * 100);
  }

  analyzeTimePatterns(transformations, groupBy = 'day') {
    const patterns = {};
    transformations.forEach(t => {
      const date = new Date(t.created_at);
      let key;
      
      switch (groupBy) {
        case 'hour':
          key = date.toISOString().slice(0, 13);
          break;
        case 'day':
          key = date.toISOString().slice(0, 10);
          break;
        case 'week':
          const weekStart = new Date(date);
          weekStart.setDate(date.getDate() - date.getDay());
          key = weekStart.toISOString().slice(0, 10);
          break;
        case 'month':
          key = date.toISOString().slice(0, 7);
          break;
        default:
          key = date.toISOString().slice(0, 10);
      }
      
      if (!patterns[key]) {
        patterns[key] = { total: 0, approved: 0 };
      }
      patterns[key].total++;
      if (t.is_approved) patterns[key].approved++;
    });
    
    return patterns;
  }

  calculateQualityMetrics(transformations) {
    return {
      matchRate: this.calculateMatchRate(transformations),
      approvalRate: this.calculateApprovalRate(transformations),
      averageProcessingTime: this.calculateAverageProcessingTime(transformations),
      errorRate: this.calculateErrorRate(transformations)
    };
  }

  calculateMatchRate(transformations) {
    if (transformations.length === 0) return 0;
    const matched = transformations.filter(t => t.is_matched).length;
    return Math.round((matched / transformations.length) * 100);
  }

  calculateAverageProcessingTime(transformations) {
    const withProcessingTime = transformations.filter(t => t.updated_at && t.created_at);
    if (withProcessingTime.length === 0) return 0;
    
    const totalTime = withProcessingTime.reduce((sum, t) => {
      const created = new Date(t.created_at);
      const updated = new Date(t.updated_at);
      return sum + (updated - created);
    }, 0);
    
    return Math.round(totalTime / withProcessingTime.length / 1000 / 60); // minutes
  }

  calculateErrorRate(transformations) {
    // For now, assume error rate is based on unmatched + unapproved transformations
    if (transformations.length === 0) return 0;
    const errors = transformations.filter(t => !t.is_matched || !t.is_approved).length;
    return Math.round((errors / transformations.length) * 100);
  }

  generateAnalyticsRecommendations(transformations) {
    const recommendations = [];
    
    const approvalRate = this.calculateApprovalRate(transformations);
    if (approvalRate < 70) {
      recommendations.push({
        type: 'quality',
        message: 'Low approval rate detected',
        suggestion: 'Review transformation logic and data quality',
        priority: 'high'
      });
    }
    
    const matchRate = this.calculateMatchRate(transformations);
    if (matchRate < 80) {
      recommendations.push({
        type: 'matching',
        message: 'Low match rate for transformations',
        suggestion: 'Improve column mapping algorithms',
        priority: 'medium'
      });
    }
    
    const typeGroups = this.groupByTransformationType(transformations);
    const mostCommonType = Object.keys(typeGroups).reduce((a, b) => 
      typeGroups[a].total > typeGroups[b].total ? a : b
    );
    
    if (typeGroups[mostCommonType].total > transformations.length * 0.5) {
      recommendations.push({
        type: 'automation',
        message: `Most transformations are ${mostCommonType}`,
        suggestion: 'Consider automating this transformation type',
        priority: 'low'
      });
    }
    
    return recommendations;
  }

  generateProcessingSummary(transformations, file) {
    return {
      totalTransformations: transformations.length,
      transformationTypes: [...new Set(transformations.map(t => t.transformation_type))],
      avgConfidence: this.calculateAverageConfidence(transformations),
      file: {
        name: file.original_name,
        state: file.state,
        county: file.county,
        period: file.period
      },
      readyForProcessing: transformations.length > 0,
      estimatedProcessingTime: this.estimateProcessingTime(transformations),
      qualityScore: this.calculateProcessingQualityScore(transformations)
    };
  }

  estimateProcessingTime(transformations) {
    // Simple estimation based on number and complexity of transformations
    const baseTime = 30; // seconds
    const complexityMultiplier = {
      'map': 1,
      'trim': 0.5,
      'convert': 2,
      'standardize_ids': 1.5,
      'currency_format': 1,
      'date_standardization': 2,
      'address_normalization': 3
    };
    
    const totalComplexity = transformations.reduce((sum, t) => {
      return sum + (complexityMultiplier[t.transformation_type] || 1);
    }, 0);
    
    return Math.round(baseTime + (totalComplexity * 10)); // seconds
  }

  calculateProcessingQualityScore(transformations) {
    if (transformations.length === 0) return 0;
    
    let score = 0;
    transformations.forEach(t => {
      if (t.is_approved) score += 40;
      if (t.is_matched) score += 30;
      if (t.analyst_notes && t.analyst_notes.length > 10) score += 20; // Has detailed notes
      score += 10; // Base score for having a transformation
    });
    
    return Math.min(Math.round(score / transformations.length), 100);
  }

  calculateCutoffDate(timeRange) {
    const now = new Date();
    switch (timeRange) {
      case '1h':
        return new Date(now - 60 * 60 * 1000);
      case '24h':
        return new Date(now - 24 * 60 * 60 * 1000);
      case '7d':
        return new Date(now - 7 * 24 * 60 * 60 * 1000);
      case '30d':
        return new Date(now - 30 * 24 * 60 * 60 * 1000);
      case '90d':
        return new Date(now - 90 * 24 * 60 * 60 * 1000);
      default:
        return new Date(0); // Beginning of time
    }
  }

  convertToCSV(data) {
    if (data.length === 0) return '';
    
    const headers = Object.keys(data[0]);
    const csvRows = [headers.join(',')];
    
    data.forEach(row => {
      const values = headers.map(header => {
        const value = row[header] || '';
        // Escape quotes and wrap in quotes if contains comma or quotes
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      });
      csvRows.push(values.join(','));
    });
    
    return csvRows.join('\n');
  }
}

module.exports = new OutputController();