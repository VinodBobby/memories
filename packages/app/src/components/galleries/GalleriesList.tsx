import Link from 'next/link';
import type { Gallery } from '@memories/shared';

interface GalleriesListProps {
  galleries: Gallery[];
}

export default function GalleriesList({ galleries }: GalleriesListProps) {
  if (galleries.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 mb-4">No galleries yet.</p>
        <Link
          href="/galleries/new"
          className="text-indigo-600 hover:text-indigo-700"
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
          className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow"
        >
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            {gallery.name}
          </h2>
          {gallery.description && (
            <p className="text-gray-600 text-sm mb-4">{gallery.description}</p>
          )}
          {gallery.event_date && (
            <p className="text-gray-500 text-xs">
              {new Date(gallery.event_date).toLocaleDateString()}
            </p>
          )}
        </Link>
      ))}
    </div>
  );
}




