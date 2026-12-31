// The phone's own id for a picture, carried beside the File on its way through
// the sorter. It is how "Free up my phone" later names the right photo.

const refs = new WeakMap<File, string>();

export function fromPhone(file: File, ref: string | undefined): File {
  if (ref) refs.set(file, ref);
  return file;
}
export const phoneRefOf = (file: File): string | null => refs.get(file) ?? null;
