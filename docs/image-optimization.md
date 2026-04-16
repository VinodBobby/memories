# Image Optimization Guide

## Current Image Processing

### Images Created Per Upload

When a photo is uploaded, **3 files** are created:

1. **Original file** - Copied as-is (preserved for archival)
2. **Full-size WebP** - Optimized version with max dimensions (1920x1920px)
3. **Thumbnail WebP** - Small version (300x300px) for grid view

## Optimization Changes

### 1. Adaptive WebP Quality
- **Large images** (>1280px or >500KB): Quality 75 (good balance of quality and file size)
- **Small images** (≤1280px or ≤500KB): Quality 85 (preserves quality for already-small images)
- **Impact**: 
  - Large images: ~30-40% reduction in file size with minimal visual quality loss
  - Small images: Quality preserved to avoid further degradation

### 2. Smart Resizing for Full-Size WebP
- **Large images** (>1920px): Resized to max 1920x1920px (maintains aspect ratio, fits within bounds)
- **Small images** (≤1280px or ≤500KB): **Not resized** - original dimensions preserved
- **Impact**: 
  - Large images: Significantly reduced file size (1MB+ → ~200-400KB)
  - Small images: Quality and dimensions preserved (no unnecessary resizing)

### 3. Thumbnail Usage in Grid View
- **Before**: Full-size WebP used in grid view (1MB+ per image)
- **After**: Thumbnails (300x300px) used in grid view (~10-30KB per image)
- **Impact**: ~95% reduction in initial page load size

### 4. Full-Size Images Only in Fullscreen
- **Before**: Full-size WebP loaded for grid thumbnails
- **After**: Full-size WebP only loaded when viewing fullscreen
- **Impact**: Faster page loads, less bandwidth usage

### 5. Lazy loading, progressive grid, and fetch queue
- Gallery grids render in batches (not every row at once) and use intersection-based visibility so off-screen tiles do not request images immediately.
- A small client-side queue caps how many image requests run at once per tab, reducing bursts to the CDN or origin.
- **Impact**: Large galleries do not open thousands of parallel connections to the image host; initial DOM and network load stay bounded.

The image service also limits concurrent `GET /processed/*` work on the server (configurable via `MAX_CONCURRENT_IMAGE_REQUESTS` / `MAX_QUEUED_IMAGE_REQUESTS`). See [CDN vs image service](./cdn-vs-image-service.md).

## File Size Comparison

### Example 1: Large Photo (4000x3000px)

| Version | Dimensions | Quality | Estimated Size |
|---------|-----------|---------|----------------|
| Original | 4000x3000 | 100% | ~5-8MB |
| **Old WebP** | 4000x3000 | 85% | ~1-2MB |
| **New WebP** | 1920x1440 | 75% | ~200-400KB |
| **Thumbnail** | 300x300 | 70% | ~10-30KB |

### Example 2: Small Photo (800x600px, 200KB)

| Version | Dimensions | Quality | Estimated Size |
|---------|-----------|---------|----------------|
| Original | 800x600 | 100% | ~200KB |
| **Old WebP** | 800x600 | 85% | ~150KB |
| **New WebP** | 800x600 | **85%** (preserved) | ~120-150KB |
| **Thumbnail** | 300x300 | 70% | ~10-20KB |

**Note**: Small images (≤1280px or ≤500KB) use quality 85 and are not resized to preserve their quality.

## Performance Impact

### Grid View (Before)
- Loading 20 photos: ~20MB (1MB × 20)
- Initial load time: 5-10 seconds on slow connections

### Grid View (After)
- Loading 20 photos: ~400KB (20KB × 20 thumbnails)
- Initial load time: <1 second on slow connections
- **Improvement**: ~98% reduction in initial load size

### Fullscreen View
- Full-size images (1920px max) load only when needed
- Quality optimized for viewing on screens
- File size: ~200-400KB per image (vs 1MB+ before)

## Configuration

### Image Processor Settings

