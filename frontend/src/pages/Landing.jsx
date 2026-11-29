import { Link } from 'react-router-dom';
import { Timer, FileText, BellRing, ArrowRight, CheckCircle2 } from 'lucide-react';
import Logo from '../components/Logo';

const FEATURES = [
  { icon: Timer, title: 'Track every hour', text: 'A one-click live timer or manual entries, organised by client and project with your hourly rates.' },
  { icon: FileText, title: 'Invoice in seconds', text: 'Turn unbilled hours into a numbered invoice with tax and a PDF. Billed hours are locked, so nothing is billed twice.' },
  { icon: BellRing, title: 'Get paid on time', text: 'Invoices are emailed automatically, and overdue reminders go out on their own every day.' },
];

export default function Landing() {
  return (
    <div className="min-h-full bg-gradient-to-b from-indigo-50 via-white to-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <div className="flex items-center gap-2">
          <Link to="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-white">
            Log in
          </Link>
          <Link to="/register" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700">
            Get started
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-4xl px-4 pb-16 pt-14 text-center sm:px-6 sm:pt-20">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-indigo-700 shadow-sm ring-1 ring-indigo-100">
          ⏱ Built for freelancers
        </span>
        <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-gray-900 sm:text-6xl">
          Hours in. <span className="text-indigo-600">Invoices out.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-gray-600">
          Tickr keeps your time tracking and invoicing in one place, so every hour you work is billed exactly once, and on time.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/register" className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-700">
            Start for free <ArrowRight className="h-4 w-4" />
          </Link>
          <Link to="/login" className="rounded-xl bg-white px-6 py-3 font-semibold text-gray-800 shadow-sm ring-1 ring-gray-200 hover:bg-gray-50">
            I have an account
          </Link>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-gray-500">
          {['Live timer', 'PDF invoices', 'Automatic emails', 'Revenue dashboard'].map((t) => (
            <span key={t} className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" /> {t}
            </span>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-5 px-4 pb-24 sm:px-6 md:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-2xl border border-gray-200/80 bg-white p-6 shadow-sm">
            <div className="mb-4 inline-flex rounded-xl bg-indigo-50 p-3 text-indigo-600">
              <Icon className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-600">{text}</p>
          </div>
        ))}
      </section>

      <footer className="border-t border-gray-100 py-6 text-center text-sm text-gray-400">Tickr - Keep the hours ticking.</footer>
    </div>
  );
}
