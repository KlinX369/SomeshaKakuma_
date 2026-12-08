import { useState } from 'react';
import { Upload, X, Loader2, FileText } from 'lucide-react';
import { secureFetch } from '../auth/authApi'; // Note: goes up one level to src/auth

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export default function FileUploader({ context, onUploadSuccess, label = "Upload File" }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      if (selectedFile.size > MAX_FILE_SIZE_BYTES) {
        setFile(null);
        setError('Choose a file that is 5 MB or smaller.');
        e.target.value = '';
        return;
      }
      setFile(selectedFile);
      setError('');
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError('');

    const formData = new FormData();
    formData.append('context', context);
    formData.append('file', file);

    try {
      const uploadContext = encodeURIComponent(context || '');
      const res = await secureFetch(`/api/upload?context=${uploadContext}`, {
        method: 'POST',
        body: formData, // secureFetch handles the headers now
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Upload failed');
      
      onUploadSuccess(data); // returns { url, relativeUrl, fileName, originalName, mimeType, fileSize }
      setFile(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-6 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-center transition-colors">
      <input 
        type="file" 
        id="file-upload" 
        className="hidden" 
        onChange={handleFileChange} 
        accept=".pdf, .doc, .docx, .jpg, .jpeg, .png"
      />
      
      {!file ? (
        <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center justify-center gap-3">
          <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <Upload size={24} />
          </div>
          <div>
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-300 block">{label}</span>
            <span className="text-xs text-slate-500 mt-1 block">PDF, DOCX, or Images (Max 5MB)</span>
          </div>
        </label>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center gap-3 bg-white dark:bg-slate-700 p-3 rounded-lg border border-slate-200 dark:border-slate-600 w-full max-w-md">
            <FileText size={20} className="text-indigo-500 flex-shrink-0" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate flex-1 text-left">{file.name}</span>
            <button 
              onClick={() => setFile(null)} 
              className="text-slate-400 hover:text-rose-500 transition-colors"
              disabled={uploading}
            >
              <X size={18} />
            </button>
          </div>
          <button 
            onClick={handleUpload} 
            disabled={uploading}
            className="w-full max-w-md py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {uploading ? (
              <><Loader2 className="animate-spin" size={16}/> Uploading...</>
            ) : (
              'Confirm Upload'
            )}
          </button>
        </div>
      )}
      
      {error && <p className="text-xs text-rose-500 mt-3 font-medium">{error}</p>}
    </div>
  );
}