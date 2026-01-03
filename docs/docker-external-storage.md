# Docker External Storage Configuration

This guide explains how to configure the image-service to store images on an external drive or network mount when using Docker.

## Overview

By default, the image-service stores images in local directories within the project. For production deployments or when you need more storage space, you can configure it to use external drives or network storage.

## Configuration Options

The image-service supports two environment variables for configuring storage paths:

- `UPLOAD_DIR` - Directory for temporary upload files (inside container)
- `PROCESSED_DIR` - Directory for processed images (inside container)
- `UPLOAD_VOLUME` - Host path for uploads (external drive/mount)
- `PROCESSED_VOLUME` - Host path for processed images (external drive/mount)

## Setup Methods

### Method 1: Using Environment Variables in `.env.local`

Create or update `.env.local` in the project root:

```env
# External drive paths (host paths)
UPLOAD_VOLUME=/mnt/external-drive/memories/uploads
PROCESSED_VOLUME=/mnt/external-drive/memories/processed

# Container paths (optional, defaults shown)
UPLOAD_DIR=/app/uploads
PROCESSED_DIR=/app/processed
```

### Method 2: Using Docker Compose Override File

Create `.docker-compose.override.yml` (gitignored):

```yaml
version: '3.8'

services:
  image-service:
    environment:
      - UPLOAD_DIR=/app/uploads
      - PROCESSED_DIR=/app/processed
    volumes:
      - /mnt/external-drive/memories/uploads:/app/uploads
      - /mnt/external-drive/memories/processed:/app/processed
```

### Method 3: Direct Docker Compose Modification

Edit `docker-compose.yml` directly:

```yaml
services:
  image-service:
    environment:
      - UPLOAD_DIR=/app/uploads
      - PROCESSED_DIR=/app/processed
    volumes:
      - /mnt/external-drive/memories/uploads:/app/uploads
      - /mnt/external-drive/memories/processed:/app/processed
```

## Step-by-Step Setup

### 1. Mount External Drive

First, mount your external drive to a location on your host system:

**Linux:**
```bash
# Create mount point
sudo mkdir -p /mnt/external-drive

# Mount the drive (adjust device path as needed)
sudo mount /dev/sdb1 /mnt/external-drive

# Make it permanent (add to /etc/fstab)
echo "/dev/sdb1 /mnt/external-drive ext4 defaults 0 2" | sudo tee -a /etc/fstab
```

### Raspberry Pi + NTFS (External USB Drives)

If your external drive is **NTFS** on Raspberry Pi, it is commonly mounted as **FUSE** (`fuseblk`).
This frequently causes Docker containers to **fail to read** files even though the files exist, which breaks the image-service `/processed/*` endpoint.

Hard requirements:
- Use a **mount point without spaces** (avoid `/media/admin/My Passport/...`)
- Mount using **`ntfs-3g`** with predictable ownership/permissions and **`allow_other`**
- Ensure `/etc/fuse.conf` contains: `user_allow_other`

Recommended fstab entry (example):

```bash
# Example (edit device + mountpoint)
# /etc/fstab
/dev/sda1 /mnt/memories ntfs-3g uid=0,gid=0,umask=022,allow_other,big_writes,windows_names,nofail,x-systemd.automount 0 0
```

Deployment guard (fails fast if mount/options are wrong):

```bash
UPLOAD_VOLUME=/mnt/memories/uploads PROCESSED_VOLUME=/mnt/memories/processed ./scripts/ensure-storage-mounted.sh
```

**macOS:**
```bash
# External drives are typically mounted at /Volumes
# Check available volumes
ls /Volumes

# Use the volume path directly, e.g.:
# /Volumes/MyExternalDrive
```

**Windows (WSL2):**
```bash
# Mount Windows drive in WSL2
sudo mkdir /mnt/e
sudo mount -t drvfs E: /mnt/e

# Or access via /mnt/c, /mnt/d, etc.
```

### 2. Create Storage Directories

Create the directories on your external drive:

```bash
# Create directories with proper permissions
sudo mkdir -p /mnt/external-drive/memories/uploads
sudo mkdir -p /mnt/external-drive/memories/processed

# Set ownership (adjust user/group as needed)
sudo chown -R $USER:$USER /mnt/external-drive/memories

# Set permissions
chmod -R 755 /mnt/external-drive/memories
```

### 3. Configure Docker Compose

Update your `.env.local` file:

```env
# External storage paths
UPLOAD_VOLUME=/mnt/external-drive/memories/uploads
PROCESSED_VOLUME=/mnt/external-drive/memories/processed

# Container paths (optional)
UPLOAD_DIR=/app/uploads
PROCESSED_DIR=/app/processed
```

### 4. Restart Docker Services

```bash
# Stop existing containers
docker-compose down

# Start with new configuration
docker-compose up -d

# Verify volumes are mounted correctly
docker-compose exec image-service ls -la /app/uploads
docker-compose exec image-service ls -la /app/processed
```

## Network Storage (NFS/SMB)

### NFS Mount

**On Host System:**

