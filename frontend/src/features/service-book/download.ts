const FILE_NAME_PATTERN = /filename="?([^";]+)"?/i;

export function fileNameFromDisposition(header: string | null, fallback: string): string {
  const match = header?.match(FILE_NAME_PATTERN);
  return match?.[1]?.trim() || fallback;
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
