'use client';

import { useState } from 'react';
import { Copy, Mail, Check, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface ShareGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  galleryName: string;
  galleryId: string;
  allowPublicUpload?: boolean;
}

export default function ShareGalleryModal({ isOpen, onClose, galleryName, galleryId, allowPublicUpload }: ShareGalleryModalProps) {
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
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose} modal={false}>
      <DialogContent className="sm:max-w-md bg-card/95 backdrop-blur-sm border-border">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold text-foreground">Share Gallery</DialogTitle>
          <DialogDescription className="text-muted-foreground">Share &quot;{galleryName}&quot; with others</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Share URL Section */}
          <div>
            <label className="text-sm font-medium text-muted-foreground mb-2 block">Gallery Link</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={shareUrl}
                readOnly
                className="flex-1 px-3 py-2 rounded-lg border border-border bg-input text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <Button
                onClick={handleCopyLink}
                variant="outline"
                size="icon-sm"
                title={copied ? "Copied!" : "Copy link"}
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </Button>
            </div>
          </div>

          {allowPublicUpload && (
            <div className="flex gap-2 items-start rounded-lg px-4 py-3 bg-green-50/80 dark:bg-green-950/20 border border-green-200 dark:border-green-900">
              <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-green-800 dark:text-green-300">Public uploads enabled</p>
                <p className="text-xs text-green-700 dark:text-green-400 mt-1">Anyone with this link can upload photos and videos to this gallery.</p>
              </div>
            </div>
          )}

          {/* Share Options */}
          <div className="space-y-2 pt-4">
            <Button
              onClick={handleEmailShare}
              className="w-full"
            >
              <Mail className="w-4 h-4 mr-2" />
              Share via Email
            </Button>

            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <Button
                onClick={handleNativeShare}
                variant="outline"
                className="w-full"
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