```bash
# Install NFS client
sudo apt-get install nfs-common  # Debian/Ubuntu
sudo yum install nfs-utils      # CentOS/RHEL

# Create mount point
sudo mkdir -p /mnt/nfs-storage

# Mount NFS share
sudo mount -t nfs nfs-server:/path/to/share /mnt/nfs-storage

# Make permanent (add to /etc/fstab)
echo "nfs-server:/path/to/share /mnt/nfs-storage nfs defaults 0 0" | sudo tee -a /etc/fstab
```

Then configure Docker Compose to use `/mnt/nfs-storage/uploads` and `/mnt/nfs-storage/processed`.

### SMB/CIFS Mount

**On Host System:**

```bash
# Install SMB client
sudo apt-get install cifs-utils  # Debian/Ubuntu
sudo yum install cifs-utils      # CentOS/RHEL

# Create mount point
sudo mkdir -p /mnt/smb-storage

# Mount SMB share
sudo mount -t cifs //server/share /mnt/smb-storage -o username=user,password=pass,uid=$(id -u),gid=$(id -g)

# Make permanent (add to /etc/fstab)
echo "//server/share /mnt/smb-storage cifs username=user,password=pass,uid=1000,gid=1000 0 0" | sudo tee -a /etc/fstab
```

## Verification

### Check Volume Mounts

```bash
# List mounted volumes
docker-compose exec image-service df -h

# Check directory permissions
docker-compose exec image-service ls -la /app/uploads
docker-compose exec image-service ls -la /app/processed

# Test write permissions
docker-compose exec image-service touch /app/uploads/test.txt
docker-compose exec image-service rm /app/uploads/test.txt
```

### Check Service Health

```bash
# Check health endpoint
curl http://localhost:8081/health

# Should show:
# {
#   "status": "ok",
#   "checks": {
#     "disk": "ok",  # Should be "ok" if directories are accessible
#     "database": "ok"
#   }
# }
```

## Troubleshooting

### Permission Denied Errors

**Problem:** Container cannot write to external drive

**Solution:**
```bash
# Check ownership
ls -la /mnt/external-drive/memories

# Fix ownership (adjust user/group)
sudo chown -R 1000:1000 /mnt/external-drive/memories

# Or use your user ID
sudo chown -R $(id -u):$(id -g) /mnt/external-drive/memories
```

### Volume Not Mounting

**Problem:** Docker volume shows as empty or not mounted

**Solution:**
1. Verify host path exists: `ls -la /mnt/external-drive/memories/uploads`
2. Check Docker Compose logs: `docker-compose logs image-service`
3. Verify environment variables: `docker-compose config`
4. Check volume syntax in `docker-compose.yml`

### Path Not Found

**Problem:** Container cannot find directories

**Solution:**
1. Ensure directories exist on host: `mkdir -p /mnt/external-drive/memories/{uploads,processed}`
2. Check environment variables are set correctly
3. Verify volume mount syntax: `host_path:container_path`

### Performance Issues

**Problem:** Slow read/write performance on external drive

**Solutions:**
1. Use SSD instead of HDD for better performance
2. For network storage, ensure high-speed network connection
3. Consider using local SSD for uploads, external drive for long-term storage
4. Use `tmpfs` for temporary uploads if external drive is slow:

```yaml
volumes:
  - /mnt/external-drive/memories/uploads:/app/uploads
  - /mnt/external-drive/memories/processed:/app/processed
  - tmpfs:
      - /tmp/uploads  # Fast temporary storage
```

## Best Practices

1. **Separate Upload and Processed Directories**
   - Keep uploads on fast storage (SSD)
   - Store processed images on larger, slower storage

2. **Backup Strategy**
   - External drives should be part of your backup strategy
   - Consider automated backups for processed images

3. **Monitoring**
   - Monitor disk space on external drives
   - Set up alerts for low disk space

4. **Security**
   - Ensure external drives are properly secured
   - Use encrypted filesystems for sensitive data
   - Set appropriate file permissions

5. **Performance**
   - Use SSD for frequently accessed images
   - Use HDD or network storage for archival
   - Consider using a hybrid approach

## Example Configurations

### Development (Local Storage)
```env
# .env.local
UPLOAD_VOLUME=./packages/image-service/uploads
PROCESSED_VOLUME=./packages/image-service/processed
```

### Production (External SSD)
```env
# .env.local
UPLOAD_VOLUME=/mnt/ssd/memories/uploads
PROCESSED_VOLUME=/mnt/ssd/memories/processed
```

### Production (Network Storage)
```env
# .env.local
UPLOAD_VOLUME=/mnt/nas/memories/uploads
PROCESSED_VOLUME=/mnt/nas/memories/processed
```

### Hybrid (Fast Uploads, Large Archive)
```env
# .env.local
UPLOAD_VOLUME=/mnt/ssd/memories/uploads
PROCESSED_VOLUME=/mnt/hdd/memories/processed
```

## Additional Resources

- [Docker Volume Documentation](https://docs.docker.com/storage/volumes/)
- [Docker Compose Environment Variables](https://docs.docker.com/compose/environment-variables/)
- [NFS Mount Guide](https://wiki.archlinux.org/title/NFS)
- [SMB/CIFS Mount Guide](https://wiki.archlinux.org/title/Samba)


