-- Tax Roll Automation Database Schema

-- Drop tables if they exist (for development)
DROP TABLE IF EXISTS transformation_outputs CASCADE;
DROP TABLE IF EXISTS file_headers CASCADE;
DROP TABLE IF EXISTS uploaded_files CASCADE;

-- Uploaded Files Table
CREATE TABLE uploaded_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    original_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size BIGINT NOT NULL,
    mime_type VARCHAR(100),
    state VARCHAR(100),
    county VARCHAR(100),
    period VARCHAR(50),
    upload_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_processed BOOLEAN DEFAULT FALSE,
    metadata JSONB DEFAULT '{}'
);

-- File Headers Table
CREATE TABLE file_headers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID REFERENCES uploaded_files(id) ON DELETE CASCADE,
    headers JSONB NOT NULL,
    header_count INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Transformation Outputs Table
CREATE TABLE transformation_outputs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID REFERENCES uploaded_files(id) ON DELETE CASCADE,
    transformation_type VARCHAR(50) NOT NULL,
    target_column VARCHAR(255) NOT NULL,
    source_columns JSONB DEFAULT '[]',
    config JSONB DEFAULT '{}',
    is_matched BOOLEAN DEFAULT FALSE,
    is_approved BOOLEAN DEFAULT FALSE,
    analyst_notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Merged Files Table
CREATE TABLE merged_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_file_ids UUID[] NOT NULL,
    merged_file_path VARCHAR(500) NOT NULL,
    join_type VARCHAR(20) NOT NULL, -- 'inner', 'left', 'right', 'full'
    join_columns JSONB NOT NULL,
    row_count INTEGER,
    column_count INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB DEFAULT '{}'
);

-- Create indexes for better performance
CREATE INDEX idx_uploaded_files_state_county ON uploaded_files(state, county);
CREATE INDEX idx_uploaded_files_timestamp ON uploaded_files(upload_timestamp);
CREATE INDEX idx_transformation_outputs_file_id ON transformation_outputs(file_id);
CREATE INDEX idx_transformation_outputs_approved ON transformation_outputs(is_approved);
CREATE INDEX idx_file_headers_file_id ON file_headers(file_id);
CREATE INDEX idx_merged_files_created_at ON merged_files(created_at);

-- Sample data for development
INSERT INTO uploaded_files (id, original_name, file_path, file_size, mime_type, state, county, period) VALUES
('550e8400-e29b-41d4-a716-446655440001', 'sample_tax_data.csv', 'uploads/sample_tax_data.csv', 1024, 'text/csv', 'California', 'Los Angeles', '2023-Q1'),
('550e8400-e29b-41d4-a716-446655440002', 'property_values.xlsx', 'uploads/property_values.xlsx', 2048, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'California', 'Los Angeles', '2023-Q1');

INSERT INTO transformation_outputs (file_id, transformation_type, target_column, source_columns, config, is_matched, is_approved) VALUES
('550e8400-e29b-41d4-a716-446655440001', 'map', 'property_id', '["parcel_id", "id"]', '{"mapping": {"old": "parcel_id", "new": "property_id"}}', true, false),
('550e8400-e29b-41d4-a716-446655440001', 'trim', 'owner_name', '["owner", "property_owner"]', '{"trim_whitespace": true}', true, false),
('550e8400-e29b-41d4-a716-446655440002', 'convert', 'tax_amount', '["tax_due", "amount"]', '{"type": "currency", "format": "USD"}', false, false);