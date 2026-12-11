import type { ProviderProfileUpdateInput } from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { apiFetch } from '../../api/client';
import { EscrowShieldSvg } from '../../components/BrandSvg';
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
    <div className="space-y-5">
      <FeedbackNotice feedback={feedback} />

      <div className="flex flex-col gap-4 rounded-2xl border border-trust-line bg-trust-soft p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <EscrowShieldSvg className="h-11 w-11 shrink-0" />
          <div>
            <p className="hl-eyebrow text-trust">Escrow-protected workspace</p>
            <h2 className="mt-1 font-serif text-xl leading-tight text-ink">
              Verify once. Get paid with confidence.
            </h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-secondary">
              HandyLink holds customer payments in escrow and releases them only after a job is
              confirmed. Completing KYC and connecting payouts unlocks that flow for your listings.
            </p>
          </div>
        </div>
        <StatusBadge status={profile.kycStatus} />
      </div>

      <SectionCard
        title="Identity verification (KYC)"
        description="Verify your identity before your services become visible to customers."
        actions={<StatusBadge status={profile.kycStatus} />}
      >
        <div className="space-y-4">
          {profile.kycStatus === 'rejected' ? (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft p-4 text-[13px] leading-relaxed text-danger"
            >
              <p className="font-bold">Verification rejected</p>
              <p className="mt-1">
                {profile.kycRejectionReason ??
                  'No reason was provided. Please resubmit your identity documents.'}
              </p>
            </div>
          ) : null}
          {!isApproved ? (
            <div
              role="status"
              className="rounded-xl border border-amber-line bg-amber-soft p-4 text-[13px] leading-relaxed text-ink-secondary"
            >
              <p className="font-bold text-amber-warm">Your listings are not visible yet</p>
              <p className="mt-1">
                Services are hidden from discovery until your identity verification is approved.
                Current status: <StatusBadge status={profile.kycStatus} />.
              </p>
            </div>
          ) : (
            <p className="text-[13px] font-medium text-trust">
              Identity approved on {formatUtcTimestamp(profile.kycReviewedAt)}.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-line bg-surface p-4 transition hover:border-line-strong">
              <p className="hl-eyebrow text-copper">Option 01 · Fastest</p>
              <h3 className="mt-1.5 text-sm font-semibold text-ink">Start Stripe Identity</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                We open a secure Stripe verification session in a new step. Usually the quickest
                route to approval.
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

            <div className="rounded-xl border border-line bg-surface p-4 transition hover:border-line-strong">
              <p className="hl-eyebrow text-copper">Option 02 · Manual review</p>
              <h3 className="mt-1.5 text-sm font-semibold text-ink">Upload Government ID</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                JPEG, PNG, WebP or PDF. Our team reviews manually, usually within one business day.
              </p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="mt-4 block w-full text-xs text-ink-secondary file:mr-3 file:rounded-lg file:border file:border-line file:bg-linen file:px-3 file:py-2 file:text-[13px] file:font-semibold file:text-ink hover:file:bg-linen-deep"
                disabled={uploadManualId.isPending}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) uploadManualId.mutate(file);
                  event.target.value = '';
                }}
              />
              {uploadManualId.isPending ? (
                <p className="mt-2 text-xs text-ink-muted">Uploading document…</p>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-copper-line bg-copper-soft p-4">
            <p className="hl-eyebrow text-copper">Payouts</p>
            <h3 className="mt-1.5 text-sm font-semibold text-ink">Stripe Connect setup</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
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

      <form onSubmit={submitProfile} className="grid gap-5 lg:grid-cols-2">
        <SectionCard
          title="Provider profile"
          description="Tell customers who you are and where you work."
        >
          <div className="space-y-4">
            <Field label="Bio" hint="Tell customers about your experience (max 2000 characters).">
              <textarea
                className={`${inputClass} min-h-24`}
                value={form.bio}
                maxLength={2000}
                onChange={(event) => update({ bio: event.target.value })}
              />
            </Field>

            <div>
              <p className="hl-eyebrow mb-2 text-ink-muted">Quick city presets</p>
              <div className="flex flex-wrap gap-2">
                {CITY_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary transition hover:border-copper-line hover:text-copper"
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
                  className={`${inputClass} hl-num`}
                  min={1}
                  max={500}
                  value={form.serviceRadiusKm}
                  onChange={(event) => update({ serviceRadiusKm: event.target.value })}
                />
              </Field>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Location & cancellation policy"
          description="Set your coordinates and the refund policy applied when you cancel."
          actions={
            <button type="submit" className={primaryButtonClass} disabled={saveProfile.isPending}>
              {saveProfile.isPending ? 'Saving…' : 'Save profile'}
            </button>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Latitude">
                <input
                  type="number"
                  step="any"
                  className={`${inputClass} hl-num`}
                  value={form.lat}
                  onChange={(event) => update({ lat: event.target.value })}
                  placeholder="30.2672"
                />
              </Field>
              <Field label="Longitude">
                <input
                  type="number"
                  step="any"
                  className={`${inputClass} hl-num`}
                  value={form.lng}
                  onChange={(event) => update({ lng: event.target.value })}
                  placeholder="-97.7431"
                />
              </Field>
            </div>

            <div className="rounded-xl border border-line bg-linen/50 p-4">
              <p className="hl-eyebrow text-copper">Cancellation policy</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Applied when you cancel. Provider cancellations always issue a 100% refund and add a
                cancellation strike.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <Field label="Full refund if cancelled ≥ hours before">
                  <input
                    type="number"
                    className={`${inputClass} hl-num`}
                    min={0}
                    max={720}
                    value={form.fullRefundHours}
                    onChange={(event) => update({ fullRefundHours: event.target.value })}
                  />
                </Field>
                <Field label="Partial refund threshold (hours)">
                  <input
                    type="number"
                    className={`${inputClass} hl-num`}
                    min={0}
                    max={720}
                    value={form.partialRefundHours}
                    onChange={(event) => update({ partialRefundHours: event.target.value })}
                  />
                </Field>
                <Field label="Partial refund (bps)" hint="5000 bps = 50% of the booking price.">
                  <input
                    type="number"
                    className={`${inputClass} hl-num`}
                    min={0}
                    max={10000}
                    value={form.partialRefundBps}
                    onChange={(event) => update({ partialRefundBps: event.target.value })}
                  />
                </Field>
              </div>
            </div>
          </div>
        </SectionCard>
      </form>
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
