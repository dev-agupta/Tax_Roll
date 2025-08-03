# 🧩 Tax Roll Automation System

A full-stack JavaScript application for automated tax roll file processing, merging, and transformation with intelligent LLM-powered suggestions and analyst approval workflows.

## 🚀 Features

### ✅ Core Functionality
- **File Upload & Processing**: Support for CSV, TXT, and Excel files with metadata assignment
- **Intelligent File Merging**: Multiple join types (Inner, Left, Right, Full) with smart column mapping
- **LLM-Powered Suggestions**: AI-driven merge recommendations and transformation insights
- **Analyst Approval Workflow**: Manual review and approval of automated transformations
- **Real-time Progress Tracking**: Live status updates and processing monitoring
- **Comprehensive Analytics**: Detailed reporting and export capabilities

### 🖥️ Frontend (React)
- **Modern UI**: Built with React + Tailwind CSS for responsive design
- **File Upload Interface**: Drag-and-drop support with progress tracking
- **Header Comparison**: Visual comparison of file structures before merging
- **Transformation Dashboard**: Interactive table with approval checkboxes
- **Real-time Updates**: Live status indicators and processing feedback

### 🚀 Backend (Node.js + Express)
- **RESTful API**: Clean, well-documented endpoints for all operations
- **File Processing**: Advanced CSV/Excel parsing with error handling
- **Smart Merging**: Sophisticated join algorithms with data validation
- **Database Integration**: PostgreSQL for persistent storage
- **Simulated LLM**: Mock AI suggestions (ready for real LLM integration)

### 🗄️ Database (PostgreSQL)
- **Normalized Schema**: Efficient storage of files, transformations, and metadata
- **JSONB Support**: Flexible storage for dynamic configuration data
- **Performance Optimized**: Proper indexing for fast queries
- **Sample Data**: Pre-loaded examples for testing

## 📁 Project Structure

```
tax-roll-automation/
├── backend/                     # Node.js + Express API server
│   ├── controllers/            # Request handlers
│   │   ├── uploadController.js
│   │   ├── processController.js
│   │   ├── llmController.js
│   │   └── outputController.js
│   ├── services/               # Business logic
│   │   ├── fileParser.js       # CSV/Excel parsing
│   │   ├── mergeEngine.js      # File merging algorithms
│   │   └── postgresService.js  # Database operations
│   ├── routes/                 # API route definitions
│   ├── db/                     # Database configuration
│   │   ├── config.js           # Connection settings
│   │   └── schema.sql          # Database schema
│   ├── uploads/                # Uploaded files storage
│   ├── merged/                 # Processed output files
│   └── index.js                # Main server entry point
├── frontend/                   # React frontend application
│   ├── src/
│   │   ├── components/         # Reusable UI components
│   │   │   ├── UploadSection.js
│   │   │   ├── FileListTable.js
│   │   │   ├── HeaderComparison.js
│   │   │   ├── MergeConfig.js
│   │   │   ├── JoinSuggestionBox.js
│   │   │   └── OutputTable.js
│   │   ├── pages/              # Page components
│   │   │   ├── UploadPage.js
│   │   │   └── Dashboard.js
│   │   ├── utils/              # Utility functions
│   │   │   └── api.js          # API client
│   │   └── App.js              # Main app component
│   └── public/                 # Static assets
└── package.json                # Root package configuration
```

## 🛠️ Installation & Setup

### Prerequisites
- Node.js 16+ and npm
- PostgreSQL 12+
- Git

### 1. Clone Repository
```bash
git clone <repository-url>
cd tax-roll-automation
```

### 2. Install Dependencies
```bash
# Install root dependencies
npm install

# Install all project dependencies
npm run install:all
```

### 3. Database Setup
```bash
# Create PostgreSQL database
createdb tax_roll_automation

# Run schema setup
psql tax_roll_automation < backend/db/schema.sql
```

### 4. Environment Configuration
```bash
# Backend configuration
cp backend/.env.example backend/.env

# Edit backend/.env with your settings:
# DB_HOST=localhost
# DB_PORT=5432
# DB_NAME=tax_roll_automation
# DB_USER=postgres
# DB_PASSWORD=your_password
```

### 5. Start Development Servers
```bash
# Start both frontend and backend
npm run dev

# Or start individually:
npm run dev:backend  # Backend on port 5000
npm run dev:frontend # Frontend on port 3000
```

## 🔧 API Documentation

### Upload Endpoints
- `POST /api/upload/file` - Upload single file
- `POST /api/upload/files` - Upload multiple files
- `GET /api/upload/files` - List all files
- `GET /api/upload/headers/:fileId` - Get file headers
- `PUT /api/upload/metadata/:fileId` - Update metadata
- `DELETE /api/upload/file/:fileId` - Delete file

### Processing Endpoints
- `POST /api/process/merge` - Merge files
- `POST /api/process/reprocess` - Reprocess with new config
- `GET /api/process/status` - Get processing status
- `POST /api/process/final` - Final backend processing

### LLM Endpoints
- `POST /api/llm/merge-suggestions` - Get merge suggestions
- `POST /api/llm/transformation-suggestions` - Get transformation suggestions
- `GET /api/llm/analyze-patterns/:fileId` - Analyze data patterns

### Output Endpoints
- `GET /api/output/transformations` - Get transformations
- `PUT /api/output/transformation/:id/approval` - Update approval
- `POST /api/output/save-approved` - Save approved transformations
- `GET /api/output/analytics` - Get analytics

### Utility Endpoints
- `GET /api/health` - Health check
- `GET /api/docs` - API documentation

## 📝 Usage Examples

