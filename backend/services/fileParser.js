const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const XLSX = require('xlsx');

class FileParser {
  constructor() {
    this.supportedExtensions = ['.csv', '.txt', '.xlsx', '.xls'];
  }

  /**
   * Parse file and extract headers
   * @param {string} filePath - Path to the file
   * @param {string} originalName - Original filename
   * @returns {Promise<Object>} - Headers and metadata
   */
  async parseFile(filePath, originalName) {
    const extension = path.extname(originalName).toLowerCase();
    
    if (!this.supportedExtensions.includes(extension)) {
      throw new Error(`Unsupported file type: ${extension}`);
    }

    try {
      switch (extension) {
        case '.csv':
        case '.txt':
          return await this.parseCSV(filePath);
        case '.xlsx':
        case '.xls':
          return await this.parseExcel(filePath);
        default:
          throw new Error(`Parser not implemented for ${extension}`);
      }
    } catch (error) {
      console.error(`Error parsing file ${originalName}:`, error);
      throw new Error(`Failed to parse file: ${error.message}`);
    }
  }

  /**
   * Parse CSV/TXT files
   * @param {string} filePath - Path to CSV file
   * @returns {Promise<Object>} - Headers and sample data
   */
  async parseCSV(filePath) {
    return new Promise((resolve, reject) => {
      const headers = [];
      const sampleData = [];
      let isFirstRow = true;
      let rowCount = 0;

      fs.createReadStream(filePath)
        .pipe(csv())
        .on('headers', (headerList) => {
          headers.push(...headerList);
        })
        .on('data', (row) => {
          rowCount++;
          if (isFirstRow) {
            // If headers weren't captured by csv-parser, extract from first row
            if (headers.length === 0) {
              headers.push(...Object.keys(row));
            }
            isFirstRow = false;
          }
          
          // Store first 5 rows as sample data
          if (sampleData.length < 5) {
            sampleData.push(row);
          }
        })
        .on('end', () => {
          resolve({
            headers: headers.map(header => header.trim()),
            sampleData,
            rowCount,
            fileType: 'csv',
            metadata: {
              encoding: 'utf8',
              delimiter: ',',
              hasHeaders: true
            }
          });
        })
        .on('error', (error) => {
          reject(error);
        });
    });
  }

  /**
   * Parse Excel files
   * @param {string} filePath - Path to Excel file
   * @returns {Promise<Object>} - Headers and sample data
   */
  async parseExcel(filePath) {
    try {
      const workbook = XLSX.readFile(filePath);
      const sheetNames = workbook.SheetNames;
      
      if (sheetNames.length === 0) {
        throw new Error('No sheets found in Excel file');
      }

      // Use first sheet by default
      const firstSheetName = sheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      
      // Convert to JSON to extract headers and data
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
      
      if (jsonData.length === 0) {
        throw new Error('Empty Excel sheet');
      }

      // First row contains headers
      const headers = jsonData[0].map(header => 
        header ? header.toString().trim() : `Column_${jsonData[0].indexOf(header)}`
      );

      // Get sample data (next 5 rows)
      const sampleData = jsonData.slice(1, 6).map(row => {
        const rowObj = {};
        headers.forEach((header, index) => {
          rowObj[header] = row[index] || '';
        });
        return rowObj;
      });

      return {
        headers,
        sampleData,
        rowCount: jsonData.length - 1, // Exclude header row
        fileType: 'excel',
        metadata: {
          sheetNames,
          activeSheet: firstSheetName,
          totalSheets: sheetNames.length
        }
      };
    } catch (error) {
      throw new Error(`Failed to parse Excel file: ${error.message}`);
    }
  }

  /**
   * Get file metadata without full parsing
   * @param {string} filePath - Path to the file
   * @param {string} originalName - Original filename
   * @returns {Object} - Basic file metadata
   */
  getFileMetadata(filePath, originalName) {
    try {
      const stats = fs.statSync(filePath);
      const extension = path.extname(originalName).toLowerCase();
      
      return {
        size: stats.size,
        extension,
        isSupported: this.supportedExtensions.includes(extension),
        lastModified: stats.mtime,
        created: stats.birthtime
      };
    } catch (error) {
      throw new Error(`Failed to get file metadata: ${error.message}`);
    }
  }

