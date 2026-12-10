import { Directory, File, Paths } from 'expo-file-system';
import { fileUrl } from '../lib/api';

/** Download a file into documentDirectory/trips/{tripId}/ and return its local URI. */
export async function downloadToTrip(
  tripId: string,
  fileId: string,
  url: string,
  ext = 'pdf',
): Promise<string> {
  const dir = new Directory(Paths.document, 'trips', tripId);
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, `${fileId}.${ext}`);
  if (target.exists) return target.uri;
  const out = await File.downloadFileAsync(fileUrl(url)!, target);
  return out.uri;
}

export function deleteTripFiles(tripId: string) {
  const dir = new Directory(Paths.document, 'trips', tripId);
  if (dir.exists) dir.delete();
}
