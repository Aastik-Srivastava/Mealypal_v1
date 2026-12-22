import type { FormEvent } from 'react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { createOrganization } from '@/services/orgService';
import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';

function CreateOrgPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const isLoading = useAuthStore((s) => s.isLoading);
  const initialized = useAuthStore((s) => s.initialized);
  const fetchMyOrgs = useOrgStore((state) => state.fetchMyOrgs);
  const setActiveOrg = useOrgStore((state) => state.setActiveOrg);
  const [name, setName] = useState('');
  const [orgType, setOrgType] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authError =
    initialized && !user ? 'You must be signed in to create an organization.' : null;

  if (initialized && profile && !profile.approved_to_create_org) {
    return <Navigate to="/onboarding" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (isLoading || !user) {
      return;
    }

    setIsSubmitting(true);

    try {
      const organization = await createOrganization(
        {
          name,
          orgType: orgType || undefined,
          description: description || undefined,
        },
        user.id,
      );

      await fetchMyOrgs(user.id);
      await setActiveOrg(organization.id);
      navigate('/onboarding', { replace: true, state: { step: 2 } });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Failed to create organization. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <svg
          className="h-8 w-8 animate-spin text-[#4CAF6A]"
          viewBox="0 0 24 24"
          fill="none"
          aria-label="Loading"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z"
          />
        </svg>
      </div>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-10 text-[#1A1A1A]">
      <section className="w-full max-w-xl rounded-lg border border-[#E8EDE8] bg-white p-8 shadow-xl">
        <div className="mb-8">
          <p className="text-sm font-medium text-[#3A7D52]">Organization setup</p>
          <h1 className="mt-2 text-3xl font-semibold">Create organization</h1>
          <p className="mt-2 text-sm text-[#555555]">
            Add your hostel, university, or institution to start managing meal plans.
          </p>
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <label className="block">
            <span className="text-sm font-medium text-[#1A1A1A]">Organization Name</span>
            <input
              className="mt-2 w-full rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5 text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              disabled={!user}
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-[#1A1A1A]">Organization Type</span>
            <input
              className="mt-2 w-full rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5 text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
              value={orgType}
              onChange={(event) => setOrgType(event.target.value)}
              placeholder="hostel, sports academy, university..."
              disabled={!user}
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-[#1A1A1A]">Description</span>
            <textarea
              className="mt-2 min-h-28 w-full resize-y rounded-md border border-[#E8EDE8] bg-white px-3 py-2.5 text-[#1A1A1A] outline-none transition focus:border-[#4CAF6A] focus:ring-2 focus:ring-[#4CAF6A]/25"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={!user}
            />
          </label>

          {authError || error ? (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {authError ?? error}
            </div>
          ) : null}

          <button
            type="submit"
            className="w-full rounded-md bg-[#4CAF6A] px-4 py-2.5 font-semibold text-[#1A1A1A] transition hover:bg-[#5BBF6E] disabled:cursor-not-allowed disabled:opacity-70"
            disabled={isSubmitting || !user}
          >
            {isSubmitting ? 'Creating organization...' : 'Create Organization'}
          </button>
        </form>
      </section>
    </main>
  );
}

export default CreateOrgPage;
