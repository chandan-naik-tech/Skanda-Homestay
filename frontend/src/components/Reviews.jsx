import { useEffect, useMemo, useState } from 'react';
import { LuCheck, LuQuote, LuSend, LuStar } from 'react-icons/lu';
import { useSite } from '../content/SiteContext.jsx';
import { filled } from '../lib/merge.js';
import { initials } from '../lib/format.js';
import { Reveal, SectionHead, Spinner } from './ui.jsx';
import { ReviewQrBox } from './ReviewQr.jsx';

const STAR_LABELS = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };

/** Injects or updates Schema.org LodgingBusiness aggregateRating & review JSON-LD when genuine reviews exist. */
function useReviewsSchema(reviews, brandName) {
  useEffect(() => {
    const id = 'reviews-jsonld';
    const existing = document.getElementById(id);
    if (!reviews.length) {
      existing?.remove();
      return;
    }
    const rated = reviews.filter((r) => Number(r.rating) >= 1 && Number(r.rating) <= 5);
    const avg = rated.length ? (rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length).toFixed(1) : null;
    const payload = {
      '@context': 'https://schema.org',
      '@type': 'LodgingBusiness',
      name: brandName || 'Skanda Homestay',
      url: 'https://homestay-in-kumta.vercel.app/',
      ...(avg ? {
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: avg,
          reviewCount: rated.length,
          bestRating: '5',
          worstRating: '1',
        },
      } : {}),
      review: reviews.slice(0, 20).map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.name },
        reviewBody: r.text,
        ...(r.created_at ? { datePublished: String(r.created_at).slice(0, 10) } : {}),
        ...(r.rating ? {
          reviewRating: {
            '@type': 'Rating',
            ratingValue: String(r.rating),
            bestRating: '5',
            worstRating: '1',
          },
        } : {}),
      })),
    };
    const el = existing || document.createElement('script');
    el.id = id;
    el.type = 'application/ld+json';
    el.textContent = JSON.stringify(payload);
    if (!existing) document.head.appendChild(el);
  }, [reviews, brandName]);
}

