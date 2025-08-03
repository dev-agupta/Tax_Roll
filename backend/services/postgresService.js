const pool = require('../db/config');

class PostgresService {
  // File Operations
  async createUploadedFile(fileData) {
    const query = `
      INSERT INTO uploaded_files (original_name, file_path, file_size, mime_type, state, county, period, metadata)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `;
    const values = [
      fileData.originalName,
      fileData.filePath,
      fileData.fileSize,
      fileData.mimeType,
      fileData.state,
      fileData.county,
      fileData.period,
      JSON.stringify(fileData.metadata || {})
    ];
    
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  async getUploadedFile(fileId) {
    const query = 'SELECT * FROM uploaded_files WHERE id = $1';
    const result = await pool.query(query, [fileId]);
    return result.rows[0];
  }

  async getAllUploadedFiles() {
    const query = `
      SELECT uf.*, fh.headers, fh.header_count 
      FROM uploaded_files uf 
      LEFT JOIN file_headers fh ON uf.id = fh.file_id 
      ORDER BY uf.upload_timestamp DESC
    `;
    const result = await pool.query(query);
    return result.rows;
  }

  async updateFileProcessedStatus(fileId, isProcessed) {
    const query = 'UPDATE uploaded_files SET is_processed = $1 WHERE id = $2 RETURNING *';
    const result = await pool.query(query, [isProcessed, fileId]);
    return result.rows[0];
  }

  // Header Operations
  async saveFileHeaders(fileId, headers) {
    const query = `
      INSERT INTO file_headers (file_id, headers, header_count)
      VALUES ($1, $2, $3)
      ON CONFLICT (file_id) DO UPDATE SET
        headers = EXCLUDED.headers,
        header_count = EXCLUDED.header_count,
        created_at = CURRENT_TIMESTAMP
      RETURNING *
    `;
    const values = [fileId, JSON.stringify(headers), headers.length];
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  async getFileHeaders(fileId) {
    const query = 'SELECT * FROM file_headers WHERE file_id = $1';
    const result = await pool.query(query, [fileId]);
    return result.rows[0];
  }

  // Transformation Operations
  async saveTransformationOutput(transformationData) {
    const query = `
      INSERT INTO transformation_outputs 
      (file_id, transformation_type, target_column, source_columns, config, is_matched, is_approved, analyst_notes)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `;
    const values = [
      transformationData.fileId,
      transformationData.transformationType,
      transformationData.targetColumn,
      JSON.stringify(transformationData.sourceColumns || []),
      JSON.stringify(transformationData.config || {}),
      transformationData.isMatched || false,
      transformationData.isApproved || false,
      transformationData.analystNotes || null
    ];
    
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  async getTransformationOutputs(fileId) {
    const query = `
      SELECT * FROM transformation_outputs 
      WHERE file_id = $1 
      ORDER BY created_at DESC
    `;
    const result = await pool.query(query, [fileId]);
    return result.rows;
  }

  async getAllTransformationOutputs() {
    const query = `
      SELECT to.*, uf.original_name as file_name, uf.state, uf.county, uf.period
      FROM transformation_outputs to
      JOIN uploaded_files uf ON to.file_id = uf.id
      ORDER BY to.created_at DESC
    `;
    const result = await pool.query(query);
    return result.rows;
  }

  async updateTransformationApproval(transformationId, isApproved, analystNotes = null) {
    const query = `
      UPDATE transformation_outputs 
      SET is_approved = $1, analyst_notes = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $3 
      RETURNING *
    `;
    const result = await pool.query(query, [isApproved, analystNotes, transformationId]);
    return result.rows[0];
  }

  async getApprovedTransformations(fileId = null) {
    let query = `
      SELECT to.*, uf.original_name as file_name 
      FROM transformation_outputs to
      JOIN uploaded_files uf ON to.file_id = uf.id
      WHERE to.is_approved = true
    `;
    const values = [];
    
    if (fileId) {
      query += ' AND to.file_id = $1';
      values.push(fileId);
    }
    
    query += ' ORDER BY to.updated_at DESC';
    
    const result = await pool.query(query, values);
    return result.rows;
  }

  // Merged Files Operations
  async createMergedFile(mergedFileData) {
    const query = `
      INSERT INTO merged_files (source_file_ids, merged_file_path, join_type, join_columns, row_count, column_count, metadata)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `;
    const values = [
      mergedFileData.sourceFileIds,
      mergedFileData.mergedFilePath,
      mergedFileData.joinType,
      JSON.stringify(mergedFileData.joinColumns),
      mergedFileData.rowCount,
      mergedFileData.columnCount,
      JSON.stringify(mergedFileData.metadata || {})
    ];
    
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  async getMergedFile(mergedFileId) {
    const query = 'SELECT * FROM merged_files WHERE id = $1';
    const result = await pool.query(query, [mergedFileId]);
    return result.rows[0];
  }

  async getAllMergedFiles() {
    const query = 'SELECT * FROM merged_files ORDER BY created_at DESC';
    const result = await pool.query(query);
    return result.rows;
  }

  // Utility Methods
  async deleteFile(fileId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      // Delete related records first
      await client.query('DELETE FROM transformation_outputs WHERE file_id = $1', [fileId]);
      await client.query('DELETE FROM file_headers WHERE file_id = $1', [fileId]);
      await client.query('DELETE FROM uploaded_files WHERE id = $1', [fileId]);
      
      await client.query('COMMIT');
      return { success: true };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getFileStatistics() {
    const query = `
      SELECT 
        COUNT(*) as total_files,
        COUNT(CASE WHEN is_processed = true THEN 1 END) as processed_files,
        COUNT(DISTINCT state) as unique_states,
        COUNT(DISTINCT county) as unique_counties,
        SUM(file_size) as total_file_size
      FROM uploaded_files
    `;
    const result = await pool.query(query);
    return result.rows[0];
  }

  // Database Health Check
  async healthCheck() {
    try {
      const result = await pool.query('SELECT NOW()');
      return { status: 'healthy', timestamp: result.rows[0].now };
    } catch (error) {
      return { status: 'unhealthy', error: error.message };
    }
  }
}

module.exports = new PostgresService();