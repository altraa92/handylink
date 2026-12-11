import {
  formatMinorUsd,
  MAX_ACTIVE_SERVICES_BY_PLAN,
  SERVICE_CATEGORIES,
  type CreateServiceInput,
  type ServiceCategory,
  type UpdateServiceInput,
} from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { apiFetch } from '../../api/client';
import { CategoryIcon, CategoryIllustration, IconCheck } from '../../components/BrandSvg';
import { describeError, formatUtcTimestamp, providerKeys, useProviderDashboard, useProviderServices } from './api';
import type { ProviderServiceDto, ServicePhotoResponse } from './types';
import {
  CapMeter,
  ConfirmDialog,
  FeedbackNotice,
  Field,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  SectionCard,
  selectClass,
  TabStateView,
  dangerButtonClass,
  type Feedback,
} from './ui';

interface ServiceFormState {
  category: ServiceCategory;
  title: string;
  description: string;
  priceDollars: string;
  durationMinutes: string;
  isActive: boolean;
}

const EMPTY_FORM: ServiceFormState = {
  category: 'cleaning',
  title: '',
  description: '',
  priceDollars: '',
  durationMinutes: '60',
  isActive: true,
};

function formFromService(service: ProviderServiceDto): ServiceFormState {
  return {
    category: service.category,
    title: service.title,
    description: service.description ?? '',
    priceDollars: String(service.priceMinor / 100),
    durationMinutes: String(service.durationMinutes),
    isActive: service.isActive,
  };
}

