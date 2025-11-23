'use client';

import { useState } from 'react';
import { Copy, Mail, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface ShareGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  galleryName: string;
  galleryId: string;
}

export default function ShareGalleryModal({ isOpen, onClose, galleryName, galleryId }: ShareGalleryModalProps) {
  const [copied, setCopied] = useState(false);

  const shareUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/galleries/${galleryId}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleEmailShare = () => {
    const subject = `Check out my "${galleryName}" gallery`;
    const body = `I'd like to share my "${galleryName}" gallery with you: ${shareUrl}`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: galleryName,
          text: `Check out my "${galleryName}" gallery`,
          url: shareUrl,
        });
      } catch (err) {
        // User cancelled or error occurred
        console.log('Share cancelled');
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md bg-white/95 backdrop-blur-sm border-blue-200">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold text-foreground">Share Gallery</DialogTitle>
          <DialogDescription className="text-foreground/60">Share "{galleryName}" with others</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Share URL Section */}
          <div>
            <label className="text-sm font-medium text-foreground/70 mb-2 block">Gallery Link</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={shareUrl}
                readOnly
                className="flex-1 px-3 py-2 rounded-lg border border-blue-200 bg-white text-sm text-foreground/70 focus:outline-none"
              />
              <Button
                onClick={handleCopyLink}
                variant="outline"
                size="sm"
                className="border-blue-200 hover:bg-blue-50 bg-transparent"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Share Options */}
          <div className="space-y-2 pt-4">
            <Button
              onClick={handleEmailShare}
              className="w-full bg-gradient-to-r from-blue-600 to-teal-500 hover:from-blue-700 hover:to-teal-600 text-white font-medium"
            >
              <Mail className="w-4 h-4 mr-2" />
              Share via Email
            </Button>

            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <Button
                onClick={handleNativeShare}
                variant="outline"
                className="w-full border-blue-200 text-foreground hover:bg-blue-50 bg-transparent"
              >
                More Options
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

