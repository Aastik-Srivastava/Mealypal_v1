import type { FormEvent } from 'react';
import { useState } from 'react';

import { joinOrganization } from '@/services/orgService';
import useAuthStore from '@/stores/authStore';
import { useOrgStore } from '@/stores/orgStore';

type JoinOrgFormProps = {
  onSuccess?: () => void;
};

function JoinOrgForm({ onSuccess }: JoinOrgFormProps) {
  const user = useAuthStore((state) => state.user);
  const fetchMyOrgs = useOrgStore((state) => state.fetchMyOrgs);
  const [joinCode, setJoinCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!user) {
      setError('You must be signed in to join an organization.');
      return;
    }

    setIsSubmitting(true);

    try {
      const organization = await joinOrganization(joinCode, user.id);
      await fetchMyOrgs(user.id);
      setJoinCode('');
      setSuccessMessage(`Joined ${organization.name}.`);
      onSuccess?.();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Failed to join organization. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      className="rounded-lg border border-slate-700 bg-slate-800 p-5 text-white shadow-lg"
      onSubmit={handleSubmit}
    >
      <label className="block">
        <span className="text-sm font-medium text-slate-200">Enter Join Code</span>
        <input
          className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 uppercase text-white outline-none transition placeholder:text-slate-500 focus:border-green-500 focus:ring-2 focus:ring-green-500/20"
          value={joinCode}
          onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
          placeholder="COLLEGE2025"
          required
        />
      </label>

      {error ? (
        <div className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      ) : null}

      {successMessage ? (
        <div className="mt-4 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-200">
          {successMessage}
        </div>
      ) : null}

      <button
        type="submit"
        className="mt-5 w-full rounded-md bg-green-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-green-400 disabled:cursor-not-allowed disabled:opacity-70"
        disabled={isSubmitting}
      >
        {isSubmitting ? 'Joining...' : 'Join Organization'}
      </button>
    </form>
  );
}

export default JoinOrgForm;