function dollarsToMinor(value: string): number | null {
  const dollars = Number(value);
  if (!Number.isFinite(dollars) || dollars <= 0) return null;
  const minor = Math.round(dollars * 100);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function ServicesTab() {
  const queryClient = useQueryClient();
  const servicesQuery = useProviderServices();
  const dashboardQuery = useProviderDashboard();
  const services = servicesQuery.data?.services ?? [];
  const activeCount = services.filter((service) => service.isActive).length;
  const plan = dashboardQuery.data?.profile.planTier ?? 'free';
  const maxActiveServices = MAX_ACTIVE_SERVICES_BY_PLAN[plan];
  const capPercent = Math.min(100, Math.round((activeCount / maxActiveServices) * 100));

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProviderServiceDto | null>(null);
  const [form, setForm] = useState<ServiceFormState>(EMPTY_FORM);
  const [pendingDelete, setPendingDelete] = useState<ProviderServiceDto | null>(null);
  const [photoTarget, setPhotoTarget] = useState<string | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: providerKeys.services });
    void queryClient.invalidateQueries({ queryKey: providerKeys.dashboard });
  };

  const createService = useMutation({
    mutationFn: (input: CreateServiceInput) =>
      apiFetch<{ service: ProviderServiceDto }>('/api/v1/provider/services', {
        method: 'POST',
        body: input,
      }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Service created.' });
      setIsFormOpen(false);
      setForm(EMPTY_FORM);
      refresh();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const updateService = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateServiceInput }) =>
      apiFetch<{ service: ProviderServiceDto }>(`/api/v1/provider/services/${id}`, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Service updated.' });
      setIsFormOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      refresh();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const deleteService = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ deleted: boolean }>(`/api/v1/provider/services/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Service removed.' });
      setPendingDelete(null);
      refresh();
    },
    onError: (error) => {
      setFeedback({ kind: 'error', text: describeError(error) });
      setPendingDelete(null);
    },
  });

  const uploadPhoto = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => {
      const data = new FormData();
      data.append('file', file);
      return apiFetch<ServicePhotoResponse>(`/api/v1/provider/services/${id}/photos`, {
        method: 'POST',
        formData: data,
      });
    },
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Photo uploaded.' });
      setPhotoTarget(null);
      refresh();
    },
    onError: (error) => {
      setFeedback({ kind: 'error', text: describeError(error) });
      setPhotoTarget(null);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setIsFormOpen(true);
  };

  const openEdit = (service: ProviderServiceDto) => {
    setEditing(service);
    setForm(formFromService(service));
    setIsFormOpen(true);
  };

  const submitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const priceMinor = dollarsToMinor(form.priceDollars);
    const durationMinutes = Number(form.durationMinutes);
    if (priceMinor === null) {
      setFeedback({ kind: 'error', text: 'Enter a price greater than $0.00.' });
      return;
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 720) {
      setFeedback({ kind: 'error', text: 'Duration must be between 15 and 720 minutes.' });
      return;
    }

    const payload = {
      category: form.category,
      title: form.title.trim(),
      description: form.description.trim(),
      priceMinor,
      durationMinutes,
      isActive: form.isActive,
    };

    if (editing) {
      updateService.mutate({ id: editing.id, input: payload as UpdateServiceInput });
    } else {
      createService.mutate(payload as CreateServiceInput);
    }
  };

  const updateForm = (patch: Partial<ServiceFormState>) =>
    setForm((current) => ({ ...current, ...patch }));

  return (
    <div className="space-y-5">
      <FeedbackNotice feedback={feedback} />

      <SectionCard
        title="Active listing cap"
        description={`Your ${plan === 'pro' ? 'Pro' : 'Free'} plan allows ${maxActiveServices} active listings.`}
        actions={
          <button type="button" className={primaryButtonClass} onClick={openCreate}>
            New service
          </button>
        }
      >
        <CapMeter count={activeCount} max={maxActiveServices} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-ink-muted">
            Active services (MAX_ACTIVE_SERVICES_BY_PLAN: Free 3 / Pro 25)
          </p>
          <span className={`hl-num text-xs font-semibold ${capPercent >= 100 ? 'text-copper' : 'text-pine'}`}>
            {capPercent}% utilized
          </span>
        </div>
        {activeCount >= maxActiveServices ? (
          <p className="mt-2 rounded-lg border border-copper-line bg-copper-soft px-3 py-2 text-xs font-medium text-copper">
            You have reached your active listing cap. Deactivate a service or upgrade to Pro to add
            more.
          </p>
        ) : null}
      </SectionCard>

      <TabStateView
        isLoading={servicesQuery.isPending}
        isError={servicesQuery.isError}
        errorMessage={describeError(servicesQuery.error)}
        onRetry={() => void servicesQuery.refetch()}
        isEmpty={services.length === 0}
        emptyTitle="No services yet"
        emptyDescription="Create your first service listing so customers can find and book you."
        emptyActionLabel="New service"
        onEmptyAction={openCreate}
        skeletonVariant="card"
        skeletonRows={3}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          {services.map((service) => (
            <article key={service.id} className="hl-card overflow-hidden transition hover:shadow-lift">
              <div className="relative h-28 w-full overflow-hidden border-b border-line bg-linen">
                {service.photos.length > 0 ? (
                  <img
                    src={service.photos[0]}
                    alt={`${service.title} photo`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <CategoryIllustration category={service.category} />
                )}
                <span
                  className={`absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ring-inset ${
                    service.isActive
                      ? 'bg-trust-soft text-trust ring-trust-line'
                      : 'bg-linen text-ink-secondary ring-line'
                  }`}
                >
                  {service.isActive ? <IconCheck className="h-3 w-3" /> : null}
                  {service.isActive ? 'Active' : 'Paused'}
                </span>
              </div>

              <div className="p-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-linen text-copper">
                    <CategoryIcon category={service.category} className="h-4 w-4" />
                  </span>
                  <p className="hl-eyebrow text-copper">{service.category}</p>
                </div>
                <h3 className="mt-2 text-[15px] font-semibold text-ink">{service.title}</h3>
                <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-secondary">
                  {service.description || 'No description provided.'}
                </p>

                <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-3">
                  <div>
                    <dt className="hl-eyebrow text-ink-muted">Price</dt>
                    <dd className="hl-num mt-0.5 text-base font-semibold text-ink">
                      {formatMinorUsd(service.priceMinor)}
                    </dd>
                  </div>
                  <div>
                    <dt className="hl-eyebrow text-ink-muted">Duration</dt>
                    <dd className="hl-num mt-0.5 text-base font-semibold text-ink">
                      {service.durationMinutes}
                      <span className="ml-1 text-xs font-medium text-ink-muted">min</span>
                    </dd>
                  </div>
                </dl>

                {service.photos.length > 1 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {service.photos.map((photo) => (
                      <img
                        key={photo}
                        src={photo}
                        alt={`${service.title} photo`}
                        className="h-12 w-12 rounded-lg border border-line object-cover"
                      />
                    ))}
                  </div>
                ) : null}

                <div className="mt-4 border-t border-line pt-3">
                  <label className="flex flex-col gap-1.5 text-[11px] font-semibold text-ink-secondary">
                    Add photo (JPEG / PNG / WebP, max 5MB)
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="block w-full text-xs text-ink-secondary file:mr-3 file:rounded-lg file:border file:border-line file:bg-linen file:px-3 file:py-2 file:text-[13px] file:font-semibold file:text-ink hover:file:bg-linen-deep"
                      disabled={uploadPhoto.isPending && photoTarget === service.id}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) {
                          setPhotoTarget(service.id);
                          uploadPhoto.mutate({ id: service.id, file });
                        }
                        event.target.value = '';
                      }}
                    />
                  </label>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button type="button" className={secondaryButtonClass} onClick={() => openEdit(service)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={dangerButtonClass}
                    onClick={() => setPendingDelete(service)}
                  >
                    Delete
                  </button>
                  <span className="ml-auto text-[11px] text-ink-muted">
                    Updated {formatUtcTimestamp(service.updatedAt)}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </TabStateView>

      {isFormOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-pine/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Edit service' : 'Create service'}
        >
          <form onSubmit={submitForm} className="hl-card w-full max-w-xl p-6 shadow-lift">
            <div className="mb-5 flex items-center gap-2.5">
              <span aria-hidden="true" className="h-5 w-[3px] rounded-full bg-copper" />
              <h2 className="font-serif text-xl font-semibold text-ink">
                {editing ? 'Edit service' : 'Create a service'}
              </h2>
            </div>
            <p className="mt-1 text-[13px] text-ink-secondary">
              All prices are stored server-side as integer minor units.
            </p>

            <div className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Category">
                  <select
                    className={selectClass}
                    value={form.category}
                    onChange={(event) =>
                      updateForm({ category: event.target.value as ServiceCategory })
                    }
                  >
                    {SERVICE_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category.charAt(0).toUpperCase() + category.slice(1)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Title">
                  <input
                    className={inputClass}
                    value={form.title}
                    minLength={3}
                    maxLength={120}
                    required
                    onChange={(event) => updateForm({ title: event.target.value })}
                  />
                </Field>
              </div>

              <Field label="Description" hint="At least 10 characters.">
                <textarea
                  className={`${inputClass} min-h-24`}
                  value={form.description}
                  minLength={10}
                  maxLength={5000}
                  required
                  onChange={(event) => updateForm({ description: event.target.value })}
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Price (USD)" hint="Converted to integer priceMinor on save.">
                  <input
                    type="number"
                    className={`${inputClass} hl-num`}
                    min="0.01"
                    step="0.01"
                    required
                    value={form.priceDollars}
                    onChange={(event) => updateForm({ priceDollars: event.target.value })}
                  />
                </Field>
                <Field label="Duration (minutes)">
                  <input
                    type="number"
                    className={`${inputClass} hl-num`}
                    min={15}
                    max={720}
                    required
                    value={form.durationMinutes}
                    onChange={(event) => updateForm({ durationMinutes: event.target.value })}
                  />
                </Field>
              </div>

              <label className="flex items-center gap-2 text-[13px] font-medium text-ink-secondary">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-line accent-pine"
                  checked={form.isActive}
                  onChange={(event) => updateForm({ isActive: event.target.checked })}
                />
                Active listing (counts toward your plan cap)
              </label>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => {
                  setIsFormOpen(false);
                  setEditing(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={primaryButtonClass}
                disabled={createService.isPending || updateService.isPending}
              >
                {createService.isPending || updateService.isPending
                  ? 'Saving…'
                  : editing
                    ? 'Save changes'
                    : 'Create service'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {pendingDelete ? (
        <ConfirmDialog
          title="Delete this service?"
          message={
            <>
              <p>“{pendingDelete.title}” will be permanently removed from your listings.</p>
              <p className="mt-2">
                If it has no bookings it is deleted outright; otherwise it is paused instead.
              </p>
            </>
          }
          confirmLabel="Delete service"
          destructive
          busy={deleteService.isPending}
          onConfirm={() => deleteService.mutate(pendingDelete.id)}
          onCancel={() => setPendingDelete(null)}
        />
      ) : null}
    </div>
  );
}
