import { fileUrl } from '../lib/api';

/** Web preview: browsers cache via HTTP; we keep the signed URL. */
export async function downloadToTrip(_tripId: string, _fileId: string, url: string): Promise<string> {
  return fileUrl(url)!;
}
export function deleteTripFiles() {}
