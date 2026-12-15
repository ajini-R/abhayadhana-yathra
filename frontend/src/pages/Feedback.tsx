import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../lib/api';
import type { Lang, Paged, Project } from '../lib/types';
import { useApi } from '../lib/useApi';
import { useTitle } from '../components/Seo';
import { PageHeader } from '../components/States';

const TYPES = ['testimonial', 'suggestion', 'complaint'] as const;
const AUTHORS = ['visitor', 'beneficiary', 'volunteer', 'donor'] as const;

export default function Feedback() {
  const { t, i18n } = useTranslation();
  useTitle(t('feedback.title'));
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState('');

  // Validation messages are translated, so the schema is built inside the component.
  const schema = z
    .object({
      type: z.enum(TYPES),
      message: z.string().trim().min(10, t('feedback.errors.short')).max(2000, t('feedback.errors.long')),
      name: z.string().trim().max(100).optional(),
      email: z.string().trim().max(200).optional().refine((v) => !v || z.string().email().safeParse(v).success, t('feedback.errors.email')),
      phone: z.string().trim().max(30).optional(),
      wantsReply: z.boolean(),
      publicationConsent: z.boolean(),
      displayName: z.string().trim().max(60).optional(),
      displayRelationship: z.string().trim().max(80).optional(),
      relationshipConsent: z.boolean(),
      authorType: z.enum(AUTHORS),
      projectId: z.string().optional(), // the chosen <option> value ("" = not about a project)
      website: z.string().optional(), // honeypot
    })
    .superRefine((v, ctx) => {
      if (v.wantsReply && !v.email) ctx.addIssue({ code: 'custom', path: ['email'], message: t('feedback.errors.replyEmail') });
      if (v.type === 'testimonial' && v.publicationConsent && !v.displayName) ctx.addIssue({ code: 'custom', path: ['displayName'], message: t('feedback.errors.displayName') });
      // People the charity helped are never shown under their real name (the server checks this too).
      if (v.type === 'testimonial' && v.publicationConsent && v.authorType === 'beneficiary' && v.displayName && v.name
        && v.displayName.trim().toLowerCase() === v.name.trim().toLowerCase()) {
        ctx.addIssue({ code: 'custom', path: ['displayName'], message: t('feedback.errors.realName') });
      }
    });
  type Form = z.infer<typeof schema>;

  const { register, handleSubmit, watch, reset, setValue, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { type: 'testimonial', wantsReply: false, publicationConsent: false, relationshipConsent: false, authorType: 'visitor', projectId: '' },
  });
  // Published projects for the "Which project?" list. A link like /feedback?project=street-dogs pre-selects one.
  const projects = useApi<Paged<Project>>('/projects?limit=50');
  const [params] = useSearchParams();
  const wantedSlug = params.get('project');
  useEffect(() => {
    const match = projects.data?.data.find((p) => p.slug === wantedSlug);
    if (match) setValue('projectId', String(match.id));
  }, [projects.data, wantedSlug, setValue]);
  const authorType = watch('authorType');
  const type = watch('type');
  const consent = watch('publicationConsent');
  const message = watch('message') ?? '';

  const onSubmit = handleSubmit(async (v) => {
    setServerError('');
    try {
      const body = { ...v, projectId: v.projectId ? Number(v.projectId) : null, language: i18n.language };
      await api('/feedback', i18n.language as Lang, { method: 'POST', body: JSON.stringify(body) });
      setDone(true);
      reset();
    } catch (e) {
      setServerError(e instanceof ApiError && e.status === 429 ? t('feedback.errors.tooMany') : t('feedback.errors.generic'));
    }
  });

  const input = 'mt-1.5 w-full rounded-xl border-2 border-glass-deep bg-white px-4 py-3 focus:border-lagoon';
  const err = (m?: string) => m && <p role="alert" className="mt-1 text-sm font-semibold text-hibiscus">{m}</p>;

  if (done) {
    return (
      <>
        <PageHeader title={t('feedback.title')} />
        <div className="mx-auto max-w-xl px-5 py-16 text-center" role="status">
          <h2 className="text-3xl">{t('feedback.thanksTitle')}</h2>
          <p className="mt-3 text-lg text-muted">{t('feedback.thanksText')}</p>
          <button onClick={() => setDone(false)} className="mt-8 rounded-full bg-tea px-7 py-3.5 font-semibold text-white hover:bg-tea-soft">{t('feedback.another')}</button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('feedback.title')} sub={t('feedback.sub')} />
      <form onSubmit={onSubmit} noValidate className="mx-auto max-w-2xl space-y-7 px-5 py-12">
        <fieldset>
          <legend className="font-semibold">{t('feedback.type')}</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {TYPES.map((k) => (
              <label key={k} className={`cursor-pointer rounded-full px-5 py-2.5 font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-lagoon ${type === k ? 'bg-tea text-white' : 'bg-glass text-tea hover:bg-glass-deep'}`}>
                <input type="radio" value={k} className="sr-only" {...register('type')} />
                {t(`feedback.types.${k}`)}
              </label>
            ))}
          </div>
          <p className="mt-3 text-muted">{t(`feedback.typeHelp.${type}`)}</p>
        </fieldset>

        <fieldset>
          <legend className="font-semibold">{t('feedback.who')}</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {AUTHORS.map((k) => (
              <label key={k} className={`cursor-pointer rounded-full px-5 py-2.5 font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-lagoon ${authorType === k ? 'bg-tea text-white' : 'bg-glass text-tea hover:bg-glass-deep'}`}>
                <input type="radio" value={k} className="sr-only" {...register('authorType')} />
                {t(`feedback.authors.${k}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {projects.data && projects.data.data.length > 0 && (
          <div>
            <label htmlFor="fb-project" className="font-semibold">{t('feedback.project')}</label>
            <select id="fb-project" className={input} {...register('projectId')}>
              <option value="">{t('feedback.noProject')}</option>
              {projects.data.data.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="message" className="font-semibold">{t('feedback.message')}</label>
          <textarea id="message" rows={6} maxLength={2000} className={input} aria-invalid={!!errors.message} {...register('message')} />
          <p className="mt-1 text-sm text-muted">{message.length} / 2000</p>
          {err(errors.message?.message)}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div><label htmlFor="name" className="font-semibold">{t('feedback.name')}</label><input id="name" autoComplete="name" className={input} {...register('name')} /></div>
          <div><label htmlFor="phone" className="font-semibold">{t('feedback.phone')}</label><input id="phone" type="tel" autoComplete="tel" className={input} {...register('phone')} /></div>
          <div className="sm:col-span-2">
            <label htmlFor="email" className="font-semibold">{t('feedback.email')}</label>
            <input id="email" type="email" autoComplete="email" className={input} aria-invalid={!!errors.email} {...register('email')} />
            {err(errors.email?.message)}
          </div>
        </div>

        <label className="flex items-start gap-3"><input type="checkbox" className="mt-1.5 h-5 w-5 accent-tea" {...register('wantsReply')} />{t('feedback.wantsReply')}</label>

        {type === 'testimonial' && (
          <div className="space-y-5 rounded-[2rem] bg-glass p-6">
            <label className="flex items-start gap-3 font-semibold"><input type="checkbox" className="mt-1.5 h-5 w-5 accent-tea" {...register('publicationConsent')} />{t('feedback.publish')}</label>
            {consent && (
              <>
                <div>
                  {/* People the charity helped get a gentler question and a privacy reminder. */}
                  <label htmlFor="dn" className="font-semibold">{t(authorType === 'beneficiary' ? 'feedback.describeMe' : 'feedback.displayName')}</label>
                  <input id="dn" className={input} {...register('displayName')} />
                  <p className="mt-1 text-sm text-muted">{t(authorType === 'beneficiary' ? 'feedback.describeMeHelp' : 'feedback.displayNameHelp')}</p>
                  {err(errors.displayName?.message)}
                </div>
                <div>
                  <label htmlFor="dr" className="font-semibold">{t('feedback.relationship')}</label>
                  <input id="dr" className={input} {...register('displayRelationship')} />
                  <p className="mt-1 text-sm text-muted">{t('feedback.relationshipHelp')}</p>
                </div>
                <label className="flex items-start gap-3"><input type="checkbox" className="mt-1.5 h-5 w-5 accent-tea" {...register('relationshipConsent')} />{t('feedback.relationshipConsent')}</label>
              </>
            )}
          </div>
        )}

        {/* Honeypot: invisible to people, tempting to bots. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>Website<input tabIndex={-1} autoComplete="off" {...register('website')} /></label>
        </div>

        <p className="text-sm text-muted">{t('feedback.privacy')}</p>
        {serverError && <p role="alert" className="font-semibold text-hibiscus">{serverError}</p>}
        <button type="submit" disabled={isSubmitting} className="rounded-full bg-turmeric px-8 py-4 font-semibold text-ink transition-colors hover:bg-turmeric-deep disabled:opacity-60">
          {isSubmitting ? t('feedback.sending') : t('feedback.send')}
        </button>
      </form>
    </>
  );
}
