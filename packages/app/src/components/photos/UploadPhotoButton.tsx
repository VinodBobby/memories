'use client';

import { useState, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';

interface UploadPhotoButtonProps {
  galleryId: string;
}

export default function UploadPhotoButton({
  galleryId,
}: UploadPhotoButtonProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const auth = useAuth();

  const handleFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select an image file');
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const {
        data: { user },
      } = await auth.auth.getUser();

      if (!user) {
        throw new Error('Not authenticated');
      }

      const imageServiceUrl =
        process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';

      const formData = new FormData();
      formData.append('file', file);
      formData.append('gallery_id', galleryId);
      formData.append('user_id', user.id);

      const response = await fetch(`${imageServiceUrl}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Upload failed');
      }

      window.location.reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
        disabled={uploading}
      />
      <button
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
        className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700 disabled:opacity-50"
      >
        {uploading ? 'Uploading...' : 'Upload Photo'}
      </button>
      {error && (
        <p className="text-red-600 text-sm mt-2">{error}</p>
      )}
    </div>
  );
}

