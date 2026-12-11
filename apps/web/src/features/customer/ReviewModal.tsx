import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { useCreateReviewMutation, type CustomerBookingListItemDto } from './api';
import { ModalShell } from './ModalShell';

export interface ReviewModalProps {
  booking: CustomerBookingListItemDto;
  onClose: () => void;
  onSubmitted: (bookingId: string, message: string) => void;
}

export function ReviewModal({ booking, onClose, onSubmitted }: ReviewModalProps) {
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const reviewMutation = useCreateReviewMutation();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await reviewMutation.mutateAsync({
        bookingId: booking.id,
        rating,
        comment,
      });
      onSubmitted(booking.id, `Thank you for reviewing booking ${booking.bookingCode}!`);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to submit review right now.');
      }
    }
  };

  return (
    <ModalShell
      title="Leave a Verified Review"
      subtitle={`Booking ${booking.bookingCode}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="block text-sm font-medium text-slate-700">Rating (1 to 5 stars)</span>
          <div className="mt-2 flex items-center gap-2" role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((star) => {
              const active = star <= rating;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`${star} star${star > 1 ? 's' : ''}`}
                  aria-pressed={rating === star}
                  className={`rounded-lg px-2.5 py-1.5 text-2xl transition ${
                    active ? 'text-amber-500' : 'text-slate-300 hover:text-amber-300'
                  }`}
                >
                  ★
                </button>
              );
            })}
            <span className="ml-2 text-sm font-semibold text-slate-700">{rating} / 5</span>
          </div>
        </div>

        <div>
          <label htmlFor="review-comment" className="block text-sm font-medium text-slate-700">
            Comment (optional)
          </label>
          <textarea
            id="review-comment"
            rows={4}
            maxLength={2000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share details about quality, punctuality, and communication..."
            className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {formError}
          </div>
        ) : null}

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={reviewMutation.isPending}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {reviewMutation.isPending ? 'Submitting...' : 'Submit Review'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
