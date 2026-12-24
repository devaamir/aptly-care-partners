// Picking pictures, and shrinking them to the server's size limit before upload.
// Same rules as the web dashboard (aptly-clinic/src/utils/image.ts):
//  - files at or under MAX_IMAGE_MB are uploaded untouched
//  - bigger photos are resized to 1600px on the long side and saved as JPEG,
//    stepping quality down (and then the size) until they fit
//  - bigger logos are first tried as PNG at 1024px (keeps transparency),
//    then fall back to the photo rules
import { Alert } from 'react-native';
import { askImageSource } from '../components/ImageSourcePicker';
import ImageResizer from '@bam.tech/react-native-image-resizer';
import { launchCamera, launchImageLibrary, type Asset, type ImageLibraryOptions } from 'react-native-image-picker';
import type { UploadFile } from '../services/api';

/** The server refuses uploads over this size (multer limit in aptly-server) */
export const MAX_IMAGE_MB = 2;
const LIMIT = MAX_IMAGE_MB * 1024 * 1024;
/** The server resizes to 1600px on the long side anyway, so shrinking to that size loses nothing */
const LONG_SIDE = 1600;
/** The server keeps logos at 1024px on the long side */
const LOGO_LONG_SIDE = 1024;
/** Shortest time a "Compressing photo…" state stays up, so it doesn't just flash */
const MIN_LOADER_MS = 800;

/** A picked picture: what's uploaded, plus what's needed to decide on compressing */
export interface PickedImage extends UploadFile {
  /** Bytes; unknown on some devices */
  size?: number;
  width?: number;
  height?: number;
}

export type Prepared = { file: UploadFile; error?: undefined } | { file?: undefined; error: string };

const mbText = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, Math.max(0, ms)));
const baseName = (name: string) => name.replace(/\.\w+$/, '');
const upload = ({ uri, name, type }: UploadFile): UploadFile => ({ uri, name, type });

/** True when the file needs shrinking before upload (so the caller can show "Compressing…") */
export const needsCompression = (f: PickedImage) => f.size == null || f.size > LIMIT;

// Originals only: no resizing or re-encoding in the picker, so small files stay untouched.
// 'compatible' gives JPEG instead of HEIC on iPhones (the server can't read HEIC).
const OPTIONS: ImageLibraryOptions = {
  mediaType: 'photo',
  includeBase64: false,
  assetRepresentationMode: 'compatible',
};

const toPicked = (a: Asset): PickedImage | null =>
  a.uri
    ? {
        uri: a.uri,
        name: a.fileName ?? `photo-${Date.now()}.jpg`,
        type: a.type ?? 'image/jpeg',
        size: a.fileSize,
        width: a.width,
        height: a.height,
      }
    : null;

/** Lets the person pick from the gallery or take a photo. null when cancelled. */
export const pickImage = (opts: { camera?: boolean; selectionLimit?: number } = {}) =>
  new Promise<PickedImage[] | null>(resolve => {
    const run = async (fromCamera: boolean) => {
      try {
        const res = fromCamera
          ? await launchCamera({ ...OPTIONS, saveToPhotos: false })
          : await launchImageLibrary({ ...OPTIONS, selectionLimit: opts.selectionLimit ?? 1 });
        if (res.didCancel) return resolve(null);
        if (res.errorCode) {
          Alert.alert('Could not open photos', res.errorMessage ?? res.errorCode);
          return resolve(null);
        }
        const files = (res.assets ?? []).map(toPicked).filter(Boolean) as PickedImage[];
        resolve(files.length ? files : null);
      } catch {
        resolve(null);
      }
    };
    if (opts.camera === false) return run(false);
    askImageSource(opts.selectionLimit && opts.selectionLimit > 1 ? 'Add photos' : 'Add photo').then(source =>
      source ? run(source === 'camera') : resolve(null),
    );
  });

const longSide = (f: PickedImage) => Math.max(f.width ?? 0, f.height ?? 0) || LONG_SIDE;

const compress = async (f: PickedImage): Promise<Prepared> => {
  try {
    let side = Math.min(LONG_SIDE, longSide(f));
    // Very detailed photos may still be too big at 1600px; then go smaller
    for (let pass = 0; pass < 3; pass++) {
      for (const quality of [85, 75, 60]) {
        const out = await ImageResizer.createResizedImage(f.uri, side, side, 'JPEG', quality, 0, null, false, {
          mode: 'contain',
          onlyScaleDown: true,
        });
        if (out.size <= LIMIT) return { file: { uri: out.uri, name: `${baseName(f.name)}.jpg`, type: 'image/jpeg' } };
      }
      side = Math.round(side * 0.7);
    }
  } catch {
    // e.g. a format the phone can't open
  }
  return {
    error: f.size
      ? `This image is ${mbText(f.size)} MB and couldn't be made smaller. Please choose another picture.`
      : "This image couldn't be made smaller. Please choose another picture.",
  };
};

/**
 * Makes a picture fit the server's size limit. Files under the limit come back untouched.
 * Returns the file to upload, or a readable error.
 */
export const prepareImage = async (f: PickedImage): Promise<Prepared> => {
  if (!f.type.startsWith('image/')) return { error: 'Please choose an image file (JPG or PNG).' };
  if (!needsCompression(f)) return { file: upload(f) };
  // Shrinking is quick; hold the result a moment so people see what happened
  const [result] = await Promise.all([compress(f), wait(MIN_LOADER_MS)]);
  return result;
};

/** prepareImage for logos: PNG at 1024px first so transparency is kept, then the photo rules */
export const prepareLogo = async (f: PickedImage): Promise<Prepared> => {
  if (f.type === 'image/svg+xml' || !needsCompression(f)) return { file: upload(f) };
  const started = Date.now();
  try {
    const side = Math.min(LOGO_LONG_SIDE, longSide(f));
    const out = await ImageResizer.createResizedImage(f.uri, side, side, 'PNG', 100, 0, null, false, {
      mode: 'contain',
      onlyScaleDown: true,
    });
    if (out.size <= LIMIT) {
      await wait(MIN_LOADER_MS - (Date.now() - started));
      return { file: { uri: out.uri, name: `${baseName(f.name)}.png`, type: 'image/png' } };
    }
  } catch {
    // fall back below
  }
  return prepareImage(f);
};
