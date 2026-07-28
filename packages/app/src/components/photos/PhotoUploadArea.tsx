'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, X, Film, CheckCircle, AlertCircle, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';

interface PhotoUploadAreaProps {
  galleryId: string;
  onPhotosAdded?: () => void;
  onCancel?: () => void;
  anonymous?: boolean;
}

type FileStatus = 'pending' | 'uploading' | 'done' | 'error';

interface TrackedFile {
  file: File;
  previewUrl?: string;
  status: FileStatus;
  progress: number;
  error?: string;
  retryable: boolean;
}

const MAX_CONCURRENT_UPLOADS = 3;
const MAX_RETRIES = 2;

class UploadError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly retryAfterMs?: number
  ) {
    super(message);
  }
}

function classifyXhrError(xhr: XMLHttpRequest): UploadError {
  let msg = 'Upload failed';
  try {
    const body = JSON.parse(xhr.responseText);
    msg = body.error || msg;
  } catch {}

  const status = xhr.status;

  // 503/502/504 — server is busy or temporarily down, retry
  if (status === 503 || status === 502 || status === 504) {
    const retryAfter = parseInt(xhr.getResponseHeader('Retry-After') || '5', 10);
    return new UploadError(msg, true, retryAfter * 1000);
  }

  // 4xx — client error (bad file, too large, unsupported format), don't retry
  if (status >= 400 && status < 500) {
    return new UploadError(msg, false);
  }

  // 500 — processing failed (corrupt file, ffmpeg crash), don't retry
  return new UploadError(msg, false);
}

