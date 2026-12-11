import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { IconStar } from '../../components/BrandSvg';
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
      eyebrow="Verified feedback"
      title="Leave a Verified Review"
      subtitle={`Booking ${booking.bookingCode}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="block text-xs font-bold text-ink-secondary">Rating (1 to 5 stars)</span>
          <div className="mt-2 flex items-center gap-1.5" role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((star) => {
              const active = star <= rating;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`${star} star${star > 1 ? 's' : ''}`}
                  aria-pressed={rating === star}
                  className={`rounded-xl border p-2 transition ${
                    active
                      ? 'border-amber-line bg-amber-soft text-gold'
                      : 'border-line bg-surface text-ink-faint hover:border-amber-line hover:text-gold'
                  }`}
                >
                  <IconStar className="h-5 w-5" filled={active} />
                </button>
              );
            })}
            <span className="hl-num ml-2 rounded-lg bg-linen px-2.5 py-1 text-xs font-bold text-ink">
              {rating} / 5
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="review-comment" className="mb-1.5 block text-xs font-bold text-ink-secondary">
            Comment (optional)
          </label>
          <textarea
            id="review-comment"
            rows={4}
            maxLength={2000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share details about quality, punctuality, and communication..."
            className="hl-input"
          />
        </div>

        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {formError}
          </div>
        ) : null}

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <button type="button" onClick={onClose} className="hl-btn-secondary">
            Cancel
          </button>
          <button
            type="submit"
            disabled={reviewMutation.isPending}
            className="hl-btn-primary"
          >
            {reviewMutation.isPending ? 'Submitting...' : 'Submit Review'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
