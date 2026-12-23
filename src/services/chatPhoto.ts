import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';

/** Longest side of a photo sent to the AI: enough to read a machine's label, ~$0.001 to look at. */
const MAX_SIDE = 1024;

export interface ChatPhoto {
  /** The resized copy on the phone. */
  uri: string;
  data: ArrayBuffer;
}

export type PhotoSource = 'camera' | 'library';
export type PhotoResult = { photo: ChatPhoto } | { error: 'blocked' | 'failed' } | null;

/**
 * Take or choose a photo for a chat. The copy that's sent is made here: a
 * JPEG of at most 1024 px without the original's metadata (such as where it
 * was taken). Null when the user changes their mind.
 */
export async function pickChatPhoto(source: PhotoSource): Promise<PhotoResult> {
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return permission.canAskAgain ? null : { error: 'blocked' };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
    // The system photo picker needs no permission: the app only gets the photo the user taps.
    const result = source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return null;

    const context = ImageManipulator.manipulate(asset.uri);
    let image = await context.renderAsync();
    if (Math.max(image.width, image.height) > MAX_SIDE) {
      context.resize(image.width >= image.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
      image = await context.renderAsync();
    }
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
    return { photo: { uri: saved.uri, data: await new File(saved.uri).arrayBuffer() } };
  } catch (e) {
    console.warn('[photo] Could not prepare the photo:', e);
    return { error: 'failed' };
  }
}
