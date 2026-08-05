"use client"

import { useState, useEffect } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import GalleryGrid from "@/components/galleries/GalleryGrid"
import CreateGalleryModal from "@/components/galleries/CreateGalleryModal"
import HeaderWithProfile from "@/components/layout/HeaderWithProfile"
import { useAuth } from "@/hooks/useAuth"
import { useRouter } from "next/navigation"
import type { Gallery } from "@memories/shared"

interface GalleryWithCover extends Gallery {
  coverImage?: string
  photoCount?: number
  imageCount?: number
  videoCount?: number
}

export default function GalleriesPage() {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [galleries, setGalleries] = useState<GalleryWithCover[]>([])
  const [loading, setLoading] = useState(true)
  const [userRole, setUserRole] = useState<string | null>(null)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const auth = useAuth()
  const router = useRouter()

  useEffect(() => {
    fetchGalleries()

    auth.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setCurrentUserId(user.id)
      }
    })

    fetch("/api/users/roles")
      .then((res) => res.json())
      .then((data) => {
        if (data.role) {
          setUserRole(data.role)
        }
      })
      .catch(() => {
        // Silently fail
      })
  }, [])

  const fetchGalleries = async () => {
    try {
      setLoading(true)
      const {
        data: { user },
      } = await auth.auth.getUser()
      if (!user) return

      const galleriesResponse = await fetch("/api/galleries")
      if (galleriesResponse.ok) {
        const galleriesData = await galleriesResponse.json()
        const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || "http://localhost:8081"
        const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL

        // Process galleries - photo counts are maintained in the database summary.
        const galleriesWithDetails = galleriesData.galleries.map((gallery: any) => {
          const coverPhoto = gallery.coverPhoto
          let coverImage: string | undefined

          if (coverPhoto) {
            if (cdnUrl && coverPhoto.thumbnail_path) {
              coverImage = `${cdnUrl}/processed/${coverPhoto.thumbnail_path}`
            } else if (cdnUrl && coverPhoto.webp_path) {
              coverImage = `${cdnUrl}/processed/${coverPhoto.webp_path}`
            } else if (coverPhoto.thumbnail_path) {
              coverImage = `${imageServiceUrl}/processed/${coverPhoto.thumbnail_path}`
            } else if (coverPhoto.webp_path) {
              coverImage = `${imageServiceUrl}/processed/${coverPhoto.webp_path}`
            } else if (coverPhoto.storage_path) {
              coverImage = `${imageServiceUrl}/${coverPhoto.storage_path}`
            }
          }

          return {
            ...gallery,
            coverImage,
            photoCount: Number(gallery.photoCount || 0),
            imageCount: gallery.imageCount == null ? undefined : Number(gallery.imageCount),
            videoCount: gallery.videoCount == null ? undefined : Number(gallery.videoCount),
          }
        })

        setGalleries(galleriesWithDetails)
      }
    } catch (error) {
      // Silently handle errors
    } finally {
      setLoading(false)
    }
  }

  const handleCreateGallery = () => {
    setIsCreateModalOpen(false)
    setTimeout(() => {
      fetchGalleries()
    }, 500)
  }

  return (
    <div className="min-h-screen bg-background">
      <HeaderWithProfile />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="mb-12">
          <h1 className="text-4xl sm:text-5xl font-bold text-foreground mb-3">Galleries</h1>
          <p className="text-lg text-muted-foreground">Organize and share your precious moments</p>
        </div>

        <div className="mb-8">
          <Button onClick={() => setIsCreateModalOpen(true)}>
            <Plus className="w-5 h-5 mr-2" />
            Create New Gallery
          </Button>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading galleries...</p>
          </div>
        ) : galleries.length > 0 ? (
          <GalleryGrid 
            galleries={galleries} 
            userRole={userRole} 
            currentUserId={currentUserId}
            onGalleryDeleted={fetchGalleries}
          />
        ) : (
          <Card className="border border-border bg-card">
            <CardContent className="pt-16 pb-16 text-center">
              <div className="space-y-4">
                <div className="w-16 h-16 mx-auto bg-gradient-to-br from-blue-50 via-teal-50 to-blue-50 rounded-lg flex items-center justify-center">
                  <Plus className="w-8 h-8 text-blue-500" />
                </div>
                <h3 className="text-2xl font-semibold text-foreground">No galleries yet</h3>
                <p className="text-muted-foreground max-w-sm mx-auto">
                  Create your first gallery to start organizing and sharing your photos
                </p>
                <Button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="mt-6"
                >
                  Create Gallery
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </main>

      <CreateGalleryModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreateGallery={handleCreateGallery}
      />
    </div>
  )
}
