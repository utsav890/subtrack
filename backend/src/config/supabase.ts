import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from './env';

export const supabase: SupabaseClient = createClient(config.supabaseUrl, config.supabaseAnonKey);

export const supabaseAdmin: SupabaseClient = createClient(config.supabaseUrl, config.supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

export const STORAGE_BUCKET = config.supabaseStorageBucket;

export async function ensureBucketExists() {
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === STORAGE_BUCKET);
  if (!exists) {
    await supabaseAdmin.storage.createBucket(STORAGE_BUCKET, {
      public: false,
      fileSizeLimit: 5242880,
      allowedMimeTypes: ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'],
    });
  }
}

export async function uploadFile(
  userId: string,
  file: Buffer,
  fileName: string,
  mimeType: string,
  folder: 'qr-codes' | 'receipts' | 'avatars'
): Promise<{ path: string; publicUrl: string }> {
  const timestamp = Date.now();
  const ext = fileName.split('.').pop() || 'png';
  const path = `${folder}/${userId}/${timestamp}.${ext}`;

  const { error } = await supabaseAdmin.storage.from(STORAGE_BUCKET).upload(path, file, {
    contentType: mimeType,
    upsert: false,
  });

  if (error) throw new Error(`Upload failed: ${error.message}`);

  const { data } = supabaseAdmin.storage.from(STORAGE_BUCKET).getPublicUrl(path);
  return { path, publicUrl: data.publicUrl };
}

export async function deleteFile(path: string): Promise<void> {
  await supabaseAdmin.storage.from(STORAGE_BUCKET).remove([path]);
}

export async function createSignedUrl(path: string, expiresIn = 3600): Promise<string> {
  const { data, error } = await supabaseAdmin.storage.from(STORAGE_BUCKET).createSignedUrl(path, expiresIn);
  if (error) throw new Error(`Signed URL failed: ${error.message}`);
  return data.signedUrl;
}