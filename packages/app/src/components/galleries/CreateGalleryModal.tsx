'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRouter } from 'next/navigation';
import ErrorDialog from '@/components/common/ErrorDialog';

interface CreateGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateGallery?: () => void;
}

export default function CreateGalleryModal({ isOpen, onClose, onCreateGallery }: CreateGalleryModalProps) {
  const [galleryName, setGalleryName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ isOpen: boolean; message: string }>({ isOpen: false, message: '' });
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!galleryName.trim()) return;

    setLoading(true);
    try {
      const eventDateIso = eventDate ? new Date(eventDate + 'T00:00:00').toISOString() : undefined;
      
      const response = await fetch('/api/galleries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          name: galleryName.trim(),
          event_date: eventDateIso,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setGalleryName('');
        setEventDate('');
        onClose();
        // Trigger refresh callback if provided
        if (onCreateGallery) {
          onCreateGallery();
        } else {
          // Fallback: refresh the page
          window.location.href = '/galleries';
        }
      } else {
        const errorData = await response.json();
        setError({ isOpen: true, message: errorData.error || 'Failed to create gallery' });
      }
    } catch (error) {
      setError({ isOpen: true, message: 'Failed to create gallery' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create New Gallery</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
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
              className="h-10"
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="eventDate" className="text-sm font-semibold text-foreground">
              Event Date <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <Input
              id="eventDate"
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="h-10"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!galleryName.trim() || loading}
              className="flex-1"
            >
              {loading ? 'Creating...' : 'Create'}
            </Button>
          </div>
        </form>
      </DialogContent>
      <ErrorDialog
        isOpen={error.isOpen}
        onClose={() => setError({ isOpen: false, message: '' })}
        message={error.message}
      />
    </Dialog>
  );
}

