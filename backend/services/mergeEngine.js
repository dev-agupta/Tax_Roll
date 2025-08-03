const fs = require('fs-extra');
const path = require('path');
const csv = require('csv-parser');
const XLSX = require('xlsx');
const { v4: uuidv4 } = require('uuid');

class MergeEngine {
  constructor() {
    this.supportedJoinTypes = ['inner', 'left', 'right', 'full'];
  }

  /**
   * Merge multiple files based on join configuration
   * @param {Array} filePaths - Array of file paths to merge
   * @param {Object} joinConfig - Join configuration
   * @returns {Promise<Object>} - Merge result
   */
  async mergeFiles(filePaths, joinConfig) {
    const { joinType = 'inner', joinColumns = [], outputFormat = 'csv' } = joinConfig;

    if (!this.supportedJoinTypes.includes(joinType)) {
      throw new Error(`Unsupported join type: ${joinType}`);
    }

    if (filePaths.length < 2) {
      throw new Error('Need at least 2 files to merge');
    }

    if (joinColumns.length === 0) {
      throw new Error('Join columns must be specified');
    }

    try {
      // Load and parse all files
      const datasets = await Promise.all(
        filePaths.map(async (filePath, index) => {
          const data = await this.loadFileData(filePath);
          return {
            index,
            filePath,
            data: data.rows,
            headers: data.headers,
            fileName: path.basename(filePath)
          };
        })
      );

      // Validate join columns exist in all files
      this.validateJoinColumns(datasets, joinColumns);

      // Perform the merge
      const mergedData = this.performJoin(datasets, joinType, joinColumns);

      // Generate output file
      const outputFileName = `merged_${Date.now()}_${uuidv4().slice(0, 8)}.${outputFormat}`;
      const outputPath = path.join(process.env.MERGED_DIR || 'merged', outputFileName);

      await this.saveToFile(mergedData, outputPath, outputFormat);

      // Generate transformation suggestions
      const transformations = this.generateTransformations(datasets, mergedData);

      return {
        success: true,
        outputPath,
        outputFileName,
        mergedData: {
          headers: mergedData.headers,
          rowCount: mergedData.rows.length,
          columnCount: mergedData.headers.length,
          sampleRows: mergedData.rows.slice(0, 5)
        },
        sourceFiles: datasets.map(d => ({
          fileName: d.fileName,
          originalRowCount: d.data.length,
          headerCount: d.headers.length
        })),
        joinConfig: {
          joinType,
          joinColumns,
          outputFormat
        },
        transformations,
        metadata: {
          mergedAt: new Date().toISOString(),
          totalRowsProcessed: datasets.reduce((sum, d) => sum + d.data.length, 0),
          joinEfficiency: this.calculateJoinEfficiency(datasets, mergedData)
        }
      };
    } catch (error) {
      console.error('Merge operation failed:', error);
      throw new Error(`Merge failed: ${error.message}`);
    }
  }

  /**
   * Load data from a file
   * @param {string} filePath - Path to the file
   * @returns {Promise<Object>} - File data
   */
  async loadFileData(filePath) {
    const extension = path.extname(filePath).toLowerCase();

    switch (extension) {
      case '.csv':
      case '.txt':
        return await this.loadCSVData(filePath);
      case '.xlsx':
      case '.xls':
        return await this.loadExcelData(filePath);
      default:
        throw new Error(`Unsupported file format: ${extension}`);
    }
  }

  /**
   * Load CSV data
   * @param {string} filePath - Path to CSV file
   * @returns {Promise<Object>} - CSV data
   */
  async loadCSVData(filePath) {
    return new Promise((resolve, reject) => {
      const rows = [];
      let headers = [];

      fs.createReadStream(filePath)
        .pipe(csv())
        .on('headers', (headerList) => {
          headers = headerList.map(h => h.trim());
        })
        .on('data', (row) => {
          // Clean up row data
          const cleanRow = {};
          Object.keys(row).forEach(key => {
            cleanRow[key.trim()] = row[key];
          });
          rows.push(cleanRow);
        })
        .on('end', () => {
          resolve({ headers, rows });
        })
        .on('error', reject);
    });
  }