### 1. File Upload
```javascript
import { uploadAPI } from './utils/api';

const uploadFile = async (file) => {
  const metadata = {
    state: 'California',
    county: 'Los Angeles',
    period: '2023-Q1'
  };
  
  const result = await uploadAPI.uploadFile(file, metadata);
  console.log('Upload successful:', result);
};
```

### 2. File Merging
```javascript
import { processAPI } from './utils/api';

const mergeFiles = async () => {
  const joinConfig = {
    joinType: 'inner',
    joinColumns: ['property_id'],
    outputFormat: 'csv'
  };
  
  const result = await processAPI.mergeFiles(
    ['file-id-1', 'file-id-2'], 
    joinConfig
  );
  console.log('Merge successful:', result);
};
```

### 3. Transformation Approval
```javascript
import { outputAPI } from './utils/api';

const approveTransformation = async (transformationId) => {
  const result = await outputAPI.updateTransformationApproval(
    transformationId,
    true,
    'Approved by analyst'
  );
  console.log('Approval updated:', result);
};
```

## 🎯 Key Components

### Backend Services

#### FileParser
- Supports CSV, TXT, XLSX, XLS formats
- Intelligent header detection
- Data validation and error handling
- Sample data extraction for preview

#### MergeEngine
- Multiple join types with optimized algorithms
- Duplicate column handling
- Data type preservation
- Performance metrics tracking

#### PostgresService
- Full CRUD operations for all entities
- Transaction support for data integrity
- Advanced querying with filters
- Analytics and reporting functions

### Frontend Components

#### UploadSection
- Drag-and-drop file interface
- Progress tracking with visual feedback
- Metadata assignment (State/County/Period)
- File validation and error display

#### FileListTable
- Sortable and filterable file listing
- Header preview with expandable details
- Status indicators and actions
- Bulk selection capabilities

#### HeaderComparison
- Side-by-side header visualization
- Common/unique column highlighting
- Match quality indicators
- Merge compatibility assessment

#### MergeConfig
- Interactive join configuration
- Join type selection with explanations
- Column mapping interface
- Real-time validation feedback

#### OutputTable
- Transformation review interface
- Approval checkboxes with bulk actions
- Search and filter capabilities
- Export functionality

## 🔍 Advanced Features

### LLM Integration (Simulated)
- **Smart Join Suggestions**: AI-powered recommendations for optimal merge strategies
- **Column Mapping**: Intelligent matching of similar columns across files
- **Data Quality Assessment**: Automated detection of potential issues
- **Transformation Recommendations**: Context-aware suggestions for data standardization

### Analytics Dashboard
- **Processing Metrics**: Success rates, error tracking, performance stats
- **Data Quality Scores**: Comprehensive quality assessment
- **Usage Patterns**: Time-based analysis of system usage
- **Export Capabilities**: Multiple format support (JSON, CSV, Excel)

### Error Handling
- **Graceful Degradation**: System continues operating with partial failures
- **Detailed Logging**: Comprehensive error tracking and debugging
- **User-Friendly Messages**: Clear, actionable error communication
- **Recovery Mechanisms**: Automatic retry and fallback strategies

## 🚦 Testing

### Backend Testing
```bash
cd backend
npm test
```

### Frontend Testing
```bash
cd frontend
npm test
```

### Integration Testing
```bash
npm run test:integration
```

## 📦 Production Deployment

### Environment Variables
```bash
# Production backend .env
NODE_ENV=production
PORT=5000
DB_HOST=your-production-db-host
DB_NAME=tax_roll_automation_prod
# ... other production settings
```

### Build Commands
```bash
# Build frontend for production
npm run build

# Start production server
npm start
```

### Docker Deployment (Optional)
```dockerfile
# Example Dockerfile for backend
FROM node:16-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --only=production
COPY backend/ .
EXPOSE 5000
CMD ["npm", "start"]
```

## 🔮 Future Enhancements

### Planned Features
- **Real LLM Integration**: Connect to OpenAI or other LLM providers
- **Advanced Analytics**: Machine learning-powered insights
- **Batch Processing**: Handle large-scale file operations
- **User Authentication**: Role-based access control
- **Audit Trail**: Comprehensive activity logging
- **API Rate Limiting**: Production-ready request throttling

### Technical Improvements
- **Performance Optimization**: Database query optimization and caching
- **Scalability**: Microservices architecture for high-volume processing
- **Monitoring**: Application performance monitoring and alerting
- **Security**: Enhanced data protection and encryption
- **Testing**: Comprehensive test suite with CI/CD integration

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

### Common Issues

**Database Connection Failed**
- Verify PostgreSQL is running
- Check connection parameters in `.env`
- Ensure database exists and is accessible

**File Upload Errors**
- Check file size limits (50MB max)
- Verify supported file formats (CSV, TXT, XLSX, XLS)
- Ensure sufficient disk space

**Performance Issues**
- Monitor database query performance
- Check available memory for large file processing
- Consider file size optimization

### Getting Help
- Create an issue for bug reports
- Check existing issues for known problems
- Review API documentation at `/api/docs`
- Examine server logs for detailed error information

## 📊 System Requirements

### Minimum Requirements
- **RAM**: 4GB (8GB recommended)
- **Storage**: 10GB free space
- **CPU**: 2 cores (4 cores recommended)
- **Database**: PostgreSQL 12+

### Recommended Setup
- **RAM**: 16GB for large file processing
- **Storage**: SSD with 50GB+ free space
- **CPU**: 4+ cores for optimal performance
- **Database**: PostgreSQL 14+ with proper indexing

---

Built with ❤️ for efficient tax roll processing and data transformation.