/** One genuine guest review. Pass { name, text, rating?, stay? }. */
export function ReviewCard({ name, text, rating, stay }) {
  return (
    <li className="review">
      <LuQuote className="review__quote" aria-hidden="true" />
      {rating ? (
        <p className="review__stars" role="img" aria-label={`${rating} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((n) => <LuStar key={n} className={n <= rating ? 'is-on' : ''} aria-hidden="true" />)}
        </p>
      ) : null}
      <blockquote>{text}</blockquote>
      <footer>
        <span className="review__avatar" aria-hidden="true">{initials(name)}</span>
        <span>
          <strong>{name}</strong>
          {filled(stay) ? <small>{stay}</small> : null}
        </span>
      </footer>
    </li>
  );
}

export default function Reviews() {
  const { content, reviews, addReview } = useSite();
  const [rating, setRating] = useState(5);
  const [hover, setHover] = useState(0);
  const [name, setName] = useState('');
  const [stay, setStay] = useState('');
  const [text, setText] = useState('');
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | sent | error
  const [serverError, setServerError] = useState('');

  useReviewsSchema(reviews, content.brand?.name);

  const summary = useMemo(() => {
    const rated = reviews.filter((r) => Number(r.rating) >= 1 && Number(r.rating) <= 5);
    if (!rated.length) return null;
    const avg = (rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length).toFixed(1);
    return { avg, count: reviews.length };
  }, [reviews]);

  async function submitReview(e) {
    e.preventDefault();
    if (status === 'sending') return;
    const nextErr = {};
    if (name.trim().length < 2) nextErr.name = 'Please enter your name.';
    if (rating < 1 || rating > 5) nextErr.rating = 'Please select a star rating from 1 to 5.';
    if (text.trim().length < 5) nextErr.text = 'Please write at least a short sentence about your stay.';
    setErrors(nextErr);
    if (Object.keys(nextErr).length) return;

    setStatus('sending');
    setServerError('');
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), rating, stay: stay.trim(), text: text.trim(), website }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        if (data.errors) setErrors(data.errors);
        setServerError(data.message || 'Could not submit your review right now.');
        setStatus('error');
        return;
      }
      if (data.review) addReview(data.review);
      setName('');
      setStay('');
      setText('');
      setRating(5);
      setStatus('sent');
    } catch {
      setServerError('Network error while submitting your review. Please try again.');
      setStatus('error');
    }
  }

  const shownStars = hover || rating;

  return (
    <section id="reviews" className="section" aria-labelledby="reviews-title">
      <div className="wrap">
        <SectionHead
          id="reviews-title"
          title="Guest Reviews & Ratings"
          lede={summary ? `Rated ${summary.avg} out of 5 stars from ${summary.count} guest review${summary.count === 1 ? '' : 's'}.` : 'Share your experience at Skanda Homestay in Kumta.'}
        />

        {reviews.length ? (
          <Reveal as="ul" className="reviews">
            {reviews.map((r, i) => <ReviewCard key={r.id || `${r.name}-${i}`} {...r} />)}
          </Reveal>
        ) : (
          <Reveal className="reviews-empty">
            <LuQuote aria-hidden="true" />
            <p>No guest reviews yet. Stayed with us? Be the first guest to rate and share your feedback below.</p>
          </Reveal>
        )}

        <Reveal className="review-form-wrap" delay={80}>
          <div className="card review-form-card">
            <div className="review-form-card__head">
              <div>
                <h3>Leave a Review</h3>
                <p>Your feedback helps families and travellers discover {content.brand?.name || 'Skanda Homestay'}.</p>
              </div>
              <ReviewQrBox size={64} title="Scan to review" />
            </div>

            {status === 'sent' ? (
              <div className="review-sent" role="status">
                <LuCheck aria-hidden="true" />
                <div>
                  <strong>Thank you for your review!</strong>
                  <p>Your feedback and rating are now live on this page.</p>
                </div>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setStatus('idle')}>Write another</button>
              </div>
            ) : (
              <form onSubmit={submitReview} noValidate aria-label="Submit a guest review">
                <div className="field">
                  <label id="rev-rating-label">Your rating <span className="req" aria-hidden="true">*</span></label>
                  <div className="star-picker" role="radiogroup" aria-labelledby="rev-rating-label">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={rating === n}
                        aria-label={`${n} star${n === 1 ? '' : 's'} - ${STAR_LABELS[n]}`}
                        className={`star-btn ${n <= shownStars ? 'is-on' : ''}`}
                        onMouseEnter={() => setHover(n)}
                        onMouseLeave={() => setHover(0)}
                        onClick={() => { setRating(n); setErrors((e) => ({ ...e, rating: undefined })); }}
                      >
                        <LuStar aria-hidden="true" />
                      </button>
                    ))}
                    <span className="star-picker__label">{rating} / 5 &ndash; {STAR_LABELS[rating]}</span>
                  </div>
                  {errors.rating ? <p className="field__error" role="alert">{errors.rating}</p> : null}
                </div>

                <div className="grid2">
                  <div className={`field ${errors.name ? 'field--error' : ''}`}>
                    <label htmlFor="rev-name">Your name <span className="req" aria-hidden="true">*</span></label>
                    <input
                      id="rev-name"
                      type="text"
                      maxLength={80}
                      value={name}
                      onChange={(e) => { setName(e.target.value); if (errors.name) setErrors((c) => ({ ...c, name: undefined })); }}
                      placeholder="e.g. Rajesh Kulkarni"
                    />
                    {errors.name ? <p className="field__error" role="alert">{errors.name}</p> : null}
                  </div>
                  <div className="field">
                    <label htmlFor="rev-stay">Stay month / year <span className="opt">(optional)</span></label>
                    <input
                      id="rev-stay"
                      type="text"
                      maxLength={60}
                      value={stay}
                      onChange={(e) => setStay(e.target.value)}
                      placeholder="e.g. December 2026"
                    />
                  </div>
                </div>

                <div className={`field ${errors.text ? 'field--error' : ''}`}>
                  <label htmlFor="rev-text">Your feedback <span className="req" aria-hidden="true">*</span></label>
                  <textarea
                    id="rev-text"
                    rows={3}
                    maxLength={1000}
                    value={text}
                    onChange={(e) => { setText(e.target.value); if (errors.text) setErrors((c) => ({ ...c, text: undefined })); }}
                    placeholder="How were the rooms, cleanliness, location, and hospitality?"
                  />
                  {errors.text ? <p className="field__error" role="alert">{errors.text}</p> : null}
                </div>

                <div className="hp" aria-hidden="true">
                  <label htmlFor="rev-website">Leave empty</label>
                  <input id="rev-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>

                {serverError ? <p className="field__error" role="alert" style={{ marginBottom: 12 }}>{serverError}</p> : null}

                <button type="submit" className="btn btn--primary" disabled={status === 'sending'}>
                  {status === 'sending' ? <><Spinner label="Submitting" />Submitting review...</> : <><LuSend aria-hidden="true" />Submit Review</>}
                </button>
              </form>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
