#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { createClient } = require('@supabase/supabase-js');

const databaseSchema = process.env.NEXT_PUBLIC_DATABASE_SCHEMA || 'api';

function loadEnv() {
  const rootDir = process.cwd();
  const packageDir = path.join(rootDir, 'packages/image-service');
  const envFiles = [
    path.join(packageDir, '.env.local'),
    path.join(rootDir, '.env.local'),
    path.join(packageDir, '.env'),
    path.join(rootDir, '.env'),
  ];

  for (const envFile of envFiles) {
    if (!fs.existsSync(envFile)) {
      continue;
    }

    const result = dotenv.config({ path: envFile, override: false });
    if (!result.error) {
      break;
    }
  }
}

function createServiceRoleClient() {
  const databaseUrl = process.env.DATABASE_URL || process.env.NEXT_PUBLIC_DATABASE_URL;
  const serviceRoleKey = process.env.DATABASE_SERVICE_ROLE_KEY;

  if (!databaseUrl || !serviceRoleKey) {
    throw new Error(
      'Missing DATABASE_URL/NEXT_PUBLIC_DATABASE_URL or DATABASE_SERVICE_ROLE_KEY'
    );
  }

  return createClient(databaseUrl, serviceRoleKey, {
    db: {
      schema: databaseSchema,
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        'Content-Profile': databaseSchema,
        'Accept-Profile': databaseSchema,
      },
    },
  });
}

function parseArgs(argv) {
  return {
    apply: argv.includes('--apply'),
    json: argv.includes('--json'),
    help: argv.includes('--help') || argv.includes('-h'),
  };
}

function printHelp() {
  console.log(`Usage: node scripts/reconcile-gallery-metadata.js [--apply] [--json]

Recomputes gallery cover_photo_id from live photos and reports media counts.

Options:
  --apply   Persist cover_photo_id fixes to the galleries table
  --json    Output the final summary as JSON
  --help    Show this help text
`);
}

async function fetchAll(client, table, select, orderColumn) {
  const pageSize = 1000;
  let from = 0;
  const rows = [];

  for (;;) {
    const { data, error } = await client
      .from(table)
      .select(select)
      .order(orderColumn, { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      throw error;
    }

    rows.push(...(data || []));

    if (!data || data.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return rows;
}

function summarizeGalleries(galleries, photos) {
  const photosByGallery = new Map();

  for (const photo of photos) {
    if (!photosByGallery.has(photo.gallery_id)) {
      photosByGallery.set(photo.gallery_id, []);
    }
    photosByGallery.get(photo.gallery_id).push(photo);
  }

  const updates = [];
  const zeroMedia = [];

  for (const gallery of galleries) {
    const galleryPhotos = photosByGallery.get(gallery.id) || [];
    const liveImagePhotos = galleryPhotos.filter((photo) => {
      return !photo.mime_type || !photo.mime_type.startsWith('video/');
    });

    const currentCover = liveImagePhotos.find((photo) => photo.id === gallery.cover_photo_id) || null;
    const expectedCoverId = currentCover
      ? currentCover.id
      : liveImagePhotos[0]?.id || null;

    const mediaCount = galleryPhotos.length;
    const imageCount = liveImagePhotos.length;

    if (mediaCount === 0) {
      zeroMedia.push({
        galleryId: gallery.id,
        name: gallery.name,
      });
    }

    if (gallery.cover_photo_id !== expectedCoverId) {
      updates.push({
        galleryId: gallery.id,
        name: gallery.name,
        previousCoverPhotoId: gallery.cover_photo_id,
        expectedCoverPhotoId: expectedCoverId,
        mediaCount,
        imageCount,
      });
    }
  }

  return { updates, zeroMedia };
}

async function applyUpdates(client, updates) {
  let applied = 0;

  for (const update of updates) {
    const { error } = await client
      .from('galleries')
      .update({ cover_photo_id: update.expectedCoverPhotoId })
      .eq('id', update.galleryId);

    if (error) {
      throw new Error(
        `Failed to update gallery "${update.name}" (${update.galleryId}): ${error.message}`
      );
    }

    applied += 1;
  }

  return applied;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  loadEnv();
  const client = createServiceRoleClient();

  const galleries = await fetchAll(
    client,
    'galleries',
    'id, name, cover_photo_id, is_deleted, created_at',
    'created_at'
  );
  const liveGalleries = galleries.filter((gallery) => !gallery.is_deleted);

  const photos = await fetchAll(
    client,
    'photos',
    'id, gallery_id, mime_type, is_deleted, created_at',
    'created_at'
  );
  const livePhotos = photos.filter((photo) => !photo.is_deleted);

  const { updates, zeroMedia } = summarizeGalleries(liveGalleries, livePhotos);
  const applied = args.apply ? await applyUpdates(client, updates) : 0;

  const summary = {
    mode: args.apply ? 'apply' : 'check',
    galleriesScanned: liveGalleries.length,
    livePhotosScanned: livePhotos.length,
    coverUpdatesNeeded: updates.length,
    coverUpdatesApplied: applied,
    zeroMediaGalleries: zeroMedia.length,
    updates,
    zeroMedia,
  };

  if (args.json) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  console.log(`Mode: ${summary.mode}`);
  console.log(`Galleries scanned: ${summary.galleriesScanned}`);
  console.log(`Live photos scanned: ${summary.livePhotosScanned}`);
  console.log(`Cover updates needed: ${summary.coverUpdatesNeeded}`);
  console.log(`Cover updates applied: ${summary.coverUpdatesApplied}`);
  console.log(`Zero-media galleries: ${summary.zeroMediaGalleries}`);

  if (updates.length > 0) {
    console.log('\nCover changes:');
    for (const update of updates) {
      console.log(
        `- ${update.name}: ${update.previousCoverPhotoId || 'null'} -> ${update.expectedCoverPhotoId || 'null'} (${update.mediaCount} media, ${update.imageCount} images)`
      );
    }
  }

  if (zeroMedia.length > 0) {
    console.log('\nZero-media galleries:');
    for (const gallery of zeroMedia) {
      console.log(`- ${gallery.name} (${gallery.galleryId})`);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
