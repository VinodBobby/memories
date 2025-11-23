'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRouter } from 'next/navigation';

interface CreateGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateGallery?: () => void;
}

export default function CreateGalleryModal({ isOpen, onClose, onCreateGallery }: CreateGalleryModalProps) {
  const [galleryName, setGalleryName] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!galleryName.trim()) return;

    setLoading(true);
    try {
      const response = await fetch('/api/galleries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: galleryName.trim() }),
      });

      if (response.ok) {
        const data = await response.json();
        setGalleryName('');
        onClose();
        // Trigger refresh callback if provided
        if (onCreateGallery) {
          onCreateGallery();
        } else {
          // Fallback: refresh the page
          window.location.href = '/galleries';
        }
      } else {
        const error = await response.json();
        alert(error.error || 'Failed to create gallery');
      }
    } catch (error) {
      alert('Failed to create gallery');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md border-0 bg-white/95 backdrop-blur-sm shadow-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-foreground">Create New Gallery</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          <div className="space-y-2">
            <label htmlFor="galleryName" className="text-sm font-semibold text-foreground">
              Gallery Name
            </label>
            <Input
              id="galleryName"
              type="text"
              placeholder="e.g., Summer Vacation 2024"
              value={galleryName}
              onChange={(e) => setGalleryName(e.target.value)}
              className="h-11 border-2 border-blue-200 focus:border-blue-500 bg-blue-50/50 rounded-lg"
              autoFocus
            />
          </div>

          <div className="flex gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1 border-2 border-blue-200 hover:bg-blue-50 h-10 bg-transparent"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!galleryName.trim() || loading}
              className="flex-1 bg-gradient-to-r from-blue-600 to-teal-500 hover:from-blue-700 hover:to-teal-600 text-white font-semibold h-10 rounded-lg"
            >
              {loading ? 'Creating...' : 'Create'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

