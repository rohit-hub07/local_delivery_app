import "dotenv/config";
import {
  v2 as cloudinary,
  type UploadApiErrorResponse,
  type UploadApiResponse,
} from "cloudinary";

const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;

if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
  // Warn instead of throwing so the rest of the server still boots in dev even
  // when Cloudinary keys are not configured yet. Upload requests will fail with
  // a clear error until these are set in the backend .env file.
  console.warn(
    "[cloudinary] Missing CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET. Image uploads will fail until these are set in .env."
  );
}

cloudinary.config({
  cloud_name: CLOUDINARY_CLOUD_NAME,
  api_key: CLOUDINARY_API_KEY,
  api_secret: CLOUDINARY_API_SECRET,
  secure: true,
});

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
}

/**
 * Upload an in-memory image buffer to Cloudinary using an upload stream, so the
 * file never touches the server's disk. Resolves with the https secure_url and
 * the public_id. The image is capped at 512x512 (crop: "limit") to keep avatars
 * small and consistent.
 */
export const uploadToCloudinary = (
  buffer: Buffer,
  folder = "vendor_profiles"
): Promise<CloudinaryUploadResult> =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        overwrite: true,
        transformation: [{ width: 512, height: 512, crop: "limit" }],
      },
      (error: UploadApiErrorResponse | undefined, result: UploadApiResponse | undefined) => {
        if (error || !result) {
          return reject(error ?? new Error("Cloudinary upload failed"));
        }
        resolve({ secureUrl: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });

export default cloudinary;

// Accept only the untransformed secure_url returned by our vendor upload.
export async function deleteVendorImage(image: string): Promise<void> {
  const url = new URL(image);
  const match = /^\/([^/]+)\/image\/upload\/(?:v\d+\/)?(vendor_profiles\/[\w-]+)\.[a-z0-9]+$/i.exec(url.pathname);
  if (url.origin !== "https://res.cloudinary.com" || !match || match[1] !== CLOUDINARY_CLOUD_NAME) {
    throw new Error("Unexpected vendor image URL");
  }
  const result = await cloudinary.uploader.destroy(match[2], {
    resource_type: "image",
    invalidate: true,
  });
  // A retry after a database rollback may encounter an already removed image.
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error("Vendor image deletion failed");
  }
}