  /**
   * Validate file before parsing
   * @param {string} filePath - Path to the file
   * @param {string} originalName - Original filename
   * @returns {Object} - Validation result
   */
  validateFile(filePath, originalName) {
    const extension = path.extname(originalName).toLowerCase();
    const metadata = this.getFileMetadata(filePath, originalName);
    
    const validation = {
      isValid: true,
      errors: [],
      warnings: []
    };

    // Check file extension
    if (!this.supportedExtensions.includes(extension)) {
      validation.isValid = false;
      validation.errors.push(`Unsupported file type: ${extension}`);
    }

    // Check file size (50MB limit)
    const maxSize = 50 * 1024 * 1024; // 50MB
    if (metadata.size > maxSize) {
      validation.isValid = false;
      validation.errors.push(`File too large: ${Math.round(metadata.size / 1024 / 1024)}MB (max: 50MB)`);
    }

    // Check if file exists and is readable
    try {
      fs.accessSync(filePath, fs.constants.R_OK);
    } catch (error) {
      validation.isValid = false;
      validation.errors.push('File is not readable');
    }

    // Add warnings for potential issues
    if (metadata.size < 100) {
      validation.warnings.push('File appears to be very small');
    }

    return validation;
  }

  /**
   * Compare headers between multiple files
   * @param {Array} fileParsedData - Array of parsed file data
   * @returns {Object} - Header comparison result
   */
  compareHeaders(fileParsedData) {
    if (fileParsedData.length < 2) {
      return { canMerge: false, reason: 'Need at least 2 files to compare' };
    }

    const allHeaders = fileParsedData.map(data => data.headers);
    const commonHeaders = this.findCommonHeaders(allHeaders);
    const uniqueHeaders = this.findUniqueHeaders(allHeaders);
    
    return {
      canMerge: commonHeaders.length > 0,
      commonHeaders,
      uniqueHeaders,
      totalUniqueHeaders: [...new Set(allHeaders.flat())],
      suggestions: this.generateMergeSuggestions(allHeaders),
      files: fileParsedData.map((data, index) => ({
        index,
        headers: data.headers,
        headerCount: data.headers.length,
        rowCount: data.rowCount
      }))
    };
  }

  /**
   * Find headers common to all files
   * @param {Array} headerArrays - Array of header arrays
   * @returns {Array} - Common headers
   */
  findCommonHeaders(headerArrays) {
    if (headerArrays.length === 0) return [];
    
    return headerArrays[0].filter(header =>
      headerArrays.every(headers => 
        headers.some(h => h.toLowerCase() === header.toLowerCase())
      )
    );
  }

  /**
   * Find headers unique to each file
   * @param {Array} headerArrays - Array of header arrays
   * @returns {Object} - Unique headers per file
   */
  findUniqueHeaders(headerArrays) {
    const allHeaders = [...new Set(headerArrays.flat())];
    
    return headerArrays.map((headers, index) => ({
      fileIndex: index,
      uniqueHeaders: headers.filter(header => {
        const otherHeaders = headerArrays
          .filter((_, i) => i !== index)
          .flat();
        return !otherHeaders.some(h => h.toLowerCase() === header.toLowerCase());
      })
    }));
  }

  /**
   * Generate merge suggestions based on header analysis
   * @param {Array} headerArrays - Array of header arrays
   * @returns {Array} - Merge suggestions
   */
  generateMergeSuggestions(headerArrays) {
    const commonHeaders = this.findCommonHeaders(headerArrays);
    const suggestions = [];

    // Suggest common headers as join keys
    const potentialJoinKeys = commonHeaders.filter(header => {
      const lowerHeader = header.toLowerCase();
      return lowerHeader.includes('id') || 
             lowerHeader.includes('key') || 
             lowerHeader.includes('code') ||
             lowerHeader.includes('number') ||
             lowerHeader.includes('ref');
    });

    if (potentialJoinKeys.length > 0) {
      suggestions.push({
        type: 'join_key',
        suggestion: `Consider using '${potentialJoinKeys[0]}' as join key`,
        confidence: 'high',
        columns: potentialJoinKeys
      });
    }

    // Suggest join type based on data
    if (commonHeaders.length > headerArrays[0].length * 0.5) {
      suggestions.push({
        type: 'join_type',
        suggestion: 'Inner join recommended - many common columns',
        confidence: 'medium',
        recommendedType: 'inner'
      });
    } else {
      suggestions.push({
        type: 'join_type',
        suggestion: 'Left join recommended - preserve first file structure',
        confidence: 'medium',
        recommendedType: 'left'
      });
    }

    return suggestions;
  }
}

module.exports = new FileParser();