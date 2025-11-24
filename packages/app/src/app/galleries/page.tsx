'use client';

import { useState, useEffect } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import GalleryGrid from '@/components/galleries/GalleryGrid';
import CreateGalleryModal from '@/components/galleries/CreateGalleryModal';
import HeaderWithProfile from '@/components/layout/HeaderWithProfile';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import type { Gallery } from '@memories/shared';

interface GalleryWithCover extends Gallery {
  coverImage?: string;
  photoCount?: number;
}

export default function GalleriesPage() {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [galleries, setGalleries] = useState<GalleryWithCover[]>([]);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    fetchGalleries();
    
    // Get current user and role
    auth.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setCurrentUserId(user.id);
      }
    });
    
    fetch('/api/users/roles')
      .then((res) => res.json())
      .then((data) => {
        if (data.role) {
          setUserRole(data.role);
        }
      })
      .catch(() => {
        // Silently fail
      });
  }, []);

  const fetchGalleries = async () => {
    try {
      setLoading(true);
      const { data: { user } } = await auth.auth.getUser();
      if (!user) return;

      // Fetch galleries
      const galleriesResponse = await fetch('/api/galleries');
      if (galleriesResponse.ok) {
        const galleriesData = await galleriesResponse.json();
        
        // Fetch photo counts and cover images for each gallery
        const galleriesWithDetails = await Promise.all(
          galleriesData.galleries.map(async (gallery: Gallery) => {
            try {
              const photosResponse = await fetch(`/api/galleries/${gallery.id}/photos`);
              const photosData = photosResponse.ok ? await photosResponse.json() : { photos: [] };
              const photos = photosData.photos || [];
              
              // Get cover photo (first photo)
              const coverPhoto = photos[0];
              const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
              const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;
              
              let coverImage: string | undefined;
              if (coverPhoto) {
                if (cdnUrl && coverPhoto.webp_path) {
                  coverImage = `${cdnUrl}/processed/${coverPhoto.webp_path}`;
                } else if (coverPhoto.webp_path) {
                  coverImage = `${imageServiceUrl}/processed/${coverPhoto.webp_path}`;
                } else if (coverPhoto.storage_path) {
                  coverImage = `${imageServiceUrl}/${coverPhoto.storage_path}`;
                }
              }

              return {
                ...gallery,
                coverImage,
                photoCount: photos.length,
              };
            } catch (error) {
              console.error(`Error fetching photos for gallery ${gallery.id}:`, error);
              return {
                ...gallery,
                coverImage: undefined,
                photoCount: 0,
              };
            }
          })
        );

        setGalleries(galleriesWithDetails);
      }
    } catch (error) {
      console.error('Error fetching galleries:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateGallery = () => {
    setIsCreateModalOpen(false);
    // Refresh galleries after creation
    setTimeout(() => {
      fetchGalleries();
    }, 500);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-emerald-50">
      {/* Header */}
      <HeaderWithProfile />

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Welcome section */}
        <div className="mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground mb-2">Galleries</h2>
          <p className="text-lg text-foreground/60">Organize and share your precious moments</p>
        </div>

        {/* Create gallery button */}
        <div className="mb-8 flex flex-col sm:flex-row gap-4">
          <Button
            onClick={() => setIsCreateModalOpen(true)}
            className="w-full sm:w-auto bg-gradient-to-r from-blue-600 to-teal-500 hover:from-blue-700 hover:to-teal-600 text-white font-semibold h-11 rounded-lg shadow-lg"
          >
            <Plus className="w-5 h-5 mr-2" />
            Create New Gallery
          </Button>
        </div>

        {/* Galleries grid */}
        {loading ? (
          <div className="text-center py-12">
            <p className="text-foreground/60">Loading galleries...</p>
          </div>
        ) : galleries.length > 0 ? (
          <GalleryGrid galleries={galleries} userRole={userRole} currentUserId={currentUserId} />
        ) : (
          <Card className="border-0 shadow-lg bg-white/95 backdrop-blur-sm">
            <CardContent className="pt-12 pb-12 text-center">
              <div className="space-y-4">
                <div className="w-16 h-16 mx-auto bg-blue-100 rounded-full flex items-center justify-center">
                  <Plus className="w-8 h-8 text-blue-600" />
                </div>
                <h3 className="text-xl font-semibold text-foreground">No galleries yet</h3>
                <p className="text-foreground/60 max-w-sm mx-auto">
                  Create your first gallery to start organizing and sharing your photos
                </p>
                <Button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="mt-4 bg-gradient-to-r from-blue-600 to-teal-500 hover:from-blue-700 hover:to-teal-600 text-white"
                >
                  Create Gallery
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </main>

      {/* Create gallery modal */}
      <CreateGalleryModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreateGallery={handleCreateGallery}
      />
    </div>
  );
}
