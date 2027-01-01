import { currentUser } from "@/lib/server/session";
import { MAX_IMAGE_BYTES, storeImage } from "@/lib/server/images";

// Image uploads from the signed-in owner's recipe form. The compute caps a request body at
// 6 MB, so the form shrinks large photos in the browser before sending them.

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized", message: "Sign in first." }, { status: 401 });
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return Response.json({ error: "invalid_form", message: "Send the image as multipart form field 'file'." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "missing_file", message: "No image was sent." }, { status: 400 });
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return Response.json({ error: "too_large", message: "Images must be under 8 MB." }, { status: 413 });
  }
  try {
    const key = await storeImage(String(user.id), new Uint8Array(await file.arrayBuffer()));
    return Response.json({ key }, { status: 201 });
  } catch (err) {
    return Response.json(
      { error: "invalid_image", message: err instanceof Error ? err.message : "That file isn't a supported image." },
      { status: 400 },
    );
  }
}