  /**
   * Load Excel data
   * @param {string} filePath - Path to Excel file
   * @returns {Promise<Object>} - Excel data
   */
  async loadExcelData(filePath) {
    try {
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
      
      if (jsonData.length === 0) {
        throw new Error('Empty Excel file');
      }

      const headers = jsonData[0].map(h => h?.toString().trim() || '');
      const rows = jsonData.slice(1).map(row => {
        const rowObj = {};
        headers.forEach((header, index) => {
          rowObj[header] = row[index] || '';
        });
        return rowObj;
      });

      return { headers, rows };
    } catch (error) {
      throw new Error(`Failed to load Excel file: ${error.message}`);
    }
  }

  /**
   * Validate that join columns exist in all datasets
   * @param {Array} datasets - Array of datasets
   * @param {Array} joinColumns - Join columns
   */
  validateJoinColumns(datasets, joinColumns) {
    for (const column of joinColumns) {
      for (const dataset of datasets) {
        if (!dataset.headers.includes(column)) {
          throw new Error(`Join column '${column}' not found in file ${dataset.fileName}`);
        }
      }
    }
  }

  /**
   * Perform the actual join operation
   * @param {Array} datasets - Array of datasets
   * @param {string} joinType - Type of join
   * @param {Array} joinColumns - Join columns
   * @returns {Object} - Merged data
   */
  performJoin(datasets, joinType, joinColumns) {
    const [leftDataset, ...rightDatasets] = datasets;
    let result = { ...leftDataset };

    // Sequentially join each additional dataset
    for (const rightDataset of rightDatasets) {
      result = this.joinTwoDatasets(result, rightDataset, joinType, joinColumns);
    }

    return {
      headers: result.headers,
      rows: result.data
    };
  }

  /**
   * Join two datasets
   * @param {Object} left - Left dataset
   * @param {Object} right - Right dataset
   * @param {string} joinType - Join type
   * @param {Array} joinColumns - Join columns
   * @returns {Object} - Joined dataset
   */
  joinTwoDatasets(left, right, joinType, joinColumns) {
    const joinedRows = [];
    const combinedHeaders = this.combineHeaders(left.headers, right.headers, joinColumns);

    // Create lookup map for right dataset
    const rightLookup = this.createLookupMap(right.data, joinColumns);
    const matchedRightRows = new Set();

    // Process left dataset rows
    for (const leftRow of left.data) {
      const joinKey = this.getJoinKey(leftRow, joinColumns);
      const rightMatches = rightLookup.get(joinKey) || [];

      if (rightMatches.length > 0) {
        // Found matches - join them
        for (const rightRow of rightMatches) {
          const joinedRow = this.combineRows(leftRow, rightRow, left.headers, right.headers);
          joinedRows.push(joinedRow);
          matchedRightRows.add(rightRow);
        }
      } else if (joinType === 'left' || joinType === 'full') {
        // No match, but include left row with null values for right columns
        const emptyRightRow = this.createEmptyRow(right.headers);
        const joinedRow = this.combineRows(leftRow, emptyRightRow, left.headers, right.headers);
        joinedRows.push(joinedRow);
      }
    }

    // For right and full joins, add unmatched right rows
    if (joinType === 'right' || joinType === 'full') {
      for (const rightRow of right.data) {
        if (!matchedRightRows.has(rightRow)) {
          const emptyLeftRow = this.createEmptyRow(left.headers);
          const joinedRow = this.combineRows(emptyLeftRow, rightRow, left.headers, right.headers);
          joinedRows.push(joinedRow);
        }
      }
    }

    return {
      headers: combinedHeaders,
      data: joinedRows,
      fileName: `${left.fileName}_merged_${right.fileName}`
    };
  }

