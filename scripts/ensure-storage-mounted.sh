#!/bin/bash
# Ensures external storage paths used by the image-service are mounted and readable/writable.
# This is designed to run on Raspberry Pi as a deployment guard (fail fast).
#
# Required env:
#   - UPLOAD_VOLUME    Host path to uploads directory (e.g., /mnt/memories/uploads)
#   - PROCESSED_VOLUME Host path to processed directory (e.g., /mnt/memories/processed)
#
# Optional env (for auto-mount / auto-fix):
#   - AUTO_MOUNT=1                 Attempt to mount if not mounted
#   - MOUNT_DEVICE=/dev/sda1       Block device (or /dev/disk/by-uuid/...)
#   - MOUNT_POINT=/mnt/memories    Mount point (no spaces)
#   - MOUNT_FS=ntfs-3g|ext4        Filesystem type for mount (default: ntfs-3g)
#   - MOUNT_OPTIONS="..."          Mount options (default: safe ntfs-3g options)
#   - AUTO_FIX_FUSE=1              Ensure /etc/fuse.conf contains user_allow_other (requires sudo)
#   - AUTO_FIX_FSTAB=1             Ensure /etc/fstab has an entry for the mount (requires sudo)
#
# Exit codes:
#   0: OK
#   1: Misconfigured or unsafe storage mount

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

die() {
  echo -e "${RED}✗${NC} $1" >&2
  exit 1
}

warn() {
  echo -e "${YELLOW}⚠${NC} $1" >&2
}

ok() {
  echo -e "${GREEN}✓${NC} $1"
}

require_env() {
  local name="$1"
  if [ -z "${!name:-}" ]; then
    die "Missing required env var: $name"
  fi
}

decode_proc_mounts_path() {
  # /proc/mounts encodes spaces as \040
  echo "$1" | sed 's/\\040/ /g'
}

find_mount_line_for_path() {
  # Prints the /proc/mounts line for the best matching mountpoint prefix of a path.
  local p="$1"
  if [ ! -r /proc/mounts ]; then
    return 1
  fi
  awk -v p="$p" '
    BEGIN { best_len=0; best="" }
    {
      mp=$2;
      gsub(/\\040/, " ", mp);
      if (index(p, mp) == 1 && length(mp) > best_len) { best_len=length(mp); best=$0 }
    }
    END { if (best != "") print best }
  ' /proc/mounts
}

ensure_mount_present() {
  # Attempts to mount MOUNT_DEVICE -> MOUNT_POINT if AUTO_MOUNT=1 and not already mounted.
  local mount_point="${MOUNT_POINT:-}"
  local mount_device="${MOUNT_DEVICE:-}"
  local mount_fs="${MOUNT_FS:-ntfs-3g}"
  local mount_opts_default="uid=0,gid=0,umask=022,allow_other,big_writes,windows_names,nofail,x-systemd.automount"
  local mount_opts="${MOUNT_OPTIONS:-$mount_opts_default}"

  if [ "${AUTO_MOUNT:-0}" != "1" ]; then
    return 0
  fi

  if [ -z "$mount_point" ] || [ -z "$mount_device" ]; then
    die "AUTO_MOUNT=1 requires MOUNT_DEVICE and MOUNT_POINT"
  fi

  if echo "$mount_point" | grep -q " "; then
    die "MOUNT_POINT contains spaces: $mount_point"
  fi

  if mount | grep -F " on $mount_point " >/dev/null 2>&1; then
    ok "Mount point already mounted: $mount_point"
    return 0
  fi

  echo "Attempting to mount $mount_device -> $mount_point ($mount_fs)"
  sudo mkdir -p "$mount_point"
  sudo mount -t "$mount_fs" -o "$mount_opts" "$mount_device" "$mount_point"
  ok "Mounted $mount_point"
}

ensure_fuse_allow_other() {
  # Ensures /etc/fuse.conf has user_allow_other for allow_other mounts.
  if [ "${AUTO_FIX_FUSE:-0}" != "1" ]; then
    return 0
  fi
  if [ ! -f /etc/fuse.conf ]; then
    warn "/etc/fuse.conf not found; cannot enable user_allow_other"
    return 0
  fi
  if grep -qE '^\s*user_allow_other\s*$' /etc/fuse.conf; then
    ok "/etc/fuse.conf already contains user_allow_other"
    return 0
  fi
  echo "Adding user_allow_other to /etc/fuse.conf (requires sudo)..."
  sudo sh -c "printf '\nuser_allow_other\n' >> /etc/fuse.conf"
  ok "Added user_allow_other to /etc/fuse.conf"
}