```typescript
// packages/image-service/src/image-processor.ts

const THUMBNAIL_WIDTH = 300;
const THUMBNAIL_HEIGHT = 300;
const WEBP_QUALITY = 85; // Quality for large images
const WEBP_QUALITY_SMALL = 85; // Higher quality for small images (preserves quality)
const MAX_WEBP_WIDTH = 1920; // Max width for full-size WebP
const MAX_WEBP_HEIGHT = 1920; // Max height for full-size WebP
const SMALL_IMAGE_THRESHOLD = 1280; // Images ≤1280px are considered "small"
```

### Quality Preservation Logic

The processor uses adaptive quality based on image characteristics:

1. **Small images** (≤1280px in both dimensions OR ≤500KB file size):
   - Quality: 85 (higher quality to preserve)
   - Resizing: **Not resized** (original dimensions preserved)
   - Reason: Already small/low-quality, don't degrade further

2. **Large images** (>1280px or >500KB):
   - Quality: 75 (optimized for compression)
   - Resizing: Resized to max 1920x1920px if larger
   - Reason: Can afford compression, needs optimization

### Adjusting Quality

**For large images:**
- Increase `WEBP_QUALITY` to 80-85 (if you need higher quality)
- Decrease `WEBP_QUALITY` to 70 (if you need smaller files)
- Note: Changes only affect large images (>1280px or >500KB)

**For small images:**
- Increase `WEBP_QUALITY_SMALL` to 90-95 (if you need maximum quality preservation)
- Decrease `WEBP_QUALITY_SMALL` to 80 (if you want more compression)
- Note: Changes only affect small images (≤1280px or ≤500KB)

**Adjusting thresholds:**
- Increase `SMALL_IMAGE_THRESHOLD` to 1600 (more images will preserve quality)
- Decrease `SMALL_IMAGE_THRESHOLD` to 960 (fewer images will preserve quality)

### Adjusting Max Dimensions

For higher resolution displays:
- Increase `MAX_WEBP_WIDTH` and `MAX_WEBP_HEIGHT` to 2560 or 3840
- Note: This will significantly increase file sizes

For better compression:
- Decrease to 1600 or 1280
- Note: May be noticeable on large displays

## Future Optimizations

### Potential Additional Optimizations

1. **Multiple Responsive Sizes**
   - Generate small (640px), medium (1280px), large (1920px) versions
   - Use `srcset` for responsive loading
   - Browser selects appropriate size based on viewport

2. **AVIF Format**
   - Better compression than WebP (~20-30% smaller)
   - Browser support is growing
   - Fallback to WebP for older browsers

3. **Progressive Loading**
   - Generate low-quality placeholder (10-20KB)
   - Load full image progressively
   - Better perceived performance

4. **CDN Optimization**
   - Use CDN with image optimization (Cloudflare, Cloudinary)
   - Automatic format conversion (WebP/AVIF)
   - Automatic resizing on-demand

## Monitoring

### Check Image Sizes

To verify optimization is working:

1. Open browser DevTools → Network tab
2. Filter by "Img"
3. Check file sizes:
   - Grid thumbnails should be ~10-30KB
   - Fullscreen images should be ~200-400KB (not 1MB+)

### Expected Results

- **Grid view**: All thumbnails < 50KB each
- **Fullscreen**: Full-size images < 500KB each
- **Page load**: Total image size < 1MB for 20 photos

## Troubleshooting

### Images Still Large?

1. **Check if old images exist**: New optimizations only apply to newly uploaded images
2. **Verify WebP generation**: Check that `webp_path` and `thumbnail_path` are populated in database
3. **Check CDN caching**: Clear CDN cache if using CDN
4. **Verify image processor**: Check image-service logs for processing errors

### Re-processing Existing Images

To optimize existing images, you would need to:
1. Create a migration script to re-process all photos
2. Re-upload images (not recommended)
3. Use a batch processing job to regenerate WebP files

## Summary

The current optimization provides:
- ✅ **95%+ reduction** in grid view image sizes
- ✅ **60-80% reduction** in fullscreen image sizes
- ✅ **Faster page loads** with lazy loading
- ✅ **Better user experience** with thumbnails loading quickly
- ✅ **Maintained quality** for fullscreen viewing

Images are now optimized for web delivery while maintaining good visual quality.

