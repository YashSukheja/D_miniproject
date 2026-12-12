import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';

// Process 7.0 Public Website: presents the shop, services, gallery, hours and location.
// No online selling, cart or payments (out of scope for version 1).

const services = [
  { ico: '🥻', title: 'Sarees', text: 'Banarasi silk, handloom cotton, chiffon and occasion sarees, hand-picked from weavers across India.' },
  { ico: '👗', title: 'Ready-made clothing', text: 'Blouses, suits and kurtas in classic and contemporary cuts, ready to wear the same day.' },
  { ico: '🧵', title: 'Fabric', text: 'Silk, cotton and lining fabric by the metre for your own designs.' },
  { ico: '✂️', title: 'Tailoring', text: 'Designer blouses, suits and more, stitched to your measurements with fittings until it is right.' },
  { ico: '📏', title: 'Alterations', text: 'Fitting, length and sleeve changes for garments bought anywhere. Bring your own fabric too.' },
];

const gallery = [
  ['t1', 'Banarasi silk collection'], ['t2', 'Handloom cotton sarees'], ['t3', 'Designer blouses'],
  ['t4', 'Festive suits'], ['t5', 'Silk fabric by the metre'], ['t6', 'Custom tailoring'],
];

const hours = [
  ['Monday – Saturday', '10:30 am – 8:30 pm'],
  ['Sunday', '11:00 am – 6:00 pm'],
  ['Public holidays', 'Call ahead'],
];

export default function Home() {
  return (
    <>
      <nav className="site-nav">
        <Link href="/" className="brand">nagar</Link>
        <a href="#services">Services</a>
        <a href="#gallery">Gallery</a>
        <a href="#visit">Visit us</a>
        <ThemeToggle />
        <Link href="/login" className="btn primary">Staff login</Link>
      </nav>

      <header className="hero">
        <div>
          <p className="small" style={{ letterSpacing: 2, fontWeight: 700, color: 'var(--gold-text)' }}>SAREES · CLOTHING · TAILORING</p>
          <h1>Beautiful sarees, stitched to fit you.</h1>
          <p>Nagar is a neighbourhood boutique for sarees, ready-made clothing and fabric, with an in-house tailoring and alteration studio. Visit us to choose, measure and fit in person.</p>
          <div className="row" style={{ marginTop: 22 }}>
            <a href="#visit" className="btn primary">Plan your visit</a>
            <a href="#services" className="btn">Our services</a>
          </div>
        </div>
        <div className="hero-art" aria-hidden />
      </header>

      <section className="section" id="services">
        <h2>Services</h2>
        <p className="lead">Everything for the perfect outfit under one roof, from the saree to the final fitting.</p>
        <div className="services">
          {services.map((s) => (
            <div className="card" key={s.title}>
              <div className="ico">{s.ico}</div>
              <h3>{s.title}</h3>
              <p className="muted" style={{ margin: 0 }}>{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section" id="gallery" style={{ background: 'var(--panel)' }}>
        <h2>Gallery</h2>
        <p className="lead">A glimpse of what is in store. Collections change every season, so come and see them in person.</p>
        <div className="gallery">
          {gallery.map(([cls, label]) => <div key={label} className={`tile ${cls}`}>{label}</div>)}
        </div>
      </section>

      <section className="section" id="visit">
        <h2>Visit us</h2>
        <p className="lead">Tailoring starts with a conversation and a measurement, so we work in person at the shop.</p>
        <div className="grid2">
          <div className="card">
            <h3>Opening hours</h3>
            <table style={{ marginTop: 10 }}>
              <tbody>
                {hours.map(([d, h]) => <tr key={d}><td>{d}</td><td className="num"><b>{h}</b></td></tr>)}
              </tbody>
            </table>
          </div>
          <div className="card">
            <h3>Location & contact</h3>
            <p style={{ marginBottom: 6 }}>Nagar Boutique<br />Shop 4, Market Road<br />Your City 400001</p>
            <p className="muted">Phone: +91 98200 00000</p>
            <a className="btn" href="https://www.google.com/maps/search/?api=1&query=saree+boutique" target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
          </div>
        </div>
      </section>

      <footer className="site-footer spread">
        <span><span className="serif" style={{ fontSize: 20 }}>nagar</span> · Sarees, clothing & tailoring</span>
        <span>Address and contact details are illustrative. <Link href="/login" className="link">Staff login</Link></span>
      </footer>
    </>
  );
}
