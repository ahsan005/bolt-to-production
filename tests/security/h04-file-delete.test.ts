/**
 * H-04: clients could delete the agency's files.
 *
 * The delete policy allowed any client to remove any file row for their
 * company, including agency deliverables and invoice PDFs. Fixed behaviour:
 * a client may delete only what they uploaded; staff may delete anything.
 *
 * Objects are uploaded for real rather than faked, because the H-06 trigger
 * reads the true size from storage and refuses a row with no object behind it.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { admin, uniq } from '../helpers/stack';
import {
  createClientUser,
  createCompany,
  createStaff,
  objectPath,
  uploadObject,
  type Actor,
  type Company,
} from '../helpers/actors';

describe('H-04 file deletion scope', () => {
  let company: Company;
  let clientA: Actor;
  let clientA2: Actor;
  let staff: Actor;

  beforeAll(async () => {
    company = await createCompany(uniq('Acme'));
    [clientA, clientA2, staff] = await Promise.all([
      createClientUser(company.id),
      createClientUser(company.id),
      createStaff(),
    ]);
  });

  /** A deliverable the agency uploaded: no client owns it. */
  async function agencyFile() {
    const path = objectPath(company.id, 'deliverables');
    await uploadObject(staff.client, path, 2048);
    const { data, error } = await staff.client
      .from('files')
      .insert({ company_id: company.id, name: 'deliverable.pdf', storage_path: path })
      .select('id')
      .single();
    if (error) throw new Error(`agencyFile: ${error.message}`);
    return data.id as string;
  }

  /** A brief uploaded by a given client. */
  async function clientBrief(actor: Actor) {
    const path = objectPath(company.id, 'briefs');
    await uploadObject(actor.client, path, 512);
    const { data, error } = await actor.client
      .from('files')
      .insert({ company_id: company.id, name: 'brief.pdf', storage_path: path })
      .select('id, uploaded_by')
      .single();
    if (error) throw new Error(`clientBrief: ${error.message}`);
    return data;
  }

  it('a client cannot delete a file the agency uploaded', async () => {
    const fileId = await agencyFile();

    const { data } = await clientA.client.from('files').delete().eq('id', fileId).select();
    expect(data ?? [], 'a client deleted an agency file').toHaveLength(0);

    const { data: still } = await admin.from('files').select('id').eq('id', fileId);
    expect(still ?? [], 'the agency file is gone').toHaveLength(1);
  });

  it('a client can delete their own upload, and owns it on insert', async () => {
    const mine = await clientBrief(clientA);
    expect(mine.uploaded_by, 'uploaded_by was not set from the session').toBe(clientA.userId);

    const { data: removed } = await clientA.client
      .from('files')
      .delete()
      .eq('id', mine.id)
      .select();
    expect(removed ?? []).toHaveLength(1);
  });

  it('a client cannot delete a colleague’s upload in the same company', async () => {
    const theirs = await clientBrief(clientA2);
    const { data } = await clientA.client.from('files').delete().eq('id', theirs.id).select();
    expect(data ?? [], 'a client deleted a colleague’s file').toHaveLength(0);
  });

  it('a client cannot attribute an upload to someone else', async () => {
    const path = objectPath(company.id, 'briefs');
    await uploadObject(clientA.client, path, 512);
    const { error } = await clientA.client.from('files').insert({
      company_id: company.id,
      name: 'forged.pdf',
      storage_path: path,
      uploaded_by: clientA2.userId,
    });
    expect(error, 'a client forged uploaded_by').not.toBeNull();
  });

  it('a client cannot delete another company’s stored object', async () => {
    const other = await createCompany(uniq('Beta'));
    const path = objectPath(other.id, 'deliverables');
    await uploadObject(staff.client, path, 256);

    const { error } = await clientA.client.storage.from('portal-files').remove([path]);
    const { data: listed } = await admin.storage
      .from('portal-files')
      .list(`${other.id}/deliverables`);
    expect(
      (listed ?? []).some((o) => path.endsWith(o.name)),
      'another company’s object was removed'
    ).toBe(true);
    void error;
  });

  it('staff can delete anything', async () => {
    const fileId = await agencyFile();
    const { data } = await staff.client.from('files').delete().eq('id', fileId).select();
    expect(data ?? []).toHaveLength(1);
  });
});
