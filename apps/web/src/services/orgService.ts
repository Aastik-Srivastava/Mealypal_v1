
import { ensureUserProfile } from '@/services/authService';
import { logAction } from '@/services/auditService';
import { supabase } from '@/services/supabase';
import type { Tables } from '@/types/database';

type Organization = Tables<'organizations'>;
type OrgMember = Tables<'org_members'>;
type UserProfile = Tables<'user_profiles'>;
type OrganizationMembershipRow = {
  role: 'admin' | 'member';
  organizations: Organization;
};
const db = supabase as unknown as { from: (table: string) => any };

type CreateOrganizationData = {
  name: string;
  orgType?: string;
  description?: string;
};

const randomFourDigits = () => Math.floor(1000 + Math.random() * 9000).toString();

const randomAlphaNumeric = (length: number) =>
  Array.from({ length }, () => Math.random().toString(36).charAt(2))
    .join('')
    .toUpperCase();

const getOrgCodePrefix = (orgName: string) => {
  const firstWord = orgName.trim().split(/\s+/)[0] ?? 'ORG';
  return firstWord.replace(/[^a-z0-9]/gi, '').toUpperCase() || 'ORG';
};

export async function generateUniqueOrgCode(orgName: string): Promise<string> {
  const prefix = getOrgCodePrefix(orgName);
  const orgCodeExists = async (code: string): Promise<boolean> => {
    const { data, error } = await supabase
      .from('organizations')
      .select('id')
      .eq('org_code', code)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to check organization code: ${error.message}`);
    }

    return Boolean(data);
  };

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const orgCode = `${prefix}${randomFourDigits()}`;

    if (!(await orgCodeExists(orgCode))) {
      return orgCode;
    }
  }

  let fallbackCode = randomAlphaNumeric(8);

  while (await orgCodeExists(fallbackCode)) {
    fallbackCode = randomAlphaNumeric(8);
  }

  return fallbackCode;
}

export async function createOrganization(
  data: CreateOrganizationData,
  userId: string,
): Promise<Organization> {
  await ensureUserProfile(userId);

  const orgCode = await generateUniqueOrgCode(data.name);

  const { data: newOrg, error: orgError } = await supabase
    .from('organizations')
    .insert({
      name: data.name,
      org_code: orgCode,
      org_type: data.orgType ?? null,
      description: data.description ?? null,
      created_by: userId,
    })
    .select()
    .single();

  if (orgError) {
    throw new Error(orgError.message);
  }

  const { error: memberError } = await supabase.from('org_members').insert({
    organization_id: newOrg.id,
    user_id: userId,
    role: 'admin',
  });

  if (memberError) {
    throw new Error(memberError.message);
  }

  await logAction({
    orgId: newOrg.id,
    action: 'org.create',
    actorUserId: userId,
  });

  return newOrg;
}

export async function joinOrganization(
  orgCode: string,
  userId: string,
): Promise<Organization> {
  await ensureUserProfile(userId);

  const normalizedOrgCode = orgCode.toUpperCase().trim();
  const { data: organization, error: orgError } = await db
    .from('organizations')
    .select('*')
    .eq('org_code', normalizedOrgCode)
    .maybeSingle();

  if (orgError) {
    throw new Error(`Failed to find organization: ${orgError.message}`);
  }

  if (!organization) {
    throw new Error('Invalid join code. Please check and try again.');
  }

  const { data: existingMembership, error: membershipCheckError } = await db
    .from('org_members')
    .select('id')
    .eq('organization_id', organization.id)
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle();

  if (membershipCheckError) {
    throw new Error(`Failed to check membership: ${membershipCheckError.message}`);
  }

  if (existingMembership) {
    throw new Error('You are already a member of this organization.');
  }

  const { error: joinError } = await db.from('org_members').insert({
    organization_id: organization.id,
    user_id: userId,
    role: 'member',
  });

  if (joinError) {
    throw new Error(`Failed to join organization: ${joinError.message}`);
  }

  return organization;
}

export async function getMyOrganizations(
  userId: string,
): Promise<Array<Organization & { role: 'admin' | 'member' }>> {
  const { data, error } = await db
    .from('org_members')
    .select('role, organizations(*)')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (error) {
    throw new Error(`Failed to load organizations: ${error.message}`);
  }

  return ((data ?? []) as OrganizationMembershipRow[]).map((row) => ({
    ...(row.organizations as Organization),
    role: row.role,
  }));
}

export async function getOrgMembers(
  orgId: string,
): Promise<Array<{ member: OrgMember; profile: UserProfile | null }>> {
  const { data: memberRows, error: memberError } = await db
    .from('org_members')
    .select('*')
    .eq('organization_id', orgId)
    .eq('is_active', true);

  if (memberError) {
    throw new Error(`Failed to load organization members: ${memberError.message}`);
  }

  const members = (memberRows ?? []) as OrgMember[];
  const userIds = Array.from(new Set(members.map((member) => member.user_id).filter(Boolean)));

  if (userIds.length === 0) {
    return members.map((member) => ({ member, profile: null }));
  }

  const { data: profileRows, error: profileError } = await db
    .from('user_profiles')
    .select('*')
    .in('id', userIds);

  if (profileError) {
    throw new Error(`Failed to load member profiles: ${profileError.message}`);
  }

  const profilesById = new Map(
    ((profileRows ?? []) as UserProfile[]).map((profile) => [profile.id, profile]),
  );

  return members.map((member) => ({
    member,
    profile: profilesById.get(member.user_id) ?? null,
  }));
}

export async function removeMember(
  userId: string,
  orgId: string,
  actorUserId: string,
): Promise<void> {
  const { error } = await db
    .from('org_members')
    .update({ is_active: false })
    .eq('user_id', userId)
    .eq('organization_id', orgId);

  if (error) {
    throw new Error(`Failed to remove member: ${error.message}`);
  }

  await logAction({
    orgId,
    action: 'member.remove',
    actorUserId,
    metadata: {
      removedUserId: userId,
    },
  });
}
