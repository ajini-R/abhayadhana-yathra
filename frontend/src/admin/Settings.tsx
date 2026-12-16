import { useState } from 'react';
import { adminApi, errorText } from './adminApi';
import { useAdminData } from './useAdminData';
import { Field, LangTabs, Notice, PageTitle, Panel, Spinner, TrField, btn, filledLangs, inputCls, useToast, type TabLang } from './ui';
import type { SettingsData, Tr } from './types';

function Form({ initial, onSaved }: { initial: SettingsData; onSaved: () => void }) {
  const toast = useToast();
  const [lang, setLang] = useState<TabLang>('en');
  const [name, setName] = useState<Tr>(initial.site.name);
  const [tagline, setTagline] = useState<Tr>(initial.site.tagline);
  const [about, setAbout] = useState<Tr>(initial.site.about);
  const [wa, setWa] = useState(initial.contact.whatsapp ?? '');
  const [tg, setTg] = useState(initial.contact.telegram ?? '');
  const [email, setEmail] = useState(initial.contact.email ?? '');
  const [phone, setPhone] = useState(initial.contact.phone ?? '');
  const [person, setPerson] = useState(initial.contact.person ?? '');
  // Step 11: the AI assistant
  const [aiOn, setAiOn] = useState(initial.assistant.enabled);
  const [welcome, setWelcome] = useState<Tr>(initial.assistant.welcome);
  const [facts, setFacts] = useState(initial.assistant.extraFacts);
  const [aiLang, setAiLang] = useState<TabLang>('en');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await adminApi('/settings', {
        method: 'PUT',
        body: {
          site: { name, tagline, about },
          contact: { whatsapp: wa.trim(), telegram: tg.trim(), email: email.trim(), phone: phone.trim(), person: person.trim() },
          assistant: { enabled: aiOn, welcome, extraFacts: facts },
        },
      });
      toast('Saved. The website is updated.');
      onSaved();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const waDigits = wa.replace(/\D/g, '');
  return (
    <div className="space-y-6">
      <Panel>
        <h2 className="text-2xl">Contact details</h2>
        <p className="mb-5 mt-1 text-muted">These power the "Message on WhatsApp", "Message on Telegram" and "Send an email" buttons across the site. A button only appears when you fill it in. Leave a box empty to hide that button.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="wa" label="WhatsApp number" help="Country code first, numbers only. For Sri Lanka: 94771234567 (no + and no spaces)."><input id="wa" inputMode="numeric" value={wa} onChange={(e) => setWa(e.target.value)} className={inputCls} /></Field>
          <Field id="tg" label="Telegram username" help="Without the @. For example: abhaya_help"><input id="tg" value={tg} onChange={(e) => setTg(e.target.value)} className={inputCls} /></Field>
          <Field id="em" label="Email address"><input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></Field>
          <Field id="ph" label="Phone number (optional)" help="Shown only if you fill it in."><input id="ph" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} /></Field>
          <Field id="person" label="Contact person (optional)" help="The name visitors should ask for, for example Asanka. The AI assistant uses it: “Contact Asanka on WhatsApp…”."><input id="person" value={person} onChange={(e) => setPerson(e.target.value)} className={inputCls} maxLength={60} /></Field>
        </div>
        {waDigits.length >= 9 && <p className="mt-4"><a className="font-semibold text-lagoon underline underline-offset-4" target="_blank" rel="noreferrer" href={`https://wa.me/${waDigits}`}>Test the WhatsApp link</a></p>}
      </Panel>
      <Panel>
        <h2 className="mb-4 text-2xl">Words on the website</h2>
        <div className="mb-5"><LangTabs lang={lang} onChange={setLang} filled={filledLangs([name, tagline, about])} /></div>
        <div className="space-y-5">
          <TrField id="s-name" label="Name of the initiative" value={name} onChange={setName} lang={lang} max={100} />
          <TrField id="s-tag" label="Home page headline" value={tagline} onChange={setTagline} lang={lang} max={200} help="The big line at the top of the home page. Leave empty to use the default." />
          <TrField id="s-about" label="About page" value={about} onChange={setAbout} lang={lang} rows={14} max={20000} help="Tell the story: who you are, why you started, what you do. You can use **bold**, lists with '-' and ## for headings." />
        </div>
      </Panel>
      <Panel>
        <h2 className="text-2xl">AI assistant</h2>
        <p className="mb-5 mt-1 text-muted">
          The “Ask us” chat on the website. It answers only from the PUBLIC information on your site (published projects, news, contact buttons…).
          It never sees phone numbers of volunteers, donors' private details or money records. Conversations are not saved.
        </p>
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={aiOn} onChange={(e) => setAiOn(e.target.checked)} className="mt-1 h-5 w-5 accent-tea" />
          <span><span className="block font-semibold">Show the assistant on the website</span><span className="text-sm text-muted">It also needs a Gemini key on the server. Without one, it stays hidden.</span></span>
        </label>
        <div className="mb-3 mt-6"><LangTabs lang={aiLang} onChange={setAiLang} filled={filledLangs([welcome])} /></div>
        <TrField id="ai-welcome" label="Welcome message (optional)" value={welcome} onChange={setWelcome} lang={aiLang} max={300} help="The first message in the chat. Empty = a standard greeting." />
        <div className="mt-5">
          <Field id="ai-facts" label="Extra facts for the assistant (optional)" help="Public facts it should also know, one per line. For example: “We feed street dogs every Sunday at 7 am near Kandy lake.” Never write private details here.">
            <textarea id="ai-facts" rows={6} value={facts} onChange={(e) => setFacts(e.target.value)} className={inputCls} maxLength={4000} />
          </Field>
          <p className="mt-1 text-sm text-muted">{facts.length} / 4000</p>
        </div>
      </Panel>
      {error && <Notice kind="error">{error}</Notice>}
      <button className={btn.primary} disabled={busy} onClick={save}>{busy ? 'Saving' : 'Save changes'}</button>
    </div>
  );
}

export default function Settings() {
  const { data, loading, error, reload } = useAdminData<{ data: SettingsData }>('/settings');
  return (
    <>
      <PageTitle title="Site & contact" sub="How donors reach you, and the main words on the website." />
      {loading && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && <Form initial={data.data} onSaved={reload} />}
    </>
  );
}