export default function PhotoUploadArea({ galleryId, onPhotosAdded, onCancel, anonymous }: PhotoUploadAreaProps) {
  const [isDragActive, setIsDragActive] = useState(false);
  const [trackedFiles, setTrackedFiles] = useState<TrackedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const abortRef = useRef(false);
  const trackedFilesRef = useRef<TrackedFile[]>([]);
  const xhrsRef = useRef<Set<XMLHttpRequest>>(new Set());
  const mountedRef = useRef(true);
  const auth = useAuth();

  useEffect(() => {
    trackedFilesRef.current = trackedFiles;
  }, [trackedFiles]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      abortRef.current = true;
      const activeXhrs = xhrsRef.current;
      const currentTrackedFiles = trackedFilesRef.current;
      activeXhrs.forEach((xhr) => xhr.abort());
      currentTrackedFiles.forEach((tracked) => {
        if (tracked.previewUrl) {
          URL.revokeObjectURL(tracked.previewUrl);
        }
      });
    };
  }, []);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  const isSupportedMediaFile = (file: File): boolean => {
    if (file.type.startsWith('image/') || file.type.startsWith('video/')) {
      return true;
    }
    const rawExtensions = ['.cr2', '.cr3', '.nef', '.arw', '.raf', '.orf', '.rw2', '.pef', '.dng', '.raw'];
    const videoExtensions = ['.mp4', '.mov', '.webm', '.avi', '.mkv', '.m4v', '.wmv', '.flv', '.3gp', '.mts', '.m2ts', '.ts', '.mpg', '.mpeg', '.ogv', '.vob', '.asf', '.f4v', '.3g2', '.mxf', '.divx', '.rm', '.rmvb'];
    const fileName = file.name.toLowerCase();
    return rawExtensions.some(ext => fileName.endsWith(ext)) ||
      videoExtensions.some(ext => fileName.endsWith(ext));
  };

  const addFiles = (files: File[]) => {
    const supported = files.filter(isSupportedMediaFile);
    const newTracked: TrackedFile[] = supported.map(file => ({
      file,
      previewUrl: file.type.startsWith('video/') ? undefined : URL.createObjectURL(file),
      status: 'pending',
      progress: 0,
      retryable: false,
    }));
    setTrackedFiles(prev => [...prev, ...newTracked]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(Array.from(e.target.files));
    }
  };

  const handleRemoveFile = (index: number) => {
    setTrackedFiles(prev => {
      const next = [...prev];
      const [removed] = next.splice(index, 1);
      if (removed?.previewUrl) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return next;
    });
  };

  const updateFile = useCallback((index: number, updates: Partial<TrackedFile>) => {
    if (!mountedRef.current) return;
    setTrackedFiles(prev => prev.map((f, i) => i === index ? { ...f, ...updates } : f));
  }, []);

  const clearTrackedFiles = useCallback(() => {
    setTrackedFiles(prev => {
      prev.forEach((tracked) => {
        if (tracked.previewUrl) {
          URL.revokeObjectURL(tracked.previewUrl);
        }
      });
      return [];
    });
  }, []);

  const uploadSingleFile = async (
    tracked: TrackedFile,
    index: number,
    uploadUrl: string,
    userId: string | null
  ): Promise<void> => {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (abortRef.current) return;

      try {
        updateFile(index, { status: 'uploading', progress: 0, error: undefined });

        const formData = new FormData();
        formData.append('file', tracked.file);
        formData.append('gallery_id', galleryId);
        if (userId) {
          formData.append('user_id', userId);
        }

        const xhr = new XMLHttpRequest();
        await new Promise<void>((resolve, reject) => {
          xhrsRef.current.add(xhr);
          xhr.upload.addEventListener('progress', (e) => {
            if (e.lengthComputable) {
              updateFile(index, { progress: Math.round((e.loaded / e.total) * 100) });
            }
          });
          xhr.addEventListener('load', () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve();
            } else {
              reject(classifyXhrError(xhr));
            }
          });
          xhr.addEventListener('error', () => reject(new UploadError('Network error', true)));
          xhr.addEventListener('abort', () => reject(new UploadError('Aborted', false)));
          xhr.open('POST', uploadUrl);
          xhr.send(formData);
        }).finally(() => {
          xhrsRef.current.delete(xhr);
        });

        updateFile(index, { status: 'done', progress: 100, retryable: false });
        return;
      } catch (err) {
        if (abortRef.current) return;

        const isRetryable = err instanceof UploadError && err.retryable;

        if (isRetryable && attempt < MAX_RETRIES) {
          const delayMs = (err as UploadError).retryAfterMs || 1000 * (attempt + 1);
          updateFile(index, { error: `Retrying... (${attempt + 1}/${MAX_RETRIES})` });
          await new Promise(r => setTimeout(r, delayMs));
          continue;
        }

        updateFile(index, {
          status: 'error',
          error: err instanceof Error ? err.message : 'Upload failed',
          retryable: isRetryable,
        });
        return;
      }
    }
  };

  const handleUpload = async () => {
    const pendingIndices = trackedFiles
      .map((f, i) => (f.status === 'pending' || (f.status === 'error' && f.retryable)) ? i : -1)
      .filter(i => i !== -1);
    if (pendingIndices.length === 0) return;

    setUploading(true);
    abortRef.current = false;

    try {
      let userId: string | null = null;
      if (!anonymous) {
        const { data: { user } } = await auth.auth.getUser();
        if (!user) throw new Error('Not authenticated');
        userId = user.id;
      }

      const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
      const uploadUrl = `${imageServiceUrl.replace(/\/+$/, '')}/api/upload`;

      let cursor = 0;
      const running = new Set<Promise<void>>();

      const startNext = (): Promise<void> | null => {
        if (cursor >= pendingIndices.length || abortRef.current) return null;
        const idx = pendingIndices[cursor++];
        const p = uploadSingleFile(trackedFiles[idx], idx, uploadUrl, userId).finally(() => {
          running.delete(p);
        });
        running.add(p);
        return p;
      };

      for (let i = 0; i < Math.min(MAX_CONCURRENT_UPLOADS, pendingIndices.length); i++) {
        startNext();
      }

      while (running.size > 0) {
        await Promise.race(running);
        startNext();
      }

      if (!abortRef.current && onPhotosAdded) {
        clearTrackedFiles();
        onPhotosAdded();
      }
    } catch (err) {
      console.error('Upload error:', err);
    } finally {
      if (mountedRef.current) {
        setUploading(false);
      }
    }
  };

  const completedCount = trackedFiles.filter(f => f.status === 'done').length;
  const errorCount = trackedFiles.filter(f => f.status === 'error').length;
  const retryableCount = trackedFiles.filter(f => f.status === 'error' && f.retryable).length;
  const pendingCount = trackedFiles.filter(f => f.status === 'pending').length;
  const totalCount = trackedFiles.length;
  const actionableCount = pendingCount + retryableCount;

  return (
    <div className="space-y-4">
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
              <p className="text-lg font-semibold text-foreground mb-1">Drag and drop your photos or videos here</p>
              <p className="text-sm text-muted-foreground mb-4">or</p>
            </div>
            <label htmlFor="fileInput">
              <input
                id="fileInput"
                type="file"
                multiple
                accept="image/*,video/*"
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
            <p className="text-xs text-muted-foreground px-2 wrap-break-word">
              Supported formats: JPG, PNG, WebP, GIF, BMP, TIFF, AVIF, HEIF/HEIC, SVG, RAW (CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, DNG), Video (MP4, MOV, WebM, AVI, MKV, M4V)
            </p>
          </div>
        </CardContent>
      </Card>

      {trackedFiles.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-foreground">
              {uploading
                ? `Uploading ${completedCount}/${totalCount}...`
                : `Selected: ${totalCount} file${totalCount !== 1 ? 's' : ''}`}
            </h3>
            {errorCount > 0 && !uploading && (
              <span className="text-sm text-destructive">
                {errorCount} failed{retryableCount > 0 ? ` (${retryableCount} retryable)` : ''}
              </span>
            )}
          </div>

          {uploading && (
            <div className="w-full bg-secondary rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full transition-all duration-300"
                style={{ width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%` }}
              />
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-h-48 overflow-y-auto">
            {trackedFiles.map((tracked, index) => (
              <div key={index} className="relative group">
                {tracked.file.type.startsWith('video/') ? (
                  <div className="w-full h-24 rounded-lg bg-muted flex items-center justify-center">
                    <Film className="w-8 h-8 text-muted-foreground" />
                  </div>
                ) : (
                  <img
                    src={tracked.previewUrl}
                    alt={tracked.file.name}
                    className="w-full h-24 object-cover rounded-lg bg-muted"
                  />
                )}

                {tracked.status === 'uploading' && (
                  <div className="absolute inset-0 bg-black/50 rounded-lg flex flex-col items-center justify-center">
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                    <span className="text-xs text-white mt-1">{tracked.progress}%</span>
                  </div>
                )}
                {tracked.status === 'done' && (
                  <div className="absolute inset-0 bg-black/50 rounded-lg flex items-center justify-center">
                    <CheckCircle className="w-6 h-6 text-green-500" />
                  </div>
                )}
                {tracked.status === 'error' && (
                  <div className="absolute inset-0 bg-black/50 rounded-lg flex flex-col items-center justify-center">
                    {tracked.retryable ? (
                      <RotateCcw className="w-5 h-5 text-amber-400" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-red-500" />
                    )}
                    <span className="text-xs text-red-100 font-medium mt-1 px-1 text-center line-clamp-2">{tracked.error}</span>
                  </div>
                )}

                {!uploading && tracked.status !== 'done' && (
                  <button
                    onClick={() => handleRemoveFile(index)}
                    className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                abortRef.current = true;
                xhrsRef.current.forEach((xhr) => xhr.abort());
                clearTrackedFiles();
                if (mountedRef.current) {
                  setUploading(false);
                }
                if (onCancel) onCancel();
              }}
              disabled={false}
              className="flex-1"
            >
              {uploading ? 'Cancel' : 'Clear'}
            </Button>
            <Button
              type="button"
              onClick={handleUpload}
              disabled={uploading || actionableCount === 0}
              className="flex-1"
            >
              {uploading
                ? `Uploading ${completedCount}/${totalCount}...`
                : actionableCount === retryableCount && retryableCount > 0
                  ? `Retry ${retryableCount} Failed`
                  : `Upload ${actionableCount} Media`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
