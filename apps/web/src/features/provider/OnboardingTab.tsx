import type { ProviderProfileUpdateInput } from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { apiFetch } from '../../api/client';
import { StatusBadge } from '../../components/States';
import { describeError, formatUtcTimestamp, providerKeys, useProviderDashboard } from './api';
import type {
  ConnectOnboardResponse,
  KycSessionResponse,
  ProviderProfileDto,
} from './types';
import {
  FeedbackNotice,
  Field,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  SectionCard,
  TabStateView,
  type Feedback,
} from './ui';

interface CityPreset {
  label: string;
  cityLabel: string;
  lat: number;
  lng: number;
}

const CITY_PRESETS: CityPreset[] = [
  { label: 'NYC', cityLabel: 'New York, NY', lat: 40.7128, lng: -74.006 },
  { label: 'Austin', cityLabel: 'Austin, TX', lat: 30.2672, lng: -97.7431 },
  { label: 'LA', cityLabel: 'Los Angeles, CA', lat: 34.0522, lng: -118.2437 },
  { label: 'Chicago', cityLabel: 'Chicago, IL', lat: 41.8781, lng: -87.6298 },
  { label: 'SF', cityLabel: 'San Francisco, CA', lat: 37.7749, lng: -122.4194 },
];

interface ProfileFormState {
  bio: string;
  cityLabel: string;
  lat: string;
  lng: string;
  serviceRadiusKm: string;
  fullRefundHours: string;
  partialRefundHours: string;
  partialRefundBps: string;
}

function formFromProfile(profile: ProviderProfileDto): ProfileFormState {
  return {
    bio: profile.bio ?? '',
    cityLabel: profile.cityLabel ?? '',
    lat: profile.lat === null ? '' : String(profile.lat),
    lng: profile.lng === null ? '' : String(profile.lng),
    serviceRadiusKm: String(profile.serviceRadiusKm),
    fullRefundHours: String(profile.cancellationPolicy.fullRefundHours),
    partialRefundHours: String(profile.cancellationPolicy.partialRefundHours),
    partialRefundBps: String(profile.cancellationPolicy.partialRefundBps),
  };
}

