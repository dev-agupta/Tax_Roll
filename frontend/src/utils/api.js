import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // 30 seconds
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
api.interceptors.request.use(
  (config) => {
    console.log(`🔄 ${config.method?.toUpperCase()} ${config.url}`);
    return config;
  },
  (error) => {
    console.error('Request error:', error);
    return Promise.reject(error);
  }
);

// Response interceptor
api.interceptors.response.use(
  (response) => {
    console.log(`✅ ${response.config.method?.toUpperCase()} ${response.config.url} - ${response.status}`);
    return response;
  },
  (error) => {
    console.error(`❌ ${error.config?.method?.toUpperCase()} ${error.config?.url} - ${error.response?.status || 'Network Error'}`);
    return Promise.reject(error);
  }
);

// Upload API methods
export const uploadAPI = {
  uploadFile: async (file, metadata = {}) => {
    const formData = new FormData();
    formData.append('file', file);
    
    Object.keys(metadata).forEach(key => {
      if (metadata[key]) {
        formData.append(key, metadata[key]);
      }
    });

    const response = await api.post('/upload/file', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },

  uploadMultipleFiles: async (files, metadata = {}) => {
    const formData = new FormData();
    
    files.forEach(file => {
      formData.append('files', file);
    });
    
    Object.keys(metadata).forEach(key => {
      if (metadata[key]) {
        formData.append(key, metadata[key]);
      }
    });

    const response = await api.post('/upload/files', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },

  getAllFiles: async () => {
    const response = await api.get('/upload/files');
    return response.data;
  },

  getFileHeaders: async (fileId) => {
    const response = await api.get(`/upload/headers/${fileId}`);
    return response.data;
  },

  updateFileMetadata: async (fileId, metadata) => {
    const response = await api.put(`/upload/metadata/${fileId}`, metadata);
    return response.data;
  },

  deleteFile: async (fileId) => {
    const response = await api.delete(`/upload/file/${fileId}`);
    return response.data;
  },

  compareHeaders: async (fileIds) => {
    const response = await api.post('/upload/compare-headers', { fileIds });
    return response.data;
  }
};

// Process API methods
export const processAPI = {
  mergeFiles: async (fileIds, joinConfig) => {
    const response = await api.post('/process/merge', { fileIds, joinConfig });
    return response.data;
  },

  reprocessFiles: async (mergedFileId, newJoinConfig) => {
    const response = await api.post('/process/reprocess', { mergedFileId, newJoinConfig });
    return response.data;
  },

  getProcessingStatus: async (fileIds) => {
    const params = fileIds ? { fileIds: fileIds.join(',') } : {};
    const response = await api.get('/process/status', { params });
    return response.data;
  },

  processFinalBackend: async (mergedFileId, approvedTransformations) => {
    const response = await api.post('/process/final', { mergedFileId, approvedTransformations });
    return response.data;
  },

  getMergeHistory: async () => {
    const response = await api.get('/process/history');
    return response.data;
  }
};

// LLM API methods
export const llmAPI = {
  generateMergeSuggestions: async (fileIds) => {
    const response = await api.post('/llm/merge-suggestions', { fileIds });
    return response.data;
  },

  generateTransformationSuggestions: async (mergedFileId, targetSchema) => {
    const response = await api.post('/llm/transformation-suggestions', { mergedFileId, targetSchema });
    return response.data;
  },

  analyzeDataPatterns: async (fileId) => {
    const response = await api.get(`/llm/analyze-patterns/${fileId}`);
    return response.data;
  }
};

// Output API methods
export const outputAPI = {
  getTransformationOutputs: async (fileId, filters = {}) => {
    const url = fileId ? `/output/transformations/${fileId}` : '/output/transformations';
    const response = await api.get(url, { params: filters });
    return response.data;
  },

  updateTransformationApproval: async (transformationId, isApproved, analystNotes) => {
    const response = await api.put(`/output/transformation/${transformationId}/approval`, {
      isApproved,
      analystNotes
    });
    return response.data;
  },

  bulkUpdateTransformations: async (transformationIds, isApproved, analystNotes) => {
    const response = await api.post('/output/transformations/bulk-update', {
      transformationIds,
      isApproved,
      analystNotes
    });
    return response.data;
  },

  saveApprovedTransformations: async (fileId, transformationIds, analystNotes) => {
    const response = await api.post('/output/save-approved', {
      fileId,
      transformationIds,
      analystNotes
    });
    return response.data;
  },

  getTransformationAnalytics: async (timeRange, groupBy) => {
    const response = await api.get('/output/analytics', {
      params: { timeRange, groupBy }
    });
    return response.data;
  },

  exportTransformationData: async (filters = {}) => {
    const response = await api.get('/output/export', { params: filters });
    return response.data;
  },

  searchTransformations: async (searchParams) => {
    const response = await api.get('/output/search', { params: searchParams });
    return response.data;
  }
};

// Utility methods
export const utilsAPI = {
  healthCheck: async () => {
    const response = await api.get('/health');
    return response.data;
  },

  getApiDocs: async () => {
    const response = await api.get('/docs');
    return response.data;
  }
};

// Error handler utility
export const handleAPIError = (error) => {
  if (error.response) {
    // Server responded with error status
    const { status, data } = error.response;
    return {
      status,
      message: data.error || 'Server error occurred',
      details: data.details || null
    };
  } else if (error.request) {
    // Request was made but no response
    return {
      status: 0,
      message: 'Network error - please check your connection',
      details: 'Unable to reach the server'
    };
  } else {
    // Something else happened
    return {
      status: -1,
      message: 'An unexpected error occurred',
      details: error.message
    };
  }
};

// File upload progress utility
export const uploadWithProgress = async (file, metadata, onProgress) => {
  const formData = new FormData();
  formData.append('file', file);
  
  Object.keys(metadata).forEach(key => {
    if (metadata[key]) {
      formData.append(key, metadata[key]);
    }
  });

  const response = await api.post('/upload/file', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress: (progressEvent) => {
      const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
      onProgress && onProgress(percentCompleted);
    }
  });

  return response.data;
};

export default api;