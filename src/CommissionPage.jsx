import { useRef, useState } from "react";
import { commissionLink, requestTypes, sendInquiry, WHATSAPP_URL } from "./commissions";

function RequestForm({ type, artwork, onChoose, isContact }) {
  const [submission, setSubmission] = useState(null);
  const sending = useRef(false);
  const context = `${type}:${artwork?.title ?? ""}`;
  const status = submission?.status === "sending" || submission?.context === context ? submission.status : "idle";
  const isBuying = type === "artwork";
  const isGeneral = type === "general";

  async function submit(event) {
    event.preventDefault();
    if (sending.current || status === "sent") return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const note = data.get("message").trim();
    if (!note && !(isBuying && artwork)) {
      form.elements.message.setCustomValidity("Please add a short note about your request.");
      form.elements.message.reportValidity();
      return;
    }
    if (data.get("website")) return;

    sending.current = true;
    setSubmission({ status: "sending", context });
    const email = data.get("email").trim();
    try {
      await sendInquiry({
        type,
        reference: artwork?.title,
        email,
        message: note || "Please confirm availability and delivery options.",
        website: "",
      });
      setSubmission({ status: "sent", context, email });
      form.reset();
    } catch {
      setSubmission({ status: "error", context });
    } finally {
      sending.current = false;
    }
  }

  if (status === "sent") {
    return (
      <section className="notebook-form notebook-confirmation">
        <div role="status">
          <h2>Your request was sent</h2>
          <p>I’ll reply to <strong>{submission.email}</strong> soon.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setSubmission(null)}>Start another request</button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} aria-busy={status === "sending"} className="notebook-form">
      <fieldset disabled={status === "sending"} className="min-w-0">
        <div className={isContact ? "notebook-fields" : "notebook-fields notebook-fields-quote"}>
          {!isContact && (
            <label className="notebook-field">
              What are you looking for?
              <span className="notebook-select">
                <select name="type" value={type} onChange={(event) => onChoose(event.target.value, artwork?.id)}>
                  {requestTypes.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
              </span>
            </label>
          )}
          <label className="notebook-field">
            Your email
            <input name="email" autoComplete="email" type="email" required maxLength={254} placeholder="you@example.com" />
          </label>
        </div>

        {artwork && (
          <div className="notebook-reference">
            <img src={artwork.thumbnail} alt="" />
            <div className="notebook-reference-copy text-small">
              <p>{isBuying ? "Selected piece" : "Style reference"}</p>
              <p className="notebook-reference-title">{artwork.title}</p>
            </div>
            <button type="button" onClick={() => onChoose(type)} className="text-link text-small">Remove</button>
          </div>
        )}

        <label className="notebook-field notebook-message">
          {isBuying ? "Anything I should know?" : isGeneral ? "Your message" : "What would you like me to make?"}
          <textarea name="message" required={!(isBuying && artwork)} rows={4} maxLength={1200}
            onChange={(event) => event.target.setCustomValidity("")}
            placeholder={isBuying
              ? (artwork ? "Tell me where it would need to ship or what size you’re after." : "Include the title or describe the piece you’re looking for.")
              : isGeneral ? "What’s on your mind?" : "Tell me about the piece, when you need it, and any references."} />
        </label>

        <div hidden><input name="website" tabIndex={-1} autoComplete="off" aria-label="Leave blank" /></div>
        <div className="notebook-actions">
          <small>Sent via FormSubmit · <a href="#/privacy" target="_blank" rel="noreferrer" className="text-link">Privacy</a></small>
          <button type="submit" className="btn btn--primary" disabled={status === "sending"}>
            {status === "sending" ? "Sending…" : isBuying ? "Send purchase inquiry" : isGeneral ? "Send message" : "Send quote request"}
          </button>
        </div>
      </fieldset>
      {status === "error" && (
        <div role="alert" className="notebook-error text-small">
          I couldn’t confirm delivery. Your details are still here. Try again or <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="text-link">message me on WhatsApp</a>.
        </div>
      )}
    </form>
  );
}

export default function CommissionPage({ type, artwork, isContact }) {
  const selected = isContact ? "general" : requestTypes.find((item) => item.id === type)?.id ?? requestTypes[0].id;
  const isBuying = selected === "artwork";
  const referenceArtwork = isContact || (isBuying && artwork?.availability === "unavailable") ? undefined : artwork;

  function choose(offer, reference) {
    const link = commissionLink(offer, reference);
    if (window.location.hash !== link) window.location.assign(link);
  }

  return (
    <section className="contact-page page-section">
      <div className="container">
        <header className="contact-heading">
          <div>
            <h1>{isContact ? "Send a note" : isBuying ? "Ask to buy" : "Get a quote"}</h1>
            {!isContact && (
              <p className="text-lead">{isBuying ? "Ask about an original or a print. I’ll confirm availability and delivery." : "Tell me what you’d like made. I’ll reply by email with a quote."}</p>
            )}
          </div>
          <div className="contact-orbit" aria-hidden="true">
            <span className="contact-planet" />
            <span className="contact-glint" />
          </div>
        </header>
        <RequestForm type={selected} artwork={referenceArtwork} onChoose={choose} isContact={isContact} />
      </div>
    </section>
  );
}
