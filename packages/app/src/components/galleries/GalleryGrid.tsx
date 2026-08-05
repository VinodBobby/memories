"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Share2, Trash2, Globe } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import ShareGalleryModal from "@/components/galleries/ShareGalleryModal"
import DeleteConfirmationModal from "@/components/common/DeleteConfirmationModal"
import ErrorDialog from "@/components/common/ErrorDialog"
import type { Gallery } from "@memories/shared"

interface GalleryWithCover extends Gallery {
  coverImage?: string
  photoCount?: number
}

interface GalleryGridProps {
  galleries: GalleryWithCover[]
  userRole?: string | null
  currentUserId?: string | null
  onGalleryDeleted?: () => void
  onGalleryVisible?: (galleryIds: string[]) => void
}

export default function GalleryGrid({ galleries, userRole, currentUserId, onGalleryDeleted, onGalleryVisible }: GalleryGridProps) {
  const [shareModal, setShareModal] = useState<{ isOpen: boolean; galleryId: string; galleryName: string }>({
    isOpen: false,
    galleryId: "",
    galleryName: "",
  })
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; gallery: GalleryWithCover | null }>({
    isOpen: false,
    gallery: null,
  })
  const [deletingGalleryId, setDeletingGalleryId] = useState<string | null>(null)
  const [error, setError] = useState<{ isOpen: boolean; message: string }>({ isOpen: false, message: '' })
  const gridRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  useEffect(() => {
    const grid = gridRef.current
    if (!grid || !onGalleryVisible) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleGalleryIds = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => entry.target.getAttribute("data-gallery-id"))
          .filter((id): id is string => Boolean(id))
          .filter((id) => galleries.some((gallery) => gallery.id === id && gallery.photoCount === undefined))

        if (visibleGalleryIds.length > 0) {
          onGalleryVisible(visibleGalleryIds)
          entries.forEach((entry) => {
            if (entry.isIntersecting) observer.unobserve(entry.target)
          })
        }
      },
      { rootMargin: "300px 0px" },
    )

    grid.querySelectorAll("[data-gallery-id]").forEach((tile) => observer.observe(tile))
    return () => observer.disconnect()
  }, [galleries, onGalleryVisible])

  const handleShare = (e: React.MouseEvent, galleryId: string, galleryName: string) => {
    e.preventDefault()
    e.stopPropagation()
    setShareModal({ isOpen: true, galleryId, galleryName })
  }

  const handleDeleteClick = (gallery: GalleryWithCover, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDeleteModal({ isOpen: true, gallery })
  }

  const handleDeleteConfirm = async () => {
    if (!deleteModal.gallery) return

    const galleryId = deleteModal.gallery.id
    setDeletingGalleryId(galleryId)
    setDeleteModal({ isOpen: false, gallery: null })

    try {
      const response = await fetch(`/api/galleries/${galleryId}`, {
        method: "DELETE",
      })

      if (response.ok) {
        if (onGalleryDeleted) {
          onGalleryDeleted()
        } else {
          router.refresh()
        }
      } else {
        const errorData = await response.json()
        setError({ isOpen: true, message: errorData.error || "Failed to delete gallery" })
      }
    } catch (error) {
      console.error("Error deleting gallery:", error)
      setError({ isOpen: true, message: "Failed to delete gallery" })
    } finally {
      setDeletingGalleryId(null)
    }
  }

  const canDeleteGallery = (gallery: Gallery) => {
    if (!currentUserId) return false
    const isCreator = gallery.user_id === currentUserId
    const isAdmin = userRole === "admin"
    return isCreator || isAdmin
  }

  return (
    <>
      <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {galleries.map((gallery) => (
          <Link key={gallery.id} href={`/galleries/${gallery.id}`} data-gallery-id={gallery.id}>
            <Card className="overflow-hidden hover:border-foreground/20 transition-colors duration-200 cursor-pointer border-border bg-card group h-full">
              <div className="relative w-full h-56 overflow-hidden bg-gradient-to-br from-blue-50 via-teal-50 to-blue-50">
                {gallery.coverImage ? (
                  <img
                    src={gallery.coverImage || "/placeholder.svg"}
                    alt={gallery.name}
                    className="w-full h-full object-cover group-hover:brightness-90 transition-all duration-200"
                  />
                ) : (
                  <div className="w-full h-full relative bg-gradient-to-br from-blue-50 via-teal-50 to-blue-50 flex items-center justify-center p-4">
                    <h3 className="text-3xl sm:text-4xl md:text-5xl font-bold bg-gradient-to-r from-blue-600 to-teal-500 bg-clip-text text-transparent text-center break-words max-w-full">
                      {gallery.name}
                    </h3>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                  </div>
                )}
              </div>

              <CardContent className="p-5">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3 className="font-semibold text-foreground text-base line-clamp-2 group-hover:text-foreground/80 transition-colors flex-1">
                    {gallery.name}
                  </h3>
                  <div className="flex gap-1 flex-shrink-0">
                    <Button
                      onClick={(e) => handleShare(e, gallery.id, gallery.name)}
                      size="icon"
                      variant="ghost"
                      className="text-foreground/60 hover:text-foreground hover:bg-secondary"
                    >
                      <Share2 className="w-4 h-4" />
                    </Button>
                    {canDeleteGallery(gallery) && (
                      <Button
                        onClick={(e) => handleDeleteClick(gallery, e)}
                        size="icon"
                        variant="ghost"
                        disabled={deletingGalleryId === gallery.id}
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        title="Delete gallery"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">
                    {gallery.photoCount === undefined
                      ? "..."
                      : gallery.photoCount === 1
                        ? "1 media"
                        : `${gallery.photoCount} media`}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {gallery.event_date && (
                      <p className="text-xs text-muted-foreground">
                        {new Date(gallery.event_date).toLocaleDateString()}
                      </p>
                    )}
                    {gallery.allow_public_upload && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-secondary text-secondary-foreground px-2 py-0.5 text-[11px] font-medium"
                        title="Anyone with the link can upload to this gallery"
                      >
                        <Globe className="w-3 h-3" />
                        Open
                      </span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <ShareGalleryModal
        isOpen={shareModal.isOpen}
        onClose={() => setShareModal({ ...shareModal, isOpen: false })}
        galleryId={shareModal.galleryId}
        galleryName={shareModal.galleryName}
      />

      <DeleteConfirmationModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, gallery: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Gallery"
        description="Are you sure you want to delete this gallery? All media in this gallery will also be deleted."
        itemName={deleteModal.gallery?.name}
        isLoading={deletingGalleryId === deleteModal.gallery?.id}
      />
      <ErrorDialog
        isOpen={error.isOpen}
        onClose={() => setError({ isOpen: false, message: '' })}
        message={error.message}
      />
    </>
  )
}
