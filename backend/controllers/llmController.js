const postgresService = require('../services/postgresService');

class LLMController {
  /**
   * Generate merge suggestions based on file headers
   */
  async generateMergeSuggestions(req, res) {
    try {
      const { fileIds } = req.body;

      if (!fileIds || !Array.isArray(fileIds) || fileIds.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'At least 2 file IDs required for merge suggestions'
        });
      }

      // Get headers for all files
      const fileHeaders = await Promise.all(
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
            state: file.state,
            county: file.county,
            period: file.period
          };
        })
      );

      // Generate LLM-style suggestions
      const suggestions = this.generateMergeRecommendations(fileHeaders);

      res.json({
        success: true,
        suggestions,
        files: fileHeaders.map(fh => ({
          id: fh.fileId,
          name: fh.fileName,
          headerCount: fh.headers.length,
          metadata: {
            state: fh.state,
            county: fh.county,
            period: fh.period
          }
        })),
        analysis: {
          totalUniqueHeaders: this.getTotalUniqueHeaders(fileHeaders),
          commonHeaders: this.getCommonHeaders(fileHeaders),
          potentialJoinKeys: this.identifyPotentialJoinKeys(fileHeaders),
          dataCompatibility: this.assessDataCompatibility(fileHeaders)
        }
      });

    } catch (error) {
      console.error('Generate merge suggestions error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to generate merge suggestions',
        details: error.message
      });
    }
  }

  /**
   * Generate transformation suggestions for merged data
   */
  async generateTransformationSuggestions(req, res) {
    try {
      const { mergedFileId, targetSchema } = req.body;

      if (!mergedFileId) {
        return res.status(400).json({
          success: false,
          error: 'Merged file ID required'
        });
      }

      // Get merged file information
      const mergedFile = await postgresService.getMergedFile(mergedFileId);
      if (!mergedFile) {
        return res.status(404).json({
          success: false,
          error: 'Merged file not found'
        });
      }

      // Get existing transformations
      const existingTransformations = await postgresService.getTransformationOutputs(mergedFileId);

      // Generate new transformation suggestions
      const suggestions = this.generateTransformationRecommendations(
        mergedFile,
        targetSchema,
        existingTransformations
      );

      res.json({
        success: true,
        suggestions,
        mergedFile: {
          id: mergedFile.id,
          rowCount: mergedFile.row_count,
          columnCount: mergedFile.column_count,
          joinType: mergedFile.join_type
        },
        existingTransformations: existingTransformations.length,
        analysis: {
          dataQualityScore: this.calculateDataQualityScore(mergedFile),
          complexityScore: this.calculateComplexityScore(suggestions),
          recommendedPriority: this.recommendProcessingPriority(suggestions)
        }
      });

    } catch (error) {
      console.error('Generate transformation suggestions error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to generate transformation suggestions',
        details: error.message
      });
    }
  }

  /**
   * Analyze data patterns and provide insights
   */
  async analyzeDataPatterns(req, res) {
    try {
      const { fileId } = req.params;

      const file = await postgresService.getUploadedFile(fileId);
      if (!file) {
        return res.status(404).json({
          success: false,
          error: 'File not found'
        });
      }

      const headers = await postgresService.getFileHeaders(fileId);
      if (!headers) {
        return res.status(404).json({
          success: false,
          error: 'File headers not found'
        });
      }

      // Analyze patterns in headers
      const patterns = this.analyzeHeaderPatterns(JSON.parse(headers.headers));
      const insights = this.generateDataInsights(file, patterns);

      res.json({
        success: true,
        patterns,
        insights,
        file: {
          id: file.id,
          name: file.original_name,
          state: file.state,
          county: file.county,
          period: file.period
        },
        recommendations: this.generatePatternBasedRecommendations(patterns, insights)
      });

    } catch (error) {
      console.error('Analyze data patterns error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to analyze data patterns',
        details: error.message
      });
    }
  }

  /**
   * Generate merge recommendations based on file analysis
   */
  generateMergeRecommendations(fileHeaders) {
    const commonHeaders = this.getCommonHeaders(fileHeaders);
    const potentialJoinKeys = this.identifyPotentialJoinKeys(fileHeaders);
    const suggestions = [];

    // Join key suggestions
    if (potentialJoinKeys.length > 0) {
      suggestions.push({
        type: 'join_key',
        confidence: 'high',
        title: 'Recommended Join Keys',
        description: `Based on analysis, these columns appear to be suitable for joining: ${potentialJoinKeys.join(', ')}`,
        recommendation: {
          joinColumns: potentialJoinKeys.slice(0, 2), // Top 2 recommendations
          reasoning: 'These columns contain unique identifiers or keys common across files'
        },
        implementation: {
          joinType: potentialJoinKeys.length >= commonHeaders.length * 0.5 ? 'inner' : 'left',
          expectedMatches: this.estimateJoinMatches(fileHeaders, potentialJoinKeys[0])
        }
      });
    }

    // Join type suggestions
    const joinTypeSuggestion = this.recommendJoinType(fileHeaders, commonHeaders);
    suggestions.push({
      type: 'join_type',
      confidence: joinTypeSuggestion.confidence,
      title: 'Recommended Join Type',
      description: joinTypeSuggestion.description,
      recommendation: {
        joinType: joinTypeSuggestion.type,
        reasoning: joinTypeSuggestion.reasoning
      },
      implementation: {
        expectedRowCount: joinTypeSuggestion.expectedRowCount,
        dataLoss: joinTypeSuggestion.dataLoss
      }
    });

    // Data quality suggestions
    const qualityIssues = this.identifyQualityIssues(fileHeaders);
    if (qualityIssues.length > 0) {
      suggestions.push({
        type: 'data_quality',
        confidence: 'medium',
        title: 'Data Quality Recommendations',
        description: 'Potential data quality issues detected that should be addressed before merging',
        recommendation: {
          issues: qualityIssues,
          actions: qualityIssues.map(issue => this.getQualityAction(issue))
        },
        implementation: {
          preprocessing: true,
          automatedFixes: qualityIssues.filter(issue => issue.canAutofix).length
        }
      });
    }

    // Schema alignment suggestions
    const schemaSuggestions = this.generateSchemaAlignmentSuggestions(fileHeaders);
    if (schemaSuggestions.length > 0) {
      suggestions.push({
        type: 'schema_alignment',
        confidence: 'high',
        title: 'Schema Alignment Recommendations',
        description: 'Suggestions for aligning data schemas across files',
        recommendation: {
          alignments: schemaSuggestions
        },
        implementation: {
          transformations: schemaSuggestions.length,
          complexity: schemaSuggestions.reduce((sum, s) => sum + s.complexity, 0)
        }
      });
    }

    return suggestions;
  }

  /**
   * Generate transformation recommendations
   */
  generateTransformationRecommendations(mergedFile, targetSchema, existingTransformations) {
    const suggestions = [];
    const metadata = JSON.parse(mergedFile.metadata || '{}');
    
    // Existing transformation analysis
    const existingTypes = new Set(existingTransformations.map(t => t.transformation_type));

    // Standard transformations based on common tax data patterns
    const standardTransformations = [
      {
        type: 'standardize_ids',
        title: 'Standardize Property IDs',
        description: 'Ensure consistent format for property identification numbers',
        confidence: 'high',
        columns: ['property_id', 'parcel_id', 'apn', 'pin'],
        config: {
          format: 'zero_padded',
          length: 12,
          removeSpecialChars: true
        }
      },
      {
        type: 'currency_format',
        title: 'Standardize Currency Values',
        description: 'Format tax amounts and property values consistently',
        confidence: 'high',
        columns: ['tax_amount', 'assessed_value', 'market_value', 'amount_due'],
        config: {
          currency: 'USD',
          decimals: 2,
          removeSymbols: true
        }
      },
      {
        type: 'date_standardization',
        title: 'Standardize Date Formats',
        description: 'Ensure consistent date formatting across all date fields',
        confidence: 'medium',
        columns: ['tax_year', 'due_date', 'payment_date', 'assessment_date'],
        config: {
          outputFormat: 'YYYY-MM-DD',
          handleMissingValues: true
        }
      },
      {
        type: 'address_normalization',
        title: 'Normalize Address Data',
        description: 'Standardize address formats and clean up variations',
        confidence: 'medium',
        columns: ['property_address', 'mailing_address', 'street_address'],
        config: {
          capitalizeWords: true,
          standardizeAbbreviations: true,
          removeExtraSpaces: true
        }
      }
    ];

    // Filter out already existing transformations and add relevant ones
    standardTransformations.forEach(transform => {
      if (!existingTypes.has(transform.type)) {
        suggestions.push({
          ...transform,
          priority: this.calculateTransformationPriority(transform, mergedFile),
          impact: this.estimateTransformationImpact(transform, mergedFile),
          automatable: true
        });
      }
    });

    // Custom transformations based on target schema
    if (targetSchema) {
      const customTransformations = this.generateCustomTransformations(targetSchema, mergedFile);
      suggestions.push(...customTransformations);
    }

    return suggestions.sort((a, b) => {
      // Sort by priority and confidence
      const priorityOrder = { high: 3, medium: 2, low: 1 };
      const confOrder = { high: 3, medium: 2, low: 1 };
      
      return (priorityOrder[b.priority] + confOrder[b.confidence]) - 
             (priorityOrder[a.priority] + confOrder[a.confidence]);
    });
  }

  /**
   * Get common headers across all files
   */
  getCommonHeaders(fileHeaders) {
    if (fileHeaders.length === 0) return [];
    
    return fileHeaders[0].headers.filter(header =>
      fileHeaders.every(fh => 
        fh.headers.some(h => h.toLowerCase() === header.toLowerCase())
      )
    );
  }

  /**
   * Get total unique headers
   */
  getTotalUniqueHeaders(fileHeaders) {
    const allHeaders = fileHeaders.flatMap(fh => fh.headers);
    return [...new Set(allHeaders.map(h => h.toLowerCase()))].length;
  }

  /**
   * Identify potential join keys
   */
  identifyPotentialJoinKeys(fileHeaders) {
    const commonHeaders = this.getCommonHeaders(fileHeaders);
    
    return commonHeaders.filter(header => {
      const lowerHeader = header.toLowerCase();
      return lowerHeader.includes('id') || 
             lowerHeader.includes('key') || 
             lowerHeader.includes('code') ||
             lowerHeader.includes('number') ||
             lowerHeader.includes('apn') ||
             lowerHeader.includes('pin') ||
             lowerHeader.includes('parcel');
    });
  }

  /**
   * Assess data compatibility between files
   */
  assessDataCompatibility(fileHeaders) {
    const commonHeaders = this.getCommonHeaders(fileHeaders);
    const totalHeaders = this.getTotalUniqueHeaders(fileHeaders);
    
    const compatibility = {
      score: (commonHeaders.length / totalHeaders) * 100,
      level: 'low',
      issues: [],
      recommendations: []
    };

    if (compatibility.score >= 70) {
      compatibility.level = 'high';
    } else if (compatibility.score >= 40) {
      compatibility.level = 'medium';
    }

    // Check for metadata compatibility
    const states = [...new Set(fileHeaders.map(fh => fh.state).filter(Boolean))];
    const counties = [...new Set(fileHeaders.map(fh => fh.county).filter(Boolean))];
    const periods = [...new Set(fileHeaders.map(fh => fh.period).filter(Boolean))];

    if (states.length > 1) {
      compatibility.issues.push('Multiple states detected - may need state-specific processing');
    }
    if (counties.length > 1) {
      compatibility.issues.push('Multiple counties detected - ensure consistent jurisdictional rules');
    }
    if (periods.length > 1) {
      compatibility.issues.push('Multiple time periods detected - consider temporal alignment');
    }

    return compatibility;
  }

  /**
   * Recommend join type based on analysis
   */
  recommendJoinType(fileHeaders, commonHeaders) {
    const avgHeaderCount = fileHeaders.reduce((sum, fh) => sum + fh.headers.length, 0) / fileHeaders.length;
    const commonRatio = commonHeaders.length / avgHeaderCount;

    if (commonRatio >= 0.7) {
      return {
        type: 'inner',
        confidence: 'high',
        description: 'High overlap in columns suggests inner join will preserve most data',
        reasoning: 'Files have substantial common structure',
        expectedRowCount: 'moderate_reduction',
        dataLoss: 'minimal'
      };
    } else if (commonRatio >= 0.3) {
      return {
        type: 'left',
        confidence: 'medium',
        description: 'Moderate overlap suggests left join to preserve primary dataset',
        reasoning: 'Partial compatibility - preserve main file structure',
        expectedRowCount: 'preserve_left',
        dataLoss: 'low'
      };
    } else {
      return {
        type: 'full',
        confidence: 'low',
        description: 'Low overlap suggests full outer join to preserve all data',
        reasoning: 'Minimal compatibility - preserve all information',
        expectedRowCount: 'maximum',
        dataLoss: 'none'
      };
    }
  }

  /**
   * Identify data quality issues
   */
  identifyQualityIssues(fileHeaders) {
    const issues = [];
    
    // Check for naming inconsistencies
    const allHeaders = fileHeaders.flatMap(fh => fh.headers);
    const headerGroups = this.groupSimilarHeaders(allHeaders);
    
    headerGroups.forEach(group => {
      if (group.length > 1) {
        issues.push({
          type: 'naming_inconsistency',
          description: `Similar column names detected: ${group.join(', ')}`,
          severity: 'medium',
          canAutofix: true,
          suggestedFix: `Standardize to: ${this.suggestStandardName(group)}`
        });
      }
    });

    // Check for missing common tax fields
    const expectedTaxFields = ['property_id', 'tax_amount', 'owner_name', 'property_address'];
    const missingFields = expectedTaxFields.filter(field => 
      !allHeaders.some(header => header.toLowerCase().includes(field.replace('_', '')))
    );

    if (missingFields.length > 0) {
      issues.push({
        type: 'missing_standard_fields',
        description: `Missing expected tax fields: ${missingFields.join(', ')}`,
        severity: 'high',
        canAutofix: false,
        suggestedFix: 'Verify data source completeness'
      });
    }

    return issues;
  }

  /**
   * Generate schema alignment suggestions
   */
  generateSchemaAlignmentSuggestions(fileHeaders) {
    const suggestions = [];
    const allHeaders = fileHeaders.flatMap((fh, index) => 
      fh.headers.map(header => ({ header, fileIndex: index, fileName: fh.fileName }))
    );

    // Group similar headers for alignment
    const headerGroups = this.groupSimilarHeaders(allHeaders.map(h => h.header));
    
    headerGroups.forEach(group => {
      if (group.length > 1) {
        suggestions.push({
          type: 'column_alignment',
          description: `Align similar columns: ${group.join(' → ')}`,
          targetColumn: this.suggestStandardName(group),
          sourceColumns: group,
          complexity: 1,
          confidence: 'high'
        });
      }
    });

    return suggestions;
  }

  /**
   * Group similar header names
   */
  groupSimilarHeaders(headers) {
    const groups = [];
    const processed = new Set();

    headers.forEach(header => {
      if (processed.has(header)) return;
      
      const group = [header];
      const headerLower = header.toLowerCase().replace(/[_\s-]/g, '');
      
      headers.forEach(otherHeader => {
        if (header !== otherHeader && !processed.has(otherHeader)) {
          const otherLower = otherHeader.toLowerCase().replace(/[_\s-]/g, '');
          
          // Check for similarity (basic fuzzy matching)
          if (this.calculateStringSimilarity(headerLower, otherLower) > 0.8) {
            group.push(otherHeader);
            processed.add(otherHeader);
          }
        }
      });
      
      processed.add(header);
      if (group.length > 1) {
        groups.push(group);
      }
    });

    return groups;
  }

  /**
   * Calculate string similarity (simple implementation)
   */
  calculateStringSimilarity(str1, str2) {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;
    
    if (longer.length === 0) return 1.0;
    
    const editDistance = this.levenshteinDistance(longer, shorter);
    return (longer.length - editDistance) / longer.length;
  }

  /**
   * Calculate Levenshtein distance
   */
  levenshteinDistance(str1, str2) {
    const matrix = [];
    
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }
    
    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    
    return matrix[str2.length][str1.length];
  }

  /**
   * Suggest standard name for a group of similar headers
   */
  suggestStandardName(headerGroup) {
    // Simple heuristic: use the most common patterns
    const standardMappings = {
      'property': 'property_id',
      'parcel': 'parcel_id',
      'tax': 'tax_amount',
      'amount': 'amount_due',
      'owner': 'owner_name',
      'address': 'property_address',
      'value': 'assessed_value'
    };

    for (const [key, standard] of Object.entries(standardMappings)) {
      if (headerGroup.some(header => header.toLowerCase().includes(key))) {
        return standard;
      }
    }

    // Fallback: use the shortest header as base
    return headerGroup.reduce((shortest, current) => 
      current.length < shortest.length ? current : shortest
    ).toLowerCase().replace(/[^a-z0-9]/g, '_');
  }

  /**
   * Analyze header patterns
   */
  analyzeHeaderPatterns(headers) {
    return {
      totalColumns: headers.length,
      idColumns: headers.filter(h => h.toLowerCase().includes('id')).length,
      dateColumns: headers.filter(h => h.toLowerCase().includes('date')).length,
      amountColumns: headers.filter(h => h.toLowerCase().includes('amount') || h.toLowerCase().includes('value')).length,
      namingConvention: this.detectNamingConvention(headers),
      duplicatePatterns: this.findDuplicatePatterns(headers)
    };
  }

  /**
   * Detect naming convention in headers
   */
  detectNamingConvention(headers) {
    const hasUnderscores = headers.some(h => h.includes('_'));
    const hasCamelCase = headers.some(h => /[a-z][A-Z]/.test(h));
    const hasSpaces = headers.some(h => h.includes(' '));
    
    if (hasUnderscores && !hasCamelCase && !hasSpaces) return 'snake_case';
    if (hasCamelCase && !hasUnderscores && !hasSpaces) return 'camelCase';
    if (hasSpaces && !hasUnderscores && !hasCamelCase) return 'space_separated';
    return 'mixed';
  }

  /**
   * Find duplicate patterns in headers
   */
  findDuplicatePatterns(headers) {
    const patterns = {};
    headers.forEach(header => {
      const pattern = header.toLowerCase().replace(/[0-9]/g, '#').replace(/[_\s-]/g, '');
      patterns[pattern] = (patterns[pattern] || 0) + 1;
    });
    
    return Object.entries(patterns)
      .filter(([pattern, count]) => count > 1)
      .map(([pattern, count]) => ({ pattern, count }));
  }

  /**
   * Generate data insights
   */
  generateDataInsights(file, patterns) {
    const insights = [];
    
    if (patterns.idColumns === 0) {
      insights.push({
        type: 'warning',
        message: 'No ID columns detected - joining may be difficult',
        recommendation: 'Consider adding unique identifiers'
      });
    }

    if (patterns.namingConvention === 'mixed') {
      insights.push({
        type: 'suggestion',
        message: 'Mixed naming conventions detected',
        recommendation: 'Standardize column naming for consistency'
      });
    }

    if (patterns.duplicatePatterns.length > 0) {
      insights.push({
        type: 'info',
        message: `Found ${patterns.duplicatePatterns.length} duplicate naming patterns`,
        recommendation: 'Review for potential data redundancy'
      });
    }

    return insights;
  }

  /**
   * Additional helper methods for transformation recommendations
   */
  calculateTransformationPriority(transform, mergedFile) {
    // High priority for ID and currency standardization
    if (transform.type.includes('id') || transform.type.includes('currency')) {
      return 'high';
    }
    // Medium priority for dates and addresses
    if (transform.type.includes('date') || transform.type.includes('address')) {
      return 'medium';
    }
    return 'low';
  }

  estimateTransformationImpact(transform, mergedFile) {
    return {
      affectedRows: mergedFile.row_count,
      affectedColumns: transform.columns.length,
      processingTime: 'fast',
      dataQualityImprovement: transform.confidence === 'high' ? 'significant' : 'moderate'
    };
  }

  calculateDataQualityScore(mergedFile) {
    // Simple scoring based on file characteristics
    let score = 70; // Base score
    
    if (mergedFile.row_count > 1000) score += 10; // Good data volume
    if (mergedFile.column_count > 10) score += 10; // Rich data structure
    if (mergedFile.join_type === 'inner') score += 10; // Clean joins
    
    return Math.min(score, 100);
  }

  calculateComplexityScore(suggestions) {
    return suggestions.reduce((total, suggestion) => {
      const complexity = {
        'standardize_ids': 2,
        'currency_format': 1,
        'date_standardization': 3,
        'address_normalization': 4
      };
      return total + (complexity[suggestion.type] || 2);
    }, 0);
  }

  recommendProcessingPriority(suggestions) {
    const highPriority = suggestions.filter(s => s.priority === 'high').length;
    if (highPriority >= 3) return 'immediate';
    if (highPriority >= 1) return 'high';
    return 'normal';
  }

  generateCustomTransformations(targetSchema, mergedFile) {
    // Placeholder for custom transformation generation
    // In a real implementation, this would analyze the target schema
    // and generate specific transformations to match it
    return [];
  }

  getQualityAction(issue) {
    const actions = {
      'naming_inconsistency': 'Standardize column names',
      'missing_standard_fields': 'Verify data completeness',
      'data_type_mismatch': 'Convert data types',
      'format_inconsistency': 'Standardize data formats'
    };
    return actions[issue.type] || 'Manual review required';
  }

  estimateJoinMatches(fileHeaders, joinKey) {
    // Simple estimation - in practice, you'd analyze actual data
    return {
      estimated: '85-95%',
      confidence: 'medium',
      basis: 'Common key pattern analysis'
    };
  }

  generatePatternBasedRecommendations(patterns, insights) {
    const recommendations = [];
    
    insights.forEach(insight => {
      if (insight.type === 'warning') {
        recommendations.push({
          priority: 'high',
          action: insight.recommendation,
          reason: insight.message
        });
      } else if (insight.type === 'suggestion') {
        recommendations.push({
          priority: 'medium',
          action: insight.recommendation,
          reason: insight.message
        });
      }
    });

    return recommendations;
  }
}

module.exports = new LLMController();