import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

// Initialize S3 client
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'ap-south-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const BUCKET_NAME = process.env.AWS_BUCKET_NAME;

// Local storage fallback (for development)
const LOCAL_STORAGE_PATH = path.join(process.cwd(), 'uploads');

// Ensure local storage directory exists
if (!fs.existsSync(LOCAL_STORAGE_PATH)) {
  fs.mkdirSync(LOCAL_STORAGE_PATH, { recursive: true });
}

/**
 * Upload file to S3 or local storage
 */
export async function uploadFile(file, options = {}) {
  const useLocal = process.env.NODE_ENV === 'development' && !process.env.AWS_ACCESS_KEY_ID;

  const {
    folder = 'documents',
    userId = 'anonymous',
    customName = null,
  } = options;

  // Generate unique filename
  const timestamp = Date.now();
  const ext = path.extname(file.originalname || file.name);
  const fileName = customName || `${userId}_${timestamp}${ext}`;
  const key = `${folder}/${fileName}`;

  if (useLocal) {
    // Store locally
    const localPath = path.join(LOCAL_STORAGE_PATH, key);
    const dir = path.dirname(localPath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(localPath, file.buffer || fs.readFileSync(file.path));

    return {
      key,
      url: `/uploads/${key}`,
      location: 'local',
      size: file.size,
    };
  } else {
    // Upload to S3
    const command = new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      Body: file.buffer || fs.readFileSync(file.path),
      ContentType: file.mimetype,
    });

    await s3Client.send(command);

    return {
      key,
      url: `https://${BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`,
      location: 's3',
      size: file.size,
    };
  }
}

/**
 * Get file from S3 or local storage
 */
export async function getFile(key) {
  const useLocal = process.env.NODE_ENV === 'development' && !process.env.AWS_ACCESS_KEY_ID;

  if (useLocal) {
    const localPath = path.join(LOCAL_STORAGE_PATH, key);
    return fs.readFileSync(localPath);
  } else {
    const command = new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    });

    const response = await s3Client.send(command);
    const stream = response.Body;
    const chunks = [];

    for await (const chunk of stream) {
      chunks.push(chunk);
    }

    return Buffer.concat(chunks);
  }
}

/**
 * Delete file from S3 or local storage
 */
export async function deleteFile(key) {
  const useLocal = process.env.NODE_ENV === 'development' && !process.env.AWS_ACCESS_KEY_ID;

  if (useLocal) {
    const localPath = path.join(LOCAL_STORAGE_PATH, key);
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
    }
  } else {
    const command = new DeleteObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    });

    await s3Client.send(command);
  }
}

/**
 * Generate presigned URL for temporary access
 */
export async function getSignedDownloadUrl(key, expiresIn = 3600) {
  const command = new GetObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
  });

  return await getSignedUrl(s3Client, command, { expiresIn });
}

export { s3Client, BUCKET_NAME };
