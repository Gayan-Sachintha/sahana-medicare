import { Clock, Globe2, HeartHandshake, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Card } from '../../components/ui';

export default function About() {
  const { t } = useTranslation();
  return (
    <div>
      <section className="bg-gradient-to-b from-brand-50 to-page">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
          <h1 className="text-4xl font-extrabold tracking-tight">{t('about.title')}</h1>
          <p className="mt-4 max-w-2xl text-lg text-muted">{t('about.lead')}</p>
        </div>
      </section>
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ['12+', t('about.stat1')],
            ['3', t('about.stat2')],
            ['24/7', t('about.stat3')],
            ['24/7', t('about.stat4')],
          ].map(([v, l]) => (
            <Card key={l} className="p-5 text-center">
              <div className="text-3xl font-extrabold text-brand-700">{v}</div>
              <div className="mt-1 text-sm text-subtle">{l}</div>
            </Card>
          ))}
        </div>
        <Card className="space-y-4 p-6 leading-relaxed text-muted">
          <p>{t('about.p1')}</p>
          <p>{t('about.p2')}</p>
        </Card>
        <div>
          <h2 className="text-xl font-bold">{t('about.values')}</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {[
              [Info, t('about.v1')],
              [Clock, t('about.v2')],
              [Globe2, t('about.v3')],
            ].map(([I, l], i) => {
              const Icon = I as typeof Info;
              return (
                <Card key={i} className="flex items-center gap-3 p-5">
                  <div className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon className="size-5" />
                  </div>
                  <span className="font-semibold">{l as string}</span>
                </Card>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-brand-950 p-6 text-white">
          <div className="flex items-center gap-3">
            <HeartHandshake className="size-6" /> <span className="font-semibold">{t('home.title')}</span>
          </div>
          <Link to="/assistant" className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-brand-900">
            {t('home.chatCta')}
          </Link>
        </div>
        <p className="text-center text-xs text-subtle">{t('about.sample')}</p>
      </div>
    </div>
  );
}
