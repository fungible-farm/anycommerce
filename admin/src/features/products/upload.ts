import { api, ApiError, body, type Schemas } from '@/api/client';

/** Adds an image. Where the API sits behind a request limit (AWS Lambda), the file goes straight to storage. */
export async function upload(product: string, file: File): Promise<Schemas['Media']> {
  const path = { id: product };
  const alt = '';
  const ticket = await body(api.POST('/admin/api/v1/products/{id}/media/uploads', { params: { path }, body: { content_type: file.type, byte_size: file.size } }));
  if (!ticket) {
    return body(
      api.POST('/admin/api/v1/products/{id}/media', {
        params: { path },
        body: { file: file as unknown as string, alt }, // OpenAPI has no type for a file
        bodySerializer: (b) => {
          const form = new FormData();
          form.set('alt', b.alt ?? '');
          form.set('file', file);
          return form;
        },
      }),
    );
  }
  const put = await fetch(ticket.url, { method: 'PUT', body: file, headers: { 'content-type': file.type } }); // no staff token: another host
  if (!put.ok) throw new ApiError(put.status, 'storage', `Storage answered ${put.status}.`);
  return body(
    api.POST('/admin/api/v1/products/{id}/media/uploads/{upload_id}', { params: { path: { ...path, upload_id: ticket.upload_id } }, body: { content_type: file.type, alt } }),
  );
}
