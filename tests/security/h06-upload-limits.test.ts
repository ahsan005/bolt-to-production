/**
 * H-06: uploads were unvalidated and file metadata was taken on trust.
 *
 * Fixed behaviour: the bucket refuses oversized and disallowed types, the
 * recorded size comes from storage rather than the request, a row pointing at
 * no object is refused, and the stored path must sit inside the row's own
 * company folder.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { uniq } from '../helpers/stack';
import {
  createClientUser,
  createCompany,
  objectPath,
  uploadObject,
  type Actor,
  type Company,
} from '../helpers/actors';

const MB = 1024 * 1024;

describe('H-06 upload limits and metadata', () => {
  let companyA: Company;
  let companyB: Company;
  let clientA: Actor;

  beforeAll(async () => {
    companyA = await createCompany(uniq('Acme'));
    companyB = await createCompany(uniq('Beta'));
    clientA = await createClientUser(companyA.id);
  });

  it('refuses a file over the size cap', async () => {
    const body = new Blob([new Uint8Array(11 * MB)], { type: 'application/pdf' });
    const { error } = await clientA.client.storage
      .from('portal-files')
      .upload(objectPath(companyA.id, 'briefs'), body, { contentType: 'application/pdf' });
    expect(error, 'an 11 MB upload was accepted').not.toBeNull();
  });

  it('refuses a disallowed content type', async () => {
    const body = new Blob(['<script>alert(1)</script>'], { type: 'text/html' });
    const { error } = await clientA.client.storage
      .from('portal-files')
      .upload(objectPath(companyA.id, 'briefs', '.html'), body, { contentType: 'text/html' });
    expect(error, 'an HTML upload was accepted').not.toBeNull();
  });

  it('records the real size, not the one the client claims', async () => {
    const path = objectPath(companyA.id, 'briefs');
    await uploadObject(clientA.client, path, 4096);

    const { data, error } = await clientA.client
      .from('files')
      .insert({
        company_id: companyA.id,
        name: 'brief.pdf',
        storage_path: path,
        size_bytes: 1,
      })
      .select('size_bytes')
      .single();

    expect(error).toBeNull();
    expect(Number(data?.size_bytes), 'the claimed size was stored').toBe(4096);
  });

  it('refuses a row pointing at no stored object', async () => {
    const { error } = await clientA.client.from('files').insert({
      company_id: companyA.id,
      name: 'ghost.pdf',
      storage_path: objectPath(companyA.id, 'briefs'),
      size_bytes: 999,
    });
    expect(error, 'an orphan file row was accepted').not.toBeNull();
  });

  it('refuses a row whose path sits outside its own company folder', async () => {
    const foreign = objectPath(companyB.id, 'deliverables');
    const { error } = await clientA.client.from('files').insert({
      company_id: companyA.id,
      name: 'probe.pdf',
      storage_path: foreign,
    });
    expect(error, 'a cross-company storage path was accepted').not.toBeNull();
  });

  it('still accepts a normal brief', async () => {
    const path = objectPath(companyA.id, 'briefs');
    await uploadObject(clientA.client, path, 2048);
    const { error } = await clientA.client.from('files').insert({
      company_id: companyA.id,
      name: 'normal-brief.pdf',
      storage_path: path,
    });
    expect(error, 'the limits broke the legitimate path').toBeNull();
  });
});
