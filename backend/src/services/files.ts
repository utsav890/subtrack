import { config } from '../config/env';
import { supabaseAdmin, uploadFile, deleteFile, ensureBucketExists, createSignedUrl, STORAGE_BUCKET } from '../config/supabase';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/errors';

export interface UploadResult {
  path: string;
  publicUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

const ALLOWED_TYPES = config.allowedMimeTypes;
const MAX_SIZE = config.maxFileSize;

export function validateFile(file: Express.Multer.File): void {
  if (!ALLOWED_TYPES.includes(file.mimetype)) {
    throw ApiError.unsupportedMediaType(`File type ${file.mimetype} not allowed. Allowed: ${ALLOWED_TYPES.join(', ')}`);
  }
  if (file.size > MAX_SIZE) {
    throw ApiError.tooLarge(`File size ${file.size} bytes exceeds maximum ${MAX_SIZE} bytes`);
  }
}

export async function uploadQrCode(userId: string, file: Express.Multer.File): Promise<UploadResult> {
  validateFile(file);
  await ensureBucketExists();

  const result = await uploadFile(userId, file.buffer, file.originalname, file.mimetype, 'qr-codes');

  await prisma.uploadedFile.create({
    data: {
      userId,
      fileName: file.originalname,
      filePath: result.path,
      fileSize: file.size,
      mimeType: file.mimetype,
    },
  });

  await prisma.paymentProfile.upsert({
    where: { userId },
    update: { qrCodeUrl: result.publicUrl, qrCodePath: result.path },
    create: { userId, qrCodeUrl: result.publicUrl, qrCodePath: result.path },
  });

  return { ...result, fileName: file.originalname, fileSize: file.size, mimeType: file.mimetype };
}

export async function resolveAvatarUrl(avatarUrl?: string | null): Promise<string | null> {
  if (!avatarUrl) return null;
  if (avatarUrl.startsWith('preset:')) return avatarUrl;

  let storagePath: string | null = null;
  if (avatarUrl.startsWith('storage:')) {
    storagePath = avatarUrl.slice('storage:'.length);
  } else {
    const publicPrefix = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
    const idx = avatarUrl.indexOf(publicPrefix);
    if (idx !== -1) {
      storagePath = avatarUrl.slice(idx + publicPrefix.length).split('?')[0];
    }
  }

  if (!storagePath) return avatarUrl;

  try {
    return await createSignedUrl(storagePath, 60 * 60 * 24);
  } catch {
    return null;
  }
}

export async function uploadAvatar(userId: string, file: Express.Multer.File): Promise<UploadResult> {
  validateFile(file);
  await ensureBucketExists();

  const result = await uploadFile(userId, file.buffer, file.originalname, file.mimetype, 'avatars');

  await prisma.uploadedFile.create({
    data: {
      userId,
      fileName: file.originalname,
      filePath: result.path,
      fileSize: file.size,
      mimeType: file.mimetype,
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { avatarUrl: `storage:${result.path}` },
  });

  const signedUrl = await createSignedUrl(result.path, 60 * 60 * 24).catch(() => result.publicUrl);

  return { ...result, publicUrl: signedUrl, fileName: file.originalname, fileSize: file.size, mimeType: file.mimetype };
}

export async function uploadReceipt(userId: string, file: Express.Multer.File, expenseId?: string): Promise<UploadResult> {
  validateFile(file);
  await ensureBucketExists();

  const result = await uploadFile(userId, file.buffer, file.originalname, file.mimetype, 'receipts');

  await prisma.uploadedFile.create({
    data: {
      userId,
      fileName: file.originalname,
      filePath: result.path,
      fileSize: file.size,
      mimeType: file.mimetype,
    },
  });

  return { ...result, fileName: file.originalname, fileSize: file.size, mimeType: file.mimetype };
}

export async function deleteQrCode(userId: string): Promise<void> {
  const profile = await prisma.paymentProfile.findUnique({ where: { userId } });
  if (profile?.qrCodePath) {
    await deleteFile(profile.qrCodePath);
    await prisma.paymentProfile.update({
      where: { userId },
      data: { qrCodeUrl: null, qrCodePath: null },
    });
  }
}

export async function getQrCodeSignedUrl(userId: string): Promise<string | null> {
  const profile = await prisma.paymentProfile.findUnique({ where: { userId } });
  if (!profile?.qrCodePath) return null;

  const { data, error } = await supabaseAdmin.storage.from(STORAGE_BUCKET).createSignedUrl(profile.qrCodePath, 3600);
  if (error) throw new Error(`Signed URL failed: ${error.message}`);
  return data.signedUrl;
}