ensure_fstab_entry() {
  # Adds/updates /etc/fstab for MOUNT_DEVICE -> MOUNT_POINT with NTFS options.
  if [ "${AUTO_FIX_FSTAB:-0}" != "1" ]; then
    return 0
  fi

  local mount_point="${MOUNT_POINT:-}"
  local mount_device="${MOUNT_DEVICE:-}"
  local mount_fs="${MOUNT_FS:-ntfs-3g}"
  local mount_opts_default="uid=0,gid=0,umask=022,allow_other,big_writes,windows_names,nofail,x-systemd.automount"
  local mount_opts="${MOUNT_OPTIONS:-$mount_opts_default}"

  if [ -z "$mount_point" ] || [ -z "$mount_device" ]; then
    die "AUTO_FIX_FSTAB=1 requires MOUNT_DEVICE and MOUNT_POINT"
  fi
  if echo "$mount_point" | grep -q " "; then
    die "MOUNT_POINT contains spaces: $mount_point"
  fi

  local fstab_line="${mount_device} ${mount_point} ${mount_fs} ${mount_opts} 0 0"
  if [ ! -f /etc/fstab ]; then
    die "/etc/fstab not found"
  fi

  if sudo grep -qF "$mount_device $mount_point" /etc/fstab 2>/dev/null; then
    ok "/etc/fstab already has an entry for $mount_device $mount_point"
    return 0
  fi

  local ts
  ts="$(date +%s)"
  echo "Writing /etc/fstab entry for external storage (requires sudo)..."
  sudo cp /etc/fstab "/etc/fstab.memories.bak.${ts}"
  sudo sh -c "printf '\n# memories external storage (added ${ts})\n%s\n' \"$fstab_line\" >> /etc/fstab"
  ok "Added /etc/fstab entry (backup: /etc/fstab.memories.bak.${ts})"
}

validate_ntfs_mount_options() {
  local fstype="$1"
  local opts="$2"
  local mount_point="$3"

  # fstype may show as fuseblk for NTFS
  if [ "$fstype" != "fuseblk" ] && [ "$fstype" != "ntfs" ] && [ "$fstype" != "ntfs3" ]; then
    return 0
  fi

  # Hard requirements for predictable container access
  if echo "$opts" | grep -qE '(^|,)ro(,|$)'; then
    die "Storage mount is read-only at $mount_point (options: $opts)"
  fi

  # ntfs3 typically reports uid=/gid=, while ntfs-3g/fuseblk may surface
  # user_id=/group_id= in /proc/mounts for the same effective ownership.
  if ! echo "$opts" | grep -qE '(^|,)(uid|user_id)=[0-9]+'; then
    die "NTFS mount missing uid=/user_id=... at $mount_point (options: $opts)"
  fi
  if ! echo "$opts" | grep -qE '(^|,)(gid|group_id)=[0-9]+'; then
    die "NTFS mount missing gid=/group_id=... at $mount_point (options: $opts)"
  fi

  if echo "$opts" | grep -qE '(^|,)umask=0*77(,|$)'; then
    die "NTFS mount uses umask=077 (too restrictive). Use umask=022 at $mount_point (options: $opts)"
  fi

  # Accept either umask or (fmask+dmask). Some ntfs-3g/fuseblk mounts expose
  # only default_permissions in /proc/mounts; in that case fall back to the
  # direct write test later instead of rejecting a mount that may still work.
  if ! echo "$opts" | grep -qE '(^|,)umask=[0-9]+'; then
    if ! (echo "$opts" | grep -qE '(^|,)fmask=[0-9]+' && echo "$opts" | grep -qE '(^|,)dmask=[0-9]+'); then
      warn "NTFS mount does not expose umask/fmask/dmask at $mount_point (options: $opts). Continuing because direct write checks will verify access."
    fi
  fi

  if ! echo "$opts" | grep -qE '(^|,)allow_other(,|$)'; then
    die "NTFS/FUSE mount missing allow_other at $mount_point (options: $opts). Also ensure /etc/fuse.conf has user_allow_other"
  fi

  ok "NTFS/FUSE mount options look compatible for Docker access"
}

touch_test() {
  local dir="$1"
  local name=".memories-mount-test-$(date +%s).txt"
  echo "test $(date)" > "$dir/$name" 2>/dev/null || die "Cannot write to: $dir"
  rm -f "$dir/$name" 2>/dev/null || true
}

main() {
  require_env UPLOAD_VOLUME
  require_env PROCESSED_VOLUME

  local upload="${UPLOAD_VOLUME}"
  local processed="${PROCESSED_VOLUME}"

  if echo "$upload" | grep -q " " || echo "$processed" | grep -q " "; then
    die "UPLOAD_VOLUME/PROCESSED_VOLUME contain spaces. Use a mount point without spaces."
  fi

  # Optional: bring the mount up before checking directories.
  ensure_fuse_allow_other
  ensure_fstab_entry
  ensure_mount_present

  # Directories must exist (or be creatable) on the mounted filesystem.
  mkdir -p "$upload" "$processed" 2>/dev/null || die "Failed to create storage directories. Check mount and permissions."
  chmod 755 "$upload" "$processed" 2>/dev/null || true

  # Determine mount backing (best-effort).
  local mount_line
  mount_line="$(find_mount_line_for_path "$processed" || true)"
  if [ -z "$mount_line" ]; then
    warn "Could not determine mount info via /proc/mounts. Skipping NTFS option validation."
  else
    local mp_raw fstype opts mp
    mp_raw="$(echo "$mount_line" | awk '{print $2}')"
    mp="$(decode_proc_mounts_path "$mp_raw")"
    fstype="$(echo "$mount_line" | awk '{print $3}')"
    opts="$(echo "$mount_line" | awk '{print $4}')"

    echo "Mount detected: $mp (type: $fstype)"
    echo "Mount options: $opts"

    validate_ntfs_mount_options "$fstype" "$opts" "$mp"
  fi

  touch_test "$upload"
  touch_test "$processed"
  ok "Storage paths are writable: uploads + processed"
}

main "$@"

