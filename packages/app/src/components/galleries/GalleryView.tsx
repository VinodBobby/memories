"use client"

import { useState, useMemo, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Share2, Trash2, Settings, ImageIcon, Globe } from "lucide-react"
import type { Gallery, Photo } from "@memories/shared"
import HeaderWithProfile from "@/components/layout/HeaderWithProfile"
import PhotoGrid from "@/components/photos/PhotoGrid"
import PhotoUploadArea from "@/components/photos/PhotoUploadArea"
import CoverPhotoSelector from "@/components/galleries/CoverPhotoSelector"
import ShareGalleryModal from "@/components/galleries/ShareGalleryModal"
import DeleteConfirmationModal from "@/components/common/DeleteConfirmationModal"
import ErrorDialog from "@/components/common/ErrorDialog"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { getLocalStorageWithExpiry } from "@/lib/utils"

interface GalleryViewProps {
  gallery: Gallery
  photos: Photo[]
  userId?: string
  initialCoverPhotoId?: string | null
}

export default function GalleryView({ gallery, photos: initialPhotos, userId, initialCoverPhotoId }: GalleryViewProps) {
  const router = useRouter()
  const [showCoverSelector, setShowCoverSelector] = useState(false)
  const [showShareModal, setShowShareModal] = useState(false)
  const [showUploadArea, setShowUploadArea] = useState(false)
  const [coverPhotoId, setCoverPhotoId] = useState<string | null>(initialCoverPhotoId || null)
  const [userRole, setUserRole] = useState<string | null>(null)
  const [deletingGallery, setDeletingGallery] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [error, setError] = useState<{ isOpen: boolean; message: string }>({ isOpen: false, message: '' })
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos)
  const [allowPublicUpload, setAllowPublicUpload] = useState(gallery.allow_public_upload ?? false)
  const [allowDownloads, setAllowDownloads] = useState(gallery.allow_downloads ?? false)
  const [togglingPublicUpload, setTogglingPublicUpload] = useState(false)
  const [togglingDownloads, setTogglingDownloads] = useState(false)

  useEffect(() => {
    setPhotos(initialPhotos)
  }, [initialPhotos])

  useEffect(() => {
    const role = getLocalStorageWithExpiry("user_role")
    setUserRole(role)

    if (userId) {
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
    }
  }, [])

  const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || "http://localhost:8081"
  const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL

  const coverPhoto = useMemo(() => {
    if (coverPhotoId) {
      return photos.find((p) => p.id === coverPhotoId) || photos[0]
    }
    return photos[0]
  }, [photos, coverPhotoId])

  const getPhotoUrl = (photo: Photo) => {
    if (cdnUrl && photo.webp_path) {
      return `${cdnUrl}/processed/${photo.webp_path}`
    }
    if (photo.webp_path) {
      return `${imageServiceUrl}/processed/${photo.webp_path}`
    }
    if (photo.storage_path) {
      return `${imageServiceUrl}/${photo.storage_path}`
    }
    return undefined
  }

  const handleSelectCover = async (photoId: string) => {
    try {
      const response = await fetch(`/api/galleries/${gallery.id}/cover`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ cover_photo_id: photoId }),
      })

      if (response.ok) {
        setCoverPhotoId(photoId)
        setShowCoverSelector(false)
        router.refresh()
      } else {
        setError({ isOpen: true, message: "Failed to update cover media" })
      }
    } catch (error) {
      setError({ isOpen: true, message: "Failed to update cover media" })
    }
  }

  const handlePhotosAdded = () => {
    setShowUploadArea(false)
    router.refresh()
  }

  const handlePhotoDeleted = () => {
    router.refresh()
  }

  const handleTogglePublicUpload = async () => {
    // Optimistic flip — the switch animates immediately; we revert only on failure.
    const next = !allowPublicUpload
    setAllowPublicUpload(next)
    setTogglingPublicUpload(true)
    try {
      const response = await fetch(`/api/galleries/${gallery.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allow_public_upload: next }),
      })
      if (!response.ok) {
        setAllowPublicUpload(!next)
        const data = await response.json().catch(() => ({}))
        setError({ isOpen: true, message: data.error || "Failed to update setting" })
      }
    } catch {
      setAllowPublicUpload(!next)
      setError({ isOpen: true, message: "Failed to update setting" })
    } finally {
      setTogglingPublicUpload(false)
    }
  }

  const handleToggleDownloads = async () => {
    const next = !allowDownloads
    setAllowDownloads(next)
    setTogglingDownloads(true)
    try {
      const response = await fetch(`/api/galleries/${gallery.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allow_downloads: next }),
      })
      if (!response.ok) {
        setAllowDownloads(!next)
        const data = await response.json().catch(() => ({}))
        setError({ isOpen: true, message: data.error || "Failed to update setting" })
      }
    } catch {
      setAllowDownloads(!next)
      setError({ isOpen: true, message: "Failed to update setting" })
    } finally {
      setTogglingDownloads(false)
    }
  }

  const handleDeleteClick = () => {
    setShowDeleteModal(true)
  }

  const handleDeleteConfirm = async () => {
    setShowDeleteModal(false)
    setDeletingGallery(true)
    try {
      const response = await fetch(`/api/galleries/${gallery.id}`, {
        method: "DELETE",
      })

      if (response.ok) {
        router.push("/galleries")
      } else {
        const errorData = await response.json()
        setError({ isOpen: true, message: errorData.error || "Failed to delete gallery" })
      }
    } catch (error) {
      console.error("Error deleting gallery:", error)
      setError({ isOpen: true, message: "Failed to delete gallery" })
    } finally {
      setDeletingGallery(false)
    }
  }

  const canDeleteGallery = gallery.user_id === userId || userRole === "admin"
  const canEditGallery = canDeleteGallery
  const canUpload = canEditGallery || allowPublicUpload

  const photosWithCover = photos.map((photo) => ({
    ...photo,
    isCover: photo.id === coverPhoto?.id,
    src: getPhotoUrl(photo),
  }))

  return (
    <div className="min-h-screen bg-background">
      <HeaderWithProfile
        title={gallery.name}
        showBackButton={true}
        onBackClick={() => router.push(userId ? "/galleries" : "/")}
        showUserMenu={!!userId}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Cover photo section */}
        <div className="mb-12">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-semibold text-foreground">Gallery Cover Media</h2>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                {gallery.event_date && (
                  <p className="text-sm text-muted-foreground">
                    Event Date: {new Date(gallery.event_date).toLocaleDateString()}
                  </p>
                )}
                {allowPublicUpload && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-secondary text-secondary-foreground px-2 py-0.5 text-xs font-medium"
                    title="Anyone with the link can upload to this gallery"
                  >
                    <Globe className="w-3 h-3" />
                    Open for contributions
                  </span>
                )}
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button
                onClick={() => setShowShareModal(true)}
                variant="outline"
                size="sm"
                className="border-border hover:bg-secondary"
              >
                <Share2 className="w-4 h-4 mr-2" />
                <span className="hidden sm:inline">Share</span>
              </Button>
              {canEditGallery && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="border-border hover:bg-secondary h-8 w-8"
                    >
                      <Settings className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    {photos.length > 0 && (
                      <DropdownMenuItem onClick={() => setShowCoverSelector(true)}>
                        <ImageIcon className="w-4 h-4" />
                        Change Cover
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      onSelect={(e) => {
                        e.preventDefault()
                        if (!togglingPublicUpload) handleTogglePublicUpload()
                      }}
                      className="justify-between"
                      aria-checked={allowPublicUpload}
                      role="menuitemcheckbox"
                    >
                      <span>Allow Public Uploads</span>
                      <Switch
                        checked={allowPublicUpload}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="pointer-events-none"
                      />
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={(e) => {
                        e.preventDefault()
                        if (!togglingDownloads) handleToggleDownloads()
                      }}
                      className="justify-between"
                      aria-checked={allowDownloads}
                      role="menuitemcheckbox"
                    >
                      <span>Allow Downloads</span>
                      <Switch
                        checked={allowDownloads}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="pointer-events-none"
                      />
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={handleDeleteClick}
                      disabled={deletingGallery}
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete Gallery
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
          <div className="relative w-full h-80 rounded-lg overflow-hidden bg-gradient-to-br from-blue-50 via-teal-50 to-blue-50 border border-border">
            {coverPhoto && getPhotoUrl(coverPhoto) ? (
              <img
                src={getPhotoUrl(coverPhoto) || "/placeholder.svg"}
                alt="Gallery cover"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-4">
                <h2 className="text-4xl sm:text-5xl md:text-6xl font-bold bg-gradient-to-r from-blue-600 to-teal-500 bg-clip-text text-transparent text-center break-words max-w-full">
                  {gallery.name}
                </h2>
              </div>
            )}
          </div>
        </div>

        {/* Media section */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-semibold text-foreground">Media ({photos.length})</h2>
            {canUpload && (
              <Button onClick={() => setShowUploadArea(!showUploadArea)}>
                {showUploadArea ? "Cancel Upload" : "Upload Media"}
              </Button>
            )}
          </div>

          {!canEditGallery && allowPublicUpload && !showUploadArea && (
            <p className="text-sm text-muted-foreground mb-4">This gallery accepts public contributions — upload your photos and videos to share with everyone.</p>
          )}

          {canUpload && showUploadArea && (
            <div className="mb-6">
              <PhotoUploadArea
                galleryId={gallery.id}
                onPhotosAdded={handlePhotosAdded}
                onCancel={() => setShowUploadArea(false)}
                anonymous={!userId}
              />
            </div>
          )}

          <PhotoGrid
            photos={photos}
            galleryId={gallery.id}
            coverPhotoId={coverPhotoId}
            currentUserId={userId}
            galleryOwnerId={gallery.user_id}
            userRole={userRole}
            allowDownloads={allowDownloads}
            onPhotoDeleted={handlePhotoDeleted}
          />
        </div>
      </main>

      {canEditGallery && showCoverSelector && (
        <CoverPhotoSelector
          photos={photosWithCover}
          onSelectCover={handleSelectCover}
          onClose={() => setShowCoverSelector(false)}
        />
      )}

      <ShareGalleryModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        galleryId={gallery.id}
        galleryName={gallery.name}
        allowPublicUpload={allowPublicUpload}
      />

      <DeleteConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Gallery"
        description="Are you sure you want to delete this gallery? All media in this gallery will also be deleted."
        itemName={gallery.name}
        isLoading={deletingGallery}
      />
      <ErrorDialog
        isOpen={error.isOpen}
        onClose={() => setError({ isOpen: false, message: '' })}
        message={error.message}
      />
    </div>
  )
}