  /**
   * Combine headers from two datasets
   * @param {Array} leftHeaders - Left headers
   * @param {Array} rightHeaders - Right headers
   * @param {Array} joinColumns - Join columns
   * @returns {Array} - Combined headers
   */
  combineHeaders(leftHeaders, rightHeaders, joinColumns) {
    const combined = [...leftHeaders];
    
    for (const rightHeader of rightHeaders) {
      if (!joinColumns.includes(rightHeader) && !combined.includes(rightHeader)) {
        combined.push(rightHeader);
      } else if (!joinColumns.includes(rightHeader) && combined.includes(rightHeader)) {
        // Handle duplicate column names
        combined.push(`${rightHeader}_right`);
      }
    }
    
    return combined;
  }

  /**
   * Create lookup map for efficient joining
   * @param {Array} data - Dataset rows
   * @param {Array} joinColumns - Join columns
   * @returns {Map} - Lookup map
   */
  createLookupMap(data, joinColumns) {
    const lookup = new Map();
    
    for (const row of data) {
      const key = this.getJoinKey(row, joinColumns);
      if (!lookup.has(key)) {
        lookup.set(key, []);
      }
      lookup.get(key).push(row);
    }
    
    return lookup;
  }

  /**
   * Get join key from row
   * @param {Object} row - Data row
   * @param {Array} joinColumns - Join columns
   * @returns {string} - Join key
   */
  getJoinKey(row, joinColumns) {
    return joinColumns.map(col => String(row[col] || '')).join('|');
  }

  /**
   * Combine two rows
   * @param {Object} leftRow - Left row
   * @param {Object} rightRow - Right row
   * @param {Array} leftHeaders - Left headers
   * @param {Array} rightHeaders - Right headers
   * @returns {Object} - Combined row
   */
  combineRows(leftRow, rightRow, leftHeaders, rightHeaders) {
    const combined = { ...leftRow };
    
    for (const header of rightHeaders) {
      if (!leftHeaders.includes(header)) {
        combined[header] = rightRow[header];
      } else if (leftHeaders.includes(header) && header in rightRow) {
        // Handle duplicate columns
        combined[`${header}_right`] = rightRow[header];
      }
    }
    
    return combined;
  }

  /**
   * Create empty row with null values
   * @param {Array} headers - Headers
   * @returns {Object} - Empty row
   */
  createEmptyRow(headers) {
    const emptyRow = {};
    for (const header of headers) {
      emptyRow[header] = null;
    }
    return emptyRow;
  }

  /**
   * Save merged data to file
   * @param {Object} mergedData - Merged data
   * @param {string} outputPath - Output file path
   * @param {string} format - Output format
   */
  async saveToFile(mergedData, outputPath, format) {
    await fs.ensureDir(path.dirname(outputPath));

    if (format === 'csv') {
      await this.saveToCSV(mergedData, outputPath);
    } else if (format === 'xlsx') {
      await this.saveToExcel(mergedData, outputPath);
    } else {
      throw new Error(`Unsupported output format: ${format}`);
    }
  }

  /**
   * Save to CSV format
   * @param {Object} mergedData - Merged data
   * @param {string} outputPath - Output file path
   */
  async saveToCSV(mergedData, outputPath) {
    const csvLines = [mergedData.headers.join(',')];
    
    for (const row of mergedData.rows) {
      const csvRow = mergedData.headers.map(header => {
        const value = row[header] || '';
        // Escape quotes and wrap in quotes if contains comma or quotes
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value;
      });
      csvLines.push(csvRow.join(','));
    }
    
    await fs.writeFile(outputPath, csvLines.join('\n'), 'utf8');
  }

  /**
   * Save to Excel format
   * @param {Object} mergedData - Merged data
   * @param {string} outputPath - Output file path
   */
  async saveToExcel(mergedData, outputPath) {
    const worksheet = XLSX.utils.json_to_sheet(mergedData.rows, { 
      header: mergedData.headers 
    });
    
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Merged Data');
    
    XLSX.writeFile(workbook, outputPath);
  }

