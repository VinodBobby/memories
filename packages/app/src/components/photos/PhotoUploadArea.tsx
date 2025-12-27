'use client';

import { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';

interface PhotoUploadAreaProps {
  galleryId: string;
  onPhotosAdded?: () => void;
  onCancel?: () => void;
}

export default function PhotoUploadArea({ galleryId, onPhotosAdded, onCancel }: PhotoUploadAreaProps) {
  const [isDragActive, setIsDragActive] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const auth = useAuth();

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  // Check if file is a supported image format (including RAW)
  const isSupportedImageFile = (file: File): boolean => {
    // Check MIME type
    if (file.type.startsWith('image/')) {
      return true;
    }
    
    // Check file extension for RAW formats (may have application/octet-stream MIME type)
    const rawExtensions = ['.cr2', '.cr3', '.nef', '.arw', '.raf', '.orf', '.rw2', '.pef', '.dng', '.raw'];
    const fileName = file.name.toLowerCase();
    return rawExtensions.some(ext => fileName.endsWith(ext));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    const files = Array.from(e.dataTransfer.files).filter(isSupportedImageFile);
    setSelectedFiles([...selectedFiles, ...files]);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files).filter(isSupportedImageFile);
      setSelectedFiles([...selectedFiles, ...files]);
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles(selectedFiles.filter((_, i) => i !== index));
  };

  const handleUpload = async () => {
    if (selectedFiles.length === 0) return;

    setUploading(true);
    setError(null);

    try {
      const {
        data: { user },
      } = await auth.auth.getUser();

      if (!user) {
        throw new Error('Not authenticated');
      }

      const {
        data: { session },
      } = await auth.auth.getSession();

      if (!session?.access_token) {
        throw new Error('No session token available');
      }

      const imageServiceUrl =
        process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
      const baseUrl = imageServiceUrl.replace(/\/+$/, '');
      const uploadUrl = `${baseUrl}/api/upload`;

      // Upload files sequentially
      for (const file of selectedFiles) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('gallery_id', galleryId);
        formData.append('user_id', user.id);

        const response = await fetch(uploadUrl, {
          method: 'POST',
          body: formData,
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || 'Upload failed');
        }
      }

      setSelectedFiles([]);
      if (onPhotosAdded) {
        onPhotosAdded();
      } else {
        window.location.reload();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Drag and drop area */}
      <Card
        className={`border-2 border-dashed transition-all ${
          isDragActive ? 'border-primary bg-primary/10 shadow-lg' : 'border-border bg-card/50'
        }`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <CardContent className="pt-8 pb-8 px-4 sm:px-6 text-center">
          <div className="space-y-4">
            <div className="w-16 h-16 mx-auto bg-primary/20 rounded-full flex items-center justify-center">
              <Upload className="w-8 h-8 text-primary" />
            </div>
            <div>
              <p className="text-lg font-semibold text-foreground mb-1">Drag and drop your photos here</p>
              <p className="text-sm text-muted-foreground mb-4">or</p>
            </div>
            <label htmlFor="fileInput">
              <input
                id="fileInput"
                type="file"
                multiple
                accept="image/*"
                onChange={handleFileInput}
                className="hidden"
                disabled={uploading}
              />
              <Button
                type="button"
                onClick={() => document.getElementById('fileInput')?.click()}
                disabled={uploading}
              >
                Browse Files
              </Button>
            </label>
            <p className="text-xs text-muted-foreground px-2 break-words">
              Supported formats: JPG, PNG, WebP, GIF, BMP, TIFF, AVIF, HEIF, HEIC, SVG, RAW (CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, DNG)
            </p>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Selected files preview */}
      {selectedFiles.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-semibold text-foreground">
            Selected: {selectedFiles.length} file{selectedFiles.length !== 1 ? 's' : ''}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-h-48 overflow-y-auto">
            {selectedFiles.map((file, index) => (
              <div key={index} className="relative group">
                <img
                  src={URL.createObjectURL(file) || '/placeholder.svg'}
                  alt={file.name}
                  className="w-full h-24 object-cover rounded-lg bg-muted"
                />
                <button
                  onClick={() => handleRemoveFile(index)}
                  className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                  disabled={uploading}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Action buttons */}
          <div className="flex gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSelectedFiles([]);
                setError(null);
                if (onCancel) {
                  onCancel();
                }
              }}
              disabled={uploading}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleUpload}
              disabled={uploading || selectedFiles.length === 0}
              className="flex-1"
            >
              {uploading ? 'Uploading...' : `Upload ${selectedFiles.length} Media${selectedFiles.length !== 1 ? '' : ''}`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}



