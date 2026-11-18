import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

// Adapter: nghiệp vụ chỉ biết lưu, đọc, xóa theo key; không biết là AWS S3, Cloudflare R2 hay MinIO.
export interface ObjectStore {
  put(key: string, body: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

// Bật khi .env có S3_BUCKET; không có thì file vẫn lưu trên ổ đĩa (STORAGE_DIR) như trước.
export function createS3Store(env: NodeJS.ProcessEnv): ObjectStore | null {
  if (!env.S3_BUCKET) return null;
  const bucket = env.S3_BUCKET;
  const client = new S3Client({
    region: env.S3_REGION || 'auto',
    endpoint: env.S3_ENDPOINT || undefined,
    // MinIO và nhiều object storage trong nước cần dạng https://endpoint/bucket/key.
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
    credentials: env.S3_ACCESS_KEY_ID ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '' } : undefined,
  });
  return {
    async put(key, body, mime) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: mime }));
    },
    async get(key) {
      const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return Buffer.from(await object.Body!.transformToByteArray());
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

// Dùng trong test: giữ object trong bộ nhớ.
export function createMemoryStore(): ObjectStore & { objects: Map<string, Buffer> } {
  const objects = new Map<string, Buffer>();
  return {
    objects,
    put: async (key, body) => void objects.set(key, Buffer.from(body)),
    get: async (key) => objects.get(key) ?? Promise.reject(new Error(`Không có object ${key}`)),
    remove: async (key) => void objects.delete(key),
  };
}
