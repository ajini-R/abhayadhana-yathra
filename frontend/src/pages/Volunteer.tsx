import { useEffect, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiForm, ApiError } from '../lib/api';
import type { Lang } from '../lib/types';
import { useTitle } from '../components/Seo';
import { PageHeader } from '../components/States';

/** Public page: apply to become a volunteer. The account stays "pending" until the admin approves it. */
export default function Volunteer() {
  const { t, i18n } = useTranslation();
  useTitle(t('volunteer.title'));
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [preview, setPreview] = useState('');

  // Show the chosen photo, and free the browser memory when it changes or the page closes.
  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => { URL.revokeObjectURL(url); };
  }, [photo]);

  // Check the file in the browser first (the server checks the real contents again).
  const choosePhoto = (file: File | undefined) => {
    setPhotoError('');
    if (!file) { setPhoto(null); return; }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setPhoto(null); setPhotoError(t('volunteer.errors.photoType')); return; }
    if (file.size > 5 * 1024 * 1024) { setPhoto(null); setPhotoError(t('volunteer.errors.photoSize')); return; }
    setPhoto(file);
  };

  // The same rules as the server, so mistakes show at once. The server still checks everything again.
  const schema = z.object({
    name: z.string().trim().min(2, t('volunteer.errors.name')).max(100),
    email: z.string().trim().email(t('volunteer.errors.email')).max(200),
    password: z.string().min(10, t('volunteer.errors.password')).max(200),
    phone: z.string().trim().min(7, t('volunteer.errors.phone')).max(30).regex(/^[+\d][\d\s-]*$/, t('volunteer.errors.phone')),
    city: z.string().trim().min(2, t('volunteer.errors.city')).max(80),
    skills: z.string().trim().max(500).optional(),
    availability: z.string().trim().max(300).optional(),
    motivation: z.string().trim().min(10, t('volunteer.errors.motivation')).max(1000),
    photoConsent: z.boolean(),
    website: z.string().optional(), // honeypot
  });
  type Form = z.infer<typeof schema>;
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { photoConsent: false } });
  const motivation = watch('motivation') ?? '';

  const send = handleSubmit(async (v) => {
    setServerError('');
    if (!photo) return void setPhotoError(t('volunteer.errors.photo'));
    // A form with a file is sent as FormData: every text field plus the photo.
    const form = new FormData();
    for (const [k, val] of Object.entries(v)) if (val !== undefined) form.append(k, String(val));
    form.append('language', i18n.language);
    form.append('photo', photo);
    try {
      await apiForm('/volunteer/register', i18n.language as Lang, form);
      setDone(true);
      window.scrollTo(0, 0);
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 413 || (status === 400 && e instanceof ApiError && e.fields?.photo)) {
        return void setPhotoError(t(status === 413 ? 'volunteer.errors.photoSize' : 'volunteer.errors.photoType'));
      }
      setServerError(status === 409 ? t('volunteer.errors.exists') : status === 429 ? t('volunteer.errors.tooMany') : t('volunteer.errors.generic'));
    }
  });
  // The photo is checked even when other fields have mistakes, so every problem shows at once.
  const onSubmit = (e: FormEvent) => {
    if (!photo) setPhotoError(t('volunteer.errors.photo'));
    void send(e);
  };

  const input = 'mt-1.5 w-full rounded-xl border-2 border-glass-deep bg-white px-4 py-3 focus:border-lagoon';
  const help = (k: string) => <p className="mt-1 text-sm text-muted">{t(k)}</p>;
  const err = (m?: string) => m && <p role="alert" className="mt-1 text-sm font-semibold text-hibiscus">{m}</p>;

  if (done) {
    return (
      <>
        <PageHeader title={t('volunteer.title')} />
        <div className="mx-auto max-w-xl px-5 py-16 text-center" role="status">
          <h2 className="text-3xl">{t('volunteer.thanksTitle')}</h2>
          <p className="mt-3 text-lg text-muted">{t('volunteer.thanksText')}</p>
        </div>
      </>
    );
  }

  const steps = t('volunteer.steps', { returnObjects: true }) as string[];
  return (
    <>
      <PageHeader title={t('volunteer.title')} sub={t('volunteer.sub')} />
      <div className="mx-auto max-w-2xl px-5 py-12">
        <section aria-labelledby="how-h" className="rounded-[2rem] bg-glass p-6">
          <h2 id="how-h" className="text-2xl">{t('volunteer.how')}</h2>
          <ol className="mt-3 list-decimal space-y-1 pl-6">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>

        <form onSubmit={onSubmit} noValidate className="mt-10 space-y-6">
          <div>
            <label htmlFor="v-name" className="font-semibold">{t('volunteer.name')}</label>
            <input id="v-name" autoComplete="name" className={input} aria-invalid={!!errors.name} {...register('name')} />
            {err(errors.name?.message)}
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label htmlFor="v-email" className="font-semibold">{t('volunteer.email')}</label>
              <input id="v-email" type="email" autoComplete="email" className={input} aria-invalid={!!errors.email} {...register('email')} />
              {help('volunteer.emailHelp')}{err(errors.email?.message)}
            </div>
            <div>
              <label htmlFor="v-password" className="font-semibold">{t('volunteer.password')}</label>
              <input id="v-password" type="password" autoComplete="new-password" className={input} aria-invalid={!!errors.password} {...register('password')} />
              {help('volunteer.passwordHelp')}{err(errors.password?.message)}
            </div>
            <div>
              <label htmlFor="v-phone" className="font-semibold">{t('volunteer.phone')}</label>
              <input id="v-phone" type="tel" autoComplete="tel" className={input} aria-invalid={!!errors.phone} {...register('phone')} />
              {help('volunteer.phoneHelp')}{err(errors.phone?.message)}
            </div>
            <div>
              <label htmlFor="v-city" className="font-semibold">{t('volunteer.city')}</label>
              <input id="v-city" autoComplete="address-level2" className={input} aria-invalid={!!errors.city} {...register('city')} />
              {err(errors.city?.message)}
            </div>
          </div>
          <div>
            <label htmlFor="v-skills" className="font-semibold">{t('volunteer.skills')}</label>
            <input id="v-skills" maxLength={500} className={input} {...register('skills')} />
            {help('volunteer.skillsHelp')}
          </div>
          <div>
            <label htmlFor="v-availability" className="font-semibold">{t('volunteer.availability')}</label>
            <input id="v-availability" maxLength={300} className={input} {...register('availability')} />
            {help('volunteer.availabilityHelp')}
          </div>
          <div>
            <label htmlFor="v-motivation" className="font-semibold">{t('volunteer.motivation')}</label>
            <textarea id="v-motivation" rows={5} maxLength={1000} className={input} aria-invalid={!!errors.motivation} {...register('motivation')} />
            <p className="mt-1 text-sm text-muted">{motivation.length} / 1000</p>
            {err(errors.motivation?.message)}
          </div>

          <div>
            <label htmlFor="v-photo" className="font-semibold">{t('volunteer.photo')}</label>
            <div className="mt-2 flex flex-wrap items-center gap-5">
              {preview
                ? <img src={preview} alt="" className="h-28 w-28 rounded-full object-cover ring-4 ring-glass-deep" />
                : <span aria-hidden="true" className="flex h-28 w-28 items-center justify-center rounded-full bg-glass text-4xl text-lagoon">?</span>}
              <input id="v-photo" type="file" accept="image/jpeg,image/png,image/webp" aria-invalid={!!photoError} aria-describedby="v-photo-help"
                onChange={(e) => choosePhoto(e.target.files?.[0])}
                className="max-w-full text-base file:mr-4 file:rounded-full file:border-0 file:bg-tea file:px-5 file:py-2.5 file:font-semibold file:text-white hover:file:bg-tea-soft" />
            </div>
            <p id="v-photo-help" className="mt-1 text-sm text-muted">{t('volunteer.photoHelp')}</p>
            {err(photoError)}
          </div>

          <div className="rounded-[2rem] bg-glass p-6">
            <label className="flex items-start gap-3 font-semibold">
              <input type="checkbox" className="mt-1.5 h-5 w-5 shrink-0 accent-tea" aria-describedby="v-consent-help" {...register('photoConsent')} />
              {t('volunteer.photoConsent')}
            </label>
            <p id="v-consent-help" className="ml-8 mt-1 text-sm text-muted">{t('volunteer.photoConsentHelp')}</p>
          </div>

          {/* Honeypot: invisible to people, tempting to bots. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>Website<input tabIndex={-1} autoComplete="off" {...register('website')} /></label>
          </div>

          <p className="text-sm text-muted">{t('volunteer.privacy')}</p>
          {serverError && <p role="alert" className="font-semibold text-hibiscus">{serverError}</p>}
          <button type="submit" disabled={isSubmitting} className="rounded-full bg-turmeric px-8 py-4 font-semibold text-ink transition-colors hover:bg-turmeric-deep disabled:opacity-60">
            {isSubmitting ? t('volunteer.sending') : t('volunteer.send')}
          </button>
        </form>

        <p className="mt-10 text-muted">
          {t('volunteer.haveAccount')}{' '}
          <Link to="/volunteer/login" className="font-semibold text-lagoon underline underline-offset-4">{t('volunteer.signIn')}</Link>
        </p>
      </div>
    </>
  );
}