  /**
   * Calculate join efficiency
   * @param {Array} datasets - Source datasets
   * @param {Object} mergedData - Merged data
   * @returns {Object} - Efficiency metrics
   */
  calculateJoinEfficiency(datasets, mergedData) {
    const totalSourceRows = datasets.reduce((sum, d) => sum + d.data.length, 0);
    const resultRows = mergedData.rows.length;
    
    return {
      sourceRows: totalSourceRows,
      resultRows,
      efficiency: totalSourceRows > 0 ? (resultRows / totalSourceRows) * 100 : 0,
      dataReduction: totalSourceRows - resultRows,
      duplicatesCreated: Math.max(0, resultRows - Math.max(...datasets.map(d => d.data.length)))
    };
  }

  /**
   * Generate transformation suggestions based on merge result
   * @param {Array} datasets - Source datasets
   * @param {Object} mergedData - Merged data
   * @returns {Array} - Transformation suggestions
   */
  generateTransformations(datasets, mergedData) {
    const transformations = [];
    let idCounter = 1;

    // Generate transformations for each unique column
    for (const header of mergedData.headers) {
      const sourceColumns = datasets
        .filter(d => d.headers.includes(header))
        .map(d => header);

      if (sourceColumns.length > 0) {
        transformations.push({
          id: `trans_${idCounter++}`,
          transformationType: this.inferTransformationType(header),
          targetColumn: header,
          sourceColumns,
          config: this.generateTransformationConfig(header, sourceColumns),
          isMatched: sourceColumns.length > 1,
          isApproved: false,
          confidence: this.calculateTransformationConfidence(header, sourceColumns)
        });
      }
    }

    return transformations;
  }

  /**
   * Infer transformation type based on column name
   * @param {string} columnName - Column name
   * @returns {string} - Transformation type
   */
  inferTransformationType(columnName) {
    const lowerName = columnName.toLowerCase();
    
    if (lowerName.includes('date') || lowerName.includes('time')) {
      return 'date_format';
    } else if (lowerName.includes('amount') || lowerName.includes('price') || lowerName.includes('cost')) {
      return 'currency_format';
    } else if (lowerName.includes('name') || lowerName.includes('address')) {
      return 'text_cleanup';
    } else if (lowerName.includes('id') || lowerName.includes('code')) {
      return 'standardize_id';
    } else {
      return 'data_mapping';
    }
  }

  /**
   * Generate transformation configuration
   * @param {string} columnName - Column name
   * @param {Array} sourceColumns - Source columns
   * @returns {Object} - Transformation config
   */
  generateTransformationConfig(columnName, sourceColumns) {
    const transformationType = this.inferTransformationType(columnName);
    
    const baseConfig = {
      targetColumn: columnName,
      sourceColumns,
      priority: sourceColumns.length > 1 ? 'high' : 'medium'
    };

    switch (transformationType) {
      case 'date_format':
        return { ...baseConfig, outputFormat: 'YYYY-MM-DD', inputFormats: ['MM/DD/YYYY', 'DD-MM-YYYY'] };
      case 'currency_format':
        return { ...baseConfig, currency: 'USD', decimals: 2, removeSymbols: true };
      case 'text_cleanup':
        return { ...baseConfig, trimWhitespace: true, capitalizeWords: true };
      case 'standardize_id':
        return { ...baseConfig, padLength: 10, removeSpecialChars: true };
      default:
        return { ...baseConfig, operation: 'merge' };
    }
  }

  /**
   * Calculate transformation confidence
   * @param {string} columnName - Column name
   * @param {Array} sourceColumns - Source columns
   * @returns {string} - Confidence level
   */
  calculateTransformationConfidence(columnName, sourceColumns) {
    if (sourceColumns.length === 1) {
      return 'high';
    } else if (sourceColumns.length === 2 && sourceColumns.every(col => col === columnName)) {
      return 'high';
    } else if (sourceColumns.length > 2) {
      return 'medium';
    } else {
      return 'low';
    }
  }
}

module.exports = new MergeEngine();