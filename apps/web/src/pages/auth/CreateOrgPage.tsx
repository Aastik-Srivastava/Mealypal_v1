import type { FormEvent } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { createOrganization } from '@/services/orgService';
import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';

function CreateOrgPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const fetchMyOrgs = useOrgStore((state) => state.fetchMyOrgs);
  const setActiveOrg = useOrgStore((state) => state.setActiveOrg);
  const [name, setName] = useState('');
  const [orgType, setOrgType] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!user) {
      setError('You must be signed in to create an organization.');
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
      navigate('/admin/meal-types', { replace: true });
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

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10 text-white">
      <section className="w-full max-w-xl rounded-lg border border-slate-700 bg-slate-800 p-8 shadow-xl">
        <div className="mb-8">
          <p className="text-sm font-medium text-green-400">Organization setup</p>
          <h1 className="mt-2 text-3xl font-semibold">Create organization</h1>
          <p className="mt-2 text-sm text-slate-400">
            Add your hostel, university, or institution to start managing meal plans.
          </p>
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <label className="block">
            <span className="text-sm font-medium text-slate-200">Organization Name</span>
            <input
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-200">Organization Type</span>
            <input
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
              value={orgType}
              onChange={(event) => setOrgType(event.target.value)}
              placeholder="hostel, sports academy, university..."
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-200">Description</span>
            <textarea
              className="mt-2 min-h-28 w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none transition focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>

          {error ? (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            className="w-full rounded-md bg-green-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-green-400 disabled:cursor-not-allowed disabled:opacity-70"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Creating organization...' : 'Create Organization'}
          </button>
        </form>
      </section>
    </main>
  );
}

export default CreateOrgPage;
