export function validateReceiptFile(file: File): true {
  if (file.size > 5 * 1024 * 1024) throw new Error('Choose a receipt no larger than 5 MB.');
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, WebP or PDF receipt.');
  }
  return true;
}
