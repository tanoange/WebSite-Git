import AppointmentRequest from "@/components/appointment-request";
import HairColorPlayground from "@/components/hair-colorizer/hair-color-playground";
import { gallery, salon, services } from "@/lib/salon-content";

const mapsUrl = "https://www.google.com/maps/search/?api=1&query=Viale+Sabotino+52%2C+20025+Legnano";

export default function Home() {
  return (
    <main id="inizio">
      <div className="draft-ribbon"><span className="draft-dot" /> SITO IN ANTEPRIMA — servizi, prezzi, portfolio e contatto da verificare</div>
      <header className="site-header">
        <a className="wordmark" href="#inizio" aria-label="Deborah, inizio">deborah<span>✳</span></a>
        <nav aria-label="Navigazione principale">
          <a href="#chi-siamo">Il salone</a><a href="#servizi">Servizi</a><a href="#lavori">Lavori</a><a href="#prova-colore">Prova colore</a><a href="#appuntamento">Appuntamenti</a>
        </nav>
        <a className="header-cta" href="#appuntamento">Appuntamenti <span>↗</span></a>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span /> Parrucchiera · Legnano</p>
          <h1>Un nuovo<br />modo di<br /><em>sentirti tu.</em></h1>
          <p className="intro">Un momento per te, un’idea nuova, il piacere di uscire sentendoti bene. Benvenuta da Deborah.</p>
          <div className="hero-actions"><a className="button" href="#appuntamento">RICHIEDI UN APPUNTAMENTO <span>↗</span></a><a className="quiet-link" href="#lavori">Guarda i look <span>↓</span></a></div>
          <p className="hero-index">DEBORAH · VIALE SABOTINO 52 · LEGNANO</p>
        </div>
        <div className="hero-art" aria-label="Illustrazione astratta di forme morbide ispirate alle linee dei capelli" role="img">
          <div className="art-surface"><div className="art-disc"/><div className="art-ribbon art-ribbon-one"/><div className="art-ribbon art-ribbon-two"/><div className="art-ribbon art-ribbon-three"/><span className="art-monogram">D</span><span className="art-stamp">IL TUO<br/>MOMENTO</span><span className="art-index">01 — 04</span></div>
          <div className="art-caption">ASCOLTO · CURA · STILE</div>
        </div>
        <div className="scroll-cue"><span /> SCORRI PER ESPLORARE</div>
      </section>

      <div className="ticker" aria-hidden="true"><div className="ticker-track">DEBORAH <span>✳</span> IL TUO TEMPO <span>✳</span> IL TUO STILE <span>✳</span> LEGNANO <span>✳</span> DEBORAH <span>✳</span> IL TUO TEMPO <span>✳</span> IL TUO STILE <span>✳</span> LEGNANO <span>✳</span></div></div>

      <section className="about section-pad" id="chi-siamo">
        <div className="section-kicker"><span>01</span><p className="eyebrow">Il salone</p></div>
        <div className="about-layout"><div className="about-mark" aria-hidden="true">D<span>.</span></div><div className="about-copy"><h2>Uno spazio<br />per <em>te.</em></h2><p>{salon.about}</p><p className="about-sub">Semplice, personale, fatto con cura.</p><a className="text-link" href={mapsUrl} target="_blank" rel="noreferrer">Vieni a trovarci <span>↗</span></a></div></div>
      </section>

      <section className="services section-pad" id="servizi">
        <div className="section-kicker"><span>02</span><p className="eyebrow">La proposta</p></div>
        <div className="section-heading"><div><h2>Il tuo prossimo<br /><em>look.</em></h2><p>Ogni percorso comincia da una chiacchierata e da ciò che desideri.</p></div><span className="demo-tag">LISTINO DIMOSTRATIVO<br/>DA CONFERMARE</span></div>
        <div className="service-list" role="list">
          {services.map((service, index) => <article className="service-row" role="listitem" key={service.name}><span className="service-number">0{index + 1}</span><div className="service-main"><h3>{service.name}</h3><p>{service.description}</p></div><span className="service-price">{service.price}</span><span className="service-arrow" aria-hidden="true">↗</span></article>)}
        </div>
        <p className="fine-print">Questi servizi e importi sono esempi creati per la bozza, non il listino ufficiale. Il prezzo finale va concordato con il salone.</p>
      </section>

      <section className="gallery section-pad" id="lavori">
        <div className="section-kicker"><span>03</span><p className="eyebrow">La galleria</p></div>
        <div className="section-heading gallery-heading"><div><h2>I lavori<br /><em>effettuati.</em></h2><p>Galleria dimostrativa: le illustrazioni qui sotto sono segnaposto, in attesa delle foto reali del salone.</p></div><span className="gallery-count">03 <i>/</i> 03</span></div>
        <div className="gallery-grid">
          {gallery.map((item, index) => <article className={`gallery-card gallery-card-${index + 1}`} key={item.title}>
            <div className={`gallery-art gallery-art-${index + 1}`} role="img" aria-label={`Illustrazione segnaposto, non fotografia di un lavoro reale: ${item.title}`}><span className="gallery-art-shape shape-a"/><span className="gallery-art-shape shape-b"/><span className="gallery-art-shape shape-c"/><span className="demo-watermark">IMMAGINE<br/>DEMO</span></div>
            <div className="gallery-caption"><div><span className="gallery-label">SEGNAPOSTO · DA SOSTITUIRE</span><h3>{item.title}</h3></div><span className="gallery-arrow" aria-hidden="true">↗</span></div>
          </article>)}
        </div>
        <p className="fine-print">Le illustrazioni sono segnaposto e non rappresentano lavori eseguiti da Deborah.</p>
      </section>

      <HairColorPlayground />

      <section className="booking section-pad" id="appuntamento">
        <div className="section-kicker"><span>05</span><p className="eyebrow">Il prossimo passo</p></div>
        <div className="booking-layout"><div className="booking-copy"><h2>Il tuo tempo<br /><em>comincia qui.</em></h2><p>Scegli il servizio e indica quando preferiresti venire. Ti prepariamo un messaggio WhatsApp: il salone dovrà confermare la disponibilità.</p><div className="booking-note"><span className="note-icon">i</span><span>La richiesta non è una prenotazione confermata. Giorno e orario sono preferenze.</span></div><a className="booking-phone" href="tel:+393387015614">Contatto provvisorio: +39 338 701 5614 ↗</a><p className="fine-print">Numero riportato in directory pubbliche, da verificare con il salone prima del lancio.</p></div><AppointmentRequest services={services} /></div>
      </section>

      <section className="visit section-pad" id="visita">
        <div className="section-kicker"><span>06</span><p className="eyebrow">Dove siamo</p></div>
        <div className="visit-layout"><div className="visit-title"><h2>Ci vediamo<br /><em>a Legnano.</em></h2><p>{salon.name}<br/>Viale Sabotino 52<br/>20025 Legnano (MI)</p><a className="text-link" href={mapsUrl} target="_blank" rel="noreferrer">Apri le indicazioni <span>↗</span></a></div><a className="map-card" href={mapsUrl} target="_blank" rel="noreferrer" aria-label="Apri le indicazioni per Deborah in Google Maps"><div className="map-grid"><span className="map-road road-one"/><span className="map-road road-two"/><span className="map-road road-three"/><span className="map-block block-one"/><span className="map-block block-two"/><span className="map-block block-three"/><span className="map-pin"><i /></span><span className="map-dot">LEGNANO</span></div><span className="map-label">VIALE SABOTINO 52 <b>Apri mappa ↗</b></span></a></div>
      </section>

      <footer><a className="wordmark" href="#inizio">deborah<span>✳</span></a><p>Parrucchiera · Viale Sabotino 52 · Legnano</p><a className="back-top" href="#inizio" aria-label="Torna all’inizio">↑</a></footer>
    </main>
  );
}
