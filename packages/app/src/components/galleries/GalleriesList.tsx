import Link from 'next/link';
import type { Gallery } from '@memories/shared';

interface GalleriesListProps {
  galleries: Gallery[];
}

export default function GalleriesList({ galleries }: GalleriesListProps) {
  if (galleries.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground mb-4">No galleries yet.</p>
        <Link
          href="/galleries/new"
          className="text-primary hover:underline"
        >
          Create your first gallery
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {galleries.map((gallery) => (
        <Link
          key={gallery.id}
          href={`/galleries/${gallery.id}`}
          className="bg-card rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow border border-border"
        >
          <h2 className="text-xl font-semibold text-foreground mb-2">
            {gallery.name}
          </h2>
          {gallery.description && (
            <p className="text-muted-foreground text-sm mb-4">{gallery.description}</p>
          )}
          {gallery.event_date && (
            <p className="text-muted-foreground text-xs">
              {new Date(gallery.event_date).toLocaleDateString()}
            </p>
          )}
        </Link>
      ))}
    </div>
  );
}