function OnboardingContent({ profile }: { profile: ProviderProfileDto }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ProfileFormState>(() => formFromProfile(profile));
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const refreshDashboard = () => {
    void queryClient.invalidateQueries({ queryKey: providerKeys.dashboard });
  };

  const saveProfile = useMutation({
    mutationFn: (input: ProviderProfileUpdateInput) =>
      apiFetch<{ profile: ProviderProfileDto }>('/api/v1/providers/profile', {
        method: 'PUT',
        body: input,
      }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Profile and cancellation policy saved.' });
      refreshDashboard();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const startStripeIdentity = useMutation({
    mutationFn: () =>
      apiFetch<KycSessionResponse>('/api/v1/providers/kyc/stripe-session', { method: 'POST' }),
    onSuccess: (session) => {
      setFeedback({ kind: 'success', text: 'Identity verification started. Opening Stripe…' });
      refreshDashboard();
      window.location.assign(session.url);
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const uploadManualId = useMutation({
    mutationFn: (file: File) => {
      const data = new FormData();
      data.append('file', file);
      return apiFetch<{ kycStatus: 'pending_review'; kycDocS3Key: string }>(
        '/api/v1/providers/kyc/manual-upload',
        { method: 'POST', formData: data },
      );
    },
    onSuccess: () => {
      setFeedback({
        kind: 'success',
        text: 'Government ID uploaded. Your documents are now in manual review.',
      });
      refreshDashboard();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const startConnect = useMutation({
    mutationFn: () =>
      apiFetch<ConnectOnboardResponse>('/api/v1/providers/connect/onboard', {
        method: 'POST',
        body: {},
      }),
    onSuccess: (session) => {
      setFeedback({ kind: 'success', text: 'Opening Stripe Connect payout setup…' });
      refreshDashboard();
      window.location.assign(session.onboardingUrl);
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const update = (patch: Partial<ProfileFormState>) => {
    setForm((current) => ({ ...current, ...patch }));
  };

  const applyPreset = (preset: CityPreset) => {
    update({
      cityLabel: preset.cityLabel,
      lat: String(preset.lat),
      lng: String(preset.lng),
    });
  };

  const submitProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const lat = form.lat.trim() === '' ? undefined : Number(form.lat);
    const lng = form.lng.trim() === '' ? undefined : Number(form.lng);
    if (lat !== undefined && lng !== undefined && (!Number.isFinite(lat) || !Number.isFinite(lng))) {
      setFeedback({ kind: 'error', text: 'Latitude and longitude must be valid numbers.' });
      return;
    }

    const input: ProviderProfileUpdateInput = {
      bio: form.bio.trim(),
      cityLabel: form.cityLabel.trim(),
      serviceRadiusKm: Number(form.serviceRadiusKm),
      cancellationPolicy: {
        fullRefundHours: Number(form.fullRefundHours),
        partialRefundHours: Number(form.partialRefundHours),
        partialRefundBps: Number(form.partialRefundBps),
      },
      ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
    };
    saveProfile.mutate(input);
  };

  const isApproved = profile.kycStatus === 'approved';

  return (
    <div className="space-y-6">
      <FeedbackNotice feedback={feedback} />

      <SectionCard
        title="Identity verification (KYC)"
        description="Verify your identity before your services become visible to customers."
        actions={<StatusBadge status={profile.kycStatus} />}
      >
        <div className="space-y-4">
          {profile.kycStatus === 'rejected' ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              <p className="font-semibold">Verification rejected</p>
              <p className="mt-1">
                {profile.kycRejectionReason ??
                  'No reason was provided. Please resubmit your identity documents.'}
              </p>
            </div>
          ) : null}
          {!isApproved ? (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Your listings are not visible yet</p>
              <p className="mt-1">
                Services are hidden from discovery until your identity verification is approved.
                Current status: <StatusBadge status={profile.kycStatus} />.
              </p>
            </div>
          ) : (
            <p className="text-sm text-emerald-700">
              Identity approved on {formatUtcTimestamp(profile.kycReviewedAt)}.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Start Stripe Identity</h3>
              <p className="mt-1 text-xs text-slate-600">
                Fastest option. We open a secure Stripe verification session in a new step.
              </p>
              <button
                type="button"
                className={`${primaryButtonClass} mt-4`}
                disabled={startStripeIdentity.isPending}
                onClick={() => startStripeIdentity.mutate()}
              >
                {startStripeIdentity.isPending ? 'Starting…' : 'Start Stripe Identity'}
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Upload Government ID (Manual Review)</h3>
              <p className="mt-1 text-xs text-slate-600">
                JPEG, PNG, WebP or PDF. Our team reviews manually, usually within one business day.
              </p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="mt-4 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700"
                disabled={uploadManualId.isPending}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) uploadManualId.mutate(file);
                  event.target.value = '';
                }}
              />
              {uploadManualId.isPending ? (
                <p className="mt-2 text-xs text-slate-500">Uploading document…</p>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Stripe Connect payout setup</h3>
            <p className="mt-1 text-xs text-slate-600">
              Connect a payout account so completed jobs can be transferred to you.
              {profile.stripeAccountId ? ` Connected account: ${profile.stripeAccountId}` : ''}
            </p>
            <button
              type="button"
              className={`${secondaryButtonClass} mt-4`}
              disabled={startConnect.isPending}
              onClick={() => startConnect.mutate()}
            >
              {startConnect.isPending ? 'Opening setup…' : 'Stripe Connect Payout Setup'}
            </button>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Provider profile & cancellation policy"
        description="Set your service area and the refund policy applied when you cancel a booking."
      >
        <form onSubmit={submitProfile} className="space-y-5">
          <Field label="Bio" hint="Tell customers about your experience (max 2000 characters).">
            <textarea
              className={`${inputClass} min-h-24`}
              value={form.bio}
              maxLength={2000}
              onChange={(event) => update({ bio: event.target.value })}
            />
          </Field>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Quick city presets</p>
            <div className="flex flex-wrap gap-2">
              {CITY_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-400 hover:text-indigo-700"
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="City label">
              <input
                className={inputClass}
                value={form.cityLabel}
                maxLength={120}
                onChange={(event) => update({ cityLabel: event.target.value })}
                placeholder="e.g. Austin, TX"
              />
            </Field>
            <Field label="Service radius (km)">
              <input
                type="number"
                className={inputClass}
                min={1}
                max={500}
                value={form.serviceRadiusKm}
                onChange={(event) => update({ serviceRadiusKm: event.target.value })}
              />
            </Field>
            <Field label="Latitude">
              <input
                type="number"
                step="any"
                className={inputClass}
                value={form.lat}
                onChange={(event) => update({ lat: event.target.value })}
                placeholder="30.2672"
              />
            </Field>
            <Field label="Longitude">
              <input
                type="number"
                step="any"
                className={inputClass}
                value={form.lng}
                onChange={(event) => update({ lng: event.target.value })}
                placeholder="-97.7431"
              />
            </Field>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Cancellation policy</h3>
            <p className="mt-1 text-xs text-slate-600">
              Applied when you cancel. Provider cancellations always issue a 100% refund and add a
              cancellation strike.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <Field label="Full refund if cancelled ≥ hours before">
                <input
                  type="number"
                  className={inputClass}
                  min={0}
                  max={720}
                  value={form.fullRefundHours}
                  onChange={(event) => update({ fullRefundHours: event.target.value })}
                />
              </Field>
              <Field label="Partial refund threshold (hours)">
                <input
                  type="number"
                  className={inputClass}
                  min={0}
                  max={720}
                  value={form.partialRefundHours}
                  onChange={(event) => update({ partialRefundHours: event.target.value })}
                />
              </Field>
              <Field label="Partial refund (bps)" hint="5000 bps = 50% of the booking price.">
                <input
                  type="number"
                  className={inputClass}
                  min={0}
                  max={10000}
                  value={form.partialRefundBps}
                  onChange={(event) => update({ partialRefundBps: event.target.value })}
                />
              </Field>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" className={primaryButtonClass} disabled={saveProfile.isPending}>
              {saveProfile.isPending ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}

export function OnboardingTab() {
  const dashboardQuery = useProviderDashboard();
  const profile = dashboardQuery.data?.profile;

  return (
    <TabStateView
      isLoading={dashboardQuery.isPending}
      isError={dashboardQuery.isError}
      errorMessage={describeError(dashboardQuery.error)}
      onRetry={() => void dashboardQuery.refetch()}
      isEmpty={!profile}
      emptyTitle="No provider profile found"
      emptyDescription="Your provider profile could not be loaded. Please try again or contact support."
      skeletonVariant="detail"
      skeletonRows={2}
    >
      {profile ? <OnboardingContent profile={profile} /> : null}
    </TabStateView>
  );
}
