import { Platform } from 'react-native';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';

const ALBUM_NAME = 'SnapSplit';

function toFileUri(uri: string): string {
  return uri.startsWith('file://') ? uri : `file://${uri}`;
}

function canWriteGallery(status: string, accessPrivileges?: string): boolean {
  return status === 'granted' || accessPrivileges === 'all' || accessPrivileges === 'limited';
}

/** Android 갤러리 Pictures/SnapSplit에 영수증 백업본을 남긴다. 실패해도 앱 저장은 유지한다. */
export async function backupReceiptToGallery(localUri: string): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    const permission = await requestPermissionsAsync(false, ['photo']);
    if (!canWriteGallery(permission.status, permission.accessPrivileges)) return;

    const fileUri = toFileUri(localUri);
    const album = await Album.get(ALBUM_NAME);
    if (album) {
      await Asset.create(fileUri, album);
      return;
    }
    await Album.create(ALBUM_NAME, [fileUri], false);
  } catch {
    // 갤러리 백업이 실패해도 앱 안 복사본으로 미리보기는 유지한다.
  }
